// 1.1.8 item 21 — the day-close report (js/daily-close.js):
// snapshot numbers, the local archive, the owner/admin gate, the
// re-close confirmation keeping the old snapshot as a previous
// version, and the print-window blocked handling. No Firebase, no
// DOM: the modules load in a stub-DOM vm world.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'daily-close'];

function makeWorld() {
  const store = {};
  const printedWindows = [];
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
    // core.js fmt (used by the print sheet); the vm world does not
    // load core.js, so mirror it here.
    fmt: (n) => parseFloat(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    toast: () => {},
    logActivity: () => {},
    confirmAction: async () => true,
    // core.js printWindowAfterLoad (CSP §7.0): the vm world does not
    // load core.js, so mirror it here — the opener prints at once
    // (no load event / timer in the stub world) and records the call.
    printedWindows,
    printWindowAfterLoad: (pw) => { printedWindows.push(pw); if (pw && typeof pw.print === 'function') pw.print(); },
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  vm.createContext(ctx);
  return { ctx, registry, store, makeEl, printedWindows };
}

function loadModules() {
  const w = makeWorld();
  for (const m of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, w.ctx, { filename: 'js/' + m + '.js' });
  }
  w.ctx.toast = () => {};
  w.ctx.SFX = { success() {}, error() {}, notify() {}, print() {} };
  w.ctx.$ = (id) => w.registry[id] || null;
  // A loaded module defines its own confirmAction (DOM modal) —
  // re-assert the auto-confirm stub after load.
  w.ctx.confirmAction = async () => true;
  return w;
}

function todayStr() { return new Date().toISOString().split('T')[0]; }
function daysAgoStr(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().split('T')[0];
}

function seedJ9(w) {
  const today = todayStr();
  const old = daysAgoStr(9);
  vm.runInContext('sales = ' + JSON.stringify([
    { id: 'L9', source: 'local', payStatus: 'paid', total: 2000, date: today, items: [{ productId: 'p1', name: 'لمبة', price: 200, qty: 10, subtotal: 2000, unitCost: 100 }] },
    { id: 'L10', source: 'local', payStatus: 'unpaid', total: 1000, date: today, customerId: 'c1', customerName: 'آجل' },
  ]) + ';', w.ctx);
  vm.runInContext('customers = [{ id: "c1", name: "آجل", phone: "01500000000" }];', w.ctx);
  vm.runInContext('storeOrders = ' + JSON.stringify([
    { id: 'o9', status: 'delivered', paymentStatus: 'cod_paid', total: 3000, amountDue: 3000, createdAt: today + 'T10:00:00Z', deliveredAt: today + 'T10:00:00Z', customer: { name: 'منى', phone: '01511112222' }, items: [{ productId: 'p2', name: 'سلك', price: 600, qty: 5, subtotal: 3000, unitCost: 200 }] },
    { id: 'o-old', status: 'delivered', paymentStatus: 'cod_paid', total: 700, amountDue: 700, createdAt: old + 'T10:00:00Z', deliveredAt: old + 'T10:00:00Z', customer: { name: 'قديم', phone: '01533334444' }, items: [{ productId: 'p1', name: 'لمبة', price: 700, qty: 1, subtotal: 700, unitCost: 100 }] },
  ]) + ';', w.ctx);
  // The old order's COD row already exists (it was cod_pending when
  // delivered, then paid): its history is the +700 event for today.
  vm.runInContext('localStorage.setItem("sb_coddebts_v1", ' + JSON.stringify(JSON.stringify([
    { orderId: 'o-old', sourceOrderId: 'o-old', customerName: 'قديم', phone: '01533334444', amountDue: 700, paid: 700, state: 'paid', history: [{ type: 'paid', amount: 700, at: today + 'T08:00:00Z' }] },
  ])) + ');', w.ctx);
  vm.runInContext('returns = [{ returnType: "sale", total: 200, date: "' + today + '" }]; expenses = [{ amount: 300, date: "' + today + '" }]; products = [{ id: "p1", name: "لمبة", costPrice: 100 }, { id: "p2", name: "سلك", costPrice: 200 }]; storeProducts = []; storeInventoryMap = {}; storeAttempts = []; storeDrafts = []; orders = []; suppliers = []; purchases = []; cfg = {}; storeCache = { outbox: [] };', w.ctx);
}

test('daily-close.js passes node --check', () => {
  const r = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'daily-close.js')], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, 'js/daily-close.js fails node --check:\n' + (r.stderr || r.stdout || ''));
});

test('App.dailyClose exists with its named functions after load', () => {
  const w = loadModules();
  const d = vm.runInContext('App.dailyClose', w.ctx);
  for (const fn of ['renderCard', 'renderArchive', 'snapshot', 'closeDay', 'print', 'reprint', 'loadArchive', 'saveArchive']) {
    assert.equal(typeof d[fn], 'function', 'App.dailyClose.' + fn + ' missing');
  }
});

test('snapshot (J9): realised 5000, collected 5700, credit 1000, net 5200', () => {
  const w = loadModules();
  seedJ9(w);
  const d = vm.runInContext('App.dailyClose', w.ctx);
  const snap = d.snapshot(todayStr());
  assert.equal(snap.realised, 5000);
  assert.equal(snap.collected, 5700);
  assert.equal(snap.credit, 1000);
  assert.equal(snap.returnsSale, 200);
  assert.equal(snap.expenses, 300);
  assert.equal(snap.net, 5200);
  assert.equal(snap.profit, 2700); // 5000 - 2000 cogs - 300
});

test('closeDay: the owner closes the day into the local archive; a second close keeps the old snapshot as a previous version', async () => {
  const w = loadModules();
  seedJ9(w);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', w.ctx);
  const d = vm.runInContext('App.dailyClose', w.ctx);
  const today = todayStr();
  const r1 = await d.closeDay(today);
  assert.ok(!r1.error, 'first close succeeds: ' + JSON.stringify(r1));
  assert.equal(r1.snapshot.net, 5200);
  let arch = d.loadArchive();
  assert.ok(arch[today], 'the day is archived');
  assert.equal(arch[today].history.length, 0);
  const r2 = await d.closeDay(today); // confirmAction stub returns true
  assert.ok(!r2.error, 're-close with owner confirmation succeeds');
  arch = d.loadArchive();
  assert.equal(arch[today].history.length, 1, 'the old snapshot is kept as a previous version, never deleted');
  assert.equal(arch[today].history[0].net, 5200);
});

test('closeDay: a sales-manager cannot close a day (owner/admin only)', async () => {
  const w = loadModules();
  seedJ9(w);
  vm.runInContext('App.team.setMyPermissions({ role: "sales-manager", email: "sm@store.test", permissions: { pages: ["debts"], actions: ["debts.collect"] } })', w.ctx);
  const d = vm.runInContext('App.dailyClose', w.ctx);
  const r = await d.closeDay(todayStr());
  assert.equal(r.error, 'forbidden');
  assert.equal(Object.keys(d.loadArchive()).length, 0);
});

test('print: a blocked popup returns false; an open window returns true and the sheet carries totals only', () => {
  const w = loadModules();
  const d = vm.runInContext('App.dailyClose', w.ctx);
  const snap = { date: todayStr(), realised: 5000, realisedCount: 2, collected: 5700, paymentEventCount: 1, credit: 1000, creditCount: 1, prepaid: 0, returnsSale: 200, returnCount: 1, expenses: 300, expenseCount: 1, net: 5200, profit: 2700, approximate: false, partialSync: false, codLocalOnly: true };
  w.ctx.open = () => null;
  assert.equal(d.print(todayStr(), snap), false);
  let written = '';
  w.ctx.open = () => ({ document: { write: (h) => { written += h; }, close: () => {} } });
  assert.equal(d.print(todayStr(), snap), true);
  assert.ok(written.includes('5,200.00'), 'the net is on the sheet');
  assert.ok(!written.includes('015'), 'no phone numbers on the sheet');
  assert.ok(!written.includes('منى'), 'no customer names on the sheet');
  assert.equal(w.printedWindows.length, 1, 'the opener prints the window (CSP §7.0: no inline script in the doc)');
});

test('reprint: a closed day prints again from the archive; an unknown day refuses', () => {
  const w = loadModules();
  seedJ9(w);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', w.ctx);
  const d = vm.runInContext('App.dailyClose', w.ctx);
  const today = todayStr();
  w.ctx.open = () => ({ document: { write: () => {}, close: () => {} } });
  assert.equal(d.reprint(today), false, 'nothing archived yet');
  return d.closeDay(today).then(() => {
    assert.equal(d.reprint(today), true, 'the archived day reprints');
  });
});

// B2 wiring: the snapshot passes the COD rows into buildDailyClose,
// so a partial payment on the delivery day is collected and the
// credit is only the remainder (the old wiring swallowed the
// payment and showed the full amount as credit).
test('snapshot (B2): partial COD payment on the delivery day — collected 300, credit 500', () => {
  const w = loadModules();
  const today = todayStr();
  vm.runInContext('sales = [];', w.ctx);
  vm.runInContext('customers = [];', w.ctx);
  vm.runInContext('storeOrders = ' + JSON.stringify([
    { id: 'o5', status: 'delivered', paymentStatus: 'cod_pending', total: 800, amountDue: 800, createdAt: today + 'T09:00:00Z', deliveredAt: today + 'T09:00:00Z', customer: { name: 'جزئي', phone: '01555556666' }, items: [{ productId: 'p1', name: 'لمبة', price: 800, qty: 1, subtotal: 800, unitCost: 100 }] },
  ]) + ';', w.ctx);
  vm.runInContext('localStorage.setItem("sb_coddebts_v1", ' + JSON.stringify(JSON.stringify([
    { orderId: 'o5', sourceOrderId: 'o5', customerName: 'جزئي', phone: '01555556666', amountDue: 800, paid: 300, state: 'partially-paid', history: [{ type: 'partial', amount: 300, at: today + 'T11:00:00Z' }] },
  ])) + ');', w.ctx);
  vm.runInContext('returns = []; expenses = []; products = [{ id: "p1", name: "لمبة", costPrice: 100 }]; storeProducts = []; storeInventoryMap = {}; storeAttempts = []; storeDrafts = []; orders = []; suppliers = []; purchases = []; cfg = {}; storeCache = { outbox: [] };', w.ctx);
  const d = vm.runInContext('App.dailyClose', w.ctx);
  const snap = d.snapshot(today);
  assert.equal(snap.realised, 0, 'a pending delivery realises nothing');
  assert.equal(snap.collected, 300, 'the partial payment is collected today');
  assert.equal(snap.credit, 500, 'credit is the remainder after the partial payment');
  assert.equal(snap.creditCount, 1);
});
