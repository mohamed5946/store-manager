// 1.1.8 item 19: unified customer profile.
// Pure aggregation — js/customer-profile.js loads with projection.js
// (normalizePhone / orderDateValue) and a stub storeCustKey, no DOM,
// no Firebase.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function load() {
  const ctx = {
    console, setTimeout, clearTimeout,
    window: null, document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: {},
  };
  ctx.window = ctx;
  ctx.App = {};
  ctx.toast = () => {};
  ctx.$ = () => null;
  ctx.escHtml = (s) => String(s == null ? '' : s);
  ctx.curr = (n) => String(n || 0);
  ctx.icOrDot = () => '';
  vm.createContext(ctx);
  for (const m of ['projection', 'customer-profile']) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  return ctx;
}

const CUSTOMERS = [
  { id: 'c1', name: 'أحمد', phone: '01551234567', email: 'a@test', address: 'القاهرة' },
  { id: 'c2', name: 'منى', phone: '', email: '', address: '' },
];
const SALES = [
  { id: 's1', customerId: 'c1', customerName: 'أحمد', total: 500, payStatus: 'paid', date: '2026-11-20T12:00:00', invNum: 'INV-0001' },
  { id: 's2', customerId: 'c1', customerName: 'أحمد', total: 300, payStatus: 'partial', partialAmt: 100, date: '2026-11-25T12:00:00', invNum: 'INV-0002' },
];
const STORE_ORDERS = [
  { id: 'o1', clientOrderId: 'o1', status: 'delivered', paymentStatus: 'cod_pending', amountDue: 400, total: 400, createdAt: '2026-11-26T10:00:00.000Z', customerName: 'أحمد', customerPhone: '+201551234567' },
  { id: 'o2', clientOrderId: 'o2', status: 'cancelled', paymentStatus: 'cod_pending', amountDue: 150, total: 150, createdAt: '2026-11-27T10:00:00.000Z', customerName: 'أحمد', customerPhone: '01551234567' },
  { id: 'o3', clientOrderId: 'o3', status: 'new', paymentStatus: 'cod_pending', amountDue: 250, total: 250, createdAt: '2026-11-24T10:00:00.000Z', customerName: 'أحمد', customerPhone: '1551234567' },
];
const COD_DEBTS = [
  { orderId: 'o1', sourceOrderId: 'o1', customerName: 'أحمد', amountDue: 400, paid: 0, state: 'created' },
  { orderId: 'o9', sourceOrderId: 'o9', customerName: 'غريب', amountDue: 999, paid: 0, state: 'created' },
];
const RETURNS = [
  { id: 'r1', returnType: 'sale', partyId: 'c1', total: 100 },
];

function build(ctx, input, ctxOverride) {
  const c = Object.assign({ customers: CUSTOMERS, sales: SALES, returns: RETURNS, storeOrders: STORE_ORDERS, codDebts: COD_DEBTS }, ctxOverride || {});
  return vm.runInContext(`App.customerProfile.buildCustomerProfile(${JSON.stringify(input)}, ${JSON.stringify(c)})`, ctx);
}

test('buildCustomerProfile: local + store orders merge under one phone key', () => {
  const ctx = load();
  const p = build(ctx, 'local:c1');
  assert.equal(p.name, 'أحمد');
  assert.equal(p.source, 'local');
  // 015… / +20… / 155… are the same customer.
  assert.equal(p.allOrders.length, 4, '2 local + 2 live store orders (o1, o3); the cancelled o2 is separate');
  assert.equal(p.cancelledOrders.length, 1);
  assert.equal(p.cancelledOrders[0].id, 'o2');
  // Total: local 500 + 300 − return 100 = 700, plus store 400 + 250 = 650 → 1350. The cancelled 150 is excluded.
  assert.equal(p.stats.totalPurchases, 1350, 'cancelled store orders never enter the total, got: ' + p.stats.totalPurchases);
  assert.equal(p.stats.ordersCount, 4);
  // Last order is the newest by date: o1 (26 Nov) beats the local invoice (25 Nov).
  assert.equal(p.stats.lastOrder.id, 'o1');
});

test('buildCustomerProfile: debts combine local partial invoices with open COD debts', () => {
  const ctx = load();
  const p = build(ctx, 'local:c1');
  assert.equal(p.debts.length, 2, 'one local partial + one COD debt; the stranger’s COD debt is not his');
  assert.equal(p.stats.totalDebt, 200 + 400, 'local remaining 300−100=200 plus COD 400');
  assert.ok(p.debts.some((d) => d.kind === 'local' && d.remaining === 200));
  assert.ok(p.debts.some((d) => d.kind === 'cod' && d.remaining === 400));
});

test('buildCustomerProfile: a store-only customer opens by store key, with no edit affordance in the data', () => {
  const ctx = load();
  const p = build(ctx, 'store:ph:201551234567', { customers: [], sales: [], returns: [] });
  assert.equal(p.source, 'store');
  assert.equal(p.name, 'أحمد');
  assert.equal(p.phone, '+201551234567', 'contact comes from the latest live order');
  assert.equal(p.allOrders.length, 2);
  assert.equal(p.stats.totalPurchases, 650, 'store total is amountDue including delivery, cancelled excluded');
});

test('buildCustomerProfile: a phoneless local customer with no store match is local-only', () => {
  const ctx = load();
  const p = build(ctx, 'local:c2');
  assert.equal(p.name, 'منى');
  assert.equal(p.allOrders.length, 0);
  assert.equal(p.stats.totalPurchases, 0);
  assert.equal(p.warning, 'لا توجد طلبات متجر مطابقة');
});

test('buildCustomerProfile: a name-only match is flagged', () => {
  const ctx = load();
  const orders = [
    { id: 'oN', clientOrderId: 'oN', status: 'new', paymentStatus: 'cod_pending', amountDue: 100, total: 100, createdAt: '2026-11-26T10:00:00.000Z', customerName: 'منى', customerPhone: '' },
  ];
  const p = build(ctx, 'local:c2', { storeOrders: orders });
  assert.equal(p.nameOnly, true);
  assert.ok(p.warning.includes('مطابق بالاسم فقط'), 'the name-only collision risk is shown, got: ' + p.warning);
  assert.equal(p.allOrders.length, 1);
});

test('resolveCustomerKey: local id, store key, and bare phone key all resolve', () => {
  const ctx = load();
  const r = vm.runInContext('App.customerProfile.resolveCustomerKey', ctx);
  const c = { customers: CUSTOMERS, storeOrders: STORE_ORDERS };
  assert.equal(r('local:c1', c).local.id, 'c1');
  assert.equal(r('local:c1', c).storeKey, 'ph:201551234567');
  assert.equal(r('store:ph:201551234567', c).storeKey, 'ph:201551234567');
  assert.equal(r('store:ph:201551234567', c).local, null);
  assert.equal(r('ph:201551234567', c).storeKey, 'ph:201551234567');
});

test('debtsForCustomer: accepts either key form and translates between them', () => {
  const ctx = load();
  const d = vm.runInContext('App.customerProfile.debtsForCustomer', ctx);
  const c = { customers: CUSTOMERS, sales: SALES, returns: RETURNS, storeOrders: STORE_ORDERS, codDebts: COD_DEBTS };
  const byLocal = d('local:c1', c);
  const byStore = d('store:ph:201551234567', c);
  assert.equal(byLocal.length, 2);
  assert.equal(byStore.length, 1, 'the store key alone finds only the COD debt — local invoices need the local id');
  assert.equal(byStore[0].kind, 'cod');
});

// M5: a returned store order must not count in the customer's
// total purchases — the goods came back, the money did not stay.
test('buildCustomerProfile (M5): a returned store order is excluded from total purchases', () => {
  const ctx = load();
  const orders = STORE_ORDERS.concat([
    { id: 'o4', clientOrderId: 'o4', status: 'returned', paymentStatus: 'cod_paid', amountDue: 600, total: 600, createdAt: '2026-11-28T10:00:00.000Z', customerName: 'أحمد', customerPhone: '01551234567' },
  ]);
  const p = build(ctx, 'local:c1', { storeOrders: orders });
  assert.equal(p.stats.totalPurchases, 1350, 'the returned 600 must not join the 1350, got: ' + p.stats.totalPurchases);
  assert.ok(!p.allOrders.some((o) => o.id === 'o4'), 'the returned order is not a live purchase');
});
