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
const MODULES = ['projection', 'sync', 'orders', 'products', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth'];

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
  for (const fn of ['render', 'openProduct', 'editProduct', 'saveProduct', 'deleteProduct', 'renderStoreLowStock', 'renderWebsiteProducts', 'openWebProduct', 'editWebProduct', 'saveWebProduct', 'toggleFeatured', 'deleteWebProduct', 'renderWebsiteCategories', 'openWebCategory', 'editWebCategory', 'saveWebCategory', 'deleteWebCategory', 'renderWebsiteSettings', 'saveWebsiteHomepage', 'renderPromoEndDates', 'setPromoEndDate', 'renderStoreTemplates', 'activateStoreTemplate', 'rollbackStoreTemplate', 'validateStoreTemplate', 'moveTemplateToPreview', 'approveStoreTemplate', 'draftStoreTemplate', 'retireStoreTemplate', 'openTemplatePreview', 'openSelectedTemplatePreview', 'reloadWebsitePreview', 'uploadToCloudinary', 'updateStockBadge', 'checkStock']) {
    assert.equal(typeof products[fn], 'function', 'App.products.' + fn + ' must be a function');
  }
});

// ---- 1.1.6 Task 4b: cost-column gating on the products page ----
// No cost.view → no cost column (cells + header) and no cost value
// anywhere in the rendered rows; with cost.view everything shows.
function seedRProdsWorld(ctx) {
  const thBuy = { style: {} };
  const table = { querySelector: (sel) => (String(sel).indexOf('th_buy_price') !== -1 ? thBuy : null) };
  const pList = { innerHTML: '', closest: () => table };
  const els = { pSearch: { value: '' }, pList };
  ctx.$ = (id) => els[id] || null;
  ctx.curr = (n) => 'C' + (n || 0);
  ctx.icOrDot = () => '';
  ctx.es = (ico, text) => text;
  ctx.requestAnimationFrame = (fn) => { try { fn(); } catch (e) {} };
  ctx.initQuickEdits = () => {};
  vm.runInContext(`products = [
    { id: 'p1', name: 'لمبة', code: 'L1', category: 'كهربا', costPrice: 60, price: 100, stock: 10, unit: 'قطعة' },
    { id: 'p2', name: 'سلك', code: 'L2', category: 'كهربا', costPrice: 30, price: 50, stock: 2, unit: 'متر' },
  ]; cfg = { lowStockLimit: 5 };`, ctx);
  return { els, thBuy, pList };
}

test('rProds: cost column shows for a member with cost.view', () => {
  const ctx = loadModules();
  const w = seedRProdsWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('App.products.render()', ctx);
  assert.ok(w.pList.innerHTML.includes('C60'), 'cost 60 renders, got: ' + w.pList.innerHTML);
  assert.ok(w.pList.innerHTML.includes('C30'), 'cost 30 renders');
  assert.ok(w.pList.innerHTML.includes('>100<'), 'price still renders');
  assert.notEqual(w.thBuy.style.display, 'none', 'the buy-price header stays visible');
});

test('rProds: no cost.view → no cost column, no cost value, header hidden', () => {
  const ctx = loadModules();
  const w = seedRProdsWorld(ctx);
  vm.runInContext(`App.team.setMyPermissions({ role: 'customer-replies', email: 'cr@store.test',
    permissions: { pages: ['orders', 'customers', 'incomplete', 'feedback'], actions: ['orders.view', 'orders.notes'] } })`, ctx);
  vm.runInContext('App.products.render()', ctx);
  assert.ok(!w.pList.innerHTML.includes('C60'), 'cost 60 must not leak, got: ' + w.pList.innerHTML);
  assert.ok(!w.pList.innerHTML.includes('C30'), 'cost 30 must not leak');
  assert.ok(w.pList.innerHTML.includes('>100<'), 'price still renders without the cost column');
  assert.equal(w.thBuy.style.display, 'none', 'the buy-price header is hidden');
});

test('rProds: empty-state colspan follows the cost column (9 with, 8 without)', () => {
  const ctx = loadModules();
  const w = seedRProdsWorld(ctx);
  vm.runInContext('products = [];', ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('App.products.render()', ctx);
  assert.ok(w.pList.innerHTML.includes('colspan="9"'), 'with cost: 9 columns, got: ' + w.pList.innerHTML);
  vm.runInContext(`App.team.setMyPermissions({ role: 'customer-replies', email: 'cr@store.test',
    permissions: { pages: ['orders', 'customers', 'incomplete', 'feedback'], actions: ['orders.view', 'orders.notes'] } })`, ctx);
  vm.runInContext('App.products.render()', ctx);
  assert.ok(w.pList.innerHTML.includes('colspan="8"'), 'without cost: 8 columns, got: ' + w.pList.innerHTML);
});

// ---- 1.1.6 Task 4c: website-product edit modal cost gating ----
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
    state: { connected: true },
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
