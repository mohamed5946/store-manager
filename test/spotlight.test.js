// 1.1.8 item 14: Spotlight is the quick global search — store
// orders, incomplete drafts, customers, products (local + store),
// invoices, suppliers — with Arabic and phone normalization, and
// the "؟" key opens the shortcuts overlay. Local search only.
// No Firebase, no DOM: the modules load in a stub-DOM vm world in
// the real browser load order, with a listener-capturing document
// so real key events can be dispatched.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
// Real browser load order (index.html): today-tasks before auth,
// shortcuts before core.
const MODULES = ['projection', 'today-tasks', 'sync', 'orders', 'products', 'money', 'sales', 'debts', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'shortcuts', 'updates', 'core'];

function makeWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const els = {};
  const modals = [];
  const docListeners = {};
  const makeEl = (tag) => {
    const listeners = {};
    const classes = new Set();
    return {
      id: '', tagName: (tag || 'div').toUpperCase(),
      classList: {
        add(c) { classes.add(c); }, remove(c) { classes.delete(c); },
        toggle(c, f) { if (f === undefined) { classes.has(c) ? classes.delete(c) : classes.add(c); } else if (f) classes.add(c); else classes.delete(c); },
        contains(c) { return classes.has(c); },
      },
      style: {}, textContent: '', innerHTML: '', value: '', checked: false,
      dataset: {}, _attrs: {},
      setAttribute(k, v) { this._attrs[k] = v; },
      getAttribute(k) { return (k in this._attrs) ? this._attrs[k] : null; },
      appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; },
      addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); },
      removeEventListener() {},
      getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
      offsetWidth: 0, clientWidth: 0, clientHeight: 0,
      remove() {}, click() {}, focus() { this._focused = true; }, blur() { this._focused = false; },
      closest() { return null; }, scrollIntoView() {},
      _listeners: listeners, _classes: classes,
    };
  };
  const document = {
    activeElement: null,
    getElementById: (id) => (els[id] || (els[id] = makeEl('div'))),
    querySelector: (sel) => {
      if (typeof sel === 'string' && sel.indexOf('.mo') !== -1) {
        return modals.find((m) => !m.classList.contains('hidden')) || null;
      }
      return null;
    },
    querySelectorAll: (sel) => {
      if (typeof sel === 'string' && sel.indexOf('.mo') !== -1) {
        return modals.filter((m) => !m.classList.contains('hidden'));
      }
      return [];
    },
    addEventListener(type, fn) { (docListeners[type] || (docListeners[type] = [])).push(fn); },
    removeEventListener() {},
    createElement: (tag) => makeEl(tag),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl('body'),
  };
  const ctx = {
    // Timers are stubbed: core.js calls startSplash() at load, which
    // schedules a 2s timer — the boot must not run inside the test.
    console, setTimeout: () => 0, clearTimeout: () => {}, localStorage, document,
    requestAnimationFrame: () => 0,
    window: null, navigator: {}, location: { href: '' },
    SFX: { error() {}, notify() {}, success() {}, login() {}, lowStock() {}, purchase() {} },
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  vm.createContext(ctx);
  for (const m of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  return {
    ctx, els, modals,
    fireDoc(type, ev) { (docListeners[type] || []).forEach((fn) => fn(ev)); },
    search(q) {
      vm.runInContext('App.core.spSearch(' + JSON.stringify(q) + ')', ctx);
      return els.spResults.innerHTML;
    },
  };
}

function seed(w, patch) {
  const core = vm.runInContext('App.core', w.ctx);
  if (patch.storeOrders) vm.runInContext('storeOrders = ' + JSON.stringify(patch.storeOrders), w.ctx);
  if (patch.storeDrafts) vm.runInContext('storeDrafts = ' + JSON.stringify(patch.storeDrafts), w.ctx);
  if (patch.storeProducts) vm.runInContext('storeProducts = ' + JSON.stringify(patch.storeProducts), w.ctx);
  if (patch.customers) core.setCustomers(patch.customers);
  if (patch.products) core.setProducts(patch.products);
  if (patch.sales) core.setSales(patch.sales);
  if (patch.suppliers) core.setSuppliers(patch.suppliers);
}

function countItems(html) { return (html.match(/class="sp-item"/g) || []).length; }

test('App.core exposes spSearch + the normalizers after load', () => {
  const w = makeWorld();
  const core = vm.runInContext('App.core', w.ctx);
  for (const fn of ['spSearch', 'normalizeArabic', 'normalizePhone', 'openSpotlight', 'closeSpotlight']) {
    assert.equal(typeof core[fn], 'function', 'App.core.' + fn + ' must be a function');
  }
});

test('store order found by phone, with its status and total in the subtitle', () => {
  const w = makeWorld();
  // B1 (critic fix round): the seed is the FLAT shape every live
  // writer produces (manual PC order: customerName/customerPhone) —
  // no writer ever writes a nested `customer` on an order.
  seed(w, { storeOrders: [{ id: 'ord-789012', customerName: 'أحمد', customerPhone: '01557887719', status: 'delivered', amountDue: 230 }] });
  const html = w.search('0155');
  assert.ok(html.includes('#789012'), 'order id (last 6) in the result, got: ' + html.slice(0, 300));
  assert.ok(html.includes('طلبات متجر'), 'store-order group label');
  assert.ok(html.includes('delivered'), 'status in the subtitle');
  assert.ok(html.includes('أحمد'), 'the customer name shows, not —');
});

test('store order found by customer name with Arabic normalization (احمد → أحمد)', () => {
  const w = makeWorld();
  seed(w, { storeOrders: [{ id: 'ord-789012', customerName: 'أحمد', customerPhone: '01557887719', status: 'new', amountDue: 100 }] });
  assert.ok(w.search('احمد').includes('#789012'), 'bare alef matches hamza alef');
  assert.ok(w.search('أحمد').includes('#789012'), 'exact form still matches');
});

test('store order from the site (flat shape) found by name and by phone', () => {
  const w = makeWorld();
  seed(w, { storeOrders: [{ id: 'ord-445566', customerName: 'منى', customerPhone: '01012345678', status: 'preparing', amountDue: 420, source: 'site' }] });
  const byName = w.search('منى');
  assert.ok(byName.includes('#445566'), 'site order found by name');
  assert.ok(byName.includes('منى'), 'the name shows in the result');
  assert.ok(w.search('01012345678').includes('#445566'), 'site order found by phone');
});

test('store order found by status, English and Arabic label', () => {
  const w = makeWorld();
  seed(w, { storeOrders: [{ id: 'ord-789012', customerName: 'أحمد', customerPhone: '01557887719', status: 'delivered', amountDue: 230 }] });
  assert.ok(w.search('delivered').includes('#789012'), 'English status matches');
  assert.ok(w.search('تم التوصيل').includes('#789012'), 'the Arabic status label matches');
});

test('a legacy nested-customer order still resolves (storeCust fallback)', () => {
  const w = makeWorld();
  seed(w, { storeOrders: [{ id: 'ord-999999', customer: { name: 'خالد', phone: '01112223333' }, status: 'new', amountDue: 50 }] });
  assert.ok(w.search('خالد').includes('#999999'), 'nested shape still finds by name');
  assert.ok(w.search('01112223333').includes('#999999'), 'nested shape still finds by phone');
});

test('incomplete draft found by name, linking to the incomplete page', () => {
  const w = makeWorld();
  seed(w, { storeDrafts: [{ name: 'منى', phone: '01012345678', cart: [{ productId: 'p1', qty: 2 }] }] });
  const html = w.search('منى');
  assert.ok(html.includes('منى'), 'draft name in the result');
  assert.ok(html.includes('طلبات ناقصة'), 'draft group label');
  assert.ok(html.includes('data-page="incomplete"'), 'drafts link to the incomplete page');
});

test('product found by code, customer by phone with +20 normalization', () => {
  const w = makeWorld();
  seed(w, {
    products: [{ id: 'p1', name: 'لمبة', code: 'LMP-01', stock: 3, price: 50, unit: 'قطعة' }],
    customers: [{ id: 'c1', name: 'سارة', phone: '01557887719' }],
  });
  assert.ok(w.search('lmp-01').includes('لمبة'), 'code search is case-insensitive');
  assert.ok(w.search('+201557887719').includes('سارة'), '+20 folds to the local 01 form');
  assert.ok(w.search('201557887719').includes('سارة'), 'bare 20 country code folds too');
});

test('Arabic-normalization merges are accepted for search: ة/ه and ى/ي', () => {
  const w = makeWorld();
  seed(w, {
    products: [{ id: 'p1', name: 'مدرسة النور', code: 'X1', stock: 1, price: 10 }],
    customers: [{ id: 'c1', name: 'على', phone: '01000000000' }],
  });
  assert.ok(w.search('مدرسه').includes('مدرسة النور'), 'teh marbuta matches heh — a known, accepted false positive');
  assert.ok(w.search('علي').includes('على'), 'alef maksura matches yeh');
});

test('caps: at most 5 store orders per group, at most 8 pages', () => {
  const w = makeWorld();
  const orders = [];
  for (let i = 0; i < 6; i++) {
    orders.push({ id: 'ord-10000' + i, customerName: 'عميل ' + i, customerPhone: '0155000000' + i, status: 'new', amountDue: 10 });
  }
  seed(w, { storeOrders: orders });
  const html = w.search('عميل');
  assert.equal((html.match(/<div class="sp-section">طلبات متجر<\/div>/g) || []).length, 1, 'one store-order section');
  assert.ok((html.match(/#10000/g) || []).length <= 5, 'at most 5 store orders shown');
  assert.equal(countItems(w.search('')), 8, 'empty query shows at most 8 pages');
});

test('zero results shows the empty state, never a blank list', () => {
  const w = makeWorld();
  const html = w.search('zzzqqq');
  assert.ok(html.includes('لا توجد نتائج'), 'Arabic empty state, got: ' + html.slice(0, 200));
  assert.equal(countItems(html), 0);
});

test('؟ key event opens the shortcuts overlay — ? and ؟, with and without Shift', () => {
  const w = makeWorld();
  const sc = vm.runInContext('App.shortcuts', w.ctx);
  for (const key of ['؟', '?']) {
    for (const shift of [false, true]) {
      sc.closeKbOverlay();
      w.fireDoc('keydown', { key, shiftKey: shift, ctrlKey: false, metaKey: false, preventDefault() {} });
      assert.equal(sc.isKbOverlayOpen(), true, 'key ' + key + ' shift=' + shift + ' must open the overlay');
      assert.equal(w.els.kbOverlay.classList.contains('hidden'), false);
    }
  }
});

test('old shortcuts still work: G then D navigates to the dashboard', () => {
  const w = makeWorld();
  w.fireDoc('keydown', { key: 'g', shiftKey: false, ctrlKey: false, metaKey: false, preventDefault() {} });
  w.fireDoc('keydown', { key: 'd', shiftKey: false, ctrlKey: false, metaKey: false, preventDefault() {} });
  assert.equal(w.els['pg-dashboard'].classList.contains('hidden'), false, 'G then D shows the dashboard');
});
