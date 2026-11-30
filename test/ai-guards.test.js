// Item 6 — D10 guards (§10 test 6-part + updateStockOnly).
// setStoreOrderStatus refuses without permission / unresolved
// permissions / a forbidden transition; updateStockOnly refuses
// below-reserved stock and never touches price.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const StoreFBFactory = require(path.join(ROOT, 'firebase-store.js'));

function makeEl() {
  return {
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, textContent: '', innerHTML: '', value: '', checked: false, disabled: false,
    setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
    offsetWidth: 0, clientWidth: 0, clientHeight: 0,
    remove() {}, click() {}, focus() {}, closest() { return null; },
  };
}

function makeWorld() {
  const els = {};
  const document = {
    getElementById: (id) => (els[id] || (els[id] = makeEl())),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: () => makeEl(),
    createTextNode: (t) => ({ textContent: t }),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl(),
  };
  const ctx = {
    console, setTimeout, clearTimeout, Date, document,
    window: null, navigator: {}, location: { href: '' },
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.window.addEventListener = () => {};
  ctx.$ = (id) => (els[id] || (els[id] = makeEl()));
  vm.createContext(ctx);
  return ctx;
}

function loadOrdersWorld() {
  const ctx = makeWorld();
  const toasts = [];
  const logs = [];
  const outbox = [];
  const rerenders = [];
  ctx.toast = (msg) => { toasts.push(String(msg)); };
  ctx.logActivity = (action, detail) => { logs.push(action + ' ' + detail); };
  ctx.enqueueOutbox = async (entry) => { outbox.push(entry); return { ok: true }; };
  ctx.updateCachedOrder = () => {};
  ctx.rStoreOrders = () => { rerenders.push(1); };
  ctx.rRets = () => {};
  ctx.rCusts = () => {};
  ctx.storeOrders = [{ id: 'ord-1', status: 'new', total: 500 }];
  ctx.orders = [];
  ctx.myPermissions = { role: 'owner', pages: ['orders'], actions: ['orders.changeStatus'] };
  ctx.can = (a) => !!(ctx.myPermissions && ctx.myPermissions.actions && ctx.myPermissions.actions.includes(a));
  ctx.window.StoreFBFactory = StoreFBFactory;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'orders.js'), 'utf8'), ctx, { filename: 'js/orders.js' });
  // The real rStoreOrders renders; replace it with the recorder.
  vm.runInContext('rStoreOrders = function(){ __rerenders.push(1); };', ctx);
  ctx.__rerenders = rerenders;
  return { ctx, toasts, logs, outbox, rerenders };
}

test('guard: myPermissions === null → refuse, no outbox, status unchanged', async () => {
  const w = loadOrdersWorld();
  w.ctx.myPermissions = null;
  await vm.runInContext('setStoreOrderStatus("ord-1", "new", "accepted")', w.ctx);
  assert.equal(w.ctx.storeOrders[0].status, 'new', 'the optimistic edit must not happen');
  assert.equal(w.outbox.length, 0, 'nothing enqueued');
  assert.equal(w.rerenders.length, 1, 'the list re-renders so the select snaps back');
  assert.ok(w.toasts.some((t) => t.includes('مش مسموح')), 'refusal toast, got: ' + w.toasts.join('|'));
  assert.ok(w.logs.some((l) => l.startsWith('order-status-denied')), 'diagnostics record the refusal');
});

test('guard: member without orders.changeStatus → refuse', async () => {
  const w = loadOrdersWorld();
  w.ctx.myPermissions = { role: 'sales-manager', pages: ['orders'], actions: [] };
  await vm.runInContext('setStoreOrderStatus("ord-1", "new", "accepted")', w.ctx);
  assert.equal(w.ctx.storeOrders[0].status, 'new');
  assert.equal(w.outbox.length, 0);
});

test('guard: forbidden transition (new → delivered) → refuse', async () => {
  const w = loadOrdersWorld();
  await vm.runInContext('setStoreOrderStatus("ord-1", "new", "delivered")', w.ctx);
  assert.equal(w.ctx.storeOrders[0].status, 'new', 'new → delivered is not in ORDER_TRANSITIONS');
  assert.equal(w.outbox.length, 0);
  assert.ok(w.toasts.some((t) => t.includes('مش مسموح')), 'got: ' + w.toasts.join('|'));
});

test('guard: allowed transition (new → accepted) still goes through', async () => {
  const w = loadOrdersWorld();
  await vm.runInContext('setStoreOrderStatus("ord-1", "new", "accepted")', w.ctx);
  assert.equal(w.ctx.storeOrders[0].status, 'accepted');
  assert.equal(w.outbox.length, 1);
  assert.deepEqual(
    { kind: w.outbox[0].kind, orderId: w.outbox[0].orderId, from: w.outbox[0].from, to: w.outbox[0].to },
    { kind: 'order-status', orderId: 'ord-1', from: 'new', to: 'accepted' });
});

function loadProductsWorld() {
  const ctx = makeWorld();
  const toasts = [];
  const writes = [];
  ctx.toast = (msg) => { toasts.push(String(msg)); };
  ctx.storeInventoryMap = { p1: { stock: 10, reserved: 3 } };
  ctx.products = [{ id: 'p1', name: 'سكر', price: 50, stock: 10 }];
  ctx.window.StoreFB = { auditedWrite: async (args) => { writes.push(args); return { ok: true }; } };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'products.js'), 'utf8'), ctx, { filename: 'js/products.js' });
  return { ctx, toasts, writes };
}

test('updateStockOnly: below reserved → refuse, no write', async () => {
  const w = loadProductsWorld();
  const res = await vm.runInContext('updateStockOnly("p1", 2)', w.ctx);
  assert.deepEqual({ ok: res.ok, reason: res.reason }, { ok: false, reason: 'below-reserved' });
  assert.equal(w.writes.length, 0, 'no audited write happened');
  assert.ok(w.toasts.some((t) => t.includes('المحجوزة')), 'got: ' + w.toasts.join('|'));
});

test('updateStockOnly: valid qty → stock + reserved + inStock, never price', async () => {
  const w = loadProductsWorld();
  const res = await vm.runInContext('updateStockOnly("p1", 5)', w.ctx);
  assert.equal(res.ok, true);
  assert.equal(w.writes.length, 1);
  const call = w.writes[0];
  // The write object comes from the vm realm: compare via JSON so
  // the prototype difference does not fail the assertion.
  const plain = (o) => JSON.parse(JSON.stringify(o));
  assert.deepEqual(plain(call.writes['inventory/p1']), { stock: 5, reserved: 3 }, 'both ints, per the create rule');
  assert.deepEqual(plain(call.writes['products/p1']), { inStock: true });
  assert.equal(call.operation, 'stock_update');
  assert.ok(!JSON.stringify(call.writes).includes('price'), 'no price or costPrice anywhere in the write');
  assert.ok(!JSON.stringify(call.writes).includes('costPrice'));
  // Stock equal to reserved → out of stock.
  const res2 = await vm.runInContext('updateStockOnly("p1", 3)', w.ctx);
  assert.equal(res2.ok, true);
  assert.deepEqual(plain(w.writes[1].writes['products/p1']), { inStock: false });
});

test('updateStockOnly: invalid qty → refuse, no write', async () => {
  const w = loadProductsWorld();
  for (const bad of ['-1', 'abc', '']) {
    const res = await vm.runInContext('updateStockOnly("p1", ' + JSON.stringify(bad) + ')', w.ctx);
    assert.equal(res.ok, false, 'qty ' + JSON.stringify(bad));
    assert.equal(res.reason, 'invalid-qty');
  }
  assert.equal(w.writes.length, 0);
});
