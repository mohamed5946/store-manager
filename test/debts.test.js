// 1.1.8 item 11 — the debts page (js/debts.js): routing of
// "mark paid" (local vs store), the automatic cod_paid flip on
// completion, pending-sync detection, owner-only write-off, and
// the no-phone call/WhatsApp guards. No Firebase, no DOM: the
// modules load in a stub-DOM vm world in the real browser order.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'debts'];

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
  const registry = {};
  const document = {
    getElementById: (id) => (registry[id] ? registry[id] : null),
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
    curr: (n) => (parseFloat(n) || 0).toFixed(2) + ' ج.م',
    escHtml: (s) => String(s == null ? '' : s),
    toast: () => {},
    logActivity: () => {},
    confirmAction: async () => true,
    draftCall: () => {}, draftWhatsApp: () => {},
    showStoreOrderDetail: () => {}, nav: () => {},
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = { saveSale: async (s) => s };
  vm.createContext(ctx);
  return { ctx, registry, store, makeEl };
}

function loadModules() {
  const w = makeWorld();
  for (const m of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, w.ctx, { filename: 'js/' + m + '.js' });
  }
  // diagnostics.js brings its own toast (needs SFX + the toast DOM
  // node) — replace it with a silent stub after load, like the
  // other vm worlds do implicitly by never calling it.
  w.ctx.toast = () => {};
  w.ctx.SFX = { success() {}, error() {}, notify() {}, print() {} };
  return w;
}

function seedWorld(w, opts) {
  const o = opts || {};
  // A local unpaid invoice + a delivered-but-unpaid store order.
  vm.runInContext('sales = ' + JSON.stringify(o.sales || [
    { id: 'L1', source: 'local', payStatus: 'unpaid', total: 800, date: '2026-11-29', customerId: 'c1', customerName: 'أحمد' },
  ]) + ';', w.ctx);
  vm.runInContext('customers = ' + JSON.stringify(o.customers || [
    { id: 'c1', name: 'أحمد', phone: '01557887719' },
  ]) + ';', w.ctx);
  vm.runInContext('storeOrders = ' + JSON.stringify(o.storeOrders || [
    { id: 'o2', status: 'delivered', paymentStatus: 'cod_pending', total: 1500, amountDue: 1500, createdAt: '2026-11-29T09:00:00Z', deliveredAt: '2026-11-29T09:00:00Z', customer: { name: 'منى', phone: '01511112222' }, items: [{ productId: 'p1', name: 'لمبة', price: 1500, qty: 1 }] },
  ]) + ';', w.ctx);
  vm.runInContext('returns = []; expenses = []; products = [{ id: "p1", name: "لمبة", costPrice: 100 }]; storeProducts = []; storeInventoryMap = {}; storeAttempts = []; storeDrafts = []; orders = []; suppliers = []; purchases = []; cfg = {}; storeCache = { outbox: [] };', w.ctx);
}

test('debts.js passes node --check', () => {
  const r = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'debts.js')], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, 'js/debts.js fails node --check:\n' + (r.stderr || r.stdout || ''));
});

test('App.debts exists with its named functions after load', () => {
  const w = loadModules();
  const d = vm.runInContext('App.debts', w.ctx);
  for (const fn of ['render', 'recordDebtPayment', 'hasPendingPayment', 'writeOffDebtFromPage', 'payDebtInvoice', 'toggleDebtGroup', 'debtGroupsData']) {
    assert.equal(typeof d[fn], 'function', 'App.debts.' + fn + ' missing');
  }
});

test('pay a local invoice in full: markSalePaid stamps paidAt, keeps the date and the items (no stock movement)', async () => {
  const w = loadModules();
  seedWorld(w);
  const d = vm.runInContext('App.debts', w.ctx);
  const r = await d.recordDebtPayment({ kind: 'local', id: 'L1' }, 800);
  assert.equal(r.state, 'paid');
  assert.equal(r.amount, 800);
  const sale = vm.runInContext('sales.find(x => x.id === "L1")', w.ctx);
  assert.equal(sale.payStatus, 'paid');
  assert.ok(sale.paidAt, 'paidAt is stamped');
  assert.equal(sale.paidAtAmount, 800);
  assert.equal(sale.date, '2026-11-29', 'the invoice date never moves');
  assert.equal(sale.items, undefined, 'the local fixture has no items; the sale object is the saved copy');
});

test('pay a local invoice partially: stays partial, paidAt is stamped too', async () => {
  const w = loadModules();
  seedWorld(w);
  const d = vm.runInContext('App.debts', w.ctx);
  const r = await d.recordDebtPayment({ kind: 'local', id: 'L1' }, 300);
  assert.equal(r.state, 'partial');
  assert.equal(r.amount, 300);
  const sale = vm.runInContext('sales.find(x => x.id === "L1")', w.ctx);
  assert.equal(sale.payStatus, 'partial');
  assert.equal(sale.partialAmt, 300);
  assert.ok(sale.paidAt, 'a partial payment stamps paidAt as well');
});

test('pay a store order partially: the COD row only — the order is NOT flipped to cod_paid yet', async () => {
  const w = loadModules();
  seedWorld(w);
  const flips = [];
  w.ctx.setStoreOrderPayment = async (id, from, to) => { flips.push([id, from, to]); };
  const d = vm.runInContext('App.debts', w.ctx);
  const r = await d.recordDebtPayment({ kind: 'store', orderId: 'o2' }, 500);
  assert.equal(r.state, 'partially-paid');
  assert.equal(flips.length, 0, 'no flip before completion');
  const debts = vm.runInContext('App.sales.loadCodDebts()', w.ctx);
  assert.equal(debts[0].paid, 500);
  assert.equal(debts[0].state, 'partially-paid');
});

test('pay a store order in full: the COD row closes AND the order flips to cod_paid through the outbox', async () => {
  const w = loadModules();
  seedWorld(w);
  const flips = [];
  w.ctx.setStoreOrderPayment = async (id, from, to) => { flips.push([id, from, to]); };
  const d = vm.runInContext('App.debts', w.ctx);
  await d.recordDebtPayment({ kind: 'store', orderId: 'o2' }, 500);
  const r = await d.recordDebtPayment({ kind: 'store', orderId: 'o2' }, 1000);
  assert.equal(r.state, 'paid');
  assert.deepEqual(flips, [['o2', 'cod_pending', 'cod_paid']]);
  const debts = vm.runInContext('App.sales.loadCodDebts()', w.ctx);
  assert.equal(debts[0].state, 'paid');
});

test('a zero amount is refused; an overpayment is capped at the remainder (recordCodPayment contract)', async () => {
  const w = loadModules();
  seedWorld(w);
  const d = vm.runInContext('App.debts', w.ctx);
  const zero = await d.recordDebtPayment({ kind: 'store', orderId: 'o2' }, 0);
  assert.equal(zero.error, 'amount');
  const over = await d.recordDebtPayment({ kind: 'store', orderId: 'o2' }, 99999);
  assert.equal(over.state, 'paid');
  assert.equal(over.amount, 1500);
});

test('hasPendingPayment: pending/retrying outbox entries report pending, failed reports failed, none reports null', () => {
  const w = loadModules();
  seedWorld(w);
  const d = vm.runInContext('App.debts', w.ctx);
  assert.equal(d.hasPendingPayment('o2'), null);
  w.ctx.App.sync.getSyncStatus = () => ({ outboxEntries: [{ kind: 'order-payment', orderId: 'o2', state: 'pending' }] });
  assert.equal(d.hasPendingPayment('o2'), 'pending');
  w.ctx.App.sync.getSyncStatus = () => ({ outboxEntries: [{ kind: 'order-payment', orderId: 'o2', state: 'retrying' }] });
  assert.equal(d.hasPendingPayment('o2'), 'pending');
  w.ctx.App.sync.getSyncStatus = () => ({ outboxEntries: [{ kind: 'order-payment', orderId: 'o2', state: 'failed' }] });
  assert.equal(d.hasPendingPayment('o2'), 'failed');
  w.ctx.App.sync.getSyncStatus = () => ({ outboxEntries: [{ kind: 'order-status', orderId: 'o2', state: 'pending' }] });
  assert.equal(d.hasPendingPayment('o2'), null, 'other outbox kinds do not count');
});

test('write-off is owner-only: a sales-manager is refused, the owner writes off with a reason', async () => {
  const w = loadModules();
  seedWorld(w);
  const d = vm.runInContext('App.debts', w.ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "sales-manager", email: "sm@store.test", permissions: { pages: ["debts"], actions: ["debts.collect"] } })', w.ctx);
  const denied = await d.writeOffDebtFromPage('o2');
  assert.equal(denied.error, 'forbidden');
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', w.ctx);
  w.registry['woReason_o2'] = w.makeEl();
  w.registry['woReason_o2'].value = 'عميل مش هيرد';
  // rDebts' $() reads the registry through document.getElementById
  w.ctx.$ = (id) => w.registry[id] || null;
  const ok = await d.writeOffDebtFromPage('o2');
  assert.equal(ok.debt.state, 'written-off');
  const debts = vm.runInContext('App.sales.loadCodDebts()', w.ctx);
  assert.equal(debts[0].state, 'written-off');
});

test('rDebts renders groups with open invoices and disables call/WhatsApp for a customer with no phone', () => {
  const w = loadModules();
  seedWorld(w, {
    sales: [{ id: 'L9', source: 'local', payStatus: 'unpaid', total: 100, date: '2026-11-29', customerId: 'c9', customerName: 'من غير تليفون' }],
    customers: [{ id: 'c9', name: 'من غير تليفون', phone: '' }],
    storeOrders: [],
  });
  for (const id of ['debtGroups', 'debtSummary', 'debtPending']) w.registry[id] = w.makeEl();
  w.registry.debtSearch = w.makeEl();
  w.registry.debtFilter = w.makeEl();
  w.ctx.$ = (id) => w.registry[id] || null;
  vm.runInContext('App.debts.render()', w.ctx);
  const html = w.registry.debtGroups.innerHTML;
  assert.ok(html.includes('من غير تليفون'), 'the group renders');
  assert.ok(html.includes('مفيش تليفون مسجّل'), 'the missing-phone note shows');
  assert.ok(html.includes('disabled'), 'call/WhatsApp are disabled without a phone');
  assert.ok(w.registry.debtSummary.innerHTML.includes('100.00'), 'the summary total shows the open debt');
});

// M8: the debts page staggers its groups after every render (the
// shared list animation), like every other list page.
test('rDebts (M8): calls staggerRows on the groups container after render', () => {
  const w = loadModules();
  seedWorld(w, {
    sales: [{ id: 'L9', source: 'local', payStatus: 'unpaid', total: 100, date: '2026-11-29', customerId: 'c9', customerName: 'من غير تليفون' }],
    customers: [{ id: 'c9', name: 'من غير تليفون', phone: '' }],
    storeOrders: [],
  });
  for (const id of ['debtGroups', 'debtSummary', 'debtPending']) w.registry[id] = w.makeEl();
  w.registry.debtSearch = w.makeEl();
  w.registry.debtFilter = w.makeEl();
  w.ctx.$ = (id) => w.registry[id] || null;
  const staggered = [];
  w.ctx.staggerRows = (host) => { staggered.push(host); };
  vm.runInContext('App.debts.render()', w.ctx);
  assert.equal(staggered.length, 1, 'staggerRows runs once per render');
  assert.equal(staggered[0], w.registry.debtGroups, 'it staggers the groups container');
});
