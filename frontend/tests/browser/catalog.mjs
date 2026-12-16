import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';

const web = await preview({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  configFile: false,
  preview: { host: '127.0.0.1', port: 0 },
});
let browser;
try {
  const origin = 'http://127.0.0.1:' + web.httpServer.address().port;
  const name = 'Produto' + 'ExtraordinariamenteComprido'.repeat(5);
  const items = [
    { id: 'one', name, slug: 'one', description: 'Descrição longa com várias palavras. '.repeat(4), stock: 3, priceCents: 12345, category: null, imageUrl: null },
    { id: 'two', name: 'Segundo produto', slug: 'two', description: 'Curto.', stock: 0, priceCents: 7990, category: null, imageUrl: null },
  ];
  const many = Array.from({ length: 13 }, (_, i) => ({
    ...items[0], id: 'fixture-' + (i + 1), slug: 'fixture-' + (i + 1),
    name: 'Produto fictício ' + (i + 1), description: 'Registro inventado.',
  }));
  let paginated = false;
  let failNext = false;
  let failFirst = true;
  let initialRequests = 0;
  let releaseFailure;
  const failureReady = new Promise(resolve => { releaseFailure = resolve; });
  let totalItems = 13;
  const requestedPages = [];
  browser = await chromium.launch({ executablePath: process.env.CHECKOUT_CHROMIUM_PATH, headless: true, args: ['--disable-background-networking', '--no-proxy-server'] });
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(8000);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/products') {
      if (!paginated && ++initialRequests === 1 && failFirst) {
        failFirst = false;
        return route.fulfill({ status: 503, json: { error: 'Falha temporária da vitrine.' } });
      }
      if (!paginated) return route.fulfill({ json: { items, pagination: { page: 1, limit: 12, total: 2, pages: 1 } } });
      const currentPage = Number(url.searchParams.get('page') || '1');
      requestedPages.push(currentPage);
      if (currentPage === 2 && failNext) {
        failNext = false;
        await failureReady;
        return route.fulfill({ status: 503, json: { error: 'Falha temporária da vitrine.' } });
      }
      return route.fulfill({ json: {
        items: many.slice((currentPage - 1) * 12, Math.min(currentPage * 12, totalItems)),
        pagination: { page: currentPage, limit: 12, total: totalItems, pages: Math.ceil(totalItems / 12) },
      } });
    }
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { user: null } });
    return route.continue();
  });
  await page.goto(origin);
  await page.getByRole('alert').waitFor();
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await page.getByRole('heading', { name, exact: true }).waitFor();
  assert.equal(initialRequests, 2, 'a tentativa inicial deve recuperar sem recarregar a página');
  assert.equal(await page.getByRole('alert').count(), 0);
  await page.getByRole('navigation', { name: 'Conta' }).getByRole('link', { name: 'Entrar', exact: true }).waitFor();
  const mobile = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
    nav: [...document.querySelectorAll('.nav a')].map(link => {
      const bounds = link.getBoundingClientRect();
      return { left: bounds.left, right: bounds.right, height: bounds.height };
    }),
    title: document.querySelector('.product-card h3').getBoundingClientRect().height,
    line: Number.parseFloat(getComputedStyle(document.querySelector('.product-card h3')).lineHeight),
  }));
  assert.equal(mobile.content, mobile.width, '320px viewport must not scroll horizontally');
  assert(mobile.nav.every(link => link.left >= 0 && link.right <= mobile.width && link.height >= 44), 'mobile links must fit and have 44px touch targets');
  assert(mobile.title > mobile.line, 'long uninterrupted product title must wrap');

  await page.setViewportSize({ width: 1200, height: 900 });
  const prices = await page.locator('.product-price').evaluateAll(elements => elements.map(element => element.getBoundingClientRect().top));
  assert.equal(prices.length, 2);
  assert(Math.abs(prices[0] - prices[1]) < 1, 'prices on the same row must line up');
  assert.equal(await page.getByRole('navigation', { name: 'Paginação da vitrine' }).count(), 0);

  paginated = true;
  failNext = true;
  await page.goto(origin);
  await page.getByRole('heading', { name: 'Produto fictício 12', exact: true }).waitFor();
  const paging = page.getByRole('navigation', { name: 'Paginação da vitrine' });
  assert(await paging.isVisible(), 'a vitrine com 13 itens deve oferecer paginação');
  const previous = paging.getByRole('button', { name: 'Anterior' });
  const next = paging.getByRole('button', { name: 'Próxima' });
  const title = page.getByRole('heading', { name: 'Vitrine de produtos', exact: true });
  assert(await previous.isDisabled(), 'a primeira página não tem anterior');

  await next.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('nav[aria-label="Paginação da vitrine"] button:last-child')?.getAttribute('aria-disabled') === 'true');
  await page.keyboard.press('Enter');
  releaseFailure();
  await page.getByRole('alert').waitFor();
  assert(await page.getByRole('heading', { name: 'Produto fictício 12', exact: true }).isVisible());
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await page.getByRole('heading', { name: 'Produto fictício 13', exact: true }).waitFor();
  await page.waitForFunction(() => document.activeElement?.textContent === 'Vitrine de produtos');
  assert(await title.evaluate(element => document.activeElement === element));
  assert(await next.isDisabled(), 'a última página não tem próxima');
  assert.equal(await page.getByRole('heading', { name: 'Produto fictício 12', exact: true }).count(), 0);
  assert.match(await paging.getByRole('status').textContent(), /Página 2 de 2/);

  await previous.click();
  await page.getByRole('heading', { name: 'Produto fictício 12', exact: true }).waitFor();
  assert.deepEqual(requestedPages, [1, 2, 2, 1]);
  assert.match(await paging.getByRole('status').textContent(), /Página 1 de 2/);
  totalItems = 12;
  await next.click();
  await page.waitForFunction(() => !document.querySelector('nav[aria-label="Paginação da vitrine"]'));
  assert(await page.getByRole('heading', { name: 'Produto fictício 12', exact: true }).isVisible());
  assert.deepEqual(requestedPages, [1, 2, 2, 1, 2, 1]);
  const nav = page.getByRole('navigation', { name: 'Conta' });
  const cartLink = nav.getByRole('link', { name: /^Carrinho/ });
  const firstFixture = page.locator('.product-card').filter({ has: page.getByRole('heading', { name: 'Produto fictício 1', exact: true }) });
  const add = firstFixture.getByRole('button', { name: 'Adicionar ao carrinho' });
  const warning = page.getByText('O navegador não conseguiu salvar as últimas alterações do carrinho.', { exact: false });
  await add.click();
  await cartLink.click();
  await page.getByRole('heading', { name: 'Seu carrinho', exact: true }).waitFor();
  assert.equal(await warning.count(), 0);
  const saved = await page.evaluate(() => localStorage.getItem('ecommerce-cart-v1'));
  assert.equal(JSON.parse(saved)[0].id, 'fixture-1');

  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    window.restoreCartWrites = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function (key, value) {
      if (this === window.localStorage && key === 'ecommerce-cart-v1') {
        throw new DOMException('Falha fictícia de gravação', 'QuotaExceededError');
      }
      return original.call(this, key, value);
    };
  });
  await page.getByRole('button', { name: 'Remover', exact: true }).click();
  await page.getByRole('heading', { name: 'Carrinho vazio', exact: true }).waitFor();
  await warning.waitFor();
  assert(await warning.evaluate(el => el.closest('[aria-live]')?.getAttribute('aria-live') === 'polite'));
  assert.match(await cartLink.textContent(), /Carrinho \(0\)/);
  assert.equal(await page.evaluate(() => localStorage.getItem('ecommerce-cart-v1')), saved);

  await page.evaluate(() => window.restoreCartWrites());
  assert(await warning.isVisible(), 'restaurar acesso sem gravar não pode esconder o aviso');
  await page.getByRole('link', { name: 'Ver produtos', exact: true }).click();
  assert(await warning.isVisible(), 'o aviso deve acompanhar a navegação na mesma sessão');
  await add.click();
  await warning.waitFor({ state: 'hidden' });
  await cartLink.click();
  await page.getByRole('button', { name: 'Remover', exact: true }).click();
  await page.reload();
  await page.getByRole('heading', { name: 'Carrinho vazio', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('ecommerce-cart-v1')), '[]');
  assert.equal(await warning.count(), 0);
  console.log('Cart: faulty write kept the empty in-memory cart and showed a live warning; the next successful write persisted.');
  console.log('Catalog: 13 fictional products; keyboard pagination, transient error, focus, bounds and return verified.');
  console.log('Catalog: 320px navigation and title wrapping, 1200px price alignment verified.');
} finally {
  try { await browser?.close(); } finally { await web.close(); }
}
