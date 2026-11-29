// 1.1.8 item 15: the daily-summary task rows are pure counters —
// feed in, three task counts out. No DOM, no Firebase, no writes.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

function load() {
  const ctx = { console };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'today-tasks.js'), 'utf8'), ctx, { filename: 'js/today-tasks.js' });
  return vm.runInContext('App.todayTasks', ctx);
}

// A callable draft: name + non-empty cart + valid Egyptian mobile.
const CALLABLE = { name: 'أحمد', phone: '01557887719', cart: [{ productId: 'p1', qty: 1 }] };
const JUNK_NO_PHONE = { name: 'مجهول', phone: '', cart: [{ productId: 'p1', qty: 1 }] };
const CONVERTED = Object.assign({}, CALLABLE, { status: 'converted' });

test('today-tasks.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'today-tasks.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/today-tasks.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('TASK_TARGETS: low stock → dashboard, debts → debts page, incomplete → incomplete page', () => {
  const tt = load();
  assert.equal(tt.TASK_TARGETS.lowStock, 'dashboard', 'low stock links to the dashboard lsList');
  assert.equal(tt.TASK_TARGETS.debts, 'debts', 'debts links to the debts page (item 11)');
  assert.equal(tt.TASK_TARGETS.incomplete, 'incomplete', 'incomplete links to the incomplete-orders page');
});

test('three counters from the feed and the drafts', () => {
  const tt = load();
  const feed = {
    products: [{ name: 'لمبة', stock: 2 }, { name: 'سلك', stock: 9 }, { name: 'فيشة', stock: 5 }],
    sales: [
      { payStatus: 'unpaid', total: 100 },
      { payStatus: 'partial', total: 200, partialAmt: 50 },
      { payStatus: 'unpaid', total: 300 },
    ],
  };
  const drafts = [CALLABLE, JUNK_NO_PHONE, CONVERTED];
  const t = tt.getTodayTasks(feed, drafts, { lowStockLimit: 5, draftsKnown: true });
  assert.equal(t.lowStock.count, 2, 'stock 2 and stock 5 are at/below the limit of 5');
  assert.equal(t.debts.count, 3, 'unpaid + partial + unpaid = 3 debts');
  assert.equal(t.debts.amount, 550, '100 + (200-50) + 300');
  assert.equal(t.incomplete.count, 1, 'only the callable new draft counts');
  assert.equal(t.allClear, false);
});

test('zero state on all four inputs → allClear', () => {
  const tt = load();
  const t = tt.getTodayTasks({ products: [], sales: [] }, [], { draftsKnown: true, lateCount: 0 });
  assert.equal(t.lowStock.count, 0);
  assert.equal(t.debts.count, 0);
  assert.equal(t.debts.amount, 0);
  assert.equal(t.incomplete.count, 0);
  assert.equal(t.allClear, true, 'N8: all four inputs known-zero');
});

test('offline: drafts never arrived → incomplete is "—", never 0, and allClear is false', () => {
  const tt = load();
  const t = tt.getTodayTasks({ products: [], sales: [] }, [], { draftsKnown: false });
  assert.equal(t.incomplete.count, null, 'M8: unknown, not zero');
  assert.equal(t.incomplete.offline, true);
  assert.equal(t.allClear, false, 'an unknown count must not read as "all clear"');
});

test('late orders block allClear even when the three counters are zero', () => {
  const tt = load();
  const t = tt.getTodayTasks({ products: [], sales: [] }, [], { draftsKnown: true, lateCount: 1 });
  assert.equal(t.allClear, false);
  assert.equal(t.lateCount, 1);
});

test('debt amounts: unpaid counts the full total, partial counts total minus paid', () => {
  const tt = load();
  const d = tt.plainDebtTotals([
    { payStatus: 'unpaid', total: 100 },
    { payStatus: 'partial', total: 200, partialAmt: 80 },
    { payStatus: 'partial', total: 50, partialAmt: 50 },
    { payStatus: 'paid', total: 999 },
    { payStatus: 'delivered', total: 999 },
  ]);
  assert.equal(d.count, 3, 'paid/delivered are not debts');
  assert.equal(d.amount, 100 + 120 + 0);
});

test('B2: one delivered COD order is one debt with the right amount, never two', () => {
  const tt = load();
  // The projection puts a delivered COD order in the feed once, with
  // payStatus 'unpaid' — the plain filter counts it exactly once.
  const d = tt.plainDebtTotals([{ payStatus: 'unpaid', total: 230 }]);
  assert.equal(d.count, 1);
  assert.equal(d.amount, 230);
  // And the summary never calls syncCodDebts(): the debt calculator
  // is injected by the caller. A buildDebtGroups-style calc that
  // applies a COD partial payment (paid 100 of 230) is used as-is.
  const t = tt.getTodayTasks(
    { products: [], sales: [{ payStatus: 'unpaid', total: 230 }] },
    [],
    { draftsKnown: true, debtCalc: () => ({ count: 1, amount: 130 }) },
  );
  assert.equal(t.debts.count, 1);
  assert.equal(t.debts.amount, 130, 'the injected calc wins over the plain filter');
});

test('countIncompleteDrafts is the badge count: no phone dedup', () => {
  const tt = load();
  const samePhone = Object.assign({}, CALLABLE, { name: 'عميل تاني' });
  assert.equal(tt.countIncompleteDrafts([CALLABLE, samePhone], undefined), 2,
    'two callable new drafts on the same phone count twice — the badge counts before dedup');
  assert.equal(tt.countIncompleteDrafts([JUNK_NO_PHONE, CONVERTED], undefined), 0);
  assert.equal(tt.countIncompleteDrafts(null, undefined), 0);
});

test('isCallableDraft: name + non-empty cart + valid Egyptian mobile', () => {
  const tt = load();
  assert.equal(tt.isCallableDraft(CALLABLE), true);
  assert.equal(tt.isCallableDraft({ name: 'أحمد', phone: '+201557887719', cart: [{}] }), true, '+20 form folds to 01');
  assert.equal(tt.isCallableDraft({ name: 'أحمد', phone: '01012345678', cart: [{}] }), true);
  assert.equal(tt.isCallableDraft({ name: 'أحمد', phone: '0155788771', cart: [{}] }), false, 'too short');
  assert.equal(tt.isCallableDraft({ name: 'أحمد', phone: '01557887719', cart: [] }), false, 'empty cart');
  assert.equal(tt.isCallableDraft({ name: '  ', phone: '01557887719', cart: [{}] }), false, 'blank name');
  assert.equal(tt.isCallableDraft(null), false);
});

test('lowStockLimit defaults to 5 and is honored when given', () => {
  const tt = load();
  const feed = { products: [{ stock: 5 }, { stock: 6 }], sales: [] };
  assert.equal(tt.getTodayTasks(feed, [], { draftsKnown: true }).lowStock.count, 1, 'stock 5 counts at the default limit');
  assert.equal(tt.getTodayTasks(feed, [], { draftsKnown: true, lowStockLimit: 2 }).lowStock.count, 0);
});
