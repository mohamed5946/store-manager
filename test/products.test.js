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
