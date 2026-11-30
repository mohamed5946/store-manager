// 1.1.6 Step 0: customers live in js/customers.js — the
// App.customers namespace must exist with its named functions after load.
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

test('customers.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'customers.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/customers.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.customers exists with its named functions after load', () => {
  const ctx = loadModules();
  const customers = vm.runInContext('App.customers', ctx);
  assert.equal(typeof customers, 'object', 'App.customers must exist');
  for (const fn of ['render', 'openCustomer', 'editCustomer', 'saveCustomer', 'deleteCustomer', 'openCustomerHistory', 'openCustomerProfile', 'storeCustomer', 'storeCustomerKey', 'cancelledStoreCustomers', 'formatFbDate', 'formatFbDateStr', 'storeShipName', 'storeInventoryAvailable', 'storeDiscount']) {
    assert.equal(typeof customers[fn], 'function', 'App.customers.' + fn + ' must be a function');
  }
});

// ---- 1.1.8 item 19: every customer row opens the unified profile ----
function seedRCustsWorld(ctx) {
  const cList = { innerHTML: '' };
  ctx.$ = (id) => (id === 'cList' ? cList : id === 'custSearch' ? { value: '' } : null);
  ctx.curr = (n) => 'C' + (n || 0);
  ctx.icOrDot = () => '';
  ctx.es = (ico, text) => text;
  ctx.requestAnimationFrame = () => {};
  ctx.initQuickEdits = () => {};
  vm.runInContext(`customers = [
    { id: 'c1', name: 'أحمد', phone: '01551234567', email: 'a@test', address: 'القاهرة' },
  ];
  sales = [{ id: 's1', customerId: 'c1', total: 500, payStatus: 'paid', date: '2026-11-20T12:00:00', invNum: 'INV-0001' }];
  returns = [];
  storeOrders = [
    { id: 'o1', clientOrderId: 'o1', status: 'delivered', paymentStatus: 'cod_pending', amountDue: 400, total: 400, createdAt: '2026-11-26T10:00:00.000Z', customerName: 'سمير', customerPhone: '01099998888' },
    { id: 'o2', clientOrderId: 'o2', status: 'cancelled', paymentStatus: 'cod_pending', amountDue: 150, total: 150, createdAt: '2026-11-27T10:00:00.000Z', customerName: 'ليلى', customerPhone: '01122223333' },
  ];`, ctx);
  return cList;
}

test('rCusts: the local, derived and cancelled rows all open the unified profile by name click', () => {
  const ctx = loadModules();
  const cList = seedRCustsWorld(ctx);
  vm.runInContext('App.customers.render()', ctx);
  const html = cList.innerHTML;
  assert.ok(html.includes(`data-eh-click="openCustomerProfile" data-a0="local:c1"`), 'the local row opens the profile, got: ' + html);
  assert.ok(html.includes(`data-eh-click="openCustomerProfile" data-a0="store:ph:201099998888"`), 'the derived store row opens the profile by store key');
  assert.ok(html.includes(`data-eh-click="openCustomerProfile" data-a0="store:ph:201122223333"`), 'the cancelled row opens the profile too');
  assert.ok(!html.includes('openCustHistory'), 'no row routes to the old local-only history any more');
});

test('rCusts: the derived store row has no edit or delete button', () => {
  const ctx = loadModules();
  const cList = seedRCustsWorld(ctx);
  vm.runInContext('App.customers.render()', ctx);
  const html = cList.innerHTML;
  const derivedRow = html.split('سمير')[1];
  assert.ok(derivedRow, 'the derived row exists');
  assert.ok(!derivedRow.includes('editCust'), 'no edit on a derived row');
  assert.ok(!derivedRow.includes('delCust'), 'no delete on a derived row');
  assert.ok(html.includes(`data-eh-click="editCust" data-a0="c1"`), 'the local row still has its edit button');
});
