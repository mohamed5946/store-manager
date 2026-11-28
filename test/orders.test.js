// 1.1.6 Step 0: orders live in js/orders.js — the App.orders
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

test('orders.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'orders.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/orders.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.orders exists with its named functions after load', () => {
  const ctx = loadModules();
  const orders = vm.runInContext('App.orders', ctx);
  assert.equal(typeof orders, 'object', 'App.orders must exist');
  for (const fn of ['render', 'renderStoreOrders', 'setStoreOrderStatus', 'setStoreOrderPayment', 'reopenStoreOrder', 'showStoreOrderDetail', 'renderIncompleteOrders', 'showDraftDetail', 'convertDraftFromDetail', 'setDraftStatus', 'markDraftDead', 'deleteDraftCard', 'showJourneyDialog', 'printStoreOrder', 'printWaybill', 'doPrintWaybill', 'renderStoreFeedback', 'deleteFeedbackCard', 'getOrderStatus', 'statusPill', 'updatePendBadge', 'saveOrder', 'saveStoreOrder', 'deleteOrder', 'editOrder', 'markDelivered', 'fillOrderFromSale', 'filterSalesByCustomer']) {
    assert.equal(typeof orders[fn], 'function', 'App.orders.' + fn + ' must be a function');
  }
});

// ---- 1.1.6 Task 4b: cost-column gating in the order detail view ----
// The detail shows the stamped per-line unitCost only to members
// with cost.view; without it no cost value appears at all.
function seedOrderDetailWorld(ctx) {
  let modalHtml = '';
  ctx.$ = () => null;
  ctx.curr = (n) => 'C' + (n || 0);
  ctx.escHtml = (s) => String(s == null ? '' : s);
  ctx.icOrDot = () => '';
  ctx.fbDateStr = () => '2026-11-20';
  ctx.storeCust = (o) => (o.customer || {});
  ctx.storeDisc = () => null;
  ctx.storeShipName = () => 'شركة شحن';
  ctx.draftGovName = (id) => id;
  ctx.STORE_STATUS_CLASS = { new: 'ds-pend', delivered: 'ds-ok' };
  ctx.STORE_STATUS_LABEL = { new: 'جديد', delivered: 'تم التوصيل' };
  ctx.STORE_PAY_LABEL = { cod_pending: 'عند الاستلام', cod_paid: 'مدفوع' };
  ctx.showInfoModal = (title, html) => { modalHtml = html; };
  vm.runInContext(`storeOrders = [{ id: 'ord-123456', status: 'delivered', paymentStatus: 'cod_paid',
    amountDue: 260, total: 230, deliveryFee: 30, createdAt: '2026-11-20T10:00:00',
    customer: { name: 'عميل', phone: '01500000001' },
    items: [
      { productId: 'p1', name: 'لمبة', qty: 2, price: 100, subtotal: 200, unitCost: 60 },
      { productId: 'p2', name: 'سلك', qty: 1, price: 50, subtotal: 50 }
    ] }];`, ctx);
  return { getModal: () => modalHtml };
}

test('showStoreOrderDetail: cost column with stamped unitCost for cost.view members', () => {
  const ctx = loadModules();
  const w = seedOrderDetailWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`App.orders.showStoreOrderDetail('ord-123456')`, ctx);
  const html = w.getModal();
  assert.ok(html.includes('التكلفة'), 'the cost header shows, got: ' + html);
  assert.ok(html.includes('C60'), 'the stamped unitCost 60 shows');
  assert.ok(html.includes('—'), 'a line with no stamp shows a dash, never an invented cost');
});

test('showStoreOrderDetail: no cost.view → no cost column and no cost value', () => {
  const ctx = loadModules();
  const w = seedOrderDetailWorld(ctx);
  vm.runInContext(`App.team.setMyPermissions({ role: 'customer-replies', email: 'cr@store.test',
    permissions: { pages: ['orders', 'customers', 'incomplete', 'feedback'], actions: ['orders.view', 'orders.notes'] } })`, ctx);
  vm.runInContext(`App.orders.showStoreOrderDetail('ord-123456')`, ctx);
  const html = w.getModal();
  assert.ok(!html.includes('التكلفة'), 'no cost header, got: ' + html);
  assert.ok(!html.includes('C60'), 'no stamped cost value leaks');
  assert.ok(html.includes('C100'), 'prices still show');
});
