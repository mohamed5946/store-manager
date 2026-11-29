// 1.1.8 item 9a — the backfill planner (scripts/) is pure and
// tested by require; the in-app runner (js/backfill.js) is tested
// in a vm world with a fake auditedWrite. Nothing here writes to
// real data: the CLI --run refuses, and the runner's execute
// refuses without an explicit approval (the gate).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const Planner = require(path.join(ROOT, 'scripts', 'backfill-product-costs.js'));

const NOW = new Date();
function isoDaysAgo(n) {
  const d = new Date(NOW);
  d.setDate(d.getDate() - n);
  return d.toISOString();
}
function order(id, over) {
  return Object.assign({
    id, status: 'delivered', paymentStatus: 'cod_paid',
    createdAt: isoDaysAgo(5),
    items: [{ productId: 'p1', name: 'لمبة', price: 100, qty: 2 }],
  }, over || {});
}

test('backfill planner passes node --check; runner passes node --check', () => {
  for (const f of ['scripts/backfill-product-costs.js', 'js/backfill.js']) {
    const r = spawnSync(process.execPath, ['--check', path.join(ROOT, f)], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, f + ' fails node --check:\n' + (r.stderr || r.stdout || ''));
  }
});

test('planBackfill: inventory cost wins over productCosts; a line with no cost anywhere stays 0 and is listed missing', () => {
  const plan = Planner.planBackfill({
    orders: [order('o1', { items: [
      { productId: 'p1', name: 'لمبة', price: 100, qty: 2 },
      { productId: 'p2', name: 'سلك', price: 50, qty: 1 },
      { productId: 'p9', name: 'غريب', price: 10, qty: 3 },
    ] })],
    inventory: { p1: { costPrice: 60 }, p2: { costPrice: 40 } },
    productCosts: { p1: { costPrice: 55 }, p2: { costPrice: 30 } },
    windowDays: 90, now: NOW, runId: 'bf-t1', by: 'owner',
  });
  assert.equal(plan.orders.length, 1);
  const e = plan.orders[0];
  assert.equal(e.lines.length, 2);
  assert.equal(e.lines[0].newUnitCost, 60, 'inventory beats productCosts for p1');
  assert.equal(e.lines[0].source, 'inventory');
  assert.equal(e.lines[1].newUnitCost, 40, 'inventory beats productCosts for p2');
  assert.equal(e.missing.length, 1);
  assert.equal(e.missing[0].productId, 'p9');
  assert.equal(plan.totals.missingLines, 1);
});

test('planBackfill: cancelled/expired/returned and out-of-window orders are always skipped; costed lines are not re-stamped', () => {
  const plan = Planner.planBackfill({
    orders: [
      order('ok'),
      order('canc', { status: 'cancelled' }),
      order('exp', { status: 'expired' }),
      order('ret', { status: 'returned' }),
      order('old', { createdAt: isoDaysAgo(120) }),
      order('costed', { items: [{ productId: 'p1', name: 'لمبة', price: 100, qty: 1, unitCost: 55 }] }),
      order('bfed', { items: [{ productId: 'p1', name: 'لمبة', price: 100, qty: 1, backfilled: true }] }),
      order('mixed', { items: [
        { productId: 'p1', name: 'لمبة', price: 100, qty: 1, unitCost: 55 },
        { productId: 'p1', name: 'لمبة', price: 100, qty: 1 },
      ] }),
    ],
    inventory: { p1: { costPrice: 60 } },
    productCosts: {},
    windowDays: 90, now: NOW, runId: 'bf-t2', by: 'owner',
  });
  assert.deepEqual(plan.orders.map((e) => e.orderId), ['ok', 'mixed']);
  assert.equal(plan.skipped.excludedStatus, 3);
  assert.equal(plan.skipped.outOfWindow, 1);
  // A fully-costed order is skipped outright ("nothing to do") —
  // alreadyCosted only counts costed lines inside PLANNED orders.
  assert.equal(plan.totals.linesAlreadyCosted, 1);
});

test('planBackfill is idempotent for the same runId: an order already stamped by this run is skipped', () => {
  const stamped = order('o1', { backfill: { runId: 'bf-t3', at: isoDaysAgo(1), by: 'owner', approximate: true } });
  // The stamped lines carry backfilled: true, so they count as
  // already-costed; an order with the run marker AND unstamped
  // lines is skipped as alreadyBackfilled.
  stamped.items = [{ productId: 'p1', name: 'لمبة', price: 100, qty: 2 }];
  const plan = Planner.planBackfill({
    orders: [stamped], inventory: { p1: { costPrice: 60 } }, productCosts: {},
    windowDays: 90, now: NOW, runId: 'bf-t3', by: 'owner',
  });
  assert.equal(plan.orders.length, 0);
  assert.equal(plan.skipped.alreadyBackfilled, 1);
});

test('snapshot round-trip: build + validate passes; a tampered runId or a missing snapshot refuses', () => {
  const orders = [order('o1'), order('o2')];
  const plan = Planner.planBackfill({
    orders, inventory: { p1: { costPrice: 60 } }, productCosts: {},
    windowDays: 90, now: NOW, runId: 'bf-t4', by: 'owner',
  });
  const snap = Planner.buildBackfillSnapshot(plan, orders);
  assert.equal(snap.runId, 'bf-t4');
  assert.equal(snap.orders.length, 2);
  assert.equal(Planner.validateSnapshot(plan, snap).ok, true);
  const tampered = JSON.parse(JSON.stringify(snap));
  tampered.runId = 'bf-other';
  assert.equal(Planner.validateSnapshot(plan, tampered).ok, false);
  assert.equal(Planner.validateSnapshot(plan, null).ok, false);
  assert.equal(Planner.validateSnapshot(plan, {}).ok, false);
});

test('applyPlanToOrder stamps unitCost + backfilled and the marker says approximate (B1: today’s cost, not sale-time cost)', () => {
  const plan = Planner.planBackfill({
    orders: [order('o1')], inventory: { p1: { costPrice: 60 } }, productCosts: {},
    windowDays: 90, now: NOW, runId: 'bf-t5', by: 'owner',
  });
  const next = Planner.applyPlanToOrder(order('o1'), plan.orders[0], 'bf-t5', 'owner');
  assert.equal(next.items[0].unitCost, 60);
  assert.equal(next.items[0].backfilled, true);
  assert.equal(next.backfill.runId, 'bf-t5');
  assert.equal(next.backfill.approximate, true);
});

test('revert: planRevert restores the original items and the marker is flagged reverted, never deleted', () => {
  const orders = [order('o1')];
  const plan = Planner.planBackfill({
    orders, inventory: { p1: { costPrice: 60 } }, productCosts: {},
    windowDays: 90, now: NOW, runId: 'bf-t6', by: 'owner',
  });
  const snap = Planner.buildBackfillSnapshot(plan, orders);
  const rev = Planner.planRevert(snap);
  assert.equal(rev.ok, true);
  assert.equal(rev.totalOrders, 1);
  const stamped = Planner.applyPlanToOrder(order('o1'), plan.orders[0], 'bf-t6', 'owner');
  const stampedOrder = Object.assign(order('o1'), { items: stamped.items, backfill: stamped.backfill });
  const back = Planner.applyRevertToOrder(stampedOrder, rev.orders[0], 'owner');
  assert.equal(back.items[0].unitCost, undefined, 'the original line had no unitCost');
  assert.equal(back.items[0].backfilled, undefined);
  assert.equal(back.backfill.status, 'reverted');
  assert.equal(back.backfill.runId, 'bf-t6', 'the marker survives, flagged');
  assert.equal(Planner.planRevert(null).ok, false, 'no revert without a snapshot');
  assert.equal(Planner.planRevert({}).ok, false);
});

test('dryRunReport states plainly that the stamped cost is today’s cost, not the sale-time cost', () => {
  const plan = Planner.planBackfill({
    orders: [order('o1')], inventory: { p1: { costPrice: 60 } }, productCosts: {},
    windowDays: 90, now: NOW, runId: 'bf-t7', by: 'owner',
  });
  const rep = Planner.dryRunReport(plan);
  assert.ok(rep.includes('تكلفة اليوم، مش تكلفة وقت البيع'));
  assert.ok(rep.includes('bf-t7'));
});

test('CLI: --run / --execute refuse with exit 1 (the gate); --dry-run prints the report', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-test-'));
  const input = path.join(tmp, 'input.json');
  fs.writeFileSync(input, JSON.stringify({
    orders: [order('o1')], inventory: { p1: { costPrice: 60 } }, productCosts: {},
    windowDays: 90, runId: 'bf-cli', by: 'owner',
  }));
  const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'backfill-product-costs.js'), '--run'], { encoding: 'utf8' });
  assert.strictEqual(run.status, 1);
  assert.ok((run.stderr || '').includes('مرفوض'));
  const dry = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'backfill-product-costs.js'), '--dry-run', '--input', input], { encoding: 'utf8' });
  assert.strictEqual(dry.status, 0, dry.stderr || dry.stdout);
  assert.ok(dry.stdout.includes('تكلفة اليوم، مش تكلفة وقت البيع'));
  const snap = Planner.buildBackfillSnapshot(
    Planner.planBackfill({ orders: [order('o1')], inventory: { p1: { costPrice: 60 } }, productCosts: {}, windowDays: 90, now: NOW, runId: 'bf-cli', by: 'owner' }),
    [order('o1')]);
  const snapPath = path.join(tmp, 'snap.json');
  fs.writeFileSync(snapPath, JSON.stringify(snap));
  const rev = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'backfill-product-costs.js'), '--revert-plan', '--snapshot', snapPath], { encoding: 'utf8' });
  assert.strictEqual(rev.status, 0, rev.stderr || rev.stdout);
  assert.ok(rev.stdout.includes('bf-cli'));
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ---- The in-app runner (js/backfill.js) in a vm world ----
function loadRunner() {
  const ctx = { console, setTimeout, clearTimeout, window: null };
  ctx.window = ctx;
  ctx.window.api = undefined;
  ctx.window.StoreFB = undefined;
  vm.createContext(ctx);
  for (const f of ['scripts/backfill-product-costs.js', 'js/backfill.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  ctx.logActivity = () => {};
  ctx.toast = () => {};
  return ctx;
}

test('runner gate: runBackfillExecute always refuses and logs the attempt', async () => {
  const ctx = loadRunner();
  const logged = [];
  ctx.logActivity = (ev) => { logged.push(ev); };
  const bf = vm.runInContext('App.backfill', ctx);
  assert.equal(bf.gateStatus().allowed, false);
  const r = await bf.execute();
  assert.equal(r.error, 'gate');
  assert.ok(logged.includes('backfill-run-blocked'));
});

test('runner executePlan: stamps through auditedWrite with the original items in oldValues, and marks the order approximate', async () => {
  const ctx = loadRunner();
  const orders = [order('o1'), order('o2')];
  const plan = Planner.planBackfill({
    orders, inventory: { p1: { costPrice: 60 } }, productCosts: {},
    windowDays: 90, now: NOW, runId: 'bf-r1', by: 'owner',
  });
  const snap = Planner.buildBackfillSnapshot(plan, orders);
  const writes = [];
  const fakeWrite = async (opts) => { writes.push(opts); };
  const bf = vm.runInContext('App.backfill', ctx);
  const r = await bf.executePlan(plan, snap, { orders, auditedWrite: fakeWrite, planner: Planner });
  assert.equal(r.ok, true);
  assert.equal(r.stamped.join(','), 'o1,o2');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].operation, 'backfill_cost');
  const w1 = writes[0].writes['orders/o1'];
  assert.equal(w1.items[0].unitCost, 60);
  assert.equal(w1.items[0].backfilled, true);
  assert.equal(w1.approximate, true);
  assert.equal(w1.backfill.runId, 'bf-r1');
  assert.equal(writes[0].oldValues['orders/o1'].items[0].unitCost, undefined, 'oldValues carry the original (unstamped) items');
  const bad = await bf.executePlan(plan, { runId: 'bf-other', orders: [] }, { orders, auditedWrite: fakeWrite, planner: Planner });
  assert.equal(bad.error, 'snapshot-invalid', 'a snapshot that disagrees with the plan refuses');
  assert.equal(writes.length, 1, 'nothing was written for the refused run');
});

test('runner revertPlan: restores original items, flags the marker reverted, and a missing snapshot refuses', async () => {
  const ctx = loadRunner();
  const orders = [order('o1')];
  const plan = Planner.planBackfill({
    orders, inventory: { p1: { costPrice: 60 } }, productCosts: {},
    windowDays: 90, now: NOW, runId: 'bf-r2', by: 'owner',
  });
  const snap = Planner.buildBackfillSnapshot(plan, orders);
  const stamped = Planner.applyPlanToOrder(orders[0], plan.orders[0], 'bf-r2', 'owner');
  const stampedOrders = [Object.assign({}, orders[0], { items: stamped.items, backfill: stamped.backfill })];
  const writes = [];
  const fakeWrite = async (opts) => { writes.push(opts); };
  const bf = vm.runInContext('App.backfill', ctx);
  const r = await bf.revertPlan('bf-r2', {
    readSnapshot: async () => ({ ok: true, snapshot: snap }),
    auditedWrite: fakeWrite, orders: stampedOrders, planner: Planner,
  });
  assert.equal(r.ok, true);
  assert.equal(r.reverted.join(','), 'o1');
  const w1 = writes[0].writes['orders/o1'];
  assert.equal(w1.items[0].unitCost, undefined);
  assert.equal(w1.backfill.status, 'reverted');
  assert.equal(writes[0].operation, 'backfill_revert');
  const missing = await bf.revertPlan('bf-r2', {
    readSnapshot: async () => ({ ok: false, error: 'not-found' }),
    auditedWrite: fakeWrite, orders: stampedOrders, planner: Planner,
  });
  assert.equal(missing.error, 'snapshot-invalid');
  assert.equal(writes.length, 1, 'no second write without a snapshot');
});
