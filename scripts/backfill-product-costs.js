// Store Manager 1.1.8 — backfill planner (item 9a).
// Pure planner + reporter for stamping unitCost onto historic
// store orders. No Firestore, no network, no secrets: it takes
// (orders + inventory + productCosts) and returns a plan. The
// in-app runner (js/backfill.js) owns the session, the snapshot,
// the confirmations and the audited writes; this file never writes
// anything anywhere.
//
// Cost-source order (D4): inventory.costPrice first, then
// productCosts[productId].costPrice, then nothing — a line with no
// cost in either source stays unitCost 0 and is listed as missing.
// A cost is never invented.
//
// B1 — the stamped cost is TODAY's cost, not the cost at sale
// time: every stamped line is flagged backfilled: true and its
// order is flagged approximate: true, and the dry-run report says
// so in plain words. A stamped line stays "approximate" forever —
// it never becomes a precise historic cost.
//
// Scope (Q10): the last 90 days only (the sync cache window,
// HISTORY_DAYS in js/sync.js). Cancelled / expired / returned
// orders are always skipped. Re-running with the same runId is
// idempotent: orders already carrying the run's backfill marker
// are skipped.
//
// Gate (9a): running a plan against real data needs Mohamed's
// explicit approval AFTER seeing the dry-run, plus a verified
// snapshot (backups/backfill-<runId>.json). This file cannot run
// anything — its CLI only prints plans. --run refuses on purpose.
//
// M7 (1.1.8 critic fix round): the backfill write was verified
// against the LIVE rules — mohamed5946/store main firestore.rules,
// fetched 29 Nov 2026 (2844 lines, contract 2026-11-26). Write shape
// PASSES every update-rule check (no status/paymentStatus change,
// changed keys are not sensitive fields, audit entry satisfiable,
// shape windows are create-only, per-line checks were CUT by CUT-8).
// BUT the role check BLOCKS: main's rules have no 'owner' handling
// at all (isAdminOrManager() = admin/manager only), so the write as
// the owner session would be DENIED. The gate stays closed until the
// DEPLOYED rules are confirmed (console / `firebase
// firestore:rules:get`) or the emulator test runs with the main
// rules file. Full record: docs/backfill-rules-check-1.1.8.md.
'use strict';

var BACKFILL_WINDOW_DAYS = 90;
var BACKFILL_SKIPPED_STATUSES = ['cancelled', 'expired', 'returned'];
var BACKFILL_DISCLAIMER = 'التكلفة اللي هتتختم دي تكلفة اليوم، مش تكلفة وقت البيع — السطور المختمة هتفضل متعلّمة «تقريبي» ومش رقم دقيق.';
var BACKFILL_OPERATION = 'backfill_cost';
var BACKFILL_REVERT_OPERATION = 'backfill_revert';

function planDayOf(v) {
  if (!v) return '';
  var d = null;
  if (v instanceof Date) d = v;
  else if (typeof v === 'object' && typeof v.seconds === 'number') d = new Date(v.seconds * 1000);
  else if (typeof v === 'object' && typeof v.toDate === 'function') { try { d = v.toDate(); } catch (e) { d = null; } }
  else d = new Date(v);
  if (!d || isNaN(d.getTime())) return '';
  return d.toISOString().split('T')[0];
}

function planCostFor(productId, inventory, productCosts) {
  var inv = (inventory || {})[productId];
  var invCost = (inv != null && typeof inv === 'object') ? inv.costPrice : inv;
  if (typeof invCost === 'number' && invCost > 0) return { cost: invCost, source: 'inventory' };
  var pc = (productCosts || {})[productId];
  var pcCost = (pc != null && typeof pc === 'object') ? pc.costPrice : pc;
  if (typeof pcCost === 'number' && pcCost > 0) return { cost: pcCost, source: 'productCosts' };
  return { cost: 0, source: 'missing' };
}

function planRunId(prefix) {
  var p = prefix || 'bf';
  var rand = '';
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return p + '-' + crypto.randomUUID().slice(0, 8);
  } catch (e) { /* fall through */ }
  rand = Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  return p + '-' + rand;
}

// Build the dry-run / execution plan.
// input: { orders, inventory, productCosts, windowDays, now, runId, by }
//   orders: Firestore order docs (id, status, createdAt, items[],
//     backfill? marker). inventory: {productId: {costPrice}}
//     or {productId: costPrice}. productCosts: {productId:
//     {costPrice}} or {productId: costPrice}.
//   windowDays: default 90. now: Date / ISO (default: now).
//   runId: reused on re-runs for idempotency; generated when omitted.
function planBackfill(input) {
  var inp = input || {};
  var windowDays = (inp.windowDays != null) ? inp.windowDays : BACKFILL_WINDOW_DAYS;
  var nowDay = planDayOf(inp.now || new Date());
  var nowMs = nowDay ? new Date(nowDay + 'T00:00:00Z').getTime() : Date.now();
  var windowStartMs = nowMs - windowDays * 86400000;
  var runId = inp.runId || planRunId();
  var by = inp.by || '';
  var plans = [];
  var skipped = { outOfWindow: 0, excludedStatus: 0, alreadyBackfilled: 0, noLines: 0 };
  var totals = { orders: 0, linesToStamp: 0, missingLines: 0, linesAlreadyCosted: 0 };

  (inp.orders || []).forEach(function (o) {
    if (!o || !o.id) return;
    if (BACKFILL_SKIPPED_STATUSES.indexOf(o.status || '') !== -1) { skipped.excludedStatus += 1; return; }
    var createdDay = planDayOf(o.createdAt);
    var createdMs = createdDay ? new Date(createdDay + 'T00:00:00Z').getTime() : NaN;
    if (isNaN(createdMs) || createdMs < windowStartMs) { skipped.outOfWindow += 1; return; }
    if (o.backfill && o.backfill.runId === runId && o.backfill.status !== 'reverted') { skipped.alreadyBackfilled += 1; return; }
    var items = o.items || [];
    if (!items.length) { skipped.noLines += 1; return; }
    var entry = { orderId: o.id, lines: [], missing: [], alreadyCosted: 0 };
    items.forEach(function (it, idx) {
      if (!it) return;
      if (it.unitCost > 0 || it.backfilled === true) {
        entry.alreadyCosted += 1;
        return;
      }
      var found = planCostFor(it.productId, inp.inventory, inp.productCosts);
      if (found.source === 'missing') {
        entry.missing.push({ index: idx, productId: it.productId || '', name: it.name || '', qty: it.qty || 0 });
      } else {
        entry.lines.push({
          index: idx, productId: it.productId || '', name: it.name || '',
          qty: it.qty || 0, oldUnitCost: it.unitCost || 0,
          newUnitCost: found.cost, source: found.source,
        });
      }
    });
    if (!entry.lines.length && !entry.missing.length && !entry.alreadyCosted) { skipped.noLines += 1; return; }
    if (!entry.lines.length && !entry.missing.length) return; // nothing to do (all costed)
    totals.orders += 1;
    totals.linesToStamp += entry.lines.length;
    totals.missingLines += entry.missing.length;
    totals.linesAlreadyCosted += entry.alreadyCosted;
    plans.push(entry);
  });

  return {
    runId: runId, by: by, windowDays: windowDays,
    disclaimer: BACKFILL_DISCLAIMER,
    orders: plans, totals: totals, skipped: skipped,
    approximate: true,
  };
}

// The snapshot the runner writes BEFORE any write (gate condition
// 2): the affected orders with their ORIGINAL items, so a revert
// can restore them exactly. Built from the same order list the
// plan was built from — never from the plan alone, so a snapshot
// that disagrees with the plan is caught by validateSnapshot.
function buildBackfillSnapshot(plan, orders) {
  var byId = {};
  (orders || []).forEach(function (o) { if (o && o.id) byId[o.id] = o; });
  var snapOrders = [];
  (plan.orders || []).forEach(function (entry) {
    var o = byId[entry.orderId];
    if (!o) return;
    snapOrders.push({
      orderId: o.id,
      items: JSON.parse(JSON.stringify(o.items || [])),
      missingCostCount: (typeof o.missingCostCount === 'number') ? o.missingCostCount : null,
      backfill: o.backfill ? JSON.parse(JSON.stringify(o.backfill)) : null,
    });
  });
  return {
    runId: plan.runId, at: new Date().toISOString(), by: plan.by || '',
    orders: snapOrders,
    totals: {
      orders: snapOrders.length,
      linesToStamp: plan.totals.linesToStamp,
      missingLines: plan.totals.missingLines,
      originalUnitCostSum: snapOrders.reduce(function (a, so) {
        return a + (so.items || []).reduce(function (b, it) { return b + (it.unitCost || 0) * (it.qty || 0); }, 0);
      }, 0),
    },
  };
}

// The runner re-reads the snapshot (backfill:read-snapshot) and
// verifies it before any write: same runId, same order count and
// ids, same line counts, same original unitCost sum. Anything else
// refuses the run — a missing or partial snapshot is never a
// reason to guess.
function validateSnapshot(plan, snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return { ok: false, error: 'snapshot-missing' };
  if (snapshot.runId !== plan.runId) return { ok: false, error: 'runId-mismatch' };
  if (!Array.isArray(snapshot.orders)) return { ok: false, error: 'snapshot-shape' };
  if (snapshot.orders.length !== plan.orders.length) return { ok: false, error: 'order-count-mismatch' };
  var planIds = {};
  plan.orders.forEach(function (e) { planIds[e.orderId] = e; });
  for (var i = 0; i < snapshot.orders.length; i++) {
    var so = snapshot.orders[i];
    var entry = planIds[so.orderId];
    if (!entry) return { ok: false, error: 'unknown-order:' + so.orderId };
    if ((so.items || []).length !== (entry.lines.length + entry.missing.length + entry.alreadyCosted)) {
      return { ok: false, error: 'line-count-mismatch:' + so.orderId };
    }
  }
  var sum = (snapshot.orders || []).reduce(function (a, so) {
    return a + (so.items || []).reduce(function (b, it) { return b + (it.unitCost || 0) * (it.qty || 0); }, 0);
  }, 0);
  if (snapshot.totals && typeof snapshot.totals.originalUnitCostSum === 'number'
    && snapshot.totals.originalUnitCostSum !== sum) {
    return { ok: false, error: 'original-sum-mismatch' };
  }
  return { ok: true };
}

// Pure application of one plan entry to one order doc: returns the
// new items array + the backfill marker to write (merge). The
// caller writes via auditedWrite (operation backfill_cost).
function applyPlanToOrder(order, entry, runId, by, at) {
  var items = JSON.parse(JSON.stringify(order.items || []));
  (entry.lines || []).forEach(function (ln) {
    var it = items[ln.index];
    if (!it) return;
    it.unitCost = ln.newUnitCost;
    it.backfilled = true;
  });
  return {
    items: items,
    backfill: { runId: runId, at: at || new Date().toISOString(), by: by || '', approximate: true },
  };
}

// Revert plan from a snapshot: restore every line to its original
// unitCost and drop the backfilled flag. Refuses without a usable
// snapshot — there is no revert without one.
function planRevert(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !Array.isArray(snapshot.orders) || !snapshot.orders.length) {
    return { ok: false, error: 'snapshot-missing' };
  }
  if (!snapshot.runId) return { ok: false, error: 'snapshot-runId-missing' };
  var orders = snapshot.orders.map(function (so) {
    return { orderId: so.orderId, items: JSON.parse(JSON.stringify(so.items || [])) };
  });
  return { ok: true, runId: snapshot.runId, orders: orders, totalOrders: orders.length };
}

// Pure application of a revert to one order doc: original items +
// the marker kept, flagged reverted (N2 — flagged, never deleted,
// so the audit trail survives and a second revert is a safe no-op).
function applyRevertToOrder(order, snapshotEntry, by, at) {
  var items = JSON.parse(JSON.stringify(snapshotEntry.items || []));
  items.forEach(function (it) { if (it) delete it.backfilled; });
  var prev = (order && order.backfill) || {};
  return {
    items: items,
    backfill: {
      runId: prev.runId || snapshotEntry.runId || '',
      at: prev.at || '',
      by: prev.by || '',
      approximate: true,
      status: 'reverted',
      revertedAt: at || new Date().toISOString(),
      revertedBy: by || '',
    },
  };
}

function dryRunReport(plan) {
  var lines = [];
  lines.push('Backfill dry-run — run ' + plan.runId);
  lines.push(BACKFILL_DISCLAIMER);
  lines.push('النطاق: آخر ' + plan.windowDays + ' يوم — ' + plan.totals.orders + ' طلب هيتأثر');
  lines.push('سطور هتتختم: ' + plan.totals.linesToStamp + ' · سطور من غير تكلفة في أي مصدر (هتفضل 0): ' + plan.totals.missingLines + ' · سطور متكلفة أصلاً: ' + plan.totals.linesAlreadyCosted);
  lines.push('متخطي: خارج النافذة ' + plan.skipped.outOfWindow + ' · ملغي/منتهي/مرتجع ' + plan.skipped.excludedStatus + ' · مختم قبل كده بنفس الـ runId ' + plan.skipped.alreadyBackfilled);
  lines.push('كل سطر مختم هيتعلّم backfilled: true والطلب approximate: true — الربح هيفضل «تقريبي» طول ما فيه سطور زي دي.');
  return lines.join('\n');
}

var BackfillPlanner = {
  BACKFILL_WINDOW_DAYS: BACKFILL_WINDOW_DAYS,
  BACKFILL_DISCLAIMER: BACKFILL_DISCLAIMER,
  BACKFILL_OPERATION: BACKFILL_OPERATION,
  BACKFILL_REVERT_OPERATION: BACKFILL_REVERT_OPERATION,
  planBackfill: planBackfill,
  planCostFor: planCostFor,
  buildBackfillSnapshot: buildBackfillSnapshot,
  validateSnapshot: validateSnapshot,
  applyPlanToOrder: applyPlanToOrder,
  planRevert: planRevert,
  applyRevertToOrder: applyRevertToOrder,
  dryRunReport: dryRunReport,
};

if (typeof globalThis !== 'undefined') {
  globalThis.App = globalThis.App || {};
  globalThis.App.backfillPlanner = BackfillPlanner;
}
if (typeof module !== 'undefined' && module.exports) module.exports = BackfillPlanner;

// CLI: plans only, never a run. --run refuses on purpose (gate 9a).
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  var fs = require('node:fs');
  var args = process.argv.slice(2);
  function argVal(name) {
    for (var i = 0; i < args.length; i++) {
      if (args[i] === name && args[i + 1]) return args[i + 1];
      if (args[i].indexOf(name + '=') === 0) return args[i].slice(name.length + 1);
    }
    return null;
  }
  if (args.indexOf('--run') !== -1 || args.indexOf('--execute') !== -1) {
    console.error('مرفوض: تشغيل الـ backfill على داتا حقيقية مقفول على موافقة محمد الصريحة بعد الـ dry-run + نسخة احتياطية (gate 9a). التشغيل من داخل البرنامج بس (owner).');
    process.exit(1);
  }
  if (args.indexOf('--revert-plan') !== -1) {
    var snapPath = argVal('--snapshot');
    if (!snapPath) { console.error('usage: --revert-plan --snapshot <backups/backfill-<runId>.json>'); process.exit(1); }
    var snap = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
    var rev = planRevert(snap);
    if (!rev.ok) { console.error('الـ revert مرفوض: ' + rev.error + ' — مفيش revert من غير لقطة سليمة.'); process.exit(1); }
    console.log('Revert plan — run ' + rev.runId + ': ' + rev.totalOrders + ' طلب هيرجع لقيم unitCost الأصلية، والـ marker هيتعلّم reverted (مش هيتمسح).');
    process.exit(0);
  }
  var inputPath = argVal('--input');
  if (args.indexOf('--dry-run') !== -1) {
    if (!inputPath) { console.error('usage: --dry-run --input <orders.json>  ({orders, inventory, productCosts})'); process.exit(1); }
    var input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
    var plan = planBackfill(input);
    console.log(dryRunReport(plan));
    process.exit(0);
  }
  console.error('usage: --dry-run --input <orders.json> | --revert-plan --snapshot <file> | --run (مرفوض — الـ gate)');
  process.exit(1);
}
