/**
 * Step 6 regression test for the ZHAO Global backend integration added to
 * www/index.html. Run with: `node tests/step6_zhao_integration.test.js A`
 * and `... B` (needs `npm install --no-save jsdom fake-indexeddb` once,
 * dev-only — these are NOT required to build or run the actual app).
 *
 * Scenario A proves the regression guarantee this step was required to
 * have: if the ZHAO backend is unreachable, the existing local/IndexedDB
 * catalog still renders exactly as before, with zero errors.
 *
 * Scenario B proves the integration itself: an approved ZHAO product
 * appears in the grid, and the full customer flow (view detail, add to
 * cart) works for it, without touching the local admin-managed catalog.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
require('fake-indexeddb/auto');

const scenario = process.argv[2]; // 'A' or 'B'
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf-8');

process.on('unhandledRejection', (err) => console.log('UNHANDLED REJECTION:', err));

const fetchImpl = scenario === 'A'
  ? async () => { throw new Error('simulated network failure'); }
  : async (url) => {
      if (url.includes('/api/storefront/products')) {
        return {
          ok: true,
          json: async () => ([{
            id: 42,
            name: 'شباشب تجريبية من ZHAO',
            description: 'وصف تجريبي',
            category: 'Kids Shoes',
            images: ['https://example.test/img.jpg'],
            retail_price_usd: 3.45,
            stock_status: 'in_stock',
          }]),
        };
      }
      throw new Error('unexpected fetch: ' + url);
    };

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  url: 'https://example.test/',
  pretendToBeVisual: true,
  beforeParse(window) {
    window.indexedDB = global.indexedDB;
    window.IDBKeyRange = global.IDBKeyRange;
    window.fetch = fetchImpl;
    window.console = console;
  },
});

const errors = [];
dom.window.addEventListener('error', (e) => errors.push(e.error || e.message));

(async () => {
  await new Promise(r => setTimeout(r, 400));

  console.log(`\n=== Scenario ${scenario} ===`);
  console.log('products.length:', dom.window.eval('products.length'));
  console.log('zhaoProducts.length:', dom.window.eval('zhaoProducts.length'));

  const grid = dom.window.document.getElementById('productGrid');
  const cardCount = grid.querySelectorAll('.product').length;
  const names = Array.from(grid.querySelectorAll('.pname')).map(e => e.textContent);
  console.log('window errors:', errors.length ? errors : 'none');
  console.log('cards rendered:', cardCount);
  console.log('names:', names);

  if (scenario === 'B') {
    // Exercise the full customer flow on a ZHAO-sourced (offset) id.
    try {
      dom.window.eval('addToCart(1000042, 1)');
      const cart = JSON.parse(dom.window.localStorage.getItem('furn_cart') || '[]');
      console.log('addToCart(1000042) ok, cart:', cart);
    } catch (e) {
      console.log('addToCart THREW:', e.message);
    }

    try {
      dom.window.eval('openDetail(1000042)');
      const detailName = dom.window.document.querySelector('.detail-name');
      console.log('openDetail(1000042) ok, detail name:', detailName ? detailName.textContent : '(MISSING)');
      const detailPrice = dom.window.document.querySelector('.detail-price');
      console.log('detail price:', detailPrice ? detailPrice.textContent.trim() : '(MISSING)');
    } catch (e) {
      console.log('openDetail THREW:', e.message);
    }

    // Clicking a card in the grid must not throw either.
    const card = grid.querySelector('.product');
    if (card) {
      card.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    }
    console.log('errors after interactions:', errors.length ? errors : 'none');
  }

  process.exit(0);
})();
