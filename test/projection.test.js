// Projection + unified feed.
// storeOrderToSale converts one Firestore order into the sale shape
// the dashboard/sales/customers screens consume; buildUnifiedFeed
// merges local manual records with the projected website orders.
// Canonical fixtures: every status + cod_paid; revenue = amountDue;
// missing-cost flag; phone derivation; idempotency by clientOrderId.
// No Firebase, no DOM: the modules load in a stub-DOM vm world in
// the real browser load order. The render-wiring tests use a second
// world that also loads js/core.js (state, $, utils) plus SFX and
// requestAnimationFrame stubs.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth'];

function makeEl() {
  return {
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, textContent: '', innerHTML: '', value: '', checked: false,
    setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
    offsetWidth: 0, clientWidth: 0, clientHeight: 0,
    remove() {}, click() {}, focus() {}, closest() { return null; },
  };
}

function makeWorld(withCore) {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const els = {};
  const document = {
    // The render world returns one stub element per id so tests can
    // read back what the render functions wrote; the pure world
    // returns null like the other module tests.
    getElementById: withCore ? ((id) => (els[id] || (els[id] = makeEl()))) : (() => null),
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
    requestAnimationFrame: () => 0,
    SFX: { lowStock() {}, error() {}, notify() {}, success() {}, sale() {}, del() {}, login() {} },
    window: null, navigator: {}, location: { href: '' },
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  ctx.__els = els;
  vm.createContext(ctx);
  return ctx;
}

function loadModules(withCore) {
  const ctx = makeWorld(withCore);
  const mods = withCore ? MODULES.concat(['core']) : MODULES;
  for (const m of mods) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  return ctx;
}

function proj(ctx) { return vm.runInContext('App.projection', ctx); }

// Canonical fixture: one order, 2 x 100 EGP + 30 EGP delivery fee.
function order(over) {
  return Object.assign({
    id: 'fs-001', clientOrderId: 'ORD-001',
    status: 'new', paymentStatus: 'cod_pending',
    createdAt: '2026-11-20T10:00:00.000Z',
    customerName: 'أحمد', customerPhone: '01557887719',
    customerEmail: '', customerAddress: 'القاهرة',
    items: [{ productId: 'p1', name: 'لمبة', price: 100, qty: 2, subtotal: 200, unitCost: 60 }],
    deliveryFee: 30, amountDue: 230, total: 200,
  }, over || {});
}

test('projection.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'projection.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/projection.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.projection exists with storeOrderToSale, buildUnifiedFeed, storeCustKey after load', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  assert.equal(typeof p, 'object', 'App.projection must exist');
  for (const fn of ['storeOrderToSale', 'buildUnifiedFeed', 'storeCustKey', 'normalizePhone', 'deriveCustomers', 'unifiedProducts', 'getProjectionLog', 'resetProjectionState']) {
    assert.equal(typeof p[fn], 'function', 'App.projection.' + fn + ' must be a function');
  }
  assert.equal(typeof p.STATUS_MAP, 'object', 'App.projection.STATUS_MAP must exist');
});

// ---- Status mapping (canonical table) ----
const BOOKED = ['new', 'accepted', 'preparing', 'ready', 'in_transit', 'delivered'];
for (const st of ['new', 'accepted', 'preparing', 'ready', 'in_transit', 'delivered', 'cancelled', 'expired']) {
  test('status ' + st + ' (cod_pending): booked/realised per the canonical table', () => {
    const ctx = loadModules();
    const p = proj(ctx);
    const s = p.storeOrderToSale(order({ status: st, clientOrderId: 'ORD-' + st }));
    assert.equal(s.booked, BOOKED.includes(st), st + ' booked');
    assert.equal(s.realised, false, st + ' + cod_pending is never realised');
    assert.equal(s.excluded, st === 'cancelled' || st === 'expired', st + ' excluded');
    assert.equal(s.amountDue, 230, 'revenue is amountDue (products + fee)');
    assert.equal(s.total, 230, 'legacy total mirrors amountDue');
  });
}

test('delivered + cod_paid is realised; delivered + cod_pending is booked, not realised', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  const paid = p.storeOrderToSale(order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-paid' }));
  assert.equal(paid.booked, true);
  assert.equal(paid.realised, true);
  assert.equal(paid.payStatus, 'paid');
  const pending = p.storeOrderToSale(order({ status: 'delivered', paymentStatus: 'cod_pending', clientOrderId: 'ORD-pend' }));
  assert.equal(pending.booked, true);
  assert.equal(pending.realised, false);
  assert.equal(pending.payStatus, 'unpaid', 'delivered but unpaid COD is a debt, not revenue-realised');
  const early = p.storeOrderToSale(order({ status: 'new', paymentStatus: 'cod_paid', clientOrderId: 'ORD-early' }));
  assert.equal(early.booked, true);
  assert.equal(early.realised, false, 'paid but not delivered is booked, not realised');
});

test('cod_refused / cod_failed are booked, not realised, and carry the debt flag', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  for (const pay of ['cod_refused', 'cod_failed']) {
    const s = p.storeOrderToSale(order({ status: 'delivered', paymentStatus: pay, clientOrderId: 'ORD-' + pay }));
    assert.equal(s.booked, true);
    assert.equal(s.realised, false);
    assert.equal(s.codDebt, true, pay + ' enters the COD debt lifecycle');
  }
});

// ---- Totals + lines ----
test('storeOrderToSale maps lines, totals, customer, and provenance fields', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  const s = p.storeOrderToSale(order({}));
  assert.equal(s.orderId, 'ORD-001', 'orderId is the clientOrderId');
  assert.equal(s.sourceOrderId, 'fs-001');
  assert.equal(typeof s.projectionRunId, 'string');
  assert.equal(s.date, '2026-11-20T10:00:00.000Z');
  assert.equal(s.phone, '201557887719', 'phone normalised to the 20-form');
  assert.equal(s.name, 'أحمد');
  assert.equal(s.deliveryFee, 30);
  assert.equal(s.amountDue, 230);
  assert.equal(s.lines.length, 1);
  assert.equal(s.lines[0].productId, 'p1');
  assert.equal(s.lines[0].qty, 2);
  assert.equal(s.lines[0].price, 100);
  assert.equal(s.lines[0].unitCost, 60);
  assert.equal(s.items[0].unitPrice, 100, 'legacy items shape for the existing screens');
  assert.equal(s.items[0].subtotal, 200);
  assert.equal(s.source, 'store');
  assert.equal(s.missingCost, false);
});

test('amountDue falls back to total, then to the line sum', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  const a = p.storeOrderToSale(order({ amountDue: undefined, total: 200, deliveryFee: 30, clientOrderId: 'ORD-fb1' }));
  assert.equal(a.amountDue, 200);
  const b = p.storeOrderToSale(order({ amountDue: undefined, total: undefined, deliveryFee: 30, clientOrderId: 'ORD-fb2' }));
  assert.equal(b.amountDue, 230, 'lines 200 + fee 30');
});

test('nested customer block is read the same as flat fields', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  const o = order({ clientOrderId: 'ORD-nest' });
  delete o.customerName; delete o.customerPhone; delete o.customerEmail; delete o.customerAddress;
  o.customer = { name: 'منى', phone: '01123456789', email: 'm@x.eg', address: 'الجيزة' };
  const s = p.storeOrderToSale(o);
  assert.equal(s.name, 'منى');
  assert.equal(s.phone, '201123456789');
});

// ---- Missing cost ----
test('a line without unitCost is flagged approximate with a missing list', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  const o = order({ clientOrderId: 'ORD-nocost' });
  o.items = [
    { productId: 'p1', name: 'لمبة', price: 100, qty: 2, subtotal: 200 },
    { productId: 'p2', name: 'سلك', price: 50, qty: 1, subtotal: 50, unitCost: 20 },
  ];
  o.amountDue = 280;
  const s = p.storeOrderToSale(o);
  assert.equal(s.missingCost, true);
  assert.equal(s.missingCostCount, 2, 'missing count is in units (qty)');
  assert.equal(s.missingCostLines.length, 1);
  assert.equal(s.missingCostLines[0].productId, 'p1');
  assert.equal(s.lines[0].unitCost, 0, 'never invent a cost');
});

// ---- Missing cost: order-level missingCostCount (coordinator steer) ----
// The storefront stamps unitCost: 0 on lines whose cost is missing AND
// writes an order-level missingCostCount. A line with unitCost: 0 is
// approximate ONLY when the order's missingCostCount > 0; a genuinely
// zero-cost product (unitCost: 0, missingCostCount: 0) is exact.
test('stamped-missing order: unitCost 0 lines + missingCostCount > 0 -> approximate with the order count', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  const o = order({ clientOrderId: 'ORD-stamped' });
  o.items = [
    { productId: 'p1', name: 'لمبة', price: 100, qty: 2, subtotal: 200, unitCost: 0 },
    { productId: 'p2', name: 'سلك', price: 50, qty: 1, subtotal: 50, unitCost: 0 },
  ];
  o.amountDue = 280;
  o.missingCostCount = 2;
  const s = p.storeOrderToSale(o);
  assert.equal(s.missingCost, true, 'stamped-missing lines are approximate, not exact cost 0');
  assert.equal(s.missingCostCount, 2, 'the order-level count rules');
  assert.equal(s.missingCostLines.length, 2);
  assert.equal(s.lines[0].unitCost, 0, 'never invent a cost');
});

test('zero-cost order: unitCost 0 lines + missingCostCount 0 -> exact, not approximate', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  const o = order({ clientOrderId: 'ORD-zerocost' });
  o.items = [
    { productId: 'p1', name: 'هدية', price: 0, qty: 2, subtotal: 0, unitCost: 0 },
    { productId: 'p2', name: 'سلك', price: 50, qty: 1, subtotal: 50, unitCost: 20 },
  ];
  o.amountDue = 50;
  o.missingCostCount = 0;
  const s = p.storeOrderToSale(o);
  assert.equal(s.missingCost, false, 'a genuinely zero-cost product is exact');
  assert.equal(s.missingCostCount, 0);
  assert.equal(s.missingCostLines.length, 0);
});

test('feed aggregates the order-level missing counts', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  p.resetProjectionState();
  vm.runInContext('sales = []; customers = []; products = [];', ctx);
  vm.runInContext('storeProducts = []; storeInventoryMap = {};', ctx);
  const stamped = order({ clientOrderId: 'ORD-stamped' });
  stamped.items = [{ productId: 'p1', name: 'لمبة', price: 100, qty: 2, subtotal: 200, unitCost: 0 }];
  stamped.amountDue = 230;
  stamped.missingCostCount = 1;
  const zero = order({ clientOrderId: 'ORD-zerocost' });
  zero.items = [{ productId: 'p1', name: 'هدية', price: 0, qty: 1, subtotal: 0, unitCost: 0 }];
  zero.amountDue = 30;
  zero.missingCostCount = 0;
  vm.runInContext('storeOrders = [' + JSON.stringify(stamped) + ',' + JSON.stringify(zero) + '];', ctx);
  const feed = p.buildUnifiedFeed();
  assert.equal(feed.missingCostCount, 1, 'only the stamped-missing order contributes');
  assert.equal(feed.missingCostLines.length, 1);
  assert.equal(feed.missingCostLines[0].orderId, 'ORD-stamped');
});

// ---- Phone normalisation ----
test('normalizePhone / storeCustKey: Egyptian forms merge to one key', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  assert.equal(p.normalizePhone('01557887719'), '201557887719');
  assert.equal(p.normalizePhone('+20 155 788 7719'), '201557887719');
  assert.equal(p.normalizePhone('201557887719'), '201557887719');
  assert.equal(p.normalizePhone('1557887719'), '201557887719');
  assert.equal(p.normalizePhone(''), '');
  assert.equal(p.storeCustKey('01557887719'), 'ph:201557887719');
  assert.equal(p.storeCustKey('+201557887719'), 'ph:201557887719');
  assert.equal(p.storeCustKey({ phone: '01557887719', name: 'أحمد' }), 'ph:201557887719');
  assert.equal(p.storeCustKey({ phone: '', name: 'أحمد' }), 'nm:أحمد');
  assert.equal(p.storeCustKey({ phone: '', name: '' }), '');
});

// ---- Idempotency ----
test('projecting the same clientOrderId twice is a no-op and is logged', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  p.resetProjectionState();
  const o = order({});
  const first = p.storeOrderToSale(o);
  const second = p.storeOrderToSale(o);
  assert.strictEqual(second, first, 'the second projection returns the cached sale, not a new object');
  const log = p.getProjectionLog();
  assert.equal(log.filter((e) => e.event === 'duplicate-skipped').length, 1);
  assert.equal(log.filter((e) => e.event === 'duplicate-skipped')[0].orderId, 'ORD-001');
  const feed = p.buildUnifiedFeed();
  assert.equal(feed.projected.length, 0, 'no store orders were fed in, so the feed is empty here');
});

test('an order without any id cannot be projected and lands in quarantine', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  const o = order({ clientOrderId: undefined, id: undefined });
  const s = p.storeOrderToSale(o);
  assert.equal(s, null);
  const q = p.getQuarantine();
  assert.equal(q.length, 1);
  assert.equal(q[0].reasonCode, 'missing-id');
});

// ---- Unified feed ----
test('buildUnifiedFeed merges local + projected, excludes cancelled, derives customers', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  p.resetProjectionState();
  vm.runInContext('sales = [{ id: "s1", customerId: "c1", customerName: "عميل محلي", total: 500, date: "2026-11-20T09:00:00", items: [], payStatus: "paid" }];', ctx);
  vm.runInContext('customers = [{ id: "c1", name: "عميل محلي", phone: "01000000001" }];', ctx);
  vm.runInContext('products = [{ id: "p1", name: "لمبة", price: 100, costPrice: 60, stock: 9 }];', ctx);
  vm.runInContext('storeOrders = [];', ctx);
  vm.runInContext('storeProducts = []; storeInventoryMap = {};', ctx);
  const o1 = order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-A' });
  const o2 = order({ status: 'cancelled', clientOrderId: 'ORD-B', amountDue: 100 });
  const o3 = order({ status: 'new', clientOrderId: 'ORD-C', customerPhone: '01000000001', customerName: 'عميل محلي' });
  vm.runInContext('storeOrders = [' + JSON.stringify(o1) + ',' + JSON.stringify(o2) + ',' + JSON.stringify(o3) + '];', ctx);
  const feed = p.buildUnifiedFeed();
  assert.equal(feed.sales.length, 3, '1 local + 2 projected booked');
  assert.equal(feed.projected.length, 2);
  assert.equal(feed.excluded.length, 1, 'the cancelled order is listed as excluded, not dropped');
  assert.equal(feed.excluded[0].reason, 'cancelled');
  assert.equal(feed.splits.local.amount, 500);
  assert.equal(feed.splits.projected.amount, 230 + 230, 'both projected orders at amountDue');
  assert.equal(feed.splits.realised.amount, 230, 'only the delivered+cod_paid order is realised');
  assert.equal(feed.splits.projected.count, 2);
  // Customers: local + one derived (ORD-A phone); ORD-C matches the
  // local customer by phone, so it adds no new customer.
  assert.equal(feed.customers.length, 2);
  const derived = feed.customers.find((c) => c.source === 'store');
  assert.equal(derived.phone, '01557887719', 'display keeps the phone as written on the order; the key is what is normalised');
  assert.equal(derived.id, 'store:ph:201557887719');
  // Rebuilding the feed does not duplicate the projected sales.
  const feed2 = p.buildUnifiedFeed();
  assert.equal(feed2.sales.length, 3);
  assert.equal(feed2.projected.length, 2);
});

// ---- Render wiring (full world incl. core.js) ----
test('rDash reads the unified feed: revenue + customers include projected orders', () => {
  const ctx = loadModules(true);
  vm.runInContext('sales = [{ id: "s1", customerId: "c1", customerName: "عميل محلي", total: 500, date: "2026-11-28T09:00:00", items: [], payStatus: "paid" }];', ctx);
  vm.runInContext('customers = [{ id: "c1", name: "عميل محلي", phone: "01000000001" }];', ctx);
  vm.runInContext('products = [{ id: "p1", name: "لمبة", price: 100, costPrice: 60, stock: 9 }];', ctx);
  vm.runInContext('purchases = []; expenses = []; returns = []; orders = [];', ctx);
  vm.runInContext('storeProducts = []; storeInventoryMap = {}; storeShipping = []; storeAttempts = []; storeDrafts = []; storeGovernorates = {}; storeDeletion = { autoDeleteDays: 0 }; storeQuota = { cutoffLevel: "none" };', ctx);
  const o1 = order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-A', createdAt: '2026-11-28T10:00:00.000Z' });
  vm.runInContext('storeOrders = [' + JSON.stringify(o1) + '];', ctx);
  vm.runInContext('App.projection.resetProjectionState(); rDash();', ctx);
  const dStats = vm.runInContext('__els["dStats"].innerHTML', ctx);
  assert.ok(dStats.includes('data-count="730"'), 'total revenue card must be 500 local + 230 projected, got: ' + dStats.slice(0, 400));
  assert.ok(dStats.includes('data-count="2"'), 'customers card must count the local + the derived customer');
});

test('rSales lists manual + projected sales in one list, source marked', () => {
  const ctx = loadModules(true);
  vm.runInContext('sales = [{ id: "s1", customerId: "c1", customerName: "عميل محلي", total: 500, date: "2026-11-28T09:00:00", items: [], payStatus: "paid" }];', ctx);
  vm.runInContext('customers = [{ id: "c1", name: "عميل محلي", phone: "01000000001" }];', ctx);
  vm.runInContext('products = [{ id: "p1", name: "لمبة", price: 100, costPrice: 60, stock: 9 }];', ctx);
  vm.runInContext('storeOrders = [];', ctx);
  const o1 = order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-A', createdAt: '2026-11-28T10:00:00.000Z' });
  const o2 = order({ status: 'cancelled', clientOrderId: 'ORD-B', createdAt: '2026-11-28T11:00:00.000Z' });
  vm.runInContext('storeOrders = [' + JSON.stringify(o1) + ',' + JSON.stringify(o2) + '];', ctx);
  vm.runInContext('App.projection.resetProjectionState(); rSales();', ctx);
  const html = vm.runInContext('__els["sList"].innerHTML', ctx);
  assert.ok(html.includes('متجر'), 'projected rows must carry the store source mark');
  assert.ok(html.includes('730.00'), 'grand total must be 500 local + 230 projected');
  assert.ok(!html.includes('ORD-B'), 'cancelled orders stay out of the sales list');
});

test('rCusts merges phone-derived store customers with the local list', () => {
  const ctx = loadModules(true);
  vm.runInContext('sales = []; customers = [{ id: "c1", name: "عميل محلي", phone: "01000000001" }];', ctx);
  vm.runInContext('products = []; storeOrders = []; storeShipping = [];', ctx);
  const o1 = order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-A' });
  vm.runInContext('storeOrders = [' + JSON.stringify(o1) + '];', ctx);
  vm.runInContext('App.projection.resetProjectionState(); rCusts();', ctx);
  const html = vm.runInContext('__els["cList"].innerHTML', ctx);
  assert.ok(html.includes('عميل محلي'), 'local customer stays');
  assert.ok(html.includes('أحمد'), 'derived store customer appears');
  assert.ok(html.includes('متجر'), 'derived rows are marked as store customers');
});

// ---- Quarantine ledger + reconciliation + source splits ----

test('an order with an unknown status lands in quarantine with its reason code', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  const s = p.storeOrderToSale(order({ status: 'shipped', clientOrderId: 'ORD-weird' }));
  assert.equal(s, null);
  const q = p.getQuarantine();
  assert.equal(q.length, 1);
  assert.equal(q[0].orderId, 'ORD-weird');
  assert.equal(q[0].reasonCode, 'unknown-status');
  assert.equal(q[0].offendingField, 'status');
  assert.equal(q[0].rawValues.status, 'shipped');
  assert.equal(typeof q[0].timestamp, 'string');
  // A second projection of the same bad order does not duplicate the row.
  p.storeOrderToSale(order({ status: 'shipped', clientOrderId: 'ORD-weird' }));
  assert.equal(p.getQuarantine().length, 1);
});

test('buildReconciliation lists every live order exactly once', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  p.resetProjectionState();
  vm.runInContext('sales = []; customers = []; products = [];', ctx);
  vm.runInContext('storeProducts = []; storeInventoryMap = {};', ctx);
  const o1 = order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-A' });
  const o2 = order({ status: 'cancelled', clientOrderId: 'ORD-B' });
  const o3 = order({ status: 'expired', clientOrderId: 'ORD-C' });
  const o4 = order({ status: 'shipped', clientOrderId: 'ORD-D' });
  vm.runInContext('storeOrders = [' + [o1, o2, o3, o4].map((o) => JSON.stringify(o)).join(',') + '];', ctx);
  const rec = p.buildReconciliation();
  assert.equal(rec.rows.length, 4, 'one row per live order, no more, no less');
  const byId = {};
  rec.rows.forEach((r) => { assert.ok(!byId[r.orderId], r.orderId + ' appears twice'); byId[r.orderId] = r; });
  assert.equal(byId['ORD-A'].state, 'projected');
  assert.equal(byId['ORD-B'].state, 'excluded');
  assert.equal(byId['ORD-B'].reason, 'cancelled');
  assert.equal(byId['ORD-C'].state, 'excluded');
  assert.equal(byId['ORD-C'].reason, 'expired');
  assert.equal(byId['ORD-D'].state, 'failed');
  assert.equal(byId['ORD-D'].reason, 'unknown-status');
  assert.deepEqual(Object.keys(rec.counts).sort(), ['excluded', 'failed', 'projected']);
  assert.equal(rec.counts.projected, 1);
  assert.equal(rec.counts.excluded, 2);
  assert.equal(rec.counts.failed, 1);
  assert.equal(rec.total, 4);
});

test('kpiSourceSplit revenue drills down to records with source IDs', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  p.resetProjectionState();
  vm.runInContext('sales = [{ id: "s1", customerId: "c1", customerName: "عميل محلي", total: 500, date: "2026-11-20T09:00:00", items: [], payStatus: "paid" }];', ctx);
  vm.runInContext('customers = [{ id: "c1", name: "عميل محلي", phone: "01000000001" }];', ctx);
  vm.runInContext('products = []; storeProducts = []; storeInventoryMap = {};', ctx);
  const o1 = order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-A' });
  vm.runInContext('storeOrders = [' + JSON.stringify(o1) + '];', ctx);
  const split = p.kpiSourceSplit('revenue');
  assert.equal(split.local.count, 1);
  assert.equal(split.local.amount, 500);
  assert.equal(split.local.records[0].id, 's1');
  assert.equal(split.local.records[0].source, 'local');
  assert.equal(split.projected.count, 1);
  assert.equal(split.projected.amount, 230);
  assert.equal(split.projected.records[0].id, 'ORD-A', 'projected records carry the clientOrderId');
  assert.equal(split.projected.records[0].sourceOrderId, 'fs-001');
  assert.equal(split.projected.records[0].source, 'store');
  assert.equal(split.merged.count, 2);
  assert.equal(split.merged.amount, 730);
});

test('kpiSourceSplit realised counts local sales + delivered-and-paid only', () => {
  const ctx = loadModules();
  const p = proj(ctx);
  p.resetProjectionState();
  vm.runInContext('sales = [{ id: "s1", total: 500, date: "2026-11-20T09:00:00", items: [], payStatus: "paid" }];', ctx);
  vm.runInContext('customers = []; products = []; storeProducts = []; storeInventoryMap = {};', ctx);
  const paid = order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-A' });
  const pending = order({ status: 'delivered', paymentStatus: 'cod_pending', clientOrderId: 'ORD-B' });
  vm.runInContext('storeOrders = [' + JSON.stringify(paid) + ',' + JSON.stringify(pending) + '];', ctx);
  const split = p.kpiSourceSplit('realised');
  assert.equal(split.projected.count, 1, 'only the delivered+cod_paid order is realised');
  assert.equal(split.projected.amount, 230);
  assert.equal(split.merged.amount, 730, 'local sales are realised by nature');
  assert.equal(split.merged.count, 2);
});

test('calcPr reads the unified feed and drops the per-product merge double-count', () => {
  const ctx = loadModules(true);
  vm.runInContext('sales = [{ id: "s1", customerId: "c1", customerName: "عميل محلي", total: 500, date: "2026-11-28T09:00:00", items: [{ productId: "p1", qty: 1, unitPrice: 500, unitCost: 300, subtotal: 500 }], payStatus: "paid" }];', ctx);
  vm.runInContext('customers = [{ id: "c1", name: "عميل محلي", phone: "01000000001" }];', ctx);
  vm.runInContext('products = [{ id: "p1", name: "لمبة", price: 100, costPrice: 60, stock: 9 }];', ctx);
  vm.runInContext('purchases = []; expenses = []; returns = []; orders = [];', ctx);
  vm.runInContext('storeProducts = []; storeInventoryMap = {}; storeShipping = []; storeAttempts = []; storeDrafts = [];', ctx);
  const o1 = order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-A', createdAt: '2026-11-28T10:00:00.000Z' });
  vm.runInContext('storeOrders = [' + JSON.stringify(o1) + '];', ctx);
  vm.runInContext('App.projection.resetProjectionState(); calcPr();', ctx);
  const cards = vm.runInContext('__els["prCards"].innerHTML', ctx);
  assert.ok(cards.includes('data-count="730"'), 'revenue must be 500 local + 230 projected, got: ' + cards.slice(0, 300));
  const byProd = vm.runInContext('__els["prByProd"].innerHTML', ctx);
  // p1: local 1x500 rev + projected 2x100 rev = 700 rev, one row only.
  assert.ok(byProd.includes('700.00'), 'per-product revenue must count the projected lines once, got: ' + byProd.slice(0, 300));
  assert.equal((byProd.match(/لمبة/g) || []).length, 1, 'one row per product, no double-count');
});

// ---- 1.1.8 items 5, 7: returned orders in the projection ----
test('classifyOrder: returned is excluded with reason returned, never booked or realised', () => {
  const ctx = loadModules();
  const c = vm.runInContext(`classifyOrder('returned', 'cod_paid')`, ctx);
  assert.equal(c.booked, false);
  assert.equal(c.excluded, true);
  assert.equal(c.reason, 'returned');
  assert.equal(c.realised, false);
  assert.equal(c.codDebt, false);
  const cc = vm.runInContext(`classifyOrder('cancelled', 'cod_pending')`, ctx);
  assert.equal(cc.reason, 'cancelled', 'cancelled keeps its own reason');
});

test('buildUnifiedFeed: a returned order lands in excluded, not in booked', () => {
  const ctx = loadModules();
  const p = vm.runInContext('App.projection', ctx);
  vm.runInContext('sales = []; customers = []; products = []; storeProducts = []; storeInventoryMap = {}; storeShipping = []; storeAttempts = []; storeDrafts = [];', ctx);
  const ret = order({ status: 'returned', paymentStatus: 'cod_paid', clientOrderId: 'ORD-R' });
  const live = order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-A' });
  vm.runInContext('storeOrders = [' + JSON.stringify(ret) + ',' + JSON.stringify(live) + '];', ctx);
  const feed = p.buildUnifiedFeed();
  assert.equal(feed.excluded.length, 1, 'the returned order is excluded');
  assert.equal(feed.excluded[0].reason, 'returned');
  assert.equal(feed.excluded[0].orderId, 'ORD-R');
  assert.equal(feed.splits.booked.count, 1, 'booked counts only the live order');
  assert.equal(feed.splits.realised.count, 1);
});

test('deriveCustomers: a returned order still yields its customer', () => {
  const ctx = loadModules();
  const p = vm.runInContext('App.projection', ctx);
  const ret = order({ status: 'returned', paymentStatus: 'cod_paid', clientOrderId: 'ORD-R' });
  const custs = p.deriveCustomers([], [ret]);
  assert.equal(custs.length, 1, 'the returned-order customer is still a customer');
  assert.equal(custs[0].name, 'أحمد');
  const canc = p.deriveCustomers([], [order({ status: 'cancelled', clientOrderId: 'ORD-C' })]);
  assert.equal(canc.length, 0, 'cancelled still yields no customer');
});

// N4: the projected sale carries the order's updatedAt (null when
// absent) — buildCodDebts stamps the 'paid' flip from it instead
// of from the day the flip was first detected.
test('buildUnifiedFeed (N4): the projected sale carries updatedAt', () => {
  const ctx = loadModules();
  const p = vm.runInContext('App.projection', ctx);
  vm.runInContext('sales = []; customers = []; products = []; storeProducts = []; storeInventoryMap = {}; storeShipping = []; storeAttempts = []; storeDrafts = [];', ctx);
  const o = order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-A', updatedAt: '2026-11-25T11:30:00Z' });
  const oNoStamp = order({ status: 'delivered', paymentStatus: 'cod_paid', clientOrderId: 'ORD-B' });
  vm.runInContext('storeOrders = [' + JSON.stringify(o) + ',' + JSON.stringify(oNoStamp) + '];', ctx);
  const feed = p.buildUnifiedFeed();
  const byId = {};
  feed.projected.forEach((s) => { byId[s.orderId] = s; });
  assert.equal(new Date(byId['ORD-A'].updatedAt).getTime(), new Date('2026-11-25T11:30:00Z').getTime(), 'the flip time rides the projected sale, got: ' + byId['ORD-A'].updatedAt);
  assert.equal(byId['ORD-B'].updatedAt, null, 'an order without updatedAt projects null, not undefined');
});
