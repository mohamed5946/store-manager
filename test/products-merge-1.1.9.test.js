// 1.1.9 item 5 — products merge: one page, one list.
// Tests 1–14 of group-products-merge-draft.md §10. No Firebase, no
// DOM: modules load in a stub-DOM vm world in the real browser load
// order (net-status.js before products.js, as in index.html).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CORE_SRC = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
const PRODUCTS_SRC = fs.readFileSync(path.join(ROOT, 'js', 'products.js'), 'utf8');
const TOUR = require(path.join(ROOT, 'tour.js'));

const MODULES = ['projection', 'sync', 'orders', 'net-status', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'price-history'];
// World B (Spotlight / G I / Shift+P): the spotlight.test.js module
// set, which boots core.js.
const MODULES_CORE = ['projection', 'today-tasks', 'sync', 'orders', 'products', 'money', 'sales', 'debts', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'shortcuts', 'updates', 'core'];

// Rich stub element: children + parent bookkeeping, so the chooser
// (appendChild/insertBefore/contains) and the quick-edit rewrite
// (replace-in-place) behave like the real DOM.
function makeEl(tag, doc) {
  const listeners = {};
  const classes = new Set();
  const children = [];
  let parent = null;
  const el = {
    id: '', tagName: (tag || 'div').toUpperCase(),
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, f) { if (f === undefined) { classes.has(c) ? classes.delete(c) : classes.add(c); } else if (f) classes.add(c); else classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
    style: {}, textContent: '', innerHTML: '', value: '', checked: false,
    dataset: {}, _attrs: {},
    setAttribute(k, v) { this._attrs[k] = v; },
    getAttribute(k) { return (k in this._attrs) ? this._attrs[k] : null; },
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      children.push(child);
      child._setParent(el);
      return child;
    },
    insertBefore(child, ref) {
      if (child.parentNode) child.parentNode.removeChild(child);
      const i = ref ? children.indexOf(ref) : -1;
      if (i === -1) children.push(child);
      else children.splice(i, 0, child);
      child._setParent(el);
      return child;
    },
    removeChild(child) {
      const i = children.indexOf(child);
      if (i !== -1) children.splice(i, 1);
      child._setParent(null);
      return child;
    },
    remove() { if (parent) parent.removeChild(el); },
    contains(node) {
      if (node === el) return true;
      return children.some((c) => c.contains(node));
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); },
    removeEventListener(type, fn) {
      if (!listeners[type]) return;
      const i = listeners[type].indexOf(fn);
      if (i !== -1) listeners[type].splice(i, 1);
    },
    getBoundingClientRect() { return { top: 100, left: 100, bottom: 140, right: 300, width: 200, height: 40 }; },
    offsetWidth: 200, clientWidth: 200, clientHeight: 40, offsetHeight: 40,
    click() {}, select() {},
    focus() { this._focused = true; if (doc) doc.activeElement = this; },
    blur() {
      this._focused = false;
      if (doc && doc.activeElement === this) doc.activeElement = null;
      (listeners.blur || []).slice().forEach((fn) => fn());
    },
    closest(sel) {
      let cur = el;
      while (cur) {
        if (sel === '[data-field]' && cur.dataset && cur.dataset.field) return cur;
        if (sel === 'tr' && cur.tagName === 'TR') return cur;
        if (sel === 'td[data-field]' && cur.tagName === 'TD' && cur.dataset && cur.dataset.field) return cur;
        if (sel === 'td' && cur.tagName === 'TD') return cur;
        cur = cur.parentNode;
      }
      return null;
    },
    scrollIntoView() {},
    _listeners: listeners, _classes: classes, _children: children,
    _setParent(p) { parent = p; },
    get parentNode() { return parent; },
    get nextSibling() {
      if (!parent) return null;
      const sibs = parent._children;
      const i = sibs.indexOf(el);
      return (i !== -1 && i + 1 < sibs.length) ? sibs[i + 1] : null;
    },
  };
  return el;
}

function makeWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const els = {};
  const docListeners = {};
  const winListeners = {};
  let visiblePage = null;
  let navItems = [];
  const body = makeEl('body', null);
  const document = {
    activeElement: null,
    getElementById: (id) => els[id] || null,
    querySelector: (sel) => {
      if (sel === '.pg:not(.hidden)') return visiblePage;
      return null;
    },
    querySelectorAll: (sel) => {
      if (sel === '.ni') return navItems;
      if (sel === '.ng') return [];
      return [];
    },
    addEventListener(type, fn) { (docListeners[type] || (docListeners[type] = [])).push(fn); },
    removeEventListener(type, fn) {
      if (!docListeners[type]) return;
      const i = docListeners[type].indexOf(fn);
      if (i !== -1) docListeners[type].splice(i, 1);
    },
    createElement: (tag) => makeEl(tag, document),
    documentElement: { setAttribute() {}, getAttribute: (k) => (k === 'dir' ? 'rtl' : null) },
    head: { appendChild() {} },
    body,
  };
  body._doc = document;
  const toasts = [];
  const ctx = {
    console, setTimeout, clearTimeout, localStorage, document,
    requestAnimationFrame: (fn) => { try { fn(); } catch (e) {} },
    window: null, navigator: { onLine: true }, location: { href: '' },
    innerWidth: 1280, innerHeight: 800,
    SFX: { error() {}, notify() {}, success() {}, login() {}, lowStock() {}, purchase() {} },
    toast: (msg, kind) => { toasts.push({ msg, kind }); },
  };
  ctx.window = ctx;
  ctx.window.addEventListener = (type, fn) => { (winListeners[type] || (winListeners[type] = [])).push(fn); };
  ctx.window.removeEventListener = (type, fn) => {
    if (!winListeners[type]) return;
    const i = winListeners[type].indexOf(fn);
    if (i !== -1) winListeners[type].splice(i, 1);
  };
  vm.createContext(ctx);
  for (const m of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  // diagnostics.js also defines a global toast — the spy must win,
  // and it must be installed after the modules load.
  ctx.toast = (msg, kind) => { toasts.push({ msg, kind }); };
  return {
    ctx, els, toasts, docListeners, winListeners,
    fireDoc(type, ev) { (docListeners[type] || []).slice().forEach((fn) => fn(ev)); },
    fireWin(type, ev) { (winListeners[type] || []).slice().forEach((fn) => fn(ev)); },
    setVisiblePage(id) {
      const el = makeEl('div', document);
      el.id = id;
      visiblePage = el;
      return el;
    },
    setNavItems(pages) {
      navItems = pages.map((p) => ({ dataset: { p }, style: {} }));
      return navItems;
    },
    setSyncStatus(st) {
      vm.runInContext('App.sync.getSyncStatus = function(){ return ' + JSON.stringify(st) + '; }', ctx);
    },
    setOnline(on) { ctx.isOnline = () => on; },
  };
}

// World B: boots core.js (Spotlight, G I, Shift+P).
function makeCoreWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const els = {};
  const modals = [];
  const docListeners = {};
  const document = {
    activeElement: null,
    getElementById: (id) => (els[id] || (els[id] = makeEl('div', document))),
    querySelector: (sel) => {
      if (typeof sel === 'string' && sel.indexOf('.mo') !== -1) {
        return modals.find((m) => !m.classList.contains('hidden')) || null;
      }
      if (sel === '.pg:not(.hidden)') {
        const open = Object.values(els).find((e) => e.id && e.id.indexOf('pg-') === 0 && !e.classList.contains('hidden'));
        return open || null;
      }
      return null;
    },
    querySelectorAll: (sel) => {
      if (typeof sel === 'string' && sel.indexOf('.mo') !== -1) return modals.filter((m) => !m.classList.contains('hidden'));
      return [];
    },
    addEventListener(type, fn) { (docListeners[type] || (docListeners[type] = [])).push(fn); },
    removeEventListener() {},
    createElement: (tag) => makeEl(tag, document),
    documentElement: { setAttribute() {}, getAttribute: (k) => (k === 'dir' ? 'rtl' : null) },
    head: { appendChild() {} },
    body: null,
  };
  document.body = makeEl('body', document);
  const ctx = {
    console, setTimeout: () => 0, clearTimeout: () => {}, localStorage, document,
    requestAnimationFrame: () => 0,
    window: null, navigator: {}, location: { href: '' },
    innerWidth: 1280, innerHeight: 800,
    SFX: { error() {}, notify() {}, success() {}, login() {}, lowStock() {}, purchase() {} },
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  vm.createContext(ctx);
  for (const m of MODULES_CORE) {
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

// Seed the merged renderer: th stubs for every column, the search /
// filter / banner elements, and the data arrays. Sync status is
// stubbed per test (fresh by default); online by default.
function seedMerged(ctx, data) {
  const thKeys = ['idx', 'th_product', 'th_code', 'th_unit', 'th_category', 'th_buy_price', 'th_sell_price', 'th_stock', 'th_avail', 'th_featured', 'actions'];
  const ths = {};
  thKeys.forEach((k) => { ths[k] = { style: {} }; });
  const thList = [ths.idx, ths.th_product, ths.th_code, ths.th_unit, ths.th_category, ths.th_buy_price, ths.th_sell_price, ths.th_stock, ths.th_avail, ths.th_featured, ths.actions];
  const table = {
    querySelector: (sel) => {
      const m = String(sel).match(/th_[a-z_]+/);
      return (m && ths[m[0]]) || null;
    },
    querySelectorAll: (sel) => (sel === 'th' ? thList : []),
  };
  const pList = { innerHTML: '', closest: () => table };
  const els = {
    pSearch: { value: (data && data.q) || '' },
    pLowOnly: { checked: !!(data && data.lowOnly) },
    pList,
    prodBanners: { innerHTML: '' },
  };
  ctx.$ = (id) => els[id] || null;
  ctx.curr = (n) => 'C' + (n || 0);
  ctx.escHtml = (s) => String(s == null ? '' : s);
  ctx.icOrDot = () => '';
  ctx.es = (ico, text) => text;
  ctx.initQuickEdits = () => {};
  const d = data || {};
  vm.runInContext('products = ' + JSON.stringify(d.products || []) + ';', ctx);
  vm.runInContext('storeProducts = ' + JSON.stringify(d.storeProducts || []) + ';', ctx);
  vm.runInContext('storeInventoryMap = ' + JSON.stringify(d.storeInventoryMap || {}) + ';', ctx);
  vm.runInContext('storeProductCosts = ' + JSON.stringify(d.storeProductCosts || {}) + ';', ctx);
  vm.runInContext('storeCategories = ' + JSON.stringify(d.storeCategories || []) + ';', ctx);
  vm.runInContext('cfg = { lowStockLimit: 5 };', ctx);
  return { els, ths, thList, pList };
}

function setOwner(ctx) {
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
}
function setMember(ctx, role, pages, actions) {
  vm.runInContext('App.team.setMyPermissions({ role: ' + JSON.stringify(role) + ', email: "m@store.test", permissions: { pages: ' + JSON.stringify(pages) + ', actions: ' + JSON.stringify(actions || []) + ' } })', ctx);
}
function render(ctx) {
  vm.runInContext('App.products.render()', ctx);
}
// vm-realm objects fail assert.deepEqual against outer-realm
// literals (different prototypes) — compare plain JSON copies.
function plain(v) { return JSON.parse(JSON.stringify(v)); }
function countRows(html, id) {
  return (html.match(new RegExp('data-id="' + id + '"', 'g')) || []).length;
}

// ── (1) Same id local + site = one row, source 'both' ──────────────
test('merge: same id local+site is one row (source both)', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const { els, pList } = seedMerged(ctx, {
    products: [{ id: 'p1', name: 'لمبة', code: 'L1', unit: 'قطعة', category: 'كهربا', price: 50, costPrice: 30, stock: 10, lowStockLimit: 5 }],
    storeProducts: [{ id: 'p1', name: 'لمبة', price: 50, stock: 10, avail: 8, minStock: 5, category: 'كهربا' }],
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  const merged = vm.runInContext('App.products.mergeProducts()', ctx);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].source, 'both');
  assert.equal(countRows(pList.innerHTML, 'p1'), 1);
  assert.ok(!pList.innerHTML.includes('مش على الموقع'));
  assert.ok(!pList.innerHTML.includes('مش في المخزون المحلي'));
});

// ── (2) Site-only row ─────────────────────────────────────────────
test('merge: site-only product is its own row with the site badge', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const { pList } = seedMerged(ctx, {
    products: [],
    storeProducts: [{ id: 's1', name: 'مروحة', price: 300, stock: 4, avail: 4, minStock: 5, category: 'كهربا' }],
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 's1'), 1);
  assert.ok(pList.innerHTML.includes('مش في المخزون المحلي'));
});

// ── (3) Local-only row ────────────────────────────────────────────
test('merge: local-only product is its own row with the local badge', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const { pList } = seedMerged(ctx, {
    products: [{ id: 'l1', name: 'سلك', code: 'S1', unit: 'متر', category: 'كهربا', price: 20, costPrice: 12, stock: 40 }],
    storeProducts: [],
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 'l1'), 1);
  assert.ok(pList.innerHTML.includes('مش على الموقع'));
});

// ── (4) Same name, different id = two rows ────────────────────────
test('merge: same name with different ids stays two rows (no name matching)', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const { pList } = seedMerged(ctx, {
    products: [{ id: 'l9', name: 'لمبة', code: 'L9', unit: 'قطعة', category: 'كهربا', price: 50, stock: 10 }],
    storeProducts: [{ id: 's9', name: 'لمبة', price: 55, stock: 6, avail: 6, minStock: 5, category: 'كهربا' }],
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 'l9'), 1);
  assert.equal(countRows(pList.innerHTML, 's9'), 1);
  assert.ok(pList.innerHTML.includes('مش على الموقع'));
  assert.ok(pList.innerHTML.includes('مش في المخزون المحلي'));
});

// ── (5) Renaming the local half does not split a matched row ──────
test('merge: renaming the local product does not split the matched row', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const { pList } = seedMerged(ctx, {
    products: [{ id: 'p1', name: 'لمبة قديمة', code: 'L1', unit: 'قطعة', category: 'كهربا', price: 50, stock: 10 }],
    storeProducts: [{ id: 'p1', name: 'لمبة جديدة', price: 50, stock: 10, avail: 8, minStock: 5, category: 'كهربا' }],
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 'p1'), 1);
  vm.runInContext('products[0].name = "لمبة أحدث"', ctx);
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 'p1'), 1);
  assert.ok(pList.innerHTML.includes('لمبة أحدث'));
  assert.ok(pList.innerHTML.includes('اسم مختلف على الموقع'));
});

// ── (6) Price conflict: both prices + basePrice + discount badge ──
test('merge: price conflict shows both prices, basePrice and the discount badge', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const { pList } = seedMerged(ctx, {
    products: [{ id: 'p1', name: 'لمبة', code: 'L1', unit: 'قطعة', category: 'كهربا', price: 100, stock: 10 }],
    storeProducts: [{ id: 'p1', name: 'لمبة', price: 120, basePrice: 150, discountSetAt: Date.now() - 3 * 864e5, stock: 10, avail: 8, minStock: 5, category: 'كهربا' }],
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  const html = pList.innerHTML;
  assert.ok(html.includes('>100<'), 'local price shown');
  assert.ok(html.includes('C120'), 'site price shown');
  assert.ok(html.includes('C150'), 'basePrice shown');
  assert.ok(html.includes('خصم'), 'discount badge shown');
  assert.ok(html.includes('وفّر'), 'saving shown');
  assert.ok(html.includes('C30'), 'saving amount shown');
  assert.ok(html.includes('3 يوم'), 'discount age shown');
});

// ── (7) Low-stock filter: OR rule over the visible halves ─────────
test('merge: low-stock filter uses the OR rule over visible halves', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const seed = {
    products: [
      { id: 'a', name: 'أ', code: 'A', unit: 'قطعة', category: 'ك', price: 10, stock: 2 }, // local low
      { id: 'b', name: 'ب', code: 'B', unit: 'قطعة', category: 'ك', price: 10, stock: 20 }, // site low
      { id: 'c', name: 'ج', code: 'C', unit: 'قطعة', category: 'ك', price: 10, stock: 20 }, // neither low
    ],
    storeProducts: [
      { id: 'a', name: 'أ', price: 10, stock: 10, avail: 10, minStock: 5, category: 'ك' },
      { id: 'b', name: 'ب', price: 10, stock: 2, avail: 2, minStock: 5, category: 'ك' },
      { id: 'c', name: 'ج', price: 10, stock: 20, avail: 20, minStock: 5, category: 'ك' },
    ],
    // Site avail comes from storeInventoryMap via storeInvAvail
    // (customers.js:46), not from the product doc's avail field.
    storeInventoryMap: {
      a: { stock: 10, reserved: 0 },
      b: { stock: 2, reserved: 0 },
      c: { stock: 20, reserved: 0 },
    },
  };
  const { els, pList } = seedMerged(ctx, seed);
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 'a'), 1);
  assert.equal(countRows(pList.innerHTML, 'b'), 1);
  assert.equal(countRows(pList.innerHTML, 'c'), 1);
  els.pLowOnly.checked = true;
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 'a'), 1, 'low on local half only still shows');
  assert.equal(countRows(pList.innerHTML, 'b'), 1, 'low on site half only still shows');
  assert.equal(countRows(pList.innerHTML, 'c'), 0, 'low on neither half hides');
  // Per-source cap: site avail 4 with minStock 3 is NOT low.
  vm.runInContext('storeInventoryMap.b.stock = 4; storeProducts[1].minStock = 3;', ctx);
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 'b'), 0, 'site avail above its own minStock is not low');
});

// ── (8) Cost chain: inventory → storeProductCosts → product doc ───
test('merge: site cost chain order, 0 = no cost, number vs object', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const { pList } = seedMerged(ctx, {
    products: [],
    storeProducts: [
      { id: 'z1', name: 'صفر', price: 10, stock: 5, avail: 5, minStock: 5, category: 'ك', costPrice: 0 },
      { id: 'z2', name: 'مستند', price: 10, stock: 5, avail: 5, minStock: 5, category: 'ك', costPrice: 45 },
      { id: 'z3', name: 'ماب كائن', price: 10, stock: 5, avail: 5, minStock: 5, category: 'ك' },
      { id: 'z4', name: 'ماب رقم', price: 10, stock: 5, avail: 5, minStock: 5, category: 'ك' },
      { id: 'z5', name: 'مخزون أول', price: 10, stock: 5, avail: 5, minStock: 5, category: 'ك', costPrice: 60 },
      { id: 'z6', name: 'ماب قبل المستند', price: 10, stock: 5, avail: 5, minStock: 5, category: 'ك', costPrice: 60 },
    ],
    storeInventoryMap: { z5: { costPrice: 80 } },
    storeProductCosts: { z1: 0, z3: { costPrice: 55 }, z4: 70, z5: 70, z6: 70 },
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  const html = pList.innerHTML;
  const row = (id) => html.slice(html.indexOf('data-id="' + id + '"'), html.indexOf('data-id="' + id + '"') + 2000);
  assert.ok(row('z1').includes('—'), 'all-zero cost shows —');
  assert.ok(!row('z1').includes('C0'), '0 is never shown as a cost');
  assert.ok(row('z2').includes('C45'), 'product doc costPrice shows when the chain is empty above it');
  assert.ok(row('z3').includes('C55'), '{costPrice} object in storeProductCosts works');
  assert.ok(row('z4').includes('C70'), 'bare number in storeProductCosts works');
  assert.ok(row('z5').includes('C80'), 'inventory.costPrice beats the map and the doc');
  assert.ok(row('z6').includes('C70'), 'map cost beats the product doc cost');
  // Matched row: local costPrice wins over the site chain.
  const w2 = makeWorld();
  const { ctx: ctx2 } = w2;
  setOwner(ctx2);
  const s2 = seedMerged(ctx2, {
    products: [{ id: 'm1', name: 'متطابق', code: 'M1', unit: 'قطعة', category: 'ك', price: 100, costPrice: 60, stock: 10 }],
    storeProducts: [{ id: 'm1', name: 'متطابق', price: 100, stock: 5, avail: 5, minStock: 5, category: 'ك', costPrice: 80 }],
  });
  w2.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx2);
  assert.ok(s2.pList.innerHTML.includes('C60'), 'matched row shows the local cost first');
  assert.ok(!s2.pList.innerHTML.includes('C80'), 'matched row does not show the site cost');
});

// ── (9) Permission matrix: inventory-only member ──────────────────
test('permissions: inventory-only member sees local halves only', () => {
  const w = makeWorld();
  const { ctx } = w;
  setMember(ctx, 'sales-manager', ['dashboard', 'orders', 'inventory', 'sales', 'customers'], ['orders.view', 'products.view', 'products.edit', 'cost.view']);
  const { pList, ths } = seedMerged(ctx, {
    products: [
      { id: 'l1', name: 'محلي', code: 'L1', unit: 'قطعة', category: 'ك', price: 50, costPrice: 30, stock: 10 },
      { id: 'm1', name: 'محلي متطابق', code: 'M1', unit: 'قطعة', category: 'ك', price: 50, costPrice: 30, stock: 10 },
    ],
    storeProducts: [
      { id: 's1', name: 'موقع فقط', price: 300, stock: 4, avail: 4, minStock: 5, category: 'ك' },
      { id: 'm1', name: 'موقع متطابق', price: 60, stock: 5, avail: 5, minStock: 5, category: 'ك' },
    ],
    storeInventoryMap: { m1: { stock: 5, reserved: 0 } },
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  const html = pList.innerHTML;
  assert.equal(countRows(html, 'l1'), 1, 'local-only row visible');
  assert.equal(countRows(html, 'm1'), 1, 'matched row visible');
  assert.equal(countRows(html, 's1'), 0, 'site-only row excluded entirely, no empty row');
  assert.ok(!html.includes('موقع فقط'), 'site name hidden');
  assert.ok(!html.includes('موقع متطابق'), 'site name in parens hidden');
  assert.ok(!html.includes('اسم مختلف على الموقع'));
  assert.ok(!html.includes('editWebProduct'), 'site edit button hidden');
  assert.ok(!html.includes('delWebProduct'), 'site delete button hidden');
  assert.ok(html.includes('data-eh-click="editProd" data-a0="m1"'), 'local edit button kept');
  assert.ok(!html.includes('C60'), 'site price hidden');
  assert.equal(ths.th_avail.style.display, 'none', 'avail column hidden');
  assert.equal(ths.th_featured.style.display, 'none', 'featured column hidden');
  assert.equal(ths.th_code.style.display || '', '', 'code column kept');
});

// ── (9) Permission matrix: website-only member ────────────────────
test('permissions: website-only member sees site halves only', () => {
  const w = makeWorld();
  const { ctx } = w;
  setMember(ctx, 'customer-replies', ['dashboard', 'orders', 'website-products', 'customers'], ['orders.view', 'products.view', 'products.edit']);
  const { pList, ths } = seedMerged(ctx, {
    products: [
      { id: 'l1', name: 'محلي', code: 'L1', unit: 'قطعة', category: 'ك', price: 50, costPrice: 30, stock: 10 },
      { id: 'm1', name: 'محلي متطابق', code: 'M1', unit: 'قطعة', category: 'ك', price: 50, costPrice: 30, stock: 10 },
    ],
    storeProducts: [
      { id: 's1', name: 'موقع فقط', price: 300, stock: 4, avail: 4, minStock: 5, category: 'ك' },
      { id: 'm1', name: 'موقع متطابق', price: 60, stock: 5, avail: 5, minStock: 5, category: 'ك' },
    ],
    storeInventoryMap: { m1: { stock: 5, reserved: 0 } },
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  const html = pList.innerHTML;
  assert.equal(countRows(html, 's1'), 1, 'site-only row visible');
  assert.equal(countRows(html, 'm1'), 1, 'matched row visible');
  assert.equal(countRows(html, 'l1'), 0, 'local-only row excluded entirely');
  assert.ok(!html.includes('محلي متطابق'), 'local name hidden on the matched row');
  assert.ok(html.includes('موقع متطابق'), 'site name is the primary name, no parens');
  assert.ok(!html.includes('اسم مختلف على الموقع'));
  assert.ok(!html.includes('L1'), 'local code hidden');
  assert.ok(!html.includes('>50<'), 'local price hidden');
  assert.ok(html.includes('C60'), 'site price shown');
  assert.ok(!html.includes('editProd'), 'local edit button hidden');
  assert.ok(html.includes('data-eh-click="editWebProduct" data-a0="m1"'), 'site edit button kept');
  assert.equal(ths.th_code.style.display, 'none', 'code column hidden');
  assert.equal(ths.th_stock.style.display, 'none', 'stock column hidden');
  assert.equal(ths.th_buy_price.style.display, 'none', 'cost column hidden');
  assert.equal(ths.th_avail.style.display || '', '', 'avail column kept');
});

// ── (9) Permission matrix: both pages see everything ─────────────
test('permissions: member with both pages sees the full merged row', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const { pList } = seedMerged(ctx, {
    products: [{ id: 'm1', name: 'محلي', code: 'M1', unit: 'قطعة', category: 'ك', price: 50, costPrice: 30, stock: 10 }],
    storeProducts: [{ id: 'm1', name: 'موقع', price: 60, stock: 5, avail: 5, minStock: 5, category: 'ك' }],
    storeInventoryMap: { m1: { stock: 5, reserved: 0 } },
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  const html = pList.innerHTML;
  assert.ok(html.includes('اسم مختلف على الموقع'), 'name difference shown to a both-pages member');
  assert.ok(html.includes('data-eh-click="editProd" data-a0="m1"'));
  assert.ok(html.includes('data-eh-click="delProd" data-a0="m1"'));
  assert.ok(html.includes('data-eh-click="editWebProduct" data-a0="m1"'));
  assert.ok(html.includes('data-eh-click="delWebProduct" data-a0="m1"'));
  assert.ok(html.includes('احذف من المخزون المحلي'), 'local delete button is explicitly labeled');
  assert.ok(html.includes('احذف من الموقع'), 'site delete button is explicitly labeled');
});

// ── (10) Deleting one half of a matched row ───────────────────────
test('merge: deleting one half leaves the row as the other half', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const { pList } = seedMerged(ctx, {
    products: [{ id: 'm1', name: 'محلي', code: 'M1', unit: 'قطعة', category: 'ك', price: 50, costPrice: 30, stock: 10 }],
    storeProducts: [{ id: 'm1', name: 'موقع', price: 60, stock: 5, avail: 5, minStock: 5, category: 'ك' }],
    storeInventoryMap: { m1: { stock: 5, reserved: 0 } },
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 'm1'), 1);
  vm.runInContext('products = [];', ctx);
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 'm1'), 1, 'row survives as a site product');
  assert.ok(pList.innerHTML.includes('مش في المخزون المحلي'));
  vm.runInContext('storeProducts = [{ id: "m1", name: "موقع", price: 60, stock: 5, avail: 5, minStock: 5, category: "ك" }]; products = [{ id: "m1", name: "محلي", code: "M1", unit: "قطعة", category: "ك", price: 50, costPrice: 30, stock: 10 }];', ctx);
  render(ctx);
  vm.runInContext('storeProducts = [];', ctx);
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 'm1'), 1, 'row survives as a local product');
  assert.ok(pList.innerHTML.includes('مش على الموقع'));
});

// ── (11) Offline banners ──────────────────────────────────────────
test('banners: stale, offline, both, and the empty-cache case', () => {
  const cases = [
    { sync: { lastSyncAt: '2026-11-30T10:00:00', stale: true, lastError: null }, online: true, want: ['بيانات قديمة'], notWant: ['مش متصل'] },
    { sync: { lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null }, online: false, want: ['مش متصل'], notWant: ['بيانات قديمة'] },
    { sync: { lastSyncAt: '2026-11-30T10:00:00', stale: true, lastError: 'x' }, online: false, want: ['بيانات قديمة', 'مش متصل'], notWant: [] },
    { sync: { lastSyncAt: null, stale: true, lastError: null }, online: true, want: ['مفيش بيانات موقع محفوظة بعد'], notWant: ['بيانات قديمة', 'مش متصل'] },
  ];
  for (const c of cases) {
    const w = makeWorld();
    const { ctx } = w;
    setOwner(ctx);
    const { els } = seedMerged(ctx, {
      products: [],
      storeProducts: [{ id: 's1', name: 'موقع', price: 10, stock: 5, avail: 5, minStock: 5, category: 'ك' }],
    });
    w.setSyncStatus(c.sync);
    w.setOnline(c.online);
    render(ctx);
    for (const t of c.want) assert.ok(els.prodBanners.innerHTML.includes(t), 'banner shows: ' + t);
    for (const t of c.notWant) assert.ok(!els.prodBanners.innerHTML.includes(t), 'banner hidden: ' + t);
  }
});

// ── (11) Site rows come from the cache while offline ──────────────
test('banners: offline keeps cached site rows and marks them stale', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const { pList, els } = seedMerged(ctx, {
    products: [],
    storeProducts: [{ id: 's1', name: 'موقع', price: 10, stock: 5, avail: 5, minStock: 5, category: 'ك' }],
  });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: true, lastError: null });
  w.setOnline(false);
  render(ctx);
  assert.equal(countRows(pList.innerHTML, 's1'), 1, 'cached site row still renders offline');
  assert.ok(pList.innerHTML.includes('بيانات قديمة'), 'site row carries the stale marker');
  assert.ok(els.prodBanners.innerHTML.includes('مش متصل'));
});

// ── (11) Offline / signed-out guards on the website modal ─────────
test('guards: offline website edit toasts "محتاج اتصال", signed-out toasts sign-in', () => {
  const w = makeWorld();
  const { ctx } = w;
  // Minimal modal world: StoreFB signed in, offline.
  vm.runInContext('window.StoreFB = { state: { connected: true, user: { uid: "u1", email: "o@store.test" } } };', ctx);
  ctx.$ = (id) => ({ value: '', textContent: '', classList: { add() {}, remove() {} }, style: {}, focus() {} });
  w.setOnline(false);
  vm.runInContext('App.products.openWebProduct("s1")', ctx);
  assert.ok(w.toasts.some((t) => t.msg.indexOf('محتاج اتصال') !== -1), 'offline open toasts "محتاج اتصال"');
  // Signed out: no user at all.
  vm.runInContext('window.StoreFB = { state: { connected: false, user: null } };', ctx);
  w.setOnline(true);
  w.toasts.length = 0;
  vm.runInContext('App.products.openWebProduct("s1")', ctx);
  assert.ok(w.toasts.some((t) => t.msg.indexOf('سجّل دخول المتجر الأول') !== -1), 'signed-out open toasts sign-in');
});

// ── (11) net-status: real signal + logged transitions ─────────────
test('net-status: isOnline follows navigator.onLine and transitions are logged', () => {
  const w = makeWorld();
  const { ctx } = w;
  const logged = [];
  ctx.logActivity = (kind, msg) => { logged.push([kind, msg]); };
  // Loads before products.js in index.html.
  const idxNet = HTML.indexOf('js/net-status.js');
  const idxProd = HTML.indexOf('js/products.js');
  assert.ok(idxNet !== -1 && idxProd !== -1 && idxNet < idxProd, 'net-status.js loads before products.js');
  assert.equal(typeof ctx.isOnline, 'function', 'isOnline is public on window');
  assert.equal(ctx.isOnline(), true);
  ctx.navigator.onLine = false;
  assert.equal(ctx.isOnline(), false);
  ctx.navigator.onLine = true;
  assert.equal(ctx.isOnline(), true);
  assert.equal(logged.length, 0, 'nothing logged at load time');
  w.fireWin('offline', {});
  assert.deepEqual(logged[0], ['net-status', 'offline']);
  w.fireWin('online', {});
  assert.deepEqual(logged[1], ['net-status', 'online']);
});

// ── (12) No website-products page references remain ───────────────
test('no-refs: website-products page is gone everywhere', () => {
  assert.ok(!HTML.includes('website-products'), 'index.html has no website-products');
  assert.ok(!HTML.includes('pg-website-products'), 'no website-products page div');
  assert.ok(!HTML.includes('rWebsiteProducts'), 'no rWebsiteProducts in index.html');
  assert.ok(!CORE_SRC.includes("'website-products'"), 'core.js has no website-products page key');
  assert.ok(CORE_SRC.includes('inventory:rProductsMerged'), 'showPage maps inventory to the merged renderer');
  assert.ok(!CORE_SRC.includes('rWebsiteProducts'), 'core.js has no rWebsiteProducts');
  assert.ok(!PRODUCTS_SRC.includes('renderWebsiteProducts'), 'products.js has no renderWebsiteProducts');
  const tourSrc = fs.readFileSync(path.join(ROOT, 'tour.js'), 'utf8');
  assert.ok(!tourSrc.includes('website-products'), 'tour.js has no website-products step');
  assert.equal(TOUR.TOUR_STEPS.length, 25, 'tour has 25 steps');
  assert.ok(!TOUR.TOUR_STEPS.some((s) => s.page === 'website-products'));
  const w = makeWorld();
  const { ctx } = w;
  assert.equal(vm.runInContext('typeof App.products.renderWebsiteProducts', ctx), 'undefined');
  assert.equal(vm.runInContext('typeof App.products.render', ctx), 'function');
  assert.equal(vm.runInContext('typeof App.products.mergeProducts', ctx), 'function');
  // i18n: the merged page title/subtitle.
  const settingsSrc = fs.readFileSync(path.join(ROOT, 'js', 'settings.js'), 'utf8');
  assert.ok(settingsSrc.includes("'المنتجات'"), 'pg_inventory title is المنتجات');
  assert.ok(settingsSrc.includes('المخزون ومنتجات الموقع في قايمة واحدة'), 'pg_inventory subtitle describes the merge');
});

// ── (13) G I registry row points at the merged page ───────────────
test('shortcuts: G I registry row navigates to the merged page', () => {
  const ctx = { console };
  vm.createContext(ctx);
  const code = fs.readFileSync(path.join(ROOT, 'js', 'shortcuts.js'), 'utf8');
  vm.runInContext(code, ctx, { filename: 'js/shortcuts.js' });
  const row = vm.runInContext('SHORTCUTS.find(function (s) { return s.keys.join("+") === "G+I"; })', ctx);
  assert.ok(row, 'G I row exists');
  assert.equal(row.desc, 'المنتجات');
  assert.equal(row.action.nav, 'inventory');
});

// ── (13) Spotlight dedupes one product id; G I opens the page ─────
test('spotlight: one product id is one result; G I opens the merged page', () => {
  const w = makeCoreWorld();
  const { ctx } = w;
  vm.runInContext('products = [{ id: "p1", name: "لمبة", code: "L1", unit: "قطعة", category: "كهربا", price: 50, stock: 3 }];', ctx);
  vm.runInContext('storeProducts = [{ id: "p1", name: "لمبة", price: 120, stock: 10, avail: 8, minStock: 5, category: "كهربا" }];', ctx);
  const html = w.search('لمبة');
  assert.equal((html.match(/لمبة/g) || []).length, 1, 'one id = one Spotlight result');
  w.fireDoc('keydown', { key: 'g', ctrlKey: false, metaKey: false, shiftKey: false, target: ctx.document.body });
  w.fireDoc('keydown', { key: 'i', ctrlKey: false, metaKey: false, shiftKey: false, target: ctx.document.body });
  assert.ok(!w.els['pg-inventory'].classList.contains('hidden'), 'G I shows the merged inventory page');
});

// ── (13) Shift+P opens the chooser ────────────────────────────────
test('shortcuts: Shift+P opens the new-product chooser', () => {
  const w = makeCoreWorld();
  const { ctx } = w;
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  w.fireDoc('keydown', { key: 'P', shiftKey: true, ctrlKey: false, metaKey: false, target: ctx.document.body });
  assert.equal(vm.runInContext('App.products.isNewProductChooserOpen()', ctx), true);
});

// ── (13) Chooser: options, single auto-open, zero-option toast ────
test('chooser: options are filtered by page + products.edit', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  const opts = vm.runInContext('App.products.newProductChooserOptions()', ctx);
  assert.equal(opts.length, 2);
  assert.deepEqual(plain(opts.map((o) => o.key)), ['local', 'site']);
  setMember(ctx, 'sales-manager', ['dashboard', 'orders', 'inventory', 'sales', 'customers'], ['orders.view', 'products.view', 'products.edit']);
  assert.deepEqual(plain(vm.runInContext('App.products.newProductChooserOptions()', ctx).map((o) => o.key)), ['local']);
  setMember(ctx, 'customer-replies', ['dashboard', 'orders', 'website-products', 'customers'], ['orders.view', 'products.view']);
  assert.equal(vm.runInContext('App.products.newProductChooserOptions()', ctx).length, 0, 'no products.edit = no options');
});

test('chooser: one option opens its modal directly; zero options toast', () => {
  const w = makeWorld();
  const { ctx } = w;
  const opened = [];
  ctx.openProdM = () => { opened.push('local'); };
  ctx.openWebProductM = () => { opened.push('site'); };
  setMember(ctx, 'sales-manager', ['dashboard', 'orders', 'inventory', 'sales', 'customers'], ['orders.view', 'products.view', 'products.edit']);
  vm.runInContext('App.products.openNewProductChooser()', ctx);
  assert.deepEqual(opened, ['local'], 'single option opens the local modal directly');
  assert.equal(vm.runInContext('App.products.isNewProductChooserOpen()', ctx), false);
  setMember(ctx, 'customer-replies', ['dashboard', 'orders', 'website-products', 'customers'], ['orders.view', 'products.view']);
  vm.runInContext('App.products.openNewProductChooser()', ctx);
  assert.ok(w.toasts.some((t) => t.msg.indexOf('مفيش صلاحية إنشاء منتج') !== -1), 'zero options toast');
});

// ── (13) Chooser: keyboard, outside click, focus return ───────────
test('chooser: arrows/Home/End/Tab cycle, Esc and outside click close and return focus', () => {
  const w = makeWorld();
  const { ctx } = w;
  setOwner(ctx);
  ctx.$ = () => ctx.document.createElement('div');
  const btn = ctx.document.createElement('button');
  let focusBack = false;
  btn.focus = () => { focusBack = true; };
  ctx.__btn = btn;
  vm.runInContext('App.products.openNewProductChooser(__btn)', ctx);
  assert.equal(vm.runInContext('App.products.isNewProductChooserOpen()', ctx), true);
  const host = ctx.document.body._children.find((e) => e.id === 'newProdChooser');
  assert.ok(host, 'chooser host appended to body');
  const btns = host._children.filter((c) => c.tagName === 'BUTTON');
  assert.equal(btns.length, 2);
  assert.ok(btns[0].textContent.includes('منتج محلي'));
  assert.ok(btns[1].textContent.includes('منتج موقع'));
  const key = (k) => host._listeners.keydown.forEach((fn) => fn({ key: k, preventDefault() {}, stopPropagation() {} }));
  assert.equal(ctx.document.activeElement, btns[0], 'first option focused on open');
  key('ArrowDown');
  assert.equal(ctx.document.activeElement, btns[1]);
  key('ArrowDown');
  assert.equal(ctx.document.activeElement, btns[0], 'ArrowDown wraps to the first option');
  key('End');
  assert.equal(ctx.document.activeElement, btns[1]);
  key('Home');
  assert.equal(ctx.document.activeElement, btns[0]);
  key('Tab');
  assert.equal(ctx.document.activeElement, btns[1], 'Tab moves forward');
  key('Tab');
  assert.equal(ctx.document.activeElement, btns[0], 'Tab wraps from the last option');
  // Esc via the host keydown listener.
  key('Escape');
  assert.equal(vm.runInContext('App.products.isNewProductChooserOpen()', ctx), false);
  assert.ok(focusBack, 'focus returns to the invoking button on close');
  // Reopen, then close with an outside click.
  focusBack = false;
  vm.runInContext('App.products.openNewProductChooser(__btn)', ctx);
  assert.equal(vm.runInContext('App.products.isNewProductChooserOpen()', ctx), true);
  w.fireDoc('click', { target: ctx.document.createElement('div') });
  assert.equal(vm.runInContext('App.products.isNewProductChooserOpen()', ctx), false);
  assert.ok(focusBack, 'focus returns after outside-click close');
});

// ── (12/13) Visible columns: width + permission + cost ────────────
test('columns: visibleColumns is the single source of truth', () => {
  const w = makeWorld();
  const { ctx } = w;
  const cols = (opts) => plain(vm.runInContext('App.products.visibleColumns(' + JSON.stringify(opts) + ')', ctx));
  assert.deepEqual(cols({ permissions: { inventory: true, website: true }, costView: true, width: 1280 }),
    ['idx', 'name', 'code', 'unit', 'category', 'buy', 'sell', 'stock', 'avail', 'featured', 'actions']);
  assert.deepEqual(cols({ permissions: { inventory: true, website: true }, costView: true, width: 800 }),
    ['name', 'sell', 'stock', 'avail', 'actions'], 'narrow hides code/category/unit/idx/featured/buy');
  assert.deepEqual(cols({ permissions: { inventory: true, website: false }, costView: true, width: 1280 }),
    ['idx', 'name', 'code', 'unit', 'category', 'buy', 'sell', 'stock', 'actions'], 'inventory-only hides avail/featured');
  assert.deepEqual(cols({ permissions: { inventory: false, website: true }, costView: true, width: 1280 }),
    ['idx', 'name', 'category', 'sell', 'avail', 'featured', 'actions'], 'website-only hides code/unit/buy/stock');
  assert.deepEqual(cols({ permissions: { inventory: true, website: true }, costView: false, width: 1280 }),
    ['idx', 'name', 'code', 'unit', 'category', 'sell', 'stock', 'avail', 'featured', 'actions'], 'no cost.view hides buy');
  // Empty-state colspan follows the same column set.
  setMember(ctx, 'customer-replies', ['dashboard', 'orders', 'website-products', 'customers'], ['orders.view', 'products.view']);
  const { pList } = seedMerged(ctx, { products: [], storeProducts: [] });
  w.setSyncStatus({ lastSyncAt: '2026-11-30T10:00:00', stale: false, lastError: null });
  render(ctx);
  assert.ok(pList.innerHTML.includes('colspan="7"'), 'website-only empty state spans 7 columns');
  // The resize listener is registered once, however often the page renders
  // (auth.js binds one window resize listener of its own, so the total is 2).
  const resizeBefore = (w.winListeners.resize || []).length;
  render(ctx);
  assert.equal((w.winListeners.resize || []).length, resizeBefore, 'no extra resize listener on re-render');
});

// ── (14) Website-only member stays on inventory ───────────────────
test('permissions: website-only member is not bounced off inventory', () => {
  const w = makeWorld();
  const { ctx } = w;
  const navCalls = [];
  ctx.nav = (p) => { navCalls.push(p); };
  vm.runInContext('window.StoreFB = { state: { user: { uid: "u1", email: "w@store.test" } } };', ctx);
  vm.runInContext('teamMembers = [{ id: "u1", email: "w@store.test", role: "customer-replies", permissions: { pages: ["dashboard", "orders", "website-products", "customers"], actions: ["orders.view", "products.view", "products.edit"] } }];', ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "customer-replies", email: "w@store.test", permissions: { pages: ["dashboard", "orders", "website-products", "customers"], actions: ["orders.view", "products.view", "products.edit"] } })', ctx);
  vm.runInContext('App.team.installPermissionRefresh()', ctx);
  // Sidebar: the inventory entry stays visible for the website-only member.
  const items = w.setNavItems(['dashboard', 'inventory', 'settings']);
  vm.runInContext('App.team.applyPageVisibility()', ctx);
  assert.notEqual(items[1].style.display, 'none', 'inventory nav entry visible (OR rule)');
  assert.equal(items[2].style.display, 'none', 'settings nav entry hidden');
  // focus() refresh with inventory open: no redirect, no toast.
  w.setVisiblePage('pg-inventory');
  w.fireWin('focus', {});
  assert.deepEqual(navCalls, [], 'no redirect on focus');
  assert.ok(!w.toasts.some((t) => t.msg.indexOf('اتغيرت صلاحياتك') !== -1));
  vm.runInContext('App.team.refreshMyPermissions()', ctx);
  assert.deepEqual(navCalls, [], 'no redirect on manual refresh');
  // The nav guard lets nav("inventory") through, blocks the rest.
  vm.runInContext('nav("inventory")', ctx);
  assert.deepEqual(navCalls, ['inventory']);
  vm.runInContext('nav("settings")', ctx);
  assert.deepEqual(navCalls, ['inventory'], 'denied nav is blocked');
  assert.ok(w.toasts.some((t) => t.msg.indexOf('دي مش من صلاحياتك') !== -1));
});

// ── Quick-edit rewrite: span replaced in place, td keeps old behaviour
test('quick-edit: span cells replace in place (sibling kept); td cells keep the old in-cell edit', () => {
  const w = makeCoreWorld();
  const { ctx, els } = w;
  const saved = [];
  vm.runInContext('App.core.enableQuickEdit("pList", ["name", "price", "stock"], function (id, field, val) { __saved.push({ id, field, val }); })', ctx);
  ctx.__saved = saved;
  const tbody = els.pList;
  const tr = ctx.document.createElement('tr');
  tr.dataset.id = 'p1';
  const td = ctx.document.createElement('td');
  const span = ctx.document.createElement('span');
  span.dataset.field = 'price';
  span.textContent = '100';
  const siteSpan = ctx.document.createElement('span');
  siteSpan.textContent = '120';
  td.appendChild(span);
  td.appendChild(siteSpan);
  tr.appendChild(td);
  tbody.appendChild(tr);
  const fire = (el, type, ev) => (el._listeners[type] || []).slice().forEach((fn) => fn(ev || {}));
  // One listener only, even after a second enableQuickEdit call.
  vm.runInContext('App.core.enableQuickEdit("pList", ["name", "price", "stock"], function () {})', ctx);
  assert.equal((tbody._listeners.dblclick || []).length, 1, 'qeBound guard: one listener');
  fire(tbody, 'dblclick', { target: span });
  const inp = td._children.find((c) => c.tagName === 'INPUT');
  assert.ok(inp, 'input created');
  assert.ok(!td._children.includes(span), 'span removed while editing');
  assert.ok(td._children.includes(siteSpan), 'sibling half untouched');
  inp.value = '110';
  fire(inp, 'blur', {});
  assert.deepEqual(plain(saved), [{ id: 'p1', field: 'price', val: '110' }]);
  assert.ok(td._children.includes(span), 'span restored on commit');
  assert.equal(span.textContent, '110');
  // Esc cancels without saving.
  fire(tbody, 'dblclick', { target: span });
  const inp2 = td._children.find((c) => c.tagName === 'INPUT');
  inp2.value = '999';
  fire(inp2, 'keydown', { key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(plain(saved), [{ id: 'p1', field: 'price', val: '110' }], 'Esc does not save');
  assert.equal(span.textContent, '110');
  // TD carrying data-field itself: input goes inside the cell.
  const td2 = ctx.document.createElement('td');
  td2.dataset.field = 'name';
  td2.textContent = 'أحمد';
  const tr2 = ctx.document.createElement('tr');
  tr2.dataset.id = 'c1';
  tr2.appendChild(td2);
  tbody.appendChild(tr2);
  fire(tbody, 'dblclick', { target: td2 });
  assert.ok(td2._children.some((c) => c.tagName === 'INPUT'), 'input goes inside a data-field td');
});
