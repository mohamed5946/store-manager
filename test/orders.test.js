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
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth'];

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

// ---- Cost-column gating in the order detail view ----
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

// ---- 1.1.8 items 5, 7, 12: the return gate in setStoreOrderStatus ----
// The plain loadModules() world has no $ and no core.js, so these tests
// use a DOM-backed world (cached stub elements, stubbed timers) that
// loads the modules in browser order, core.js last.
const DOM_MODULES_RET = ['projection', 'sync', 'order-direction', 'orders', 'products', 'money', 'sales', 'customers', 'returns', 'return-request', 'team', 'settings', 'diagnostics', 'auth', 'core'];
function loadDomWorldRet() {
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
  const els = {};
  const document = {
    getElementById: (id) => (els[id] || (els[id] = makeEl())),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: () => makeEl(),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl(),
  };
  const ctx = {
    console, setTimeout: () => 0, clearTimeout: () => {}, localStorage, document,
    window: null, navigator: {}, location: { href: '' },
    uid: () => 'test-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  vm.createContext(ctx);
  for (const m of DOM_MODULES_RET) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  ctx._els = els;
  return ctx;
}
function retOrder(over) {
  return Object.assign({
    id: 'o1', status: 'delivered', paymentStatus: 'cod_pending',
    createdAt: new Date().toISOString(),
    deliveredAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    customer: { name: 'أحمد', phone: '01557887719', email: '', address: 'القاهرة' },
    items: [{ productId: 'p1', name: 'لمبة', price: 100, qty: 2 }],
    total: 200, amountDue: 230,
  }, over || {});
}
function stubReturnFlow(ctx) {
  const calls = { outbox: [], toasts: [], infos: [], renders: 0 };
  // 1.1.9 Item 6 (D10): setStoreOrderStatus now refuses while
  // permissions are unresolved — these tests exercise the return
  // gate, so the world signs in as an owner first (the real app
  // only offers the status select after resolvePermissions).
  // myPermissions is a `let` in team.js: assign inside the vm.
  vm.runInContext(`myPermissions = { role: 'owner', pages: ['orders'], actions: ['orders.changeStatus'] };`, ctx);
  ctx.enqueueOutbox = async (e) => { calls.outbox.push(e); return { ok: true }; };
  ctx.updateCachedOrder = () => {};
  ctx.toast = (...a) => { calls.toasts.push(a); };
  ctx.rStoreOrders = () => { calls.renders++; };
  ctx.rRets = () => {};
  ctx.rCusts = () => {};
  ctx.showInfoModal = (t, h) => { calls.infos.push({ title: t, html: h }); };
  return calls;
}

test('setStoreOrderStatus: a return inside the window asks once, then files a request — the order stays delivered', async () => {
  const ctx = loadDomWorldRet();
  const calls = stubReturnFlow(ctx);
  // 1.1.9 item 4 (B1): choosing "مرتجع" files a return REQUEST —
  // the order stays 'delivered' with a pending flag until an
  // owner/admin approves it. No override exists at request time.
  ctx.confirmAction = async () => true;
  vm.runInContext('storeOrders = [' + JSON.stringify(retOrder()) + '];', ctx);
  await vm.runInContext(`App.orders.setStoreOrderStatus('o1','delivered','returned')`, ctx);
  assert.equal(vm.runInContext(`storeOrders[0].status`, ctx), 'delivered', 'still delivered while pending');
  assert.ok(vm.runInContext(`!!storeOrders[0].returnRequested`, ctx), 'the optimistic flag is stamped');
  assert.equal(vm.runInContext(`storeOrders[0].returnRequested.at`, ctx), null, 'at stays null until the push resolves it');
  assert.equal(vm.runInContext(`storeOrders[0].returnRequested.late`, ctx), false, 'in-window request is not late');
  assert.equal(calls.outbox.length, 1);
  assert.equal(calls.outbox[0].kind, 'return-request');
  assert.equal(calls.outbox[0].orderId, 'o1');
  assert.equal(calls.outbox[0].reason, undefined, 'an empty reason rides as nothing, not an empty string');
});

test('setStoreOrderStatus: the reason typed in the confirm rides the outbox entry (M4)', async () => {
  const ctx = loadDomWorldRet();
  const calls = stubReturnFlow(ctx);
  ctx.confirmAction = async () => true;
  ctx.confirmActionReason = () => 'عيب مصنع';
  vm.runInContext('storeOrders = [' + JSON.stringify(retOrder()) + '];', ctx);
  await vm.runInContext(`App.orders.setStoreOrderStatus('o1','delivered','returned')`, ctx);
  assert.equal(vm.runInContext(`storeOrders[0].status`, ctx), 'delivered', 'still delivered while pending');
  assert.equal(vm.runInContext(`storeOrders[0].returnRequested.reason`, ctx), 'عيب مصنع');
  assert.equal(calls.outbox.length, 1);
  assert.equal(calls.outbox[0].kind, 'return-request');
  assert.equal(calls.outbox[0].reason, 'عيب مصنع', 'the audit will carry the reason');
});

test('setStoreOrderStatus: cancelling the return confirm writes nothing and resets the row (M4)', async () => {
  const ctx = loadDomWorldRet();
  const calls = stubReturnFlow(ctx);
  ctx.confirmAction = async () => false;
  vm.runInContext('storeOrders = [' + JSON.stringify(retOrder()) + '];', ctx);
  await vm.runInContext(`App.orders.setStoreOrderStatus('o1','delivered','returned')`, ctx);
  assert.equal(vm.runInContext(`storeOrders[0].status`, ctx), 'delivered', 'the order is untouched');
  assert.equal(vm.runInContext(`!!storeOrders[0].returnRequested`, ctx), false, 'no flag for a cancelled request');
  assert.equal(calls.outbox.length, 0, 'no outbox entry for a cancelled return');
  assert.equal(calls.renders, 1, 'the row re-renders so the select resets');
});

test('setStoreOrderStatus: a late return request files as late — the override is decided at approval, not at request time', async () => {
  const ctx = loadDomWorldRet();
  const calls = stubReturnFlow(ctx);
  ctx.confirmAction = async () => true;
  ctx.App.team = { isOwner: () => true, isAdmin: () => false, can: () => true };
  const late = retOrder({ deliveredAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString() });
  vm.runInContext('storeOrders = [' + JSON.stringify(late) + '];', ctx);
  await vm.runInContext(`App.orders.setStoreOrderStatus('o1','delivered','returned')`, ctx);
  assert.equal(vm.runInContext(`storeOrders[0].status`, ctx), 'delivered', 'still delivered while pending');
  assert.equal(vm.runInContext(`storeOrders[0].returnRequested.late`, ctx), true, 'the flag records the late request');
  assert.equal(calls.outbox.length, 1);
  assert.equal(calls.outbox[0].kind, 'return-request');
  assert.equal(calls.outbox[0].returnOverride, undefined, 'no override rides the request — approval stamps it');
});

test('setStoreOrderStatus: a refused return request writes nothing and resets the row', async () => {
  const ctx = loadDomWorldRet();
  const calls = stubReturnFlow(ctx);
  ctx.confirmAction = async () => false;
  ctx.App.team = { isOwner: () => true, isAdmin: () => false, can: () => true };
  const late = retOrder({ deliveredAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString() });
  vm.runInContext('storeOrders = [' + JSON.stringify(late) + '];', ctx);
  await vm.runInContext(`App.orders.setStoreOrderStatus('o1','delivered','returned')`, ctx);
  assert.equal(vm.runInContext(`storeOrders[0].status`, ctx), 'delivered', 'the order is untouched');
  assert.equal(calls.outbox.length, 0, 'no outbox entry for a refused return');
  assert.equal(calls.renders, 1, 'the row re-renders so the select resets');
});

test('setStoreOrderStatus: a late return by a sales-manager files the request — approval (not the request) is owner/admin-only', async () => {
  const ctx = loadDomWorldRet();
  const calls = stubReturnFlow(ctx);
  // 1.1.9 item 4 (gate 2-h): every return waits for approval, so
  // the REQUEST itself has no owner/admin gate — the sales-manager
  // files it, and only the approval is restricted.
  ctx.confirmAction = async () => true;
  ctx.App.team = { isOwner: () => false, isAdmin: () => false, can: () => true };
  const late = retOrder({ deliveredAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString() });
  vm.runInContext('storeOrders = [' + JSON.stringify(late) + '];', ctx);
  await vm.runInContext(`App.orders.setStoreOrderStatus('o1','delivered','returned')`, ctx);
  assert.equal(vm.runInContext(`storeOrders[0].status`, ctx), 'delivered');
  assert.ok(vm.runInContext(`!!storeOrders[0].returnRequested`, ctx), 'the request is filed');
  assert.equal(calls.outbox.length, 1);
  assert.equal(calls.outbox[0].kind, 'return-request');
  assert.equal(calls.infos.length, 0, 'no permission modal at request time');
});

test('setStoreOrderStatus: unknown deliveredAt files the request as late', async () => {
  const ctx = loadDomWorldRet();
  const calls = stubReturnFlow(ctx);
  ctx.confirmAction = async () => true;
  ctx.App.team = { isOwner: () => false, isAdmin: () => true, can: () => true };
  const unknown = retOrder({ deliveredAt: null });
  vm.runInContext('storeOrders = [' + JSON.stringify(unknown) + '];', ctx);
  await vm.runInContext(`App.orders.setStoreOrderStatus('o1','delivered','returned')`, ctx);
  assert.equal(vm.runInContext(`storeOrders[0].status`, ctx), 'delivered', 'still delivered while pending');
  assert.equal(vm.runInContext(`storeOrders[0].returnRequested.late`, ctx), true, 'unknown counts as late');
  assert.equal(calls.outbox[0].kind, 'return-request');
});

test('reopenStoreOrder: a returned order is a no-op, a cancelled-from-returned order is a no-op, a cancelled order still reopens', async () => {
  const ctx = loadDomWorldRet();
  const calls = stubReturnFlow(ctx);
  vm.runInContext('storeOrders = [' + JSON.stringify(retOrder({ id: 'o-ret', status: 'returned' })) + ',' + JSON.stringify(retOrder({ id: 'o-canc', status: 'cancelled' })) + ',' + JSON.stringify(retOrder({ id: 'o-cfr', status: 'cancelled', cancelledFromReturned: true })) + '];', ctx);
  await vm.runInContext(`App.orders.reopenStoreOrder('o-ret')`, ctx);
  assert.equal(vm.runInContext(`storeOrders[0].status`, ctx), 'returned', 'a returned order never reopens (D1)');
  assert.equal(calls.outbox.length, 0, 'no write, no enqueue for the returned order');
  await vm.runInContext(`App.orders.reopenStoreOrder('o-cfr')`, ctx);
  assert.equal(vm.runInContext(`storeOrders[2].status`, ctx), 'cancelled', 'a cancelled-from-returned order never reopens (1.1.9 item 2, J1)');
  assert.equal(calls.outbox.length, 0, 'no write, no enqueue for the cancelled-from-returned order');
  await vm.runInContext(`App.orders.reopenStoreOrder('o-canc')`, ctx);
  assert.equal(vm.runInContext(`storeOrders[1].status`, ctx), 'new', 'cancelled still reopens');
  assert.equal(calls.outbox.length, 1);
  assert.equal(calls.outbox[0].to, 'new');
});

test('renderStoreOrders: the deadline badge and the returned option appear on delivered rows only', () => {
  const ctx = loadDomWorldRet();
  const StoreFB = require(path.join(ROOT, 'firebase-store.js'));
  ctx.window.StoreFBFactory = StoreFB;
  const fiveDays = retOrder({ id: 'o-5d' });
  const twentyDays = retOrder({ id: 'o-20d', deliveredAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString() });
  const transit = retOrder({ id: 'o-tr', status: 'in_transit', deliveredAt: null });
  const ret = retOrder({ id: 'o-ret', status: 'returned' });
  const fresh = retOrder({ id: 'o-new', status: 'new', deliveredAt: null });
  vm.runInContext('storeShipping = []; storeOrders = [' + [fiveDays, twentyDays, transit, ret, fresh].map((o) => JSON.stringify(o)).join(',') + '];', ctx);
  vm.runInContext('App.orders.renderStoreOrders()', ctx);
  const html = ctx._els.storeOrdList.innerHTML;
  assert.ok(html.includes('قابل للاسترجاع — باقي 9 أيام'), '5 days in: 9 days left, got: ' + html.slice(0, 500));
  assert.ok(html.includes('انتهت المهلة'), '20 days in: the window is over');
  assert.ok(html.includes('<option value="returned">مرتجع</option>'), 'delivered rows offer "مرتجع"');
  const transitRow = html.split('o-tr')[1].split('</tr>')[0];
  assert.ok(!transitRow.includes('value="returned"'), 'an in_transit row never offers a return');
  // The report strip counts the returned order, and the undelivered
  // list excludes it (it was delivered, then returned).
  const report = ctx._els.storeOrdReport.innerHTML;
  assert.ok(report.includes('مرتجع'), 'the report strip has a returned counter');
  const undel = ctx._els.storeUndelList.innerHTML;
  assert.ok(!undel.includes('o-ret'), 'the returned order is not "undelivered"');
  assert.ok(undel.includes('o-new'), 'the new order is still undelivered');
});
