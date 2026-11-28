// 1.1.6 Step 0: sales live in js/sales.js — the App.sales namespace
// must exist with its named functions after load.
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

test('sales.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'sales.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/sales.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.sales exists with its named functions after load', () => {
  const ctx = loadModules();
  const sales = vm.runInContext('App.sales', ctx);
  assert.equal(typeof sales, 'object', 'App.sales must exist');
  for (const fn of ['render', 'renderDashboard', 'renderStoreDashboard', 'calculateProfit', 'renderStoreProfit', 'calculateDebt', 'renderMonthly', 'setSalesPeriod', 'renderSalesByPeriod', 'renderPurchases', 'renderSuppliers', 'openSupplierHistory', 'renderReturns', 'renderExpenses', 'openSale', 'editSale', 'saveSale', 'deleteSale', 'printInvoice', 'printPurchInvoice', 'printQuote', 'openQuote', 'convertQuoteToSale', 'exportSalesCSV', 'animateCounters', 'drawCurveChart', 'drawDonut', 'showMissingCostList', 'buildCodDebts', 'loadCodDebts', 'saveCodDebts', 'recordCodPayment', 'writeOffCodDebt', 'syncCodDebts', 'showCodDebts', 'showSourceSplit']) {
    assert.equal(typeof sales[fn], 'function', 'App.sales.' + fn + ' must be a function');
  }
});

// ---- Task 2: COD debt lifecycle ----
// A delivered-but-unpaid COD sale is a debt row: created -> paid |
// partially-paid | written-off (owner action, reason, logged);
// cancellation after delivery voids it with a reversing entry.
function codFeed() {
  return {
    projected: [
      { orderId: 'ORD-A', sourceOrderId: 'fs-A', customerName: 'أحمد', phone: '201557887719', amountDue: 230, status: 'delivered', paymentStatus: 'cod_pending', codDebt: true },
    ],
    excluded: [],
  };
}

test('buildCodDebts creates a created row for a delivered-unpaid COD order', () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.sales', ctx);
  const debts = s.buildCodDebts(codFeed(), []);
  assert.equal(debts.length, 1);
  assert.equal(debts[0].orderId, 'ORD-A');
  assert.equal(debts[0].state, 'created');
  assert.equal(debts[0].paid, 0);
  assert.equal(debts[0].amountDue, 230);
  assert.equal(debts[0].history[0].type, 'created');
  // A second build does not duplicate the row.
  assert.equal(s.buildCodDebts(codFeed(), debts).length, 1);
});

test('recordCodPayment moves created -> partially-paid -> paid, clamping overpay', () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.sales', ctx);
  let debts = s.buildCodDebts(codFeed(), []);
  let r = s.recordCodPayment(debts, 'ORD-A', 100);
  assert.equal(r.debt.state, 'partially-paid');
  assert.equal(r.debt.paid, 100);
  assert.equal(r.debt.history.length, 2);
  r = s.recordCodPayment(debts, 'ORD-A', 500);
  assert.equal(r.debt.state, 'paid');
  assert.equal(r.debt.paid, 230, 'overpay clamps to the remaining amount');
  r = s.recordCodPayment(debts, 'ORD-A', 10);
  assert.equal(r.error, 'closed', 'a paid debt takes no more payments');
  // Zero is not a payment — checked against an OPEN debt (a closed
  // debt rejects first, whatever the amount).
  const fresh = s.buildCodDebts(codFeed(), []);
  r = s.recordCodPayment(fresh, 'ORD-A', 0);
  assert.equal(r.error, 'amount', 'zero is not a payment');
  r = s.recordCodPayment(debts, 'ORD-NOPE', 10);
  assert.equal(r.error, 'not-found');
});

test('writeOffCodDebt needs a reason and closes the row', () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.sales', ctx);
  let debts = s.buildCodDebts(codFeed(), []);
  let r = s.writeOffCodDebt(debts, 'ORD-A', '');
  assert.equal(r.error, 'reason');
  r = s.writeOffCodDebt(debts, 'ORD-A', 'العميل مش موجود');
  assert.equal(r.debt.state, 'written-off');
  assert.equal(r.debt.writeOffReason, 'العميل مش موجود');
  assert.equal(r.debt.history[r.debt.history.length - 1].type, 'written-off');
  r = s.recordCodPayment(debts, 'ORD-A', 10);
  assert.equal(r.error, 'closed', 'a written-off debt takes no payments');
});

test('buildCodDebts transitions: cod_paid -> paid, cancelled-after-delivery -> voided', () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.sales', ctx);
  const stored = s.buildCodDebts(codFeed(), []);
  // The order is now paid in full on the storefront.
  const paidFeed = codFeed();
  paidFeed.projected[0] = Object.assign({}, paidFeed.projected[0], { paymentStatus: 'cod_paid', codDebt: false });
  const afterPay = s.buildCodDebts(paidFeed, stored);
  assert.equal(afterPay[0].state, 'paid');
  assert.equal(afterPay[0].paid, 230);
  // A different debt, cancelled after delivery, is voided — never deleted.
  const stored2 = s.buildCodDebts(codFeed(), []);
  const cancFeed = { projected: [], excluded: [{ orderId: 'ORD-A', reason: 'cancelled' }] };
  const afterCancel = s.buildCodDebts(cancFeed, stored2);
  assert.equal(afterCancel.length, 1, 'the voided row is kept, with its history');
  assert.equal(afterCancel[0].state, 'voided');
  const rev = afterCancel[0].history[afterCancel[0].history.length - 1];
  assert.equal(rev.type, 'void');
  assert.equal(rev.amount, -230, 'reversing entry, linked to the original order');
});

test('COD debts persist across load/save', () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.sales', ctx);
  const debts = s.buildCodDebts(codFeed(), []);
  s.saveCodDebts(debts);
  const back = s.loadCodDebts();
  assert.equal(back.length, 1);
  assert.equal(back[0].orderId, 'ORD-A');
  assert.equal(back[0].state, 'created');
});

// ---- 1.1.6 Task 4c: cost gating in calcPr reports ----
// Without cost.view no cost/profit figure appears in any calcPr
// report — the cards, the donut, the per-product table, the store
// box, and the monthly table. Revenue and expenses still show, and
// the blanked totals must not let the cost be derived (net/gross/
// margin are blanked, not just the COGS card). With cost.view
// everything shows exactly as before.
const Y4C = new Date().getFullYear();
function seedCalcPrWorld(ctx) {
  const els = {
    prFrom: { value: '' }, prTo: { value: '' },
    prCards: { innerHTML: '' },
    prCoverage: { textContent: '' },
    prByProd: { innerHTML: '' },
    expSum: { innerHTML: '' },
    donutSvg: { innerHTML: '' },
    donutLabel: { textContent: '' },
    donutLegend: { innerHTML: '' },
    monthlyYear: { value: String(Y4C), innerHTML: '' },
    monthlyTbl: { innerHTML: '' },
    storeProfitBadge: { textContent: '' },
    storeProfitBody: { innerHTML: '' },
    debtList: { innerHTML: '', closest: () => null },
  };
  ctx.$ = (id) => els[id] || null;
  ctx.curr = (n) => 'C' + (n || 0);
  ctx.fmt = (n) => String(n || 0);
  ctx.icOrDot = () => '';
  ctx.es = (ico, text) => text;
  ctx.requestAnimationFrame = (fn) => { try { fn(); } catch (e) {} };
  vm.runInContext(`products = [
    { id: 'p1', name: 'لمبة', costPrice: 60, price: 100, stock: 10 },
  ];
  cfg = { currency: 'ج.م', lowStockLimit: 5 };
  sales = [];
  purchases = [];
  expenses = [ { id: 'e1', amount: 10, category: 'إيجار', date: '${Y4C}-01-05' } ];
  returns = [];
  orders = [];
  storeOrders = [];
  storeAttempts = [];
  customers = [];
  buildUnifiedFeed = () => ({ sales: [
    { id: 's1', date: '${Y4C}-01-10T12:00:00', total: 200, source: 'local',
      items: [ { productId: 'p1', qty: 2, unitPrice: 100, unitCost: 60, subtotal: 200 } ] }
  ], customers: [], products: products, missingCostCount: 0, missingCostLines: [] });`, ctx);
  return els;
}
function setNoCostMember(ctx) {
  vm.runInContext(`App.team.setMyPermissions({ role: 'customer-replies', email: 'cr@store.test',
    permissions: { pages: ['orders', 'customers', 'incomplete', 'feedback', 'profits'], actions: ['orders.view', 'orders.notes'] } })`, ctx);
}

test('calcPr: no cost.view → no cost/profit figure in cards, donut, per-product table, monthly table', () => {
  const ctx = loadModules();
  const els = seedCalcPrWorld(ctx);
  setNoCostMember(ctx);
  vm.runInContext('App.sales.calculateProfit()', ctx);
  // Cards: revenue 200 + expenses 10 show; COGS 120, gross 80,
  // net 70, margin 35 must not appear anywhere (a shown net would
  // let the cost be derived: cost = revenue - expenses - net).
  assert.ok(els.prCards.innerHTML.includes('data-count="200"'), 'revenue still shows, got: ' + els.prCards.innerHTML);
  assert.ok(els.prCards.innerHTML.includes('data-count="10"'), 'expenses still show');
  assert.ok(!els.prCards.innerHTML.includes('data-count="120"'), 'COGS 120 must not leak, got: ' + els.prCards.innerHTML);
  assert.ok(!els.prCards.innerHTML.includes('data-count="80"'), 'gross profit 80 must not leak');
  assert.ok(!els.prCards.innerHTML.includes('data-count="70"'), 'net profit 70 must not leak');
  assert.ok(!els.prCards.innerHTML.includes('data-count="35"'), 'margin 35 must not leak');
  assert.ok(els.prCards.innerHTML.includes('—'), 'blanked cards show a dash');
  // Donut: cleared, not drawn with a cost segment or a net label.
  assert.equal(els.donutSvg.innerHTML, '', 'donut has no segments without cost.view');
  assert.equal(els.donutLabel.textContent, '—', 'donut label is a dash');
  assert.equal(els.donutLegend.innerHTML, '', 'donut legend is empty');
  // Per-product table: revenue shows, cost + profit are dashes.
  assert.ok(els.prByProd.innerHTML.includes('C200'), 'product revenue still shows, got: ' + els.prByProd.innerHTML);
  assert.ok(!els.prByProd.innerHTML.includes('C120'), 'product cost 120 must not leak');
  assert.ok(!els.prByProd.innerHTML.includes('C80'), 'product profit 80 must not leak');
  // Monthly table: revenue + expenses show, COGS/net/margin blanked.
  assert.ok(els.monthlyTbl.innerHTML.includes('C200'), 'monthly revenue still shows, got: ' + els.monthlyTbl.innerHTML);
  assert.ok(els.monthlyTbl.innerHTML.includes('C10'), 'monthly expenses still show');
  assert.ok(!els.monthlyTbl.innerHTML.includes('C120'), 'monthly COGS 120 must not leak');
  assert.ok(!els.monthlyTbl.innerHTML.includes('C70'), 'monthly net 70 must not leak');
  assert.ok(!els.monthlyTbl.innerHTML.includes('35.0'), 'monthly margin must not leak');
});

test('calcPr: cost.view → all figures show exactly as before', () => {
  const ctx = loadModules();
  const els = seedCalcPrWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('App.sales.calculateProfit()', ctx);
  assert.ok(els.prCards.innerHTML.includes('data-count="120"'), 'COGS shows, got: ' + els.prCards.innerHTML);
  assert.ok(els.prCards.innerHTML.includes('data-count="80"'), 'gross shows');
  assert.ok(els.prCards.innerHTML.includes('data-count="70"'), 'net shows');
  assert.ok(els.prCards.innerHTML.includes('data-count="35"'), 'margin shows');
  assert.ok(els.donutSvg.innerHTML.includes('<path'), 'donut is drawn');
  assert.equal(els.donutLabel.textContent, 'C70', 'donut label is the net profit');
  assert.ok(els.prByProd.innerHTML.includes('C120'), 'product cost shows');
  assert.ok(els.prByProd.innerHTML.includes('C80'), 'product profit shows');
  assert.ok(els.monthlyTbl.innerHTML.includes('C120'), 'monthly COGS shows');
  assert.ok(els.monthlyTbl.innerHTML.includes('C70'), 'monthly net shows');
});

test('renderStoreProfit: no cost.view → store revenue shows, cost + gross are dashes', () => {
  const ctx = loadModules();
  const els = seedCalcPrWorld(ctx);
  ctx.StoreFB = { state: { connected: true } };
  ctx.StoreFBFactory = { computeStoreProfit: () => ({ revenue: 500, cogs: 300, gross: 200, missingCount: 0 }) };
  setNoCostMember(ctx);
  vm.runInContext('App.sales.calculateProfit()', ctx);
  assert.ok(els.storeProfitBody.innerHTML.includes('C500'), 'store revenue still shows, got: ' + els.storeProfitBody.innerHTML);
  assert.ok(!els.storeProfitBody.innerHTML.includes('C300'), 'store cost 300 must not leak');
  assert.ok(!els.storeProfitBody.innerHTML.includes('C200'), 'store gross 200 must not leak');
});


test('renderStoreProfit: cost.view → store cost + gross show', () => {
  const ctx = loadModules();
  const els = seedCalcPrWorld(ctx);
  ctx.StoreFB = { state: { connected: true } };
  ctx.StoreFBFactory = { computeStoreProfit: () => ({ revenue: 500, cogs: 300, gross: 200, missingCount: 0 }) };
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('App.sales.calculateProfit()', ctx);
  assert.ok(els.storeProfitBody.innerHTML.includes('C300'), 'store cost shows, got: ' + els.storeProfitBody.innerHTML);
  assert.ok(els.storeProfitBody.innerHTML.includes('C200'), 'store gross shows');
});

// ---- 1.1.6 Task 4d: cost gating on the dashboard ----
// The dashboard net-profit card is cost-derived (net = revenue -
// COGS - expenses): a shown net would let the cost be derived
// (cost = revenue - expenses - net). Without cost.view the card
// must be a dash — value, sign and colour class alike (the sign
// alone bounds the cost). Revenue, expenses and counts still show;
// with cost.view everything shows exactly as before. The audit of
// every other dashboard widget in js/sales.js (curve chart,
// 3-month revenue-vs-expenses bars, delivery rate, recent sales,
// top customers, renderStoreDash strip, sales-by-period bars)
// found no other cost-derived figure: all of them are revenue,
// expenses or counts, so only the net-profit card is gated.
function seedDashWorld(ctx, opts) {
  const expAmt = (opts && opts.expenses != null) ? opts.expenses : 10;
  const today = new Date().toISOString().split('T')[0];
  const els = {};
  const makeEl = () => ({ innerHTML: '', textContent: '', value: '', style: {} });
  ctx.$ = (id) => (els[id] || (els[id] = makeEl()));
  ctx.td = () => today;
  ctx.t = (k) => k;
  ctx.isArabic = false;
  ctx.icOrDot = () => '';
  ctx.ic = () => '';
  ctx.curr = (n) => 'C' + (n || 0);
  ctx.fmt = (n) => String(n || 0);
  ctx.fdt = (d) => String(d || '');
  ctx.es = (ico, text) => text;
  ctx.requestAnimationFrame = (fn) => { try { fn(); } catch (e) {} };
  // Dashboard-only helpers the real page provides elsewhere.
  ctx.animateCounters = () => {};
  ctx.drawCurveChart = () => {};
  ctx.renderStoreDash = () => {};
  ctx.buildNotifs = () => {};
  ctx.addSparklines = () => {};
  ctx.initDragDrop = () => {};
  vm.runInContext(`products = [
    { id: 'p1', name: 'لمبة', costPrice: 60, price: 100, stock: 10 },
  ];
  cfg = { currency: 'ج.م', lowStockLimit: 5 };
  sales = [];
  purchases = [];
  expenses = [ { id: 'e1', amount: ${expAmt}, category: 'إيجار', date: '${today}' } ];
  returns = [];
  orders = [];
  storeOrders = [];
  customers = [];
  buildUnifiedFeed = () => ({ sales: [
    { id: 's1', date: '${today}T12:00:00', total: 200, source: 'local',
      items: [ { productId: 'p1', qty: 2, unitPrice: 100, unitCost: 60, subtotal: 200 } ] }
  ], customers: [], products: products, missingCostCount: 0, missingCostLines: [] });`, ctx);
  return els;
}

test('rDash: no cost.view → net-profit card is a dash, revenue/expenses/counts still show', () => {
  const ctx = loadModules();
  const els = seedDashWorld(ctx);
  setNoCostMember(ctx);
  vm.runInContext('App.sales.renderDashboard()', ctx);
  const stats = els.dStats.innerHTML;
  assert.ok(stats.includes('data-count="200"'), 'today sales + total revenue still show, got: ' + stats);
  assert.ok(!stats.includes('data-count="70"'), 'net profit 70 must not leak, got: ' + stats);
  assert.ok(stats.includes('—'), 'blanked net card shows a dash');
  assert.ok(!stats.includes('class="sc co"'), 'positive-net colour must not leak the sign, got: ' + stats);
  assert.ok(!stats.includes('mo2'), 'positive-net value colour must not leak the sign');
  // The 3-month bars are revenue vs expenses only — both still show.
  assert.ok(els.dMonthComp.innerHTML.includes('C200'), 'monthly revenue still shows, got: ' + els.dMonthComp.innerHTML);
  assert.ok(els.dMonthComp.innerHTML.includes('C10'), 'monthly expenses still show');
});

test('rDash: no cost.view → a negative net profit leaks neither value nor sign', () => {
  const ctx = loadModules();
  const els = seedDashWorld(ctx, { expenses: 300 });
  setNoCostMember(ctx);
  vm.runInContext('App.sales.renderDashboard()', ctx);
  const stats = els.dStats.innerHTML;
  assert.ok(!stats.includes('data-count="220"'), 'net loss 220 must not leak, got: ' + stats);
  assert.ok(!stats.includes('class="sc cr"'), 'negative-net colour must not leak the sign, got: ' + stats);
  assert.ok(!stats.includes('data-prefix="-"'), 'negative-net minus sign must not leak');
  assert.ok(stats.includes('—'), 'blanked net card shows a dash');
  assert.ok(stats.includes('data-count="200"'), 'revenue still shows');
});

test('rDash: cost.view → net profit shows exactly as before', () => {
  const ctx = loadModules();
  const els = seedDashWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('App.sales.renderDashboard()', ctx);
  const stats = els.dStats.innerHTML;
  assert.ok(stats.includes('data-count="70"'), 'net profit 70 shows, got: ' + stats);
  assert.ok(stats.includes('class="sc co"'), 'positive-net colour shows');
  assert.ok(stats.includes('data-count="200"'), 'revenue shows');
});

test('rDash: cost.view → a negative net profit shows value, sign and colour', () => {
  const ctx = loadModules();
  const els = seedDashWorld(ctx, { expenses: 300 });
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('App.sales.renderDashboard()', ctx);
  const stats = els.dStats.innerHTML;
  assert.ok(stats.includes('data-count="220"'), 'net loss 220 shows, got: ' + stats);
  assert.ok(stats.includes('data-prefix="-"'), 'minus sign shows');
  assert.ok(stats.includes('class="sc cr"'), 'negative-net colour shows');
});

// ---- 1.1.6 fix round, N3: reports show the coverage line —
// "showing X of Y orders in range", with a partial warning when the
// sync is capped or the range starts before the 90-day cache window
// (the reconciliation view already has its line; calcPr had none).
test('calcPr: coverage line shows X of Y sales in range', () => {
  const ctx = loadModules();
  const els = seedCalcPrWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('App.sales.calculateProfit()', ctx);
  assert.ok(els.prCoverage.textContent.includes('عرض 1 من 1'), 'one sale, no filter: 1 of 1, got: ' + els.prCoverage.textContent);
  assert.ok(!els.prCoverage.textContent.includes('جزئية'), 'no warning on a complete sync');
});

test('calcPr: coverage line counts the date filter — 0 of 1 in a later period', () => {
  const ctx = loadModules();
  const els = seedCalcPrWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  els.prFrom.value = Y4C + '-02-01';
  els.prTo.value = Y4C + '-02-28';
  vm.runInContext('App.sales.calculateProfit()', ctx);
  assert.ok(els.prCoverage.textContent.includes('عرض 0 من 1'), 'the January sale is outside February, got: ' + els.prCoverage.textContent);
  assert.ok(els.prCoverage.textContent.includes('الفترة'), 'the line says the range is filtered');
});

test('calcPr: coverage line warns on a partial sync', () => {
  const ctx = loadModules();
  const els = seedCalcPrWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`storeCache = { schemaVersion: 1, lastSyncAt: null, collections: { orders: [], products: [], inventory: [], productCosts: {}, admins: [], settings: {} }, outbox: [], sync: { partial: true, cursors: {} } };`, ctx);
  vm.runInContext('App.sales.calculateProfit()', ctx);
  assert.ok(els.prCoverage.textContent.includes('مزامنة جزئية'), 'a capped sync warns the numbers may be incomplete, got: ' + els.prCoverage.textContent);
});

test('calcPr: coverage line warns when the range starts before the 90-day cache window', () => {
  const ctx = loadModules();
  const els = seedCalcPrWorld(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  const old = new Date(Date.now() - 100 * 24 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  els.prFrom.value = old.getFullYear() + '-' + p(old.getMonth() + 1) + '-' + p(old.getDate());
  vm.runInContext('App.sales.calculateProfit()', ctx);
  assert.ok(els.prCoverage.textContent.includes('مش في النسخة المحفوظة'), 'a range older than the cache window warns, got: ' + els.prCoverage.textContent);
});
