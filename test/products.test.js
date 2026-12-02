// 1.1.6 Step 0: products live in js/products.js — the App.products
// namespace must exist with its named functions after load.
// No Firebase, no DOM: the modules load in a stub-DOM vm world in
// the real browser load order.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const MODULES = ['projection', 'sync', 'orders', 'products', 'store-texts', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'price-history'];

function makeWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const makeEl = () => ({
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, textContent: '', innerHTML: '', value: '', checked: false,
    setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
    offsetWidth: 0, clientWidth: 0, clientHeight: 0,
    remove() {}, click() {}, focus() {}, closest() { return null; },
  });
  const document = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: () => makeEl(),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl(),
  };
  const ctx = {
    console, setTimeout, clearTimeout, localStorage, document,
    window: null, navigator: {}, location: { href: '' },
  };
  ctx.window = ctx;
  ctx.firebase = { firestore: { FieldValue: { delete: () => ({ __delete: true }) } } };
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  vm.createContext(ctx);
  return ctx;
}

function loadModules() {
  const ctx = makeWorld();
  for (const m of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  return ctx;
}

test('products.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'products.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/products.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.products exists with its named functions after load', () => {
  const ctx = loadModules();
  const products = vm.runInContext('App.products', ctx);
  assert.equal(typeof products, 'object', 'App.products must exist');
  for (const fn of ['render', 'openProduct', 'editProduct', 'saveProduct', 'deleteProduct', 'renderStoreLowStock', 'openWebProduct', 'editWebProduct', 'saveWebProduct', 'toggleFeatured', 'deleteWebProduct', 'renderWebsiteCategories', 'openWebCategory', 'editWebCategory', 'saveWebCategory', 'deleteWebCategory', 'renderWebsiteSettings', 'saveWebsiteHomepage', 'renderPromoEndDates', 'setPromoEndDate', 'renderStoreTemplates', 'activateStoreTemplate', 'rollbackStoreTemplate', 'validateStoreTemplate', 'moveTemplateToPreview', 'approveStoreTemplate', 'draftStoreTemplate', 'retireStoreTemplate', 'openTemplatePreview', 'openSelectedTemplatePreview', 'reloadWebsitePreview', 'uploadToCloudinary', 'uploadDeliveryImage', 'updateStockBadge', 'checkStock', 'productImageUrl', 'isValidProductImageUrl']) {
    assert.equal(typeof products[fn], 'function', 'App.products.' + fn + ' must be a function');
  }
});

// 1.1.9 item 5: the merged renderer replaces rProds — same world,
// plus the th stubs for every merged column and escHtml.
function seedRProdsWorld(ctx) {
  const ths = {};
  for (const k of ['th_code', 'th_unit', 'th_category', 'th_buy_price', 'th_stock', 'th_avail', 'th_featured']) ths[k] = { style: {} };
  const table = {
    querySelector: (sel) => {
      const m = String(sel).match(/th_[a-z_]+/);
      return (m && ths[m[0]]) || null;
    },
    querySelectorAll: () => [],
  };
  const pList = { innerHTML: '', closest: () => table };
  const els = { pSearch: { value: '' }, pList };
  ctx.$ = (id) => els[id] || null;
  ctx.curr = (n) => 'C' + (n || 0);
  ctx.escHtml = (s) => String(s == null ? '' : s);
  ctx.icOrDot = () => '';
  ctx.es = (ico, text) => text;
  ctx.requestAnimationFrame = (fn) => { try { fn(); } catch (e) {} };
  ctx.initQuickEdits = () => {};
  vm.runInContext(`products = [
    { id: 'p1', name: 'لمبة', code: 'L1', category: 'كهربا', costPrice: 60, price: 100, stock: 10, unit: 'قطعة' },
    { id: 'p2', name: 'سلك', code: 'L2', category: 'كهربا', costPrice: 30, price: 50, stock: 2, unit: 'متر' },
  ]; cfg = { lowStockLimit: 5 };`, ctx);
  return { els, thBuy: ths.th_buy_price, ths, pList };
}

test('rProductsMerged: cost column shows for a member with cost.view', () => {
  const ctx = loadModules();
  const w = seedRProdsWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('App.products.render()', ctx);
  assert.ok(w.pList.innerHTML.includes('C60'), 'cost 60 renders, got: ' + w.pList.innerHTML);
  assert.ok(w.pList.innerHTML.includes('C30'), 'cost 30 renders');
  assert.ok(w.pList.innerHTML.includes('>100<'), 'price still renders');
  assert.notEqual(w.thBuy.style.display, 'none', 'the buy-price header stays visible');
});

test('rProductsMerged: no cost.view → no cost column, no cost value, header hidden', () => {
  const ctx = loadModules();
  const w = seedRProdsWorld(ctx);
  // Both products pages but no cost.view: the rows stay (this is a
  // cost-gating test, not a page-permission test — a member with
  // neither page key sees an empty list by design).
  vm.runInContext(`App.team.setMyPermissions({ role: 'sales-manager', email: 'sm@store.test',
    permissions: { pages: ['dashboard', 'orders', 'inventory', 'website-products', 'sales', 'customers'], actions: ['orders.view', 'products.edit', 'inventory.editPrice'] } })`, ctx);
  vm.runInContext('App.products.render()', ctx);
  assert.ok(!w.pList.innerHTML.includes('C60'), 'cost 60 must not leak, got: ' + w.pList.innerHTML);
  assert.ok(!w.pList.innerHTML.includes('C30'), 'cost 30 must not leak');
  assert.ok(w.pList.innerHTML.includes('>100<'), 'price still renders without the cost column');
  assert.equal(w.thBuy.style.display, 'none', 'the buy-price header is hidden');
});

test('rProductsMerged: empty-state colspan follows the visible columns (11 with cost, 10 without)', () => {
  const ctx = loadModules();
  const w = seedRProdsWorld(ctx);
  vm.runInContext('products = [];', ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('App.products.render()', ctx);
  assert.ok(w.pList.innerHTML.includes('colspan="11"'), 'with cost: 11 columns, got: ' + w.pList.innerHTML);
  // Same member shape as the cost-gating test above: both pages,
  // no cost.view — 11 minus the buy column.
  vm.runInContext(`App.team.setMyPermissions({ role: 'sales-manager', email: 'sm@store.test',
    permissions: { pages: ['dashboard', 'orders', 'inventory', 'website-products', 'sales', 'customers'], actions: ['orders.view', 'products.edit', 'inventory.editPrice'] } })`, ctx);
  vm.runInContext('App.products.render()', ctx);
  assert.ok(w.pList.innerHTML.includes('colspan="10"'), 'without cost: 10 columns, got: ' + w.pList.innerHTML);
});

// ---- Website-product edit modal cost gating ----
// Without cost.view the modal shows no cost field (the row is
// hidden, the input is blank) and saving an edit keeps the recorded
// cost — it must never be wiped to 0 by the blanked field. The
// below-cost confirmation must not run either: its message prints
// the cost figure. With cost.view the field shows and saves as
// before, including the below-cost warning.
function seedWpModalWorld(ctx) {
  // Real inputs stringify assigned values; the stub must too, or a
  // number assigned by editWebProduct (e.g. stock 10) breaks the
  // `.trim()` calls in saveWebProduct.
  function strEl(v) {
    let _v = (v == null ? '' : String(v));
    return {
      get value() { return _v; },
      set value(x) { _v = (x == null ? '' : String(x)); },
      innerHTML: '', style: {}, checked: false,
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    };
  }
  const wpCostRow = { style: {} };
  const wpCost = strEl('');
  wpCost.closest = () => wpCostRow;
  const els = {
    wpId: strEl(''), wpName: strEl(''), wpPrice: strEl(''),
    wpBasePrice: strEl(''), wpCost,
    wpStock: strEl(''), wpMinStock: strEl('5'), wpDesc: strEl(''),
    wpImg: strEl(''), wpImgPreview: { innerHTML: '' },
    wpFeatured: { checked: false }, wpCat: strEl(''),
    mWebProductT: { textContent: '' },
    mWebProduct: { classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } },
  };
  ctx.$ = (id) => els[id] || null;
  ctx.curr = (n) => 'C' + (n || 0);
  ctx.escHtml = (s) => String(s == null ? '' : s);
  ctx.icOrDot = () => '';
  let lastWrite = null;
  const confirmCalls = [];
  ctx.window.StoreFB = {
    state: { connected: true, user: { uid: 'uid-owner', email: 'o@store.test' } },
    newUuid: () => 'wp-new',
    auditedWrite: async (args) => { lastWrite = args; },
  };
  ctx.toast = () => {};
  ctx.closeM = () => {};
  ctx.confirmAction = async (msg) => { confirmCalls.push(msg); return true; };
  vm.runInContext(`storeProducts = [
    { id: 'wp1', name: 'لمبة', price: 100, basePrice: null, costPrice: 60, description: '', categoryId: 'c1', imageUrl: '', images: [], featured: false, minStock: 5 },
  ];
  storeInventoryMap = { wp1: { stock: 10, reserved: 0, costPrice: 60 } };
  storeCategories = [];`, ctx);
  return { els, wpCost, wpCostRow, getLastWrite: () => lastWrite, confirmCalls };
}
function setNoCostMember4c(ctx) {
  vm.runInContext(`App.team.setMyPermissions({ role: 'customer-replies', email: 'cr@store.test',
    permissions: { pages: ['orders', 'customers', 'incomplete', 'feedback', 'website-products'], actions: ['orders.view', 'orders.notes', 'products.edit'] } })`, ctx);
}

test('editWebProduct: no cost.view → cost field hidden and blank', () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  setNoCostMember4c(ctx);
  vm.runInContext(`App.products.editWebProduct('wp1')`, ctx);
  assert.equal(w.wpCostRow.style.display, 'none', 'the cost row is hidden');
  assert.equal(w.wpCost.value, '', 'the cost input is blank, not filled with 60');
});

test('editWebProduct: cost.view → cost field shown with the recorded cost', () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`App.products.editWebProduct('wp1')`, ctx);
  assert.notEqual(w.wpCostRow.style.display, 'none', 'the cost row stays visible');
  assert.equal(String(w.wpCost.value), '60', 'the recorded cost 60 fills the field');
});

test('openWebProductM: no cost.view → cost field hidden for a new product', () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  setNoCostMember4c(ctx);
  vm.runInContext('App.products.openWebProduct()', ctx);
  assert.equal(w.wpCostRow.style.display, 'none', 'the cost row is hidden');
  assert.equal(w.wpCost.value, '', 'the cost input is blank');
});

test('saveWebProduct: no cost.view → edit keeps the recorded cost, no below-cost prompt', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  setNoCostMember4c(ctx);
  vm.runInContext(`App.products.editWebProduct('wp1')`, ctx);
  // The member edits the name/price only; the cost field is blank.
  vm.runInContext(`$('wpName').value = 'لمبة'; $('wpPrice').value = '100';`, ctx);
  await vm.runInContext('App.products.saveWebProduct()', ctx);
  const write = w.getLastWrite();
  assert.ok(write, 'the save went through');
  assert.equal(write.writes['products/wp1'].costPrice, 60, 'the recorded cost 60 is preserved, not wiped to 0');
  assert.equal(w.confirmCalls.length, 0, 'no confirmation ran');
});

test('saveWebProduct: no cost.view → a below-cost price saves silently, cost figure never shown', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  setNoCostMember4c(ctx);
  vm.runInContext(`App.products.editWebProduct('wp1')`, ctx);
  // Price 50 is below the recorded cost 60 — the member cannot see
  // the cost, so no warning may print it.
  vm.runInContext(`$('wpName').value = 'لمبة'; $('wpPrice').value = '50';`, ctx);
  await vm.runInContext('App.products.saveWebProduct()', ctx);
  const write = w.getLastWrite();
  assert.ok(write, 'the save went through');
  assert.equal(write.writes['products/wp1'].costPrice, 60, 'the recorded cost is preserved');
  assert.equal(w.confirmCalls.length, 0, 'no below-cost prompt ran (its message prints the cost)');
});

test('saveWebProduct: cost.view → below-cost price prompts with the cost, field value saves', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`App.products.editWebProduct('wp1')`, ctx);
  vm.runInContext(`$('wpName').value = 'لمبة'; $('wpPrice').value = '50'; $('wpCost').value = '60';`, ctx);
  await vm.runInContext('App.products.saveWebProduct()', ctx);
  assert.equal(w.confirmCalls.length, 1, 'the below-cost warning ran once');
  assert.ok(w.confirmCalls[0].includes('C60'), 'the warning shows the cost to a cost.view member: ' + w.confirmCalls[0]);
  const write = w.getLastWrite();
  assert.equal(write.writes['products/wp1'].costPrice, 60, 'the field cost saves');
});

test('saveWebProduct: no cost.view → a new product saves with cost 0', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  setNoCostMember4c(ctx);
  vm.runInContext('App.products.openWebProduct()', ctx);
  vm.runInContext(`$('wpName').value = 'لمبة جديدة'; $('wpPrice').value = '100';`, ctx);
  await vm.runInContext('App.products.saveWebProduct()', ctx);
  const write = w.getLastWrite();
  assert.ok(write, 'the save went through');
  assert.equal(write.writes['products/wp-new'].costPrice, 0, 'a member who cannot see cost cannot set one');
});

// ---- 1.1.6 fix round, M9: the product create/edit flow stamps
// productCosts in the same batched write that updates
// inventory.costPrice. The sync merge lets inventory win on
// disagreement and logs a cost-mismatch, so productCosts alone
// would be clobbered on the next sync — both must move together.
test('saveWebProduct: owner cost edit stamps productCosts + inventory.costPrice in the same write', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`App.products.editWebProduct('wp1')`, ctx);
  vm.runInContext(`$('wpName').value = 'لمبة'; $('wpPrice').value = '100'; $('wpCost').value = '80';`, ctx);
  await vm.runInContext('App.products.saveWebProduct()', ctx);
  const write = w.getLastWrite();
  assert.ok(write, 'the save went through');
  assert.equal(write.writes['products/wp1'].costPrice, 80, 'the product doc carries the new cost');
  assert.equal(write.writes['productCosts/wp1'].costPrice, 80, 'productCosts is stamped in the same write');
  assert.equal(write.writes['inventory/wp1'].costPrice, 80, 'inventory.costPrice moves with it, or the next sync logs a mismatch and reverts the cost');
  assert.equal(write.writes['inventory/wp1'].stock, 10, 'the stock write is untouched');
  assert.equal(write.sensitive['productCosts/wp1'].costPrice, 80, 'the audit records the cost value');
});

test('saveWebProduct: sales-manager without cost.edit saves the product but writes no productCosts', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  // cost.view (sees the field) but no cost.edit — and the rules
  // allow productCosts writes only to owner/admin, so including the
  // write would deny the WHOLE batch and break their save.
  vm.runInContext(`App.team.setMyPermissions({ role: 'sales-manager', email: 'sm@store.test',
    permissions: { pages: ['dashboard', 'orders', 'inventory', 'sales', 'customers', 'website-products'], actions: ['orders.view', 'orders.changeStatus', 'orders.notes', 'products.edit', 'inventory.editPrice', 'cost.view'] } })`, ctx);
  vm.runInContext(`App.products.editWebProduct('wp1')`, ctx);
  vm.runInContext(`$('wpName').value = 'لمبة'; $('wpPrice').value = '100'; $('wpCost').value = '80';`, ctx);
  await vm.runInContext('App.products.saveWebProduct()', ctx);
  const write = w.getLastWrite();
  assert.ok(write, 'the save went through');
  assert.equal(write.writes['products/wp1'].costPrice, 80, 'the product cost still saves (unchanged behaviour)');
  assert.equal(write.writes['productCosts/wp1'], undefined, 'no productCosts write — the rules would deny it for this role');
  assert.equal(write.writes['inventory/wp1'].costPrice, undefined, 'no inventory cost write either');
});

test('saveWebProduct: owner new product without stock still stamps productCosts, no inventory doc', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`App.products.openWebProduct()`, ctx);
  vm.runInContext(`$('wpName').value = 'لمبة جديدة'; $('wpPrice').value = '100'; $('wpCost').value = '40';`, ctx);
  await vm.runInContext('App.products.saveWebProduct()', ctx);
  const write = w.getLastWrite();
  assert.ok(write, 'the save went through');
  assert.equal(write.writes['productCosts/wp-new'].costPrice, 40, 'productCosts is stamped even with no stock given');
  assert.equal(write.writes['inventory/wp-new'], undefined, 'no inventory doc is created — the create rule requires stock + reserved ints');
});

// ---- 1.1.8 item 17: saveWebProduct passes oldValues, and
// costPrice never enters sensitive['products/'+id] ----
test('saveWebProduct: oldValues carries the old price/base/cost and sensitive products has no costPrice', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`App.products.editWebProduct('wp1')`, ctx);
  vm.runInContext(`$('wpName').value = 'لمبة'; $('wpPrice').value = '120'; $('wpCost').value = '80';`, ctx);
  await vm.runInContext('App.products.saveWebProduct()', ctx);
  const write = w.getLastWrite();
  assert.ok(write, 'the save went through');
  assert.ok(write.oldValues, 'oldValues is passed at all');
  assert.equal(write.oldValues['products/wp1'].price, 100, 'the old price is the pre-edit one');
  assert.equal(write.oldValues['products/wp1'].basePrice, null, 'the old base price is the pre-edit one');
  assert.equal(Object.keys(write.oldValues['products/wp1']).length, 2, 'oldValues for the product carries exactly price + basePrice');
  assert.equal(write.oldValues['inventory/wp1'].costPrice, 60, 'the old cost comes from the inventory record');
  assert.equal(write.oldValues['productCosts/wp1'].costPrice, 60);
  assert.equal(write.sensitive['products/wp1'].costPrice, undefined, 'costPrice must never be recorded against the products doc');
  assert.equal(write.sensitive['productCosts/wp1'].costPrice, 80, 'the new cost is still recorded where it is actually written');
  assert.equal(write.sensitive['inventory/wp1'].costPrice, 80);
});

test('saveWebProduct: a price change also records a price-history row', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  const appended = [];
  ctx.window.api = { appendPriceHistory: async (e) => { appended.push(e); return { ok: true, total: appended.length }; } };
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`App.products.editWebProduct('wp1')`, ctx);
  vm.runInContext(`$('wpName').value = 'لمبة'; $('wpPrice').value = '120'; $('wpCost').value = '80';`, ctx);
  await vm.runInContext('App.products.saveWebProduct()', ctx);
  assert.ok(w.getLastWrite(), 'the save went through');
  assert.equal(appended.length, 2, 'price + cost rows, basePrice null→null records nothing, got: ' + JSON.stringify(appended));
  const priceRow = appended.find((r) => r.field === 'price');
  assert.equal(priceRow.from, 100);
  assert.equal(priceRow.to, 120);
  assert.equal(priceRow.source, 'website-product');
  const costRow = appended.find((r) => r.field === 'costPrice');
  assert.equal(costRow.from, 60);
  assert.equal(costRow.to, 80);
});

// ---- 1.1.8 item 18: the order button shows on low rows only ----
test('rProductsMerged: the order-from-supplier button shows only on low-stock rows', () => {
  const ctx = loadModules();
  const w = seedRProdsWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('App.products.render()', ctx);
  assert.ok(w.pList.innerHTML.includes(`data-eh-click="orderFromSupplier" data-a0="p2" data-a1="local"`), 'the low row (stock 2 ≤ 5) has the button, got: ' + w.pList.innerHTML);
  assert.ok(!w.pList.innerHTML.includes(`data-eh-click="orderFromSupplier" data-a0="p1"`), 'the healthy row (stock 10) has no button');
});

test('rStoreLowStock: every low store row has an order-from-supplier button', () => {
  const ctx = loadModules();
  const body = { innerHTML: '' };
  const countEl = { textContent: '' };
  ctx.$ = (id) => (id === 'storeLowStockBody' ? body : id === 'storeLowStockCount' ? countEl : null);
  ctx.escHtml = (s) => String(s == null ? '' : s);
  ctx.window.StoreFB = { state: { connected: true } };
  ctx.window.StoreFBFactory = { lowStockProducts: () => [{ id: 'wp1', name: 'لمبة', stock: 2, reserved: 0, available: 2, minStock: 10 }] };
  vm.runInContext(`storeProducts = [{ id: 'wp1', name: 'لمبة', minStock: 10 }]; storeInventoryMap = { wp1: { stock: 2, reserved: 0 } };`, ctx);
  vm.runInContext('App.products.renderStoreLowStock()', ctx);
  assert.ok(body.innerHTML.includes(`data-eh-click="orderFromSupplier" data-a0="wp1" data-a1="store"`), 'the store low row has the button, got: ' + body.innerHTML);
  assert.ok(body.innerHTML.includes('اطلب من المورد'), 'the button is labelled in Arabic');
});

// ---- 1.1.8 item 9d: the product image field never shows
// "[object Object]" — one extractor + a save guard (D9). The real
// images[0] shape in Firestore is UNVERIFIED (Q9), so every
// plausible object key is covered defensively.
test('productImageUrl: string imageUrl, images[0] string, and every object key', () => {
  const ctx = loadModules();
  const p = vm.runInContext('App.products', ctx);
  assert.equal(p.productImageUrl({ imageUrl: 'https://x/y.jpg' }), 'https://x/y.jpg');
  assert.equal(p.productImageUrl({ images: ['https://x/a.jpg'] }), 'https://x/a.jpg');
  assert.equal(p.productImageUrl({ images: [{ url: 'https://x/u.jpg' }] }), 'https://x/u.jpg');
  assert.equal(p.productImageUrl({ images: [{ src: 'https://x/s.jpg' }] }), 'https://x/s.jpg');
  assert.equal(p.productImageUrl({ images: [{ downloadURL: 'https://x/d.jpg' }] }), 'https://x/d.jpg');
  assert.equal(p.productImageUrl({ images: [{ imageUrl: 'https://x/i.jpg' }] }), 'https://x/i.jpg');
  assert.equal(p.productImageUrl({ imageUrl: { url: 'https://x/o.jpg' } }), 'https://x/o.jpg');
  assert.equal(p.productImageUrl({ images: [{}] }), '');
  assert.equal(p.productImageUrl({ images: [42] }), '');
  assert.equal(p.productImageUrl({}), '');
  assert.equal(p.productImageUrl(null), '');
  assert.equal(p.isValidProductImageUrl(''), true, 'empty is allowed (no image)');
  assert.equal(p.isValidProductImageUrl('https://x/y.jpg'), true);
  assert.equal(p.isValidProductImageUrl('data:image/png;base64,AAA'), true);
  assert.equal(p.isValidProductImageUrl('[object Object]'), false);
  assert.equal(p.isValidProductImageUrl('ftp://x/y.jpg'), false);
  assert.equal(p.isValidProductImageUrl('not a url'), false);
});

test('editWebProduct: an images[0] object fills the image field with its URL, never "[object Object]"', () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`storeProducts = [
    { id: 'wp2', name: 'سلك', price: 50, basePrice: null, costPrice: 30, description: '', categoryId: 'c1', imageUrl: '', images: [{ downloadURL: 'https://cdn/x/s.jpg' }], featured: false, minStock: 5 },
  ]; storeInventoryMap = { wp2: { stock: 3, reserved: 0, costPrice: 30 } };`, ctx);
  vm.runInContext(`App.products.editWebProduct('wp2')`, ctx);
  assert.equal(w.els.wpImg.value, 'https://cdn/x/s.jpg');
  assert.ok(w.els.wpImgPreview.innerHTML.includes('https://cdn/x/s.jpg'), 'the preview shows the extracted URL');
});

test('saveWebProduct: a corrupt image value refuses the save and writes nothing', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`App.products.editWebProduct('wp1')`, ctx);
  vm.runInContext(`$('wpName').value = 'لمبة'; $('wpPrice').value = '100'; $('wpImg').value = '[object Object]';`, ctx);
  await vm.runInContext('App.products.saveWebProduct()', ctx);
  assert.equal(w.getLastWrite(), null, 'no auditedWrite for a corrupt image value');
});

test('saveWebProduct: a valid https image URL saves with imageUrl', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`App.products.editWebProduct('wp1')`, ctx);
  vm.runInContext(`$('wpName').value = 'لمبة'; $('wpPrice').value = '100'; $('wpImg').value = 'https://cdn/x/l.jpg';`, ctx);
  await vm.runInContext('App.products.saveWebProduct()', ctx);
  const write = w.getLastWrite();
  assert.ok(write, 'the save went through');
  assert.equal(write.writes['products/wp1'].imageUrl, 'https://cdn/x/l.jpg');
});

// ---- B1 (critic fix round): oldValues must never carry undefined ----
// The real Firestore SDK rejects a whole batch.set when ANY value
// is `undefined` — so a new product (no old stock / cost) and an
// edit of a product without basePrice used to fail every time as
// owner. The fix strips undefined keys from oldValues in
// saveWebProduct (js/products.js, C10). These two tests run the
// write through the REAL StoreFB.auditedWrite against a fake
// Firestore whose batch.set rejects undefined exactly like the
// SDK — not through the record-only stub the other modal tests
// use. If the strip regresses, the save toasts the SDK error
// instead of 'تم حفظ المنتج' and no audit doc lands.
const RealStoreFB = require(path.join(ROOT, 'firebase-store.js'));
const B1_CONFIG = { apiKey: 'test', authDomain: 'test', projectId: 'store-3384c' };

function sdkStrictFakeFirebase() {
  const store = { 'admins/uid-owner': { role: 'owner' } };
  let autoId = 0;
  function assertNoUndefined(v, at) {
    if (v === undefined) throw new Error('Unsupported field value: undefined (found at ' + at + ')');
    if (v && typeof v === 'object') {
      Object.keys(v).forEach((k) => assertNoUndefined(v[k], at + '.' + k));
    }
  }
  function docRef(coll, id) {
    // Like the SDK, doc() with no id auto-generates one (auditedWrite
    // relies on it: the audit doc id IS the operationId).
    if (id === undefined || id === null) id = 'auto_' + (++autoId);
    return {
      id, path: coll + '/' + id,
      get: async () => {
        const data = store[coll + '/' + id];
        return { exists: data !== undefined, id, data: () => (data ? { ...data } : undefined) };
      },
      set: async (data, opts) => {
        const key = coll + '/' + id;
        const next = (opts && opts.merge) ? { ...(store[key] || {}) } : {};
        Object.keys(data || {}).forEach((k) => { next[k] = data[k]; });
        store[key] = next;
      },
    };
  }
  const db = {
    collection: (name) => ({ doc: (id) => docRef(name, id) }),
    batch: () => {
      const ops = [];
      return {
        set: (ref, data, opts) => { assertNoUndefined(data, ref.path); ops.push({ ref, data, opts }); },
        commit: async () => {
          ops.forEach((o) => {
            const key = o.ref.path;
            const next = (o.opts && o.opts.merge) ? { ...(store[key] || {}) } : {};
            Object.keys(o.data).forEach((k) => { next[k] = o.data[k]; });
            store[key] = next;
          });
        },
      };
    },
  };
  const fake = {
    apps: [],
    initializeApp: () => ({}),
    auth: () => ({
      currentUser: { uid: 'uid-owner', email: 'owner@store.test' },
      onAuthStateChanged: (cb) => { cb({ uid: 'uid-owner', email: 'owner@store.test' }); return () => {}; },
      setPersistence: async () => {},
    }),
    firestore: Object.assign(() => db, {
      FieldValue: { serverTimestamp: () => ({ __serverTimestamp: true }), delete: () => ({ __delete: true }) },
    }),
    functions: () => ({ httpsCallable: () => async () => ({ data: { ok: true } }) }),
  };
  return { fake, store };
}

async function seedRealFbWorld(ctx) {
  const { fake, store } = sdkStrictFakeFirebase();
  const fb = RealStoreFB.create(fake, B1_CONFIG);
  const prevLs = global.localStorage;
  global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const ok = await fb.init();
  assert.ok(ok, 'the real StoreFB must init against the fake');
  assert.ok(fb.state.connected, 'the owner session must be connected');
  assert.equal(fb.state.role, 'owner');
  ctx.window.StoreFB = fb;
  return { fb, store, prevLs };
}

function assertNoUndefinedDeep(v, at) {
  if (v === undefined) assert.fail('undefined value at ' + at);
  if (v && typeof v === 'object') {
    Object.keys(v).forEach((k) => assertNoUndefinedDeep(v[k], at + '.' + k));
  }
}

test('saveWebProduct (B1): creating a new product as owner succeeds — no undefined oldValues', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  const toasts = [];
  ctx.toast = (msg, kind) => { toasts.push({ msg, kind }); };
  const { store, prevLs } = await seedRealFbWorld(ctx);
  try {
    vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
    vm.runInContext(`storeProducts = []; storeInventoryMap = {}; storeCategories = [];`, ctx);
    vm.runInContext(`App.products.openWebProduct()`, ctx);
    vm.runInContext(`$('wpName').value = 'لمبة جديدة'; $('wpPrice').value = '100';`, ctx);
    await vm.runInContext('App.products.saveWebProduct()', ctx);
    assert.ok(toasts.some((t) => t.msg === 'تم حفظ المنتج'), 'the save must succeed, got toasts: ' + JSON.stringify(toasts));
    const auditKeys = Object.keys(store).filter((k) => k.startsWith('audit/'));
    assert.equal(auditKeys.length, 1, 'exactly one audit doc was written');
    assertNoUndefinedDeep(store[auditKeys[0]], 'audit doc');
    const prodKeys = Object.keys(store).filter((k) => k.startsWith('products/'));
    assert.equal(prodKeys.length, 1, 'the product doc was written');
    assert.equal(store[prodKeys[0]].name, 'لمبة جديدة');
  } finally {
    global.localStorage = prevLs;
  }
});

test('saveWebProduct (B1): editing a product without basePrice or recorded cost succeeds', async () => {
  const ctx = loadModules();
  const w = seedWpModalWorld(ctx);
  const toasts = [];
  ctx.toast = (msg, kind) => { toasts.push({ msg, kind }); };
  const { store, prevLs } = await seedRealFbWorld(ctx);
  try {
    vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
    // wp2 has NO basePrice field at all and NO costPrice anywhere
    // (neither on the product nor in inventory) — the exact shape
    // the critic reproduced.
    vm.runInContext(`storeProducts = [
      { id: 'wp2', name: 'سلك', price: 50, description: '', categoryId: 'c1', imageUrl: '', images: [], featured: false, minStock: 5 },
    ];
    storeInventoryMap = { wp2: { stock: 10, reserved: 0 } };
    storeCategories = [];`, ctx);
    vm.runInContext(`App.products.editWebProduct('wp2')`, ctx);
    vm.runInContext(`$('wpName').value = 'سلك'; $('wpPrice').value = '60';`, ctx);
    await vm.runInContext('App.products.saveWebProduct()', ctx);
    assert.ok(toasts.some((t) => t.msg === 'تم حفظ المنتج'), 'the save must succeed, got toasts: ' + JSON.stringify(toasts));
    const auditKeys = Object.keys(store).filter((k) => k.startsWith('audit/'));
    assert.equal(auditKeys.length, 1, 'exactly one audit doc was written');
    assertNoUndefinedDeep(store[auditKeys[0]], 'audit doc');
    const audit = store[auditKeys[0]];
    assert.equal(audit.newValuesByDoc['products/wp2'].price, 60, 'the new price is audited');
    assert.equal(store['products/wp2'].price, 60, 'the product doc was updated');
  } finally {
    global.localStorage = prevLs;
  }
});

// ---- 1.1.12 group 2: hero fix + one editor (M42 + merged save) ----

// Stub-DOM world for the Home & Design page: every element the Hero
// card and the announcement/sections card touch, plus a capturing
// StoreFB. storeWebsiteSettings is a `let` in sync.js, so it is set
// from inside the vm world, not as a context property.
function seedHomepageWorld(ctx, opts) {
  const o = opts || {};
  const mk = () => ({
    style: {}, textContent: '', innerHTML: '', value: '', checked: false, disabled: false,
    contains: () => false,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  });
  const els = {};
  for (const id of ['waStatus', 'waEnabled', 'waNumber', 'feeStatus', 'feeAmount', 'feeThreshold',
    'hpTitle', 'hpSubtitle', 'hpAccent', 'hpImageUrl', 'hpImagePreview', 'hpCta1', 'hpCta2',
    'hpDelTitle', 'hpDelSubtitle', 'hpDelImage', 'hpDelImagePreview', 'hpPromos', 'hpPromoEndDates',
    'hpHeroNote', 'hpFeaturedHint', 'hpImageHint', 'dsSecHeroHint',
    'hpFeatured', 'dsAnnBarText', 'dsAnnBarEnabled',
    'dsSecHero', 'dsSecPromos', 'dsSecFeatured', 'dsSecDelivery', 'dsSecContact']) els[id] = mk();
  els.hpPromos.value = '[]';
  els.hpFeatured.value = '';
  const toasts = [];
  const activities = [];
  const writeCalls = [];
  ctx.$ = (id) => els[id] || null;
  ctx.escHtml = (s) => String(s == null ? '' : s);
  ctx.curr = (n) => 'C' + (n || 0);
  ctx.toast = (msg, type) => { toasts.push({ msg, type: type || 'suc' }); };
  ctx.logActivity = (action, detail) => { activities.push({ action, detail }); };
  ctx.confirmAction = async () => true;
  ctx.rStoreTemplates = () => {};
  ctx.StoreFBFactory = {
    isValidISODateTime: () => true,
    isoToLocalInput: () => '',
    promoEndDateToISO: () => null,
  };
  ctx.StoreFB = {
    state: { connected: true },
    auditedWrite(args) { writeCalls.push(args); return Promise.resolve(); },
    activateTemplate: async (id) => ({ templateId: id }),
    rollbackTemplate: async () => ({ templateId: 'classic', fellBack: true }),
  };
  ctx._storeLiveTemplateId = o.pointer || '';
  vm.runInContext('storeWebsiteSettings = ' + JSON.stringify(o.docs || { homepage: {}, design: {}, settings: {} }) + ';', ctx);
  vm.runInContext('storeProducts = []; storeCategories = [];', ctx);
  return { els, toasts, activities, writeCalls };
}

test('1.1.12 group 2 (M42): hero fields enabled under Souqna/Classic/unknown, disabled under gateway bundles', () => {
  const cases = [
    ['souqna', false], ['classic', false], ['', false], [undefined, false],
    ['weird-template', false],
    ['bazaar', true], ['gallery', true], ['scroll', true], ['speclab', true], ['boutique', true],
  ];
  for (const [pointer, disabled] of cases) {
    const ctx = loadModules();
    const w = seedHomepageWorld(ctx, { pointer });
    vm.runInContext('App.products.renderWebsiteSettings(true)', ctx);
    for (const id of ['hpTitle', 'hpSubtitle', 'hpAccent']) {
      assert.equal(w.els[id].disabled, disabled, pointer + ': ' + id + ' disabled must be ' + disabled);
    }
    assert.equal(w.els.hpHeroNote.style.display, disabled ? 'block' : 'none', pointer + ': note visibility');
    if (disabled) assert.ok(w.els.hpHeroNote.textContent.includes('(' + pointer + ')'), 'note must name the live template, got: ' + w.els.hpHeroNote.textContent);
    // The image field stays editable under every template.
    assert.equal(w.els.hpImageUrl.disabled, false, pointer + ': hpImageUrl must stay editable');
    // Featured hint shows under Souqna + gateway, hidden under Classic/unknown.
    const featHint = pointer === 'souqna' || disabled;
    assert.equal(w.els.hpFeaturedHint.style.display, featHint ? 'block' : 'none', pointer + ': featured hint');
    // Image hint shows only under a gateway bundle.
    assert.equal(w.els.hpImageHint.style.display, disabled ? 'block' : 'none', pointer + ': image hint');
    // Sections hint shows only under Souqna.
    assert.equal(w.els.dsSecHeroHint.style.display, pointer === 'souqna' ? 'block' : 'none', pointer + ': sections hint');
  }
});

test('1.1.12 group 2 (M42): flipping the live pointer flips the disable state without a rebuild', () => {
  const ctx = loadModules();
  const w = seedHomepageWorld(ctx, { pointer: 'souqna' });
  vm.runInContext('App.products.renderWebsiteSettings(true)', ctx);
  assert.equal(w.els.hpTitle.disabled, false);
  ctx._storeLiveTemplateId = 'bazaar';
  vm.runInContext('App.products.renderWebsiteSettings(true)', ctx);
  assert.equal(w.els.hpTitle.disabled, true, 'switching to a gateway bundle must disable live');
  assert.ok(w.els.hpHeroNote.textContent.includes('(bazaar)'));
  ctx._storeLiveTemplateId = 'souqna';
  vm.runInContext('App.products.renderWebsiteSettings(true)', ctx);
  assert.equal(w.els.hpTitle.disabled, false, 'switching back must re-enable');
});

test('1.1.12 group 2 (hpAccent): a stored hex value shows literally in the text input; no colour default', () => {
  const ctx = loadModules();
  const w = seedHomepageWorld(ctx, { pointer: 'souqna', docs: { homepage: { heroAccent: '#000000' }, design: {}, settings: {} } });
  vm.runInContext('App.products.renderWebsiteSettings(true)', ctx);
  assert.equal(w.els.hpAccent.value, '#000000', 'a stored hex must show literally so the owner can retype the word');
  const ctx2 = loadModules();
  const w2 = seedHomepageWorld(ctx2, { pointer: 'souqna' });
  vm.runInContext('App.products.renderWebsiteSettings(true)', ctx2);
  assert.equal(w2.els.hpAccent.value, '', 'no stored accent must fill empty, never #3f7f8c');
});

test('1.1.12 group 2: render fills the CTA fields and the announcement bar from the stored docs', () => {
  const ctx = loadModules();
  const w = seedHomepageWorld(ctx, {
    pointer: 'classic',
    docs: {
      homepage: { heroTitle: 'عنوان', heroCta1: 'تسوق', heroCta2: '', heroImageUrl: 'https://x/y.png' },
      design: { announcementBar: { text: 'عرض', enabled: true }, sections: {} },
      settings: {},
    },
  });
  vm.runInContext('App.products.renderWebsiteSettings(true)', ctx);
  assert.equal(w.els.hpTitle.value, 'عنوان');
  assert.equal(w.els.hpCta1.value, 'تسوق');
  assert.equal(w.els.hpCta2.value, '');
  assert.equal(w.els.dsAnnBarText.value, 'عرض');
  assert.equal(w.els.dsAnnBarEnabled.checked, true);
});

test('1.1.12 group 2: no dead hero controls or hex validation left in the sources', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const src = fs.readFileSync(path.join(ROOT, 'js', 'products.js'), 'utf8');
  const accentTag = html.match(/<input[^>]*id="hpAccent"[^>]*>/);
  assert.ok(accentTag, 'hpAccent must exist');
  assert.ok(accentTag[0].includes('type="text"'), 'hpAccent must be a text input, got: ' + accentTag[0]);
  assert.ok(!html.includes('id="hpHeroProducts"'), 'the hero-products checkbox host must be gone');
  assert.ok(!html.includes('id="dsAnnouncement"'), 'dsAnnouncement must be gone');
  assert.ok(!html.includes('id="stTab-hero"'), 'the hero tab panel must be gone');
  assert.ok(!src.includes('hpHeroProducts'), 'no hero-products rebuild in products.js');
  assert.ok(!src.includes('hpHeroChk'), 'no hero checkbox class left in products.js');
  assert.ok(!src.includes('heroProductIds'), 'the card save must never write heroProductIds');
  assert.ok(!src.includes('dsAnnouncement'), 'no dsAnnouncement read in products.js');
  assert.ok(!src.includes('#3f7f8c'), 'no colour default for hpAccent');
  assert.ok(!src.includes('لون التمييز لازم يكون كود hex صحيح'), 'the hex validation message must be gone');
  assert.ok(src.includes('GATEWAY_BUNDLE_IDS'), 'the gateway list must exist');
});

test('1.1.12 group 2: empty hero fields delete, filled ones save trimmed; no heroProductIds, no design.announcement', async () => {
  const ctx = loadModules();
  const w = seedHomepageWorld(ctx, { pointer: 'souqna' });
  w.els.hpTitle.value = '  عنوان جديد  ';
  w.els.hpSubtitle.value = '';
  w.els.hpAccent.value = 'في كل تفصيلة';
  w.els.hpImageUrl.value = 'https://x/y.png';
  w.els.hpCta1.value = '';
  w.els.hpCta2.value = 'استعرض الأقسام';
  w.els.hpFeatured.value = '';
  w.els.hpDelTitle.value = 'توصيل';
  w.els.hpDelSubtitle.value = '';
  w.els.hpDelImage.value = '';
  w.els.hpPromos.value = '[]';
  w.els.dsAnnBarText.value = 'عرض';
  w.els.dsAnnBarEnabled.checked = true;
  await vm.runInContext('App.products.saveWebsiteHomepage()', ctx);
  assert.equal(w.writeCalls.length, 2, 'two auditedWrites: homepage + design');
  const hp = w.writeCalls[0].writes['storeSettings/homepage'];
  assert.equal(hp.heroTitle, 'عنوان جديد', 'title trims');
  assert.equal(hp.heroSubtitle.__delete, true, 'empty subtitle deletes');
  assert.equal(hp.heroAccent, 'في كل تفصيلة', 'accent word saves as text');
  assert.equal(hp.heroImageUrl, 'https://x/y.png');
  assert.equal(hp.heroCta1.__delete, true, 'empty CTA1 deletes');
  assert.equal(hp.heroCta2, 'استعرض الأقسام');
  assert.ok(!('heroProductIds' in hp), 'heroProductIds must never be written');
  assert.equal(hp.featuredProductId, null, 'featured stays null when unset');
  const ds = w.writeCalls[1].writes['storeSettings/design'];
  assert.ok(!('announcement' in ds), 'design.announcement must never be written');
  assert.equal(ds.announcementBar.text, 'عرض', 'announcement bar text saves');
  assert.equal(ds.announcementBar.enabled, true, 'announcement bar enabled saves');
});

test('1.1.12 group 2: an empty disabled announcement bar deletes; a bad hero image URL refuses the save', async () => {
  const ctx = loadModules();
  const w = seedHomepageWorld(ctx, { pointer: 'souqna' });
  w.els.hpImageUrl.value = 'example.com/x.png';
  await vm.runInContext('App.products.saveWebsiteHomepage()', ctx);
  assert.equal(w.writeCalls.length, 0, 'a bad image URL must write nothing');
  assert.ok(w.toasts.some((t) => t.type === 'err'), 'a bad image URL must toast an error');
  w.els.hpImageUrl.value = '';
  w.els.dsAnnBarText.value = '';
  w.els.dsAnnBarEnabled.checked = false;
  await vm.runInContext('App.products.saveWebsiteHomepage()', ctx);
  assert.equal(w.writeCalls.length, 2);
  const ds = w.writeCalls[1].writes['storeSettings/design'];
  assert.equal(ds.announcementBar.__delete, true, 'empty disabled bar deletes');
});

test('1.1.12 group 2: hpAccent saves any non-empty word as-is — no hex validation', async () => {
  const ctx = loadModules();
  const w = seedHomepageWorld(ctx, { pointer: 'souqna' });
  w.els.hpAccent.value = '#000000';
  await vm.runInContext('App.products.saveWebsiteHomepage()', ctx);
  assert.equal(w.writeCalls.length, 2, 'a hex-looking accent must not refuse the save');
  assert.equal(w.writeCalls[0].writes['storeSettings/homepage'].heroAccent, '#000000');
});

test('1.1.12 group 2: switching templates logs the new templateId in the diagnostics log', async () => {
  const ctx = loadModules();
  const w = seedHomepageWorld(ctx, { pointer: 'souqna' });
  await vm.runInContext("App.products.activateStoreTemplate('bazaar')", ctx);
  assert.equal(ctx._storeLiveTemplateId, 'bazaar');
  assert.ok(w.activities.some((a) => a.action === 'template-switch' && a.detail === 'bazaar'), 'activate must log the switch');
  await vm.runInContext('App.products.rollbackStoreTemplate()', ctx);
  assert.ok(w.activities.some((a) => a.action === 'template-switch' && a.detail === 'classic'), 'rollback must log the switch');
});

// ---- 1.1.12 group 3: image upload (delivery banner) ----

test('1.1.12 group 3: uploadDeliveryImage fills the delivery image + preview and resets the file input', async () => {
  const ctx = loadModules();
  const w = seedHomepageWorld(ctx, { pointer: 'souqna' });
  ctx.uploadToCloudinary = async () => 'https://res.cloudinary.com/v1lolxom/image/upload/d.png';
  const fileInput = { files: [{ name: 'd.png', type: 'image/png', size: 100 }], value: 'C:\\fakepath\\d.png' };
  ctx._upInput = fileInput;
  await vm.runInContext('App.products.uploadDeliveryImage(_upInput)', ctx);
  assert.equal(w.els.hpDelImage.value, 'https://res.cloudinary.com/v1lolxom/image/upload/d.png', 'the delivery image input must take the uploaded URL');
  assert.ok(w.els.hpDelImagePreview.innerHTML.includes('https://res.cloudinary.com/v1lolxom/image/upload/d.png'), 'the preview must show the uploaded image');
  assert.ok(w.els.hpDelImagePreview.innerHTML.includes('width:120px;height:70px'), 'the preview must be 120x70');
  assert.equal(fileInput.value, '', 'the file input must reset so the same file works twice');
  assert.ok(w.toasts.some((t) => t.msg === 'تم رفع الصورة'), 'success toast must fire');
});

test('1.1.12 group 3: uploadDeliveryImage failure toasts, logs, and leaves the field untouched', async () => {
  const ctx = loadModules();
  const w = seedHomepageWorld(ctx, { pointer: 'souqna' });
  ctx.uploadToCloudinary = async () => { throw new Error('تعذر الاتصال بخدمة رفع الصور — اتأكد من النت'); };
  w.els.hpDelImage.value = 'https://old/d.png';
  const fileInput = { files: [{ name: 'd.png', type: 'image/png', size: 100 }], value: 'C:\\fakepath\\d.png' };
  ctx._upInput = fileInput;
  await vm.runInContext('App.products.uploadDeliveryImage(_upInput)', ctx);
  assert.equal(w.els.hpDelImage.value, 'https://old/d.png', 'a failed upload must not change the field');
  assert.ok(w.toasts.some((t) => t.type === 'err'), 'a failed upload must toast an error');
  assert.ok(w.activities.some((a) => a.action === 'cloudinary-upload-failed'), 'a failed upload must log cloudinary-upload-failed');
});

test('1.1.12 group 3: renderWebsiteSettings fills the delivery preview when set, empties it when null', () => {
  const ctx = loadModules();
  const w = seedHomepageWorld(ctx, {
    pointer: 'souqna',
    docs: { homepage: { deliveryBanner: { imageUrl: 'https://x/d.png' } }, design: {}, settings: {} },
  });
  vm.runInContext('App.products.renderWebsiteSettings(true)', ctx);
  assert.equal(w.els.hpDelImage.value, 'https://x/d.png');
  assert.ok(w.els.hpDelImagePreview.innerHTML.includes('https://x/d.png'), 'a stored delivery image must render its preview');
  assert.ok(w.els.hpDelImagePreview.innerHTML.includes('width:120px;height:70px'), 'the preview must be 120x70');
  const ctx2 = loadModules();
  const w2 = seedHomepageWorld(ctx2, { pointer: 'souqna' });
  vm.runInContext('App.products.renderWebsiteSettings(true)', ctx2);
  assert.equal(w2.els.hpDelImagePreview.innerHTML, '', 'a missing delivery image must leave the preview empty');
});

test('1.1.12 group 3: uploadToCloudinary refuses non-images and oversize files without fetching', async () => {
  const ctx = loadModules();
  const w = seedHomepageWorld(ctx, { pointer: 'souqna' });
  let fetched = false;
  ctx.fetch = async () => { fetched = true; return { ok: true, json: async () => ({}) }; };
  const badType = await vm.runInContext('App.products.uploadToCloudinary({ type: "application/pdf", size: 100 })', ctx);
  assert.equal(badType, null, 'a non-image must return null');
  assert.ok(w.toasts.some((t) => t.msg === 'اختار ملف صورة' && t.type === 'err'), 'a non-image must toast the type error');
  const big = await vm.runInContext('App.products.uploadToCloudinary({ type: "image/png", size: 11 * 1024 * 1024 })', ctx);
  assert.equal(big, null, 'an oversize image must return null');
  assert.ok(w.toasts.some((t) => t.msg === 'الصورة أكبر من 10 MB' && t.type === 'err'), 'an oversize image must toast the size error');
  assert.equal(fetched, false, 'neither refusal may issue a fetch');
});
