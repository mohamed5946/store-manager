// 1.1.8 items 9/11/21 — js/money.js is the single source of truth
// (D2): collected revenue, debt, prepaid, COGS, debt groups and the
// day-close report. Pure module, loaded with require (UMD export).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'js', 'money.js'));

const TODAY = '2026-11-29';

test('money.js passes node --check', () => {
  const r = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'money.js')], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, 'js/money.js fails node --check:\n' + (r.stderr || r.stdout || ''));
});

const localPaid = { id: 'L1', source: 'local', payStatus: 'paid', total: 1000, date: TODAY, customerId: 'c1', customerName: 'أحمد' };
const localPartial = { id: 'L2', source: 'local', payStatus: 'partial', partialAmt: 300, total: 800, date: TODAY, customerId: 'c1', customerName: 'أحمد' };
const localUnpaid = { id: 'L3', source: 'local', payStatus: 'unpaid', total: 500, date: TODAY, customerId: 'c2', customerName: 'سارة' };
const localNoStatus = { id: 'L4', source: 'local', total: 200, date: TODAY, customerId: 'c3', customerName: 'نقدي' };
const storePaid = { id: 'S1', orderId: 'o1', source: 'store', status: 'delivered', paymentStatus: 'cod_paid', amountDue: 2300, total: 2000, date: TODAY, deliveredAt: TODAY + 'T10:00:00Z', customerId: 'store:ph:201557887719', customerName: 'منى', phone: '01557887719' };
const storePending = { id: 'S2', orderId: 'o2', source: 'store', status: 'delivered', paymentStatus: 'cod_pending', amountDue: 1500, total: 1500, date: TODAY, deliveredAt: TODAY + 'T09:00:00Z', customerId: 'store:ph:01557887719', customerName: 'منى', phone: '01557887719' };
const storePrepaid = { id: 'S3', orderId: 'o3', source: 'store', status: 'preparing', paymentStatus: 'cod_paid', amountDue: 900, total: 900, date: TODAY, customerId: 'store:ph:201234567890', customerName: 'ليلى', phone: '01234567890' };
const storeRefused = { id: 'S4', orderId: 'o4', source: 'store', status: 'delivered', paymentStatus: 'cod_refused', amountDue: 700, total: 700, date: TODAY, deliveredAt: TODAY + 'T08:00:00Z', customerId: 'store:ph:201234567890', customerName: 'ليلى', phone: '01234567890' };
const storePendingTransit = { id: 'S5', orderId: 'o5', source: 'store', status: 'in_transit', paymentStatus: 'cod_pending', amountDue: 400, total: 400, date: TODAY, customerId: 'store:ph:201234567890', customerName: 'ليلى', phone: '01234567890' };

test('collected: local paid full, partial partialAmt only, unpaid zero; local without payStatus defaults to paid', () => {
  assert.equal(M.saleCollectedAmount(localPaid), 1000);
  assert.equal(M.saleCollectedAmount(localPartial), 300);
  assert.equal(M.saleCollectedAmount(localUnpaid), 0);
  assert.equal(M.saleCollectedAmount(localNoStatus), 200);
});

test('collected: store delivered+cod_paid counts amountDue; pending/refused/prepaid count zero', () => {
  assert.equal(M.saleCollectedAmount(storePaid), 2300);
  assert.equal(M.saleCollectedAmount(storePending), 0);
  assert.equal(M.saleCollectedAmount(storeRefused), 0);
  assert.equal(M.saleCollectedAmount(storePrepaid), 0);
});

test('debt: local unpaid full, partial remainder; store delivered+cod_pending/refused; pending in transit is not a debt', () => {
  assert.equal(M.saleDebtAmount(localUnpaid), 500);
  assert.equal(M.saleDebtAmount(localPartial), 500);
  assert.equal(M.saleDebtAmount(storePending), 1500);
  assert.equal(M.saleDebtAmount(storeRefused), 700);
  assert.equal(M.saleDebtAmount(storePendingTransit), 0);
  assert.equal(M.saleDebtAmount(storePaid), 0);
});

test('prepaid: cod_paid without delivery is its own line — neither revenue nor debt', () => {
  assert.equal(M.salePrepaidAmount(storePrepaid), 900);
  assert.equal(M.salePrepaidAmount(storePaid), 0);
  assert.equal(M.salePrepaidAmount(localPaid), 0);
});

test('collectedRevenue sums collected only, split local/store, and honours the date range (M1: by createdAt)', () => {
  const all = [localPaid, localPartial, localUnpaid, storePaid, storePending, storePrepaid, storeRefused];
  const r = M.collectedRevenue(all);
  assert.equal(r.amount, 3600);
  assert.equal(r.count, 3);
  assert.equal(r.local, 1300);
  assert.equal(r.store, 2300);
  const yesterday = Object.assign({}, localPaid, { date: '2026-11-28' });
  assert.equal(M.collectedRevenue([yesterday], { from: TODAY, to: TODAY }).amount, 0);
  assert.equal(M.collectedRevenue([yesterday], { from: '2026-11-28', to: TODAY }).amount, 1000);
});

test('sale returns subtract from revenue, purchase returns do not (checked in buildDailyClose)', () => {
  // The return-type split lives in buildDailyClose; here the rule is
  // pinned at the source: only returnType 'sale' counts.
  const feed = { sales: [localPaid] };
  const close = M.buildDailyClose(feed,
    [{ returnType: 'sale', total: 200, date: TODAY }, { returnType: 'purchase', total: 999, date: TODAY }],
    [], TODAY, [], {});
  assert.equal(close.returnsSale, 200);
  assert.equal(close.net, 800); // 1000 collected - 200
});

test('buildDebtGroups: two invoices for one customer merge; local + store merge on the same phone', () => {
  const custFor = (s) => (s.customerId === 'c1' ? { phone: '01557887719', name: 'أحمد' } : { phone: '', name: s.customerName || '' });
  const g = M.buildDebtGroups([localPartial, localUnpaid, storePending], [], { today: TODAY, customerFor: custFor });
  // localPartial (أحمد, 500 remaining) + localUnpaid (سارة, 500) +
  // storePending (منى, ph 01557887719) — أحمد's phone is منى's
  // phone in this fixture, so أحمد + منى merge into one group.
  // (N3: the key is the app's shared phone form — the local 01 form
  // the loaded storeCustKey/normalizePhone produce — not the
  // 20-form the removed money.js copy used to mint standalone.)
  assert.equal(g.groups.length, 2);
  const merged = g.groups.find((x) => x.total === 2000);
  assert.ok(merged, 'local partial 500 + store pending 1500 merge on ph:201557887719');
  assert.equal(merged.count, 2);
  assert.equal(g.total, 2500);
  assert.equal(g.count, 3);
});

test('buildDebtGroups: no phone and no name lands in the cash group', () => {
  const g = M.buildDebtGroups([{ id: 'X', source: 'local', payStatus: 'unpaid', total: 100, date: TODAY }], [], { today: TODAY, customerFor: () => ({ phone: '', name: '' }) });
  assert.equal(g.groups.length, 1);
  assert.equal(g.groups[0].key, 'cash');
  assert.equal(g.groups[0].name, 'نقدي');
});

test('buildDebtGroups: overdue = today - dueDate when present, else invoice/delivery day; grace days subtract', () => {
  const inv = { id: 'D1', source: 'local', payStatus: 'unpaid', total: 100, date: '2026-11-20', customerId: 'c9', customerName: 'متأخر' };
  const g1 = M.buildDebtGroups([inv], [], { today: TODAY, customerFor: () => ({ phone: '', name: 'متأخر' }) });
  assert.equal(g1.groups[0].overdueDays, 9);
  const withDue = Object.assign({}, inv, { dueDate: '2026-11-25' });
  const g2 = M.buildDebtGroups([withDue], [], { today: TODAY, customerFor: () => ({ phone: '', name: 'متأخر' }) });
  assert.equal(g2.groups[0].overdueDays, 4);
  const g3 = M.buildDebtGroups([withDue], [], { today: TODAY, graceDays: 2, customerFor: () => ({ phone: '', name: 'متأخر' }) });
  assert.equal(g3.groups[0].overdueDays, 2);
  assert.equal(M.debtGraceDaysOf({}), 0);
  assert.equal(M.debtGraceDaysOf({ debtGraceDays: 5 }), 5);
  assert.equal(M.debtGraceDaysOf({ debtGraceDays: -3 }), 0);
});

test('buildDebtGroups reconciliation: a partial COD payment leaves the remainder; a written-off row leaves the total', () => {
  const cod = [{ orderId: 'o2', amountDue: 800, paid: 300, state: 'partially-paid', history: [] }];
  const sale = Object.assign({}, storePending, { amountDue: 800 });
  const g = M.buildDebtGroups([sale], cod, { today: TODAY });
  assert.equal(g.total, 500);
  assert.equal(g.groups[0].paid, 300);
  const wo = [{ orderId: 'o2', amountDue: 800, paid: 300, state: 'written-off', history: [] }];
  const g2 = M.buildDebtGroups([sale], wo, { today: TODAY });
  assert.equal(g2.total, 0);
  assert.equal(g2.count, 0);
  assert.equal(g2.writtenOffTotal, 500);
  assert.equal(g2.writtenOffCount, 1);
  assert.equal(g2.groups[0].writtenOff.length, 1);
});

test('buildDailyClose (J9 fixture): realised 5000, collected 5700, credit 1000, returns 200, expenses 300, net 5200', () => {
  const localToday = { id: 'L9', source: 'local', payStatus: 'paid', total: 2000, date: TODAY, items: [{ productId: 'p1', qty: 10, unitCost: 100, subtotal: 2000 }] };
  const storeToday = { id: 'S9', orderId: 'o9', source: 'store', status: 'delivered', paymentStatus: 'cod_paid', amountDue: 3000, total: 3000, date: TODAY, deliveredAt: TODAY + 'T10:00:00Z', items: [{ productId: 'p2', qty: 5, unitCost: 200, subtotal: 3000 }] };
  const oldSale = { id: 'SO', orderId: 'o-old', source: 'store', status: 'delivered', paymentStatus: 'cod_paid', amountDue: 700, total: 700, date: '2026-11-20', deliveredAt: '2026-11-20T10:00:00Z' };
  const creditToday = { id: 'L10', source: 'local', payStatus: 'unpaid', total: 1000, date: TODAY };
  const prepaidToday = Object.assign({}, storePrepaid, { amountDue: 400 });
  const feed = { sales: [localToday, storeToday, oldSale, creditToday, prepaidToday] };
  const cod = [{ orderId: 'o-old', amountDue: 700, paid: 700, state: 'paid', history: [{ type: 'paid', amount: 700, at: TODAY + 'T08:00:00Z' }] }];
  const events = M.buildPaymentEvents(feed.sales, cod);
  const close = M.buildDailyClose(feed,
    [{ returnType: 'sale', total: 200, date: TODAY }],
    [{ amount: 300, date: TODAY }, { amount: 50, date: '2026-11-28' }],
    TODAY, events, { products: [] });
  assert.equal(close.realised, 5000);
  assert.equal(close.realisedCount, 2);
  assert.equal(close.collected, 5700);
  assert.equal(close.paymentEventCount, 1);
  assert.equal(close.credit, 1000);
  assert.equal(close.creditCount, 1);
  assert.equal(close.prepaid, 400);
  assert.equal(close.returnsSale, 200);
  assert.equal(close.expenses, 300);
  assert.equal(close.net, 5200);
  assert.equal(close.profit, 2700); // 5000 realised - 2000 cogs - 300
  assert.equal(close.codLocalOnly, true);
});

test('buildDailyClose dedup: a payment event for a sale already counted in realised-today does not double-count', () => {
  const localToday = { id: 'L9', source: 'local', payStatus: 'paid', total: 2000, date: TODAY, paidAt: TODAY + 'T12:00:00Z', paidAtAmount: 2000, items: [] };
  const feed = { sales: [localToday] };
  const events = M.buildPaymentEvents(feed.sales, []);
  assert.equal(events.length, 1);
  const close = M.buildDailyClose(feed, [], [], TODAY, events, {});
  assert.equal(close.realised, 2000);
  assert.equal(close.collected, 2000); // event deduped, not 4000
  assert.equal(close.paymentEventCount, 0);
});

test('buildDailyClose: an empty day is all zeros', () => {
  const close = M.buildDailyClose({ sales: [] }, [], [], TODAY, [], {});
  assert.equal(close.realised, 0);
  assert.equal(close.collected, 0);
  assert.equal(close.net, 0);
  assert.equal(close.profit, 0);
});

// B2 (critic fix round): a partial COD payment on the delivery day
// counts as collected, and the credit is the remainder — the old
// date-based dedup swallowed the payment (collectionDay == today)
// and the credit loop never subtracted it.
test('buildDailyClose (B2): partial payment on the delivery day — collected 300, credit 500', () => {
  const sale = { id: 'S5', orderId: 'o5', source: 'store', status: 'delivered', paymentStatus: 'cod_pending', amountDue: 800, total: 800, date: TODAY, deliveredAt: TODAY + 'T10:00:00Z' };
  const cod = [{ orderId: 'o5', amountDue: 800, paid: 300, state: 'partially-paid', history: [{ type: 'partial', amount: 300, at: TODAY + 'T11:00:00Z' }] }];
  const events = M.buildPaymentEvents([sale], cod);
  assert.equal(events.length, 1);
  assert.equal(events[0].amount, 300);
  const close = M.buildDailyClose({ sales: [sale] }, [], [], TODAY, events, { codDebts: cod });
  assert.equal(close.realised, 0, 'a pending delivery realises nothing');
  assert.equal(close.collected, 300, 'the partial payment is collected today');
  assert.equal(close.paymentEventCount, 1);
  assert.equal(close.credit, 500, 'credit is the remainder after the partial payment');
  assert.equal(close.creditCount, 1);
});

// B2 dedup, membership form: a payment event for a sale that IS
// realised today still dedups (by orderId, not by date).
test('buildDailyClose (B2): a same-day payment for a realised sale still dedups by orderId', () => {
  const sale = { id: 'S6', orderId: 'o6', source: 'store', status: 'delivered', paymentStatus: 'cod_paid', amountDue: 700, total: 700, date: TODAY, deliveredAt: TODAY + 'T10:00:00Z' };
  const cod = [{ orderId: 'o6', amountDue: 700, paid: 700, state: 'paid', history: [{ type: 'paid', amount: 700, at: TODAY + 'T11:00:00Z' }] }];
  const events = M.buildPaymentEvents([sale], cod);
  const close = M.buildDailyClose({ sales: [sale] }, [], [], TODAY, events, { codDebts: cod });
  assert.equal(close.realised, 700);
  assert.equal(close.collected, 700, 'the event must not double-count');
  assert.equal(close.paymentEventCount, 0);
});

// M2 (C2): the per-product table shows collected revenue only — a
// delivered-unpaid store order contributes 0, a local partial only
// its collected share (pro-rata over its lines).
test('productProfitBreakdown (M2): uncollected revenue never shows', () => {
  const unpaidStore = { id: 'X1', orderId: 'ox', source: 'store', status: 'delivered', paymentStatus: 'cod_pending', amountDue: 1000, total: 1000, date: TODAY, deliveredAt: TODAY + 'T09:00:00Z', items: [{ productId: 'p1', qty: 2, unitCost: 100, subtotal: 1000 }] };
  const partialLocal = { id: 'X2', source: 'local', payStatus: 'partial', partialAmt: 300, total: 1000, date: TODAY, items: [{ productId: 'p1', qty: 1, unitCost: 100, subtotal: 1000 }] };
  const paidLocal = { id: 'X3', source: 'local', payStatus: 'paid', total: 500, date: TODAY, items: [{ productId: 'p1', qty: 1, unitCost: 100, subtotal: 500 }] };
  const bp = M.productProfitBreakdown([unpaidStore, partialLocal, paidLocal], []);
  assert.equal(bp.p1.qty, 4, 'qty stays the full sold qty');
  assert.equal(bp.p1.rev, 800, '0 (unpaid store) + 300 (partial share) + 500 (paid)');
  assert.equal(bp.p1.cost, 400, 'cost is unchanged by the rev fix');
});

// M3 (C3): collectedRevenue can date by collection day — a store
// order created yesterday but delivered today counts today.
test('collectedRevenue (M3): byCollectionDay dates by delivery, not creation', () => {
  const deliveredToday = { id: 'Y1', orderId: 'oy', source: 'store', status: 'delivered', paymentStatus: 'cod_paid', amountDue: 700, total: 700, date: '2026-11-28', deliveredAt: TODAY + 'T09:00:00Z' };
  assert.equal(M.collectedRevenue([deliveredToday], { from: TODAY, to: TODAY }).amount, 0, 'by creation day it is yesterday');
  assert.equal(M.collectedRevenue([deliveredToday], { from: TODAY, to: TODAY }, { byCollectionDay: true }).amount, 700, 'by collection day it is today');
});

// N3: the duplicate phone normalizer is gone — debtGroupKey has one
// rule (storeCustKey when loaded, else the shared normalizer / name).
test('debtGroupKey (N3): no second phone normalizer in money.js', () => {
  assert.equal(M.moneyNormalizePhone, undefined, 'the local copy is removed');
  assert.equal(M.debtGroupKey({ phone: '', name: 'أحمد' }), 'nm:أحمد', 'name-only key needs no phone rule');
});

test('buildPaymentEvents caps per-order history at amountDue (a full paid entry on top of partials)', () => {
  const sale = { id: 'S9', orderId: 'o9', source: 'store', status: 'delivered', paymentStatus: 'cod_paid', amountDue: 800, total: 800, date: '2026-11-20', deliveredAt: '2026-11-20T10:00:00Z' };
  const cod = [{ orderId: 'o9', amountDue: 800, paid: 800, state: 'paid', history: [
    { type: 'partial', amount: 300, at: '2026-11-25T10:00:00Z' },
    { type: 'paid', amount: 800, at: TODAY + 'T08:00:00Z' },
  ] }];
  const events = M.buildPaymentEvents([sale], cod);
  assert.equal(events.reduce((a, e) => a + e.amount, 0), 800);
});
