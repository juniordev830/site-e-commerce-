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
  browser = await chromium.launch({ executablePath: process.env.CHECKOUT_CHROMIUM_PATH, headless: true, args: ['--disable-background-networking', '--no-proxy-server'] });
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(8000);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/products') return route.fulfill({ json: { items, pagination: { page: 1, limit: 12, total: 2, pages: 1 } } });
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { user: null } });
    return route.continue();
  });
  await page.goto(origin);
  await page.getByRole('heading', { name, exact: true }).waitFor();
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
  console.log('Catalog: 320px navigation and title wrapping, 1200px price alignment verified.');
} finally {
  try { await browser?.close(); } finally { await web.close(); }
}
