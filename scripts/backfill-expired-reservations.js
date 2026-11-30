// Store Manager 1.1.9 — backfill planner (item 2-t, leaked reservations).
// Pure planner + reporter for the reservations leaked by manual
// new -> expired transitions BEFORE 1.1.9. No Firestore, no network,
// no secrets: it takes (orders + inventory) and returns a plan.
// The in-app runner owns the session, the snapshot, the confirmations
// and the audited writes; this file never writes anything anywhere.
//
// Why the leak exists: before 1.1.9 a manual expire only flipped the
// status — it never released the reservation (reserved -= qty) and
// never stamped cancelReason 'reservation_expired'. The sweep (and
// the 1.1.9 manual expire) stamps both. So a leaked reservation is
// exactly: an 'expired' order WITHOUT the 'reservation_expired'
// stamp. The 1.1.9 factory never creates one again.
//
// Algorithm (§7.3, gate 2-t): recompute reserved per product from
// LIVE orders (status new..in_transit — the only statuses that hold
// a reservation: new, accepted, preparing, ready, in_transit) and
// compare with the STORED inventory.reserved. The difference
// (stored - live) is the leaked reservation. Delivered orders hold
// nothing (delivery deducts stock AND releases the reservation);
// cancelled / expired / returned orders hold nothing.
//
// DRY-RUN FIRST: the CLI only prints the plan. A live run needs,
// in order: (1) a verified backup of the affected inventory docs
// (backups/reservations-<runId>.json), (2) Mohamed's explicit
// approval AFTER seeing the dry-run, (3) confirm: true. This file
// cannot run anything against Firestore — the live run happens
// inside the app (owner only), from the snapshot this planner
// builds. --run refuses on purpose, same as backfill-product-costs.
'use strict';

var LIVE_STATUSES = ['new', 'accepted', 'preparing', 'ready', 'in_transit'];
var EXPIRED_STAMP = 'reservation_expired';

function planRunId(prefix) {
  var p = prefix || 'res';
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return p + '-' + crypto.randomUUID().slice(0, 8);
  } catch (e) { /* fall through */ }
  return p + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
}

function qtyOf(items) {
  var out = {};
  (items || []).forEach(function (it) {
    if (!it || !it.productId) return;
    // Goldfish N5 (re-review): coerce like aggregateOrderLines — a
    // string qty would corrupt the sum via concatenation ("02").
    out[it.productId] = (out[it.productId] || 0) + (Number(it.qty) || 0);
  });
  return out;
}

function addInto(dst, src) {
  Object.keys(src || {}).forEach(function (k) { dst[k] = (dst[k] || 0) + src[k]; });
  return dst;
}

// Build the dry-run / execution plan.
//   orders: Firestore order docs (id, status, cancelReason, items[]).
//   inventory: {productId: {reserved}} or {productId: reserved}.
// Returns { runId, candidates, liveReserved, storedReserved, leaked,
//   writes, anomalies, totals }.
//   candidates: expired orders WITHOUT the reservation_expired stamp
//     (the only orders that can have leaked a reservation).
//   liveReserved: recomputed reserved per product from live orders.
//   storedReserved: the inventory.reserved values as stored.
//   leaked: stored - live, only where stored > live.
//   writes: one per leaked product — {productId, from, to, leaked}.
//   anomalies: products where stored < live (stored reserved is
//     SHORT of what live orders hold — an over-release, a different
//     problem; the backfill never ADDS reserved back).
function planBackfill(orders, inventory) {
  var runId = planRunId();
  var candidates = [];
  var liveReserved = {};
  var storedReserved = {};
  var totals = { orders: 0, liveOrders: 0, candidates: 0, leakedUnits: 0 };

  (orders || []).forEach(function (o) {
    if (!o || !o.id) return;
    totals.orders += 1;
    if (o.status === 'expired' && o.cancelReason !== EXPIRED_STAMP) {
      candidates.push(o);
    }
    if (LIVE_STATUSES.indexOf(o.status || '') !== -1) {
      totals.liveOrders += 1;
      addInto(liveReserved, qtyOf(o.items || []));
    }
  });
  totals.candidates = candidates.length;

  Object.keys(inventory || {}).forEach(function (pid) {
    var inv = inventory[pid];
    var r = (inv != null && typeof inv === 'object') ? (inv.reserved || 0) : (inv || 0);
    storedReserved[pid] = r;
  });

  var leaked = {};
  var writes = [];
  var anomalies = [];
  var allProducts = {};
  Object.keys(liveReserved).forEach(function (k) { allProducts[k] = true; });
  Object.keys(storedReserved).forEach(function (k) { allProducts[k] = true; });
  Object.keys(allProducts).forEach(function (pid) {
    var live = liveReserved[pid] || 0;
    var stored = storedReserved[pid] || 0;
    if (stored > live) {
      leaked[pid] = stored - live;
      totals.leakedUnits += stored - live;
      writes.push({ productId: pid, from: stored, to: live, leaked: stored - live });
    } else if (stored < live) {
      anomalies.push({ productId: pid, stored: stored, live: live, shortBy: live - stored });
    }
  });

  return {
    runId: runId,
    candidates: candidates,
    liveReserved: liveReserved,
    storedReserved: storedReserved,
    leaked: leaked,
    writes: writes,
    anomalies: anomalies,
    totals: totals,
  };
}

// The snapshot the runner writes BEFORE any write (gate condition):
// the affected inventory docs with their ORIGINAL reserved values,
// so a revert can restore them exactly.
function buildBackfillSnapshot(plan, inventory) {
  var docs = [];
  (plan.writes || []).forEach(function (w) {
    var inv = (inventory || {})[w.productId];
    var reserved = (inv != null && typeof inv === 'object') ? (inv.reserved || 0) : (inv || 0);
    docs.push({ productId: w.productId, reserved: reserved });
  });
  return {
    runId: plan.runId, at: new Date().toISOString(),
    inventory: docs,
    totals: { products: docs.length, leakedUnits: plan.totals.leakedUnits },
  };
}

// The runner re-reads the snapshot and verifies it before any
// write: same runId, same products, same original reserved values.
// Anything else refuses the run — a missing or partial snapshot
// is never a reason to guess.
function validateSnapshot(plan, snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return { ok: false, error: 'snapshot-missing' };
  if (snapshot.runId !== plan.runId) return { ok: false, error: 'runId-mismatch' };
  if (!Array.isArray(snapshot.inventory)) return { ok: false, error: 'snapshot-shape' };
  if (snapshot.inventory.length !== (plan.writes || []).length) return { ok: false, error: 'product-count-mismatch' };
  var byId = {};
  snapshot.inventory.forEach(function (d) { if (d && d.productId) byId[d.productId] = d; });
  for (var i = 0; i < (plan.writes || []).length; i++) {
    var w = plan.writes[i];
    var d = byId[w.productId];
    if (!d) return { ok: false, error: 'unknown-product:' + w.productId };
    if (d.reserved !== w.from) return { ok: false, error: 'reserved-mismatch:' + w.productId };
  }
  return { ok: true };
}

// Pure application of one planned write to an inventory doc:
// returns the new reserved value (merge). The caller writes via
// auditedWrite with the operation 'backfill_reservations'.
function applyPlanToInventory(write) {
  return { reserved: write.to };
}

// Revert plan from a snapshot: restore every product to its
// original reserved value. Refuses without a usable snapshot.
function planRevert(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !Array.isArray(snapshot.inventory) || !snapshot.inventory.length) {
    return { ok: false, error: 'snapshot-missing' };
  }
  if (!snapshot.runId) return { ok: false, error: 'snapshot-runId-missing' };
  return {
    ok: true, runId: snapshot.runId,
    inventory: snapshot.inventory.map(function (d) { return { productId: d.productId, reserved: d.reserved }; }),
    totalProducts: snapshot.inventory.length,
  };
}

// The dry-run report: what would change, what would not, and the
// exact gate for the live run. Never claims writes were applied.
function renderDryRun(plan) {
  var lines = [];
  lines.push('DRY-RUN — leaked-reservation backfill, run ' + plan.runId);
  lines.push('المرشحين: ' + plan.totals.candidates + ' طلب منتهي من غير ختم reservation_expired (دول بس اللي ممكن يكونوا سرّبوا حجز).');
  lines.push('الطلبات الحية اللي ماسكة حجز دلوقتي: ' + plan.totals.liveOrders + ' طلب (new..in_transit).');
  if (!plan.writes.length) {
    lines.push('مفيش تسريب: المخزون المحفوظ مطابق لإعادة الحساب من الطلبات الحية. مفيش كتابة هتتم.');
  } else {
    lines.push('التسريب الكلي: ' + plan.totals.leakedUnits + ' وحدة في ' + plan.writes.length + ' منتج:');
    plan.writes.forEach(function (w) {
      lines.push('  - ' + w.productId + ': reserved ' + w.from + ' -> ' + w.to + ' (تسرّب ' + w.leaked + ')');
    });
  }
  if (plan.anomalies.length) {
    lines.push('تحذير — منتجات المحفوظ فيها أقل من الحي (مش هيتعدّل في الـ backfill ده، دي مشكلة تانية):');
    plan.anomalies.forEach(function (a) {
      lines.push('  - ' + a.productId + ': stored ' + a.stored + ' < live ' + a.live + ' (ناقص ' + a.shortBy + ')');
    });
  }
  if (plan.candidates.length) {
    lines.push('الطلبات المرشحة (منتهية من غير الختم): ' + plan.candidates.map(function (c) { return c.id; }).join(', '));
  }
  lines.push('مفيش كتابة اتعملت — ده dry-run بس. التشغيل الحي محتاج: (1) نسخة احتياطية backups/reservations-' + plan.runId + '.json، (2) موافقة محمد الصريحة بعد ما يشوف التقرير ده، (3) confirm: true. والتشغيل من داخل البرنامج بس (owner).');
  return lines.join('\n');
}

// The live run. This script has no Firestore connection, so it
// can never write — it only enforces the gate and says so. The
// real run happens inside the app from the snapshot this planner
// builds (backups/reservations-<runId>.json).
function runLive(plan, opts) {
  var o = opts || {};
  if (!o.backupPath) {
    throw new Error('backup required: the live backfill needs a verified backup first (backups/reservations-' + plan.runId + '.json) — run the dry-run and snapshot the inventory before anything else');
  }
  if (o.confirm !== true) {
    throw new Error('confirm required: the live backfill needs Mohamed\'s explicit approval after the dry-run (confirm: true) — nothing runs on a dry-run alone');
  }
  throw new Error('this script never writes: it has no Firestore connection. The live run happens inside the app (owner only), from the snapshot at ' + o.backupPath);
}

var ReservationsBackfill = {
  LIVE_STATUSES: LIVE_STATUSES,
  EXPIRED_STAMP: EXPIRED_STAMP,
  planBackfill: planBackfill,
  buildBackfillSnapshot: buildBackfillSnapshot,
  validateSnapshot: validateSnapshot,
  applyPlanToInventory: applyPlanToInventory,
  planRevert: planRevert,
  renderDryRun: renderDryRun,
  runLive: runLive,
};

if (typeof globalThis !== 'undefined') {
  globalThis.App = globalThis.App || {};
  globalThis.App.reservationsBackfill = ReservationsBackfill;
}
if (typeof module !== 'undefined' && module.exports) module.exports = ReservationsBackfill;

// CLI: plans only, never a run. --run refuses on purpose (gate 2-t).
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
    console.error('مرفوض: تشغيل الـ backfill على داتا حقيقية مقفول على نسخة احتياطية + موافقة محمد الصريحة بعد الـ dry-run (gate 2-t). التشغيل من داخل البرنامج بس (owner).');
    process.exit(1);
  }
  if (args.indexOf('--revert-plan') !== -1) {
    var snapPath = argVal('--snapshot');
    if (!snapPath) { console.error('usage: --revert-plan --snapshot <backups/reservations-<runId>.json>'); process.exit(1); }
    var snap = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
    var rev = planRevert(snap);
    if (!rev.ok) { console.error('الـ revert مرفوض: ' + rev.error + ' — مفيش revert من غير لقطة سليمة.'); process.exit(1); }
    console.log('Revert plan — run ' + rev.runId + ': ' + rev.totalProducts + ' منتج هيرجع لقيمة reserved الأصلية.');
    process.exit(0);
  }
  var inputPath = argVal('--input');
  if (args.indexOf('--dry-run') !== -1) {
    if (!inputPath) { console.error('usage: --dry-run --input <orders.json>  ({orders, inventory})'); process.exit(1); }
    var input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
    var plan = planBackfill(input.orders, input.inventory);
    console.log(renderDryRun(plan));
    process.exit(0);
  }
  console.error('usage: --dry-run --input <orders.json> | --revert-plan --snapshot <file> | --run (مرفوض — الـ gate)');
  process.exit(1);
}
