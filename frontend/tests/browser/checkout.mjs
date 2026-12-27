import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';

const dir = await mkdtemp(join(tmpdir(), 'ecommerce-checkout-'));
const dbFile = join(dir, 'test.db');
const migrations = new URL('../../../backend/prisma/migrations/', import.meta.url);
const api = createServer();
let browser, web, prisma;
let cleanup;
try {
  const sqlite = new DatabaseSync(dbFile);
  try {
    for (const entry of (await readdir(migrations, { withFileTypes: true })).filter(e => e.isDirectory()).sort((a,b) => a.name.localeCompare(b.name))) {
      sqlite.exec(await readFile(new URL(entry.name + '/migration.sql', migrations), 'utf8'));
    }
  } finally {
    sqlite.close();
  }
  // Bind both servers before app startup so allowed Origin uses the actual ephemeral port.
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  web = await preview({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    configFile: false,
    preview: { host: '127.0.0.1', port: 0, proxy: { '/api': 'http://127.0.0.1:' + api.address().port } },
  });
  const origin = 'http://127.0.0.1:' + web.httpServer.address().port;
  Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: 'file:' + dbFile, JWT_SECRET: randomBytes(32).toString('hex'), TRUST_PROXY_HOPS: '0', CORS_ORIGIN: origin });
  const { createApp } = await import('../../../backend/dist/app.js');
  ({ prisma } = await import('../../../backend/dist/lib/prisma.js'));
  api.on('request', createApp());
  const product = await prisma.product.create({ data: { name: 'Produto E2E', slug: 'produto-e2e', description: 'Fixture de teste', stock: 3, priceCents: 1990 } });
  browser = await chromium.launch({ executablePath: process.env.CHECKOUT_CHROMIUM_PATH, headless: true, args: ['--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const posts = [];
  page.on('response', r => {if (r.request().method() === 'POST') posts.push([new URL(r.url()).pathname, r.status()]);});
  await page.goto(origin + '/pedidos');
  await page.getByRole('link', { name: 'Entre para consultar seus pedidos' }).waitFor();
  await page.goto(origin + '/cadastro');
  await page.getByLabel('Nome', { exact: true }).fill('Cliente E2E');
  await page.getByLabel('E-mail', { exact: true }).fill('cliente@example.com');
  await page.getByLabel('Senha', { exact: true }).fill(randomBytes(16).toString('hex'));
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
  await page.waitForURL(origin + '/');
  // A malformed success response must be recoverable without reloading the app.
  const validFixture = {id: 'fixture-order', status: 'PENDING', totalCents: 100, createdAt: '2026-01-01T00:00:00Z'};
  const invalidResponses = [
    {orders: null, pagination: {page: 1, pages: 0}},
    {orders: [], pagination: {page: 2, pages: 1}},
    {orders: [{...validFixture, totalCents: '100'}], pagination: {page: 1, pages: 1}},
    {orders: [{...validFixture, status: 'UNKNOWN'}], pagination: {page: 1, pages: 1}},
    {orders: [{...validFixture, createdAt: 'invalid-date'}], pagination: {page: 1, pages: 1}},
    {orders: [validFixture, validFixture], pagination: {page: 1, pages: 1}},
  ];
  await page.route(origin + '/api/orders?*', route => route.fulfill({
    status: 200, json: invalidResponses.shift(),
  }), { times: invalidResponses.length });
  await page.getByRole('link', { name: 'Meus pedidos' }).click();
  for (let index = 0; index < 6; index++) {
    await page.getByRole('alert').filter({ hasText: 'Não foi possível consultar seus pedidos.' }).waitFor();
    assert.equal(await page.getByRole('heading', {name: 'Pedido fixture-order'}).count(), 0);
    await page.getByRole('button', {name: 'Tentar novamente', exact: true}).click();
  }
  assert.equal(invalidResponses.length, 0);
  await page.getByText('Nenhum pedido nesta página.').waitFor();
  await page.locator('header a[href="/"]').click();
  await page.getByRole('button', { name: 'Adicionar ao carrinho', exact: true }).click();
  await page.getByRole('link', { name: /Carrinho.*1/ }).click();
  await page.reload();
  await page.getByRole('heading', { name: product.name, exact: true }).waitFor();
  // A temporarily unreadable attempt must not cause an order request.
  await page.evaluate(() => {
    const original = Storage.prototype.getItem;
    window.restoreAttemptRead = () => { Storage.prototype.getItem = original; };
    Storage.prototype.getItem = function(key) {
      if (this === sessionStorage && key.startsWith('checkout-attempt-v1:')) throw new Error('synthetic storage failure');
      return original.call(this, key);
    };
  });
  await page.getByRole('button', { name: 'Registrar pedido', exact: true }).click();
  await page.getByRole('alert').filter({hasText:'Não foi possível registrar o pedido.'}).waitFor();
  assert.equal(await prisma.order.count(), 0);
  assert.equal((await prisma.product.findUniqueOrThrow({where:{id:product.id}})).stock, 3);
  assert.deepEqual(posts, [['/api/auth/register', 201]]);
  await page.evaluate(() => {
    window.restoreAttemptRead();
    const original = Storage.prototype.removeItem;
    window.restoreAttemptRemove = () => { Storage.prototype.removeItem = original; };
    Storage.prototype.removeItem = function(key) {
      if (this === sessionStorage && key.startsWith('checkout-attempt-v1:')) throw new Error('synthetic cleanup failure');
      return original.call(this, key);
    };
  });
  await page.getByRole('button', { name: 'Registrar pedido', exact: true }).click();
  const confirmation = page.getByRole('status').filter({ hasText: 'Pedido registrado' });
  await confirmation.waitFor();
  await page.getByRole('alert').filter({hasText:'Pedido confirmado, mas não foi possível encerrar'}).waitFor();
  await page.getByRole('button', {name:'Tentar encerrar tentativa'}).waitFor();
  assert.equal((await prisma.order.count()), 1);
  await page.evaluate(() => window.restoreAttemptRemove());
  await page.getByRole('button', {name:'Tentar encerrar tentativa'}).click();
  assert.equal(await page.getByRole('button', {name:'Tentar encerrar tentativa'}).count(), 0);
  assert.match(await confirmation.innerText(), /Status: PENDING/);
  assert.match(await confirmation.innerText(), /nenhum pagamento foi processado/);
  assert.deepEqual(posts, [['/api/auth/register', 201], ['/api/orders', 201]]);
  const orders = await prisma.order.findMany({include:{items:true}});
  assert.equal(orders.length, 1);
  assert.equal(orders[0].totalCents, 1990);
  assert.equal(orders[0].status, 'PENDING');
  assert.equal(orders[0].items.length, 1);
  assert.equal(orders[0].items[0].quantity, 1);
  assert.equal(orders[0].items[0].productId, product.id);
  assert.equal((await prisma.product.findUniqueOrThrow({where:{id:product.id}})).stock, 2);
  await page.reload();
  await page.getByRole('heading', { name: 'Carrinho vazio', exact: true }).waitFor();
  await page.getByRole('link', { name: 'Meus pedidos' }).click();
  await page.getByRole('heading', { name: 'Pedido ' + orders[0].id, exact: true }).waitFor();
  assert.match(await page.getByRole('list', { name: 'Histórico de pedidos' }).innerText(), /Status: Pendente/);
  assert.match(await page.getByRole('list', { name: 'Histórico de pedidos' }).innerText(), /19,90/);
  await prisma.order.createMany({
    data: Array.from({ length: 20 }, (_, index) => ({
      id: 'historico-e2e-' + index,
      userId: orders[0].userId,
      totalCents: 500,
      status: index === 19 ? 'PENDING' : 'CANCELED',
      createdAt: new Date(Date.UTC(2020, 0, 1, 0, index)),
    })),
  });
  await page.reload();
  await page.getByRole('heading', { name: 'Pedido ' + orders[0].id, exact: true }).waitFor();
  await page.getByRole('button', { name: 'Próxima', exact: true }).click();
  await page.getByRole('heading', { name: 'Pedido historico-e2e-0', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Próxima', exact: true }).isDisabled(), true);
  await page.getByRole('button', { name: 'Anterior', exact: true }).click();
  await page.getByRole('heading', { name: 'Pedido ' + orders[0].id, exact: true }).waitFor();
  // Cancellation is a deliberate, retryable customer action; no payment is involved.
  const pendingCard = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Pedido ' + orders[0].id, exact: true }) });
  await pendingCard.getByRole('button', { name: 'Cancelar pedido', exact: true }).click();
  await pendingCard.getByRole('button', { name: 'Manter pedido', exact: true }).click();
  assert.equal((await prisma.order.findUniqueOrThrow({where:{id:orders[0].id}})).status, 'PENDING');
  assert.equal((await prisma.product.findUniqueOrThrow({where:{id:product.id}})).stock, 2);
  await pendingCard.getByRole('button', { name: 'Cancelar pedido', exact: true }).click();
  // A conflict must allow a read-only refresh rather than another cancellation.
  const otherCard = page.locator('article').filter({has: page.getByRole('heading', {name:'Pedido historico-e2e-19', exact:true})});
  await otherCard.getByRole('button', {name:'Cancelar pedido', exact:true}).click();
  let resolveConflict;
  const conflictResponse = new Promise(resolve => { resolveConflict = resolve; });
  await page.route(origin + '/api/orders/' + orders[0].id + '/cancel', async route => {
    await conflictResponse;
    await route.fulfill({status: 409, json: {error: 'fixture conflict'}});
  }, {times: 1});
  try {
    await pendingCard.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
    assert.equal(await otherCard.getByRole('button', {name:'Confirmar cancelamento', exact:true}).isDisabled(), true);
    assert.equal(await page.getByRole('button', {name:'Próxima', exact:true}).isDisabled(), true);
  } finally { resolveConflict(); }
  await pendingCard.getByRole('alert').filter({hasText: 'não está mais pendente'}).waitFor();
  const postCountBeforeRefresh = posts.length;
  await pendingCard.getByRole('button', { name: 'Atualizar histórico', exact: true }).click();
  await pendingCard.getByText('Status: Pendente', {exact: true}).waitFor();
  assert.equal(posts.length, postCountBeforeRefresh);
  assert.equal(await otherCard.getByRole('button', {name:'Cancelar pedido'}).count(), 1);
  assert.equal(await pendingCard.getByRole('button', {name: 'Confirmar cancelamento'}).count(), 0);
  assert.equal((await prisma.product.findUniqueOrThrow({where:{id:product.id}})).stock, 2);
  await pendingCard.getByRole('button', { name: 'Cancelar pedido', exact: true }).click();
  // Lose the first response after the server commits. The UI must not assume success.
  const cancelPath = '/api/orders/' + orders[0].id + '/cancel';
  await page.route(origin + cancelPath, async route => {
    const committed = await route.fetch();
    assert.equal(committed.status(), 200);
    await route.abort();
  }, { times: 1 });
  await pendingCard.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
  await pendingCard.getByRole('alert').waitFor();
  await pendingCard.getByText('Status: Pendente', { exact: true }).waitFor();
  assert.equal((await prisma.order.findUniqueOrThrow({where:{id:orders[0].id}})).status, 'CANCELED');
  assert.equal((await prisma.product.findUniqueOrThrow({where:{id:product.id}})).stock, 3);
  await pendingCard.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
  await pendingCard.getByText('Status: Cancelado', { exact: true }).waitFor();
  assert.equal(await pendingCard.getByRole('button', { name: 'Cancelar pedido', exact: true }).count(), 0);
  assert.equal((await prisma.order.findUniqueOrThrow({where:{id:orders[0].id}})).status, 'CANCELED');
  assert.equal((await prisma.product.findUniqueOrThrow({where:{id:product.id}})).stock, 3);
  assert.equal(await prisma.orderEvent.count({where:{orderId:orders[0].id,kind:'ORDER_CANCELED'}}), 1);
  await page.reload();
  await pendingCard.getByText('Status: Cancelado', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({browser:browser.version(),posts,orders:orders.length,status:'CANCELED',totalCents:orders[0].totalCents,stock:3,pageErrors:errors.length}));
} finally {
  // Cleanup independently, even if an earlier resource cannot close.
  cleanup = await Promise.allSettled([
    browser?.close(),
    web?.close(),
    api.listening && new Promise((resolve, reject) => api.close(err => err ? reject(err) : resolve())),
    prisma?.$disconnect(),
  ]);
  cleanup.push(...await Promise.allSettled([rm(dir, { recursive: true, force: true })]));
}
// If the journey failed, its original exception has already propagated.
const cleanupErrors = cleanup.filter(result => result.status === 'rejected').map(result => result.reason);
if (cleanupErrors.length > 0) throw new AggregateError(cleanupErrors, 'Checkout test resources did not close');
