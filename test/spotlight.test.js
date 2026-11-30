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

const { fireKey } = require('./key-helpers');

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
      appendChild() {}, querySelector(sel) {
        // A usable stub for code that reads .options/.selectedIndex
        // and walks up with .closest(): openSaleM's addSI needs it
        // (updStockBadge reads sel.options and the row's badge).
        // The stub's own closest returns itself, so the walk ends
        // on a stub element instead of throwing on null.
        const stub = makeEl('select');
        stub.options = [];
        stub.selectedIndex = 0;
        stub.closest = () => stub;
        return stub;
      }, querySelectorAll() { return []; },
      addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); },
      removeEventListener() {},
      getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
      offsetWidth: 0, clientWidth: 0, clientHeight: 0,
      remove() {}, click() {}, focus() { this._focused = true; document.activeElement = this; }, blur() { this._focused = false; if (document.activeElement === this) document.activeElement = null; },
      closest() { return null; }, scrollIntoView() {},
      _listeners: listeners, _classes: classes,
    };
  };
  const document = {
    activeElement: null,
    getElementById: (id) => {
      const el = els[id] || (els[id] = makeEl('div'));
      el.id = id;
      return el;
    },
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
  // 1.1.9 item 6: the assistant panel (js/ai/assistantPanel.js) is not loaded in this world; the real toggleAssistant is covered by the ai-panel tests. This stub only satisfies the §10.4 "every row has a reachable target" check for the Alt+A row.
  ctx.toggleAssistant = function () {};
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

// Stub-world elements start with an empty class set, so "still
// hidden" can only be asserted after seeding the hidden class.
function hide(w, id) { w.ctx.document.getElementById(id).classList.add('hidden'); }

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
      fireKey(w, { key, shiftKey: shift, ctrlKey: false, metaKey: false, preventDefault() {} });
      assert.equal(sc.isKbOverlayOpen(), true, 'key ' + key + ' shift=' + shift + ' must open the overlay');
      assert.equal(w.els.kbOverlay.classList.contains('hidden'), false);
    }
  }
});

test('old shortcuts still work: G then D navigates to the dashboard', () => {
  const w = makeWorld();
  fireKey(w, { code: 'KeyG', key: 'g', shiftKey: false, ctrlKey: false, metaKey: false, preventDefault() {} });
  fireKey(w, { code: 'KeyD', key: 'd', shiftKey: false, ctrlKey: false, metaKey: false, preventDefault() {} });
  assert.equal(w.els['pg-dashboard'].classList.contains('hidden'), false, 'G then D shows the dashboard');
});

// ---- 1.1.9 item 1 (§10.4): every registry row has a defined
// action and a working handler, with a special case per row type.
test('every SHORTCUTS row has an action, a scope, and a reachable target (§10.4)', () => {
  const w = makeWorld();
  const sc = vm.runInContext('App.shortcuts', w.ctx);
  const teamPages = vm.runInContext('TEAM_PAGES', w.ctx);
  const h1Keys = [];
  for (const s of sc.SHORTCUTS) {
    assert.ok(s.scope === 'h1' || s.scope === 'h2', 'scope on ' + JSON.stringify(s));
    assert.ok('action' in s, 'action on ' + JSON.stringify(s));
    if (s.scope === 'h1') h1Keys.push(s.keys.join('+'));
    if (s.action === 'arm') continue;
    if (s.action === null) {
      assert.ok(s.keys.join('+') === 'Esc' || s.keys.join('+') === 'Enter', 'only Esc/Enter have a null action');
      continue;
    }
    if (s.action.call) {
      assert.equal(
        vm.runInContext('typeof ' + s.action.call + " === 'function'", w.ctx),
        true,
        'call target exists: ' + s.action.call,
      );
    }
    if (s.action.nav) {
      assert.ok(teamPages.indexOf(s.action.nav) !== -1, 'nav target is a real page: ' + s.action.nav);
    }
  }
  assert.equal(h1Keys.sort().join(','), 'Alt+A,Ctrl+K,Ctrl+P,Enter,Esc', 'h1 rows are exactly Alt+A, Ctrl+K, Ctrl+P, Esc, Enter');
});

test('Ctrl+K opens the Spotlight on the Arabic layout, English, and CapsLock (§10.1)', () => {
  const w = makeWorld();
  const core = vm.runInContext('App.core', w.ctx);
  for (const key of ['ن', 'k', 'K']) {
    core.closeSpotlight();
    fireKey(w, { code: 'KeyK', key, ctrlKey: true, metaKey: false, shiftKey: false, preventDefault() {} });
    assert.equal(w.els.spotlight.classList.contains('hidden'), false, 'Ctrl+K with key ' + key + ' must open the Spotlight');
  }
  // Without Ctrl it is not the shortcut.
  core.closeSpotlight();
  fireKey(w, { code: 'KeyK', key: 'k', ctrlKey: false, metaKey: false, shiftKey: false, preventDefault() {} });
  assert.equal(w.els.spotlight.classList.contains('hidden'), true, 'bare K must not open the Spotlight');
});

test('the second handler never dispatches h1 rows: one Ctrl+K opens the Spotlight once (§10.4)', () => {
  const w = makeWorld();
  const core = vm.runInContext('App.core', w.ctx);
  let calls = 0;
  const orig = w.ctx.openSpotlight;
  w.ctx.openSpotlight = (...a) => { calls++; return orig(...a); };
  core.closeSpotlight();
  fireKey(w, { code: 'KeyK', key: 'k', ctrlKey: true, preventDefault() {} });
  assert.equal(calls, 1, 'openSpotlight must run exactly once per Ctrl+K');
});

test('Ctrl+P prints on the sales page and nowhere else (§10.4)', () => {
  const w = makeWorld();
  let printed = 0;
  w.ctx.window.print = () => { printed++; };
  const origQS = w.ctx.document.querySelector;
  w.ctx.document.querySelector = (sel) => {
    if (sel === '.ni.active') return { dataset: { p: 'sales' } };
    return origQS(sel);
  };
  fireKey(w, { code: 'KeyP', key: 'p', ctrlKey: true, preventDefault() {} });
  assert.equal(printed, 1, 'Ctrl+P on the sales page prints');
  w.ctx.document.querySelector = (sel) => {
    if (sel === '.ni.active') return { dataset: { p: 'dashboard' } };
    return origQS(sel);
  };
  fireKey(w, { code: 'KeyP', key: 'p', ctrlKey: true, preventDefault() {} });
  assert.equal(printed, 1, 'Ctrl+P off the sales page does not print');
});

test('N / Shift+C open their modals, Shift+P opens the new-product chooser, on the Arabic layout (§10.1 + item 5)', () => {
  const w = makeWorld();
  fireKey(w, { code: 'KeyN', key: 'ى', shiftKey: false, ctrlKey: false, metaKey: false, preventDefault() {} });
  assert.equal(w.els.mSale.classList.contains('hidden'), false, 'N (Arabic ى) opens a new sale');
  fireKey(w, { code: 'KeyP', key: 'ح', shiftKey: true, ctrlKey: false, metaKey: false, preventDefault() {} });
  assert.equal(vm.runInContext('App.products.isNewProductChooserOpen()', w.ctx), true, 'Shift+P (Arabic ح) opens the new-product chooser (item 5)');
  fireKey(w, { code: 'KeyC', key: 'ؤ', shiftKey: true, ctrlKey: false, metaKey: false, preventDefault() {} });
  assert.equal(w.els.mCust.classList.contains('hidden'), false, 'Shift+C (Arabic ؤ) opens a new customer');
});

test('G then letter navigates to all nine destinations (§10.4)', () => {
  const dests = { D: 'dashboard', S: 'sales', I: 'inventory', C: 'customers', O: 'orders', P: 'profits', E: 'expenses', R: 'returns', U: 'suppliers' };
  for (const [letter, page] of Object.entries(dests)) {
    const w = makeWorld();
    fireKey(w, { code: 'KeyG', key: 'g', shiftKey: false, ctrlKey: false, metaKey: false, preventDefault() {} });
    fireKey(w, { code: 'Key' + letter, key: letter.toLowerCase(), shiftKey: false, ctrlKey: false, metaKey: false, preventDefault() {} });
    assert.equal(w.els['pg-' + page].classList.contains('hidden'), false, 'G then ' + letter + ' must show ' + page);
  }
});

test('G then N opens the sale modal and G stays armed for the next letter (§10.4)', () => {
  const w = makeWorld();
  hide(w, 'pg-dashboard');
  fireKey(w, { code: 'KeyG', key: 'g', preventDefault() {} });
  fireKey(w, { code: 'KeyN', key: 'n', preventDefault() {} });
  assert.equal(w.els.mSale.classList.contains('hidden'), false, 'G then N opens a sale (1.1.8 branch order, preserved)');
  assert.equal(w.els['pg-dashboard'].classList.contains('hidden'), true, 'G then N does not navigate');
  fireKey(w, { code: 'KeyD', key: 'd', preventDefault() {} });
  assert.equal(w.els['pg-dashboard'].classList.contains('hidden'), false, 'the arming survives the single row: G then N then D navigates');
});

test('G then Shift+P opens the new-product chooser, it does not navigate (§10.4 + item 5)', () => {
  const w = makeWorld();
  hide(w, 'pg-profits');
  fireKey(w, { code: 'KeyG', key: 'g', preventDefault() {} });
  fireKey(w, { code: 'KeyP', key: 'P', shiftKey: true, preventDefault() {} });
  assert.equal(vm.runInContext('App.products.isNewProductChooserOpen()', w.ctx), true, 'G then Shift+P opens the new-product chooser (item 5)');
  assert.equal(w.els['pg-profits'].classList.contains('hidden'), true, 'G then Shift+P does not navigate to profits');
});

test('strict rows: Ctrl+Shift+N opens nothing, Shift+G arms nothing (§10.9)', () => {
  const w = makeWorld();
  hide(w, 'mSale');
  hide(w, 'pg-dashboard');
  fireKey(w, { code: 'KeyN', key: 'N', ctrlKey: true, shiftKey: true, preventDefault() {} });
  assert.equal(w.els.mSale.classList.contains('hidden'), true, 'Ctrl+Shift+N must not open a sale');
  fireKey(w, { code: 'KeyG', key: 'G', shiftKey: true, preventDefault() {} });
  fireKey(w, { code: 'KeyD', key: 'd', preventDefault() {} });
  assert.equal(w.els['pg-dashboard'].classList.contains('hidden'), true, 'Shift+G then D must not navigate');
  // …but Ctrl+Shift+P still opens the new-product chooser (1.1.8 don't-care, preserved; item 5 routes it to the chooser, not the local modal directly).
  fireKey(w, { code: 'KeyP', key: 'P', ctrlKey: true, shiftKey: true, preventDefault() {} });
  assert.equal(vm.runInContext('App.products.isNewProductChooserOpen()', w.ctx), true, 'Ctrl+Shift+P still opens the new-product chooser');
});

test('G then Ctrl+K disarms before the overlay guard (B-R9-1)', () => {
  const w = makeWorld();
  const core = vm.runInContext('App.core', w.ctx);
  hide(w, 'pg-dashboard');
  fireKey(w, { code: 'KeyG', key: 'g', preventDefault() {} });
  fireKey(w, { code: 'KeyK', key: 'k', ctrlKey: true, preventDefault() {} });
  assert.equal(w.els.spotlight.classList.contains('hidden'), false, 'Ctrl+K opened the Spotlight');
  // (a) D while the Spotlight is still open: no navigation (D6 guard).
  fireKey(w, { code: 'KeyD', key: 'd', preventDefault() {} });
  assert.equal(w.els['pg-dashboard'].classList.contains('hidden'), true, 'D with the Spotlight open must not navigate');
  // (b) Esc closes the Spotlight (real closeTopLayer), then D within
  // the second — still no navigation, because the arming was already
  // dropped at the Ctrl+K press, before the guard.
  w.fireDoc('keydown', { key: 'Escape', preventDefault() {} });
  assert.equal(w.els.spotlight.classList.contains('hidden'), true, 'Esc closed the Spotlight');
  fireKey(w, { code: 'KeyD', key: 'd', preventDefault() {} });
  assert.equal(w.els['pg-dashboard'].classList.contains('hidden'), true, 'D after Esc must not navigate either');
  assert.equal(core.closeSpotlight, core.closeSpotlight, 'core still loaded');
});

test('an armed G survives a guard-blocked dispatch until the timer (D7 Nit 4)', () => {
  const w = makeWorld();
  const core = vm.runInContext('App.core', w.ctx);
  hide(w, 'pg-dashboard');
  fireKey(w, { code: 'KeyG', key: 'g', preventDefault() {} });
  core.openSpotlight();
  fireKey(w, { code: 'KeyD', key: 'd', preventDefault() {} });
  assert.equal(w.els['pg-dashboard'].classList.contains('hidden'), true, 'D with the Spotlight open must not navigate');
  core.closeSpotlight();
  fireKey(w, { code: 'KeyD', key: 'd', preventDefault() {} });
  assert.equal(w.els['pg-dashboard'].classList.contains('hidden'), false, 'the arming survived the blocked dispatch: D navigates once the Spotlight closes');
});

test('open overlays block letter actions (D6)', () => {
  const w = makeWorld();
  const sc = vm.runInContext('App.shortcuts', w.ctx);
  const core = vm.runInContext('App.core', w.ctx);
  hide(w, 'mSale');
  sc.openKbOverlay();
  fireKey(w, { code: 'KeyN', key: 'n', preventDefault() {} });
  assert.equal(w.els.mSale.classList.contains('hidden'), true, 'N under the shortcuts overlay must not open a sale');
  sc.closeKbOverlay();
  core.openSpotlight();
  fireKey(w, { code: 'KeyN', key: 'n', preventDefault() {} });
  assert.equal(w.els.mSale.classList.contains('hidden'), true, 'N under the Spotlight must not open a sale');
});

test('Latin fallback when e.code is empty, in both handlers (D8, §10.8)', () => {
  const w = makeWorld();
  const core = vm.runInContext('App.core', w.ctx);
  // Handler 1: Ctrl+K by Latin key, with and without CapsLock.
  fireKey(w, { key: 'k', ctrlKey: true, preventDefault() {} }, { fallback: true });
  assert.equal(w.els.spotlight.classList.contains('hidden'), false, 'code-less Ctrl+k opens the Spotlight');
  core.closeSpotlight();
  fireKey(w, { key: 'K', ctrlKey: true, preventDefault() {} }, { fallback: true });
  assert.equal(w.els.spotlight.classList.contains('hidden'), false, 'code-less Ctrl+K (CapsLock) opens the Spotlight');
  core.closeSpotlight();
  // Handler 2: Shift+P by Latin key.
  fireKey(w, { key: 'P', shiftKey: true, preventDefault() {} }, { fallback: true });
  assert.equal(vm.runInContext('App.products.isNewProductChooserOpen()', w.ctx), true, 'code-less Shift+P opens the new-product chooser (item 5)');
  // Handler 2: the G sequence by Latin keys.
  const w2 = makeWorld();
  fireKey(w2, { key: 'g', preventDefault() {} }, { fallback: true });
  fireKey(w2, { key: 'd', preventDefault() {} }, { fallback: true });
  assert.equal(w2.els['pg-dashboard'].classList.contains('hidden'), false, 'code-less g then d navigates');
  // Negative: an Arabic key with no code executes nothing.
  const w3 = makeWorld();
  const core3 = vm.runInContext('App.core', w3.ctx);
  core3.closeSpotlight();
  fireKey(w3, { key: 'ن', ctrlKey: true, preventDefault() {} }, { fallback: true });
  assert.equal(w3.els.spotlight.classList.contains('hidden'), true, 'code-less Arabic ن must not open the Spotlight');
});
