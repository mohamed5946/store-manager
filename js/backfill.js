// Store Manager 1.1.8 — backfill runner (item 9a).
// The planner is pure and lives in scripts/backfill-product-costs.js
// (usable in Node). This module is the in-app runner: it reads the
// last 90 days of store orders + inventory + product costs through
// the owner's session, shows a dry-run report, and writes the
// snapshot the runner would use. THE RUN IS GATED: Mohamed's
// explicit approval after seeing the dry-run + a working backup
// (item 13) is required before any write — runBackfillExecute
// refuses in this version and only logs the attempt. executeBackfill
// / revertBackfill are implemented in full (chunks of 10 through
// auditedWrite, operation 'backfill_cost' / 'backfill_revert') and
// are exercised in tests against a fake auditedWrite; nothing in
// the UI calls them yet.
globalThis.App = globalThis.App || {};

var BACKFILL_RUN_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

// The planner is UMD (scripts/backfill-product-costs.js): in the
// browser it lives on App.backfillPlanner, NOT as bare globals.
// Every call below goes through bf() so a missing planner fails
// closed with a clear error instead of a ReferenceError.
function bf() {
  try {
    if (typeof App !== 'undefined' && App.backfillPlanner) return App.backfillPlanner;
  } catch (e) {}
  return null;
}

// The gate: every reason the run is not allowed right now.
function backfillGateStatus() {
  var reasons = ['موافقة محمد الصريحة على التشغيل بعد رؤية الـ dry-run — لسه متاخدتش'];
  return { allowed: false, reasons: reasons };
}

function backfillSourceData() {
  var orders = [];
  try {
    if (typeof storeOrders !== 'undefined' && Array.isArray(storeOrders)) orders = storeOrders;
  } catch (e) {}
  var inv = {};
  try { if (typeof storeInventoryMap !== 'undefined' && storeInventoryMap) inv = storeInventoryMap; } catch (e) {}
  var costs = {};
  try { if (typeof storeProductCosts !== 'undefined' && storeProductCosts) costs = storeProductCosts; } catch (e) {}
  return { orders: orders, inventory: inv, productCosts: costs };
}

// Build the plan (read-only) and show the dry-run report. Nothing
// is written by this function — not even the snapshot.
function runBackfillDryRun() {
  var body = (typeof $ === 'function') ? $('backfillCardBody') : null;
  var P = bf();
  if (!P) {
    if (body) body.innerHTML = '<div style="font-size:13px;color:var(--t2)">الـ planner مش متحمل — أعد تحميل البرنامج.</div>';
    return { error: 'planner-missing' };
  }
  var data = backfillSourceData();
  var plan = P.planBackfill({
    orders: data.orders,
    inventory: data.inventory,
    productCosts: data.productCosts,
    windowDays: 90,
    now: new Date(),
    runId: 'bf-' + new Date().toISOString().slice(0, 10),
    by: (typeof currentUser !== 'undefined' && currentUser && currentUser.email) || 'owner',
  });
  var rep = P.dryRunReport(plan);
  if (body) {
    body.innerHTML = '<div style="font-size:13px;color:var(--t2);margin-bottom:10px">'
      + 'طلبات هتتختم: <b>' + plan.totals.orders + '</b> · سطور هتتختم: <b>' + plan.totals.linesToStamp + '</b> · سطور ملهاش تكلفة في أي مصدر: <b>' + plan.totals.missingLines + '</b> · سطور متكلفة أصلاً: <b>' + plan.totals.linesAlreadyCosted + '</b>'
      + '</div>'
      + '<div style="font-size:12px;color:var(--t3);margin-bottom:10px">تكلفة اليوم، مش تكلفة وقت البيع — الربح بعد الـ backfill هيفضل «تقريبي». الملغية والمنتهية والمرتجعة برّه النطاق دايمًا. متخطي: خارج النافذة ' + plan.skipped.outOfWindow + ' · ملغي/منتهي/مرتجع ' + plan.skipped.excludedStatus + ' · مختم قبل كده ' + plan.skipped.alreadyBackfilled + '.</div>'
      + '<pre style="font-size:11px;background:var(--bg);padding:10px;border-radius:8px;white-space:pre-wrap;max-height:240px;overflow:auto">' + escHtml(rep) + '</pre>'
      + '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">'
      + '<button class="btn btn-g btn-sm" data-eh-click="writeBackfillSnapshotUI">حفظ لقطة النسخة الاحتياطية</button>'
      + '<button class="btn btn-p btn-sm" data-eh-click="runBackfillExecute">تشغيل الـ backfill</button>'
      + '</div>'
      + '<div style="font-size:11px;color:var(--t3);margin-top:8px">التشغيل مقفول لحد ما محمد يوافق صراحة بعد ما يشوف الـ dry-run ده + نسخة احتياطية شغالة.</div>';
  }
  try { if (typeof logActivity === 'function') logActivity('backfill-dry-run', 'to-stamp ' + plan.totals.orders + ' orders ' + plan.totals.linesToStamp + ' lines', { category: 'general' }); } catch (e) {}
  return plan;
}

// Snapshot (the backfill's own backup): write via IPC, then read
// it back and validate before any write could ever use it.
// validateSnapshot(plan, snapshot) compares the snapshot against
// the plan that produced it — same runId, order count/ids, line
// counts and original unitCost sum.
async function writeBackfillSnapshot(plan, orders) {
  if (!plan || !BACKFILL_RUN_ID_RE.test(plan.runId)) return { error: 'run-id' };
  var P = bf();
  if (!P) return { error: 'planner-missing' };
  if (typeof window === 'undefined' || !window.api || typeof window.api.backfillWriteSnapshot !== 'function') return { error: 'unavailable' };
  var snap = P.buildBackfillSnapshot(plan, orders || []);
  var w = await window.api.backfillWriteSnapshot(plan.runId, snap);
  if (!w || !w.ok) return { error: 'write-failed' };
  var back = await window.api.backfillReadSnapshot(plan.runId);
  if (!back || !back.ok) return { error: 'read-back-failed' };
  var chk = P.validateSnapshot(plan, back.snapshot);
  if (!chk || !chk.ok) return { error: 'snapshot-invalid', detail: chk && chk.error };
  try { if (typeof logActivity === 'function') logActivity('backfill-snapshot', plan.runId + ' ' + plan.totals.orders + ' orders', { category: 'general' }); } catch (e) {}
  return { ok: true, runId: plan.runId };
}

async function writeBackfillSnapshotUI() {
  var plan = runBackfillDryRun();
  if (!plan || plan.error) { if (typeof toast === 'function') toast('تعذر بناء الخطة', 'err'); return plan || { error: 'plan-failed' }; }
  var data = backfillSourceData();
  var r = await writeBackfillSnapshot(plan, data.orders);
  if (r.error) { if (typeof toast === 'function') toast('تعذر حفظ اللقطة (' + r.error + ')', 'err'); return r; }
  if (typeof toast === 'function') toast('اتحفظت اللقطة واتأكدت — ' + r.runId);
  return r;
}

// Structural check of a stored snapshot (runId matches, orders
// array, totals agree). The full plan-vs-snapshot check lives in
// executeBackfillPlan, where the plan exists.
async function verifyBackfillSnapshot(runId) {
  if (!BACKFILL_RUN_ID_RE.test(runId || '')) return { ok: false, error: 'run-id' };
  if (typeof window === 'undefined' || !window.api || typeof window.api.backfillReadSnapshot !== 'function') return { ok: false, error: 'unavailable' };
  var back = await window.api.backfillReadSnapshot(runId);
  if (!back || !back.ok) return { ok: false, error: 'not-found' };
  var snap = back.snapshot;
  if (!snap || snap.runId !== runId || !Array.isArray(snap.orders) || !snap.orders.length) return { ok: false, error: 'snapshot-invalid' };
  if (snap.totals && snap.totals.orders !== snap.orders.length) return { ok: false, error: 'snapshot-invalid' };
  return { ok: true, snapshot: snap };
}

// THE GATE (G3): the run is not approved. This refuses and logs,
// every time, until Mohamed explicitly approves the run after the
// dry-run + a working backup (item 13).
async function runBackfillExecute() {
  var gate = backfillGateStatus();
  try { if (typeof logActivity === 'function') logActivity('backfill-run-blocked', gate.reasons.join(' | '), { category: 'general' }); } catch (e) {}
  if (typeof toast === 'function') toast('الـ backfill مقفول — التشغيل محتاج موافقة صريحة بعد الـ dry-run + نسخة احتياطية شغالة', 'err');
  return { error: 'gate', reasons: gate.reasons };
}

// Full executor (tested, not wired to any live button): stamps
// unitCost + backfilled: true on each planned line, marks the
// order approximate: true, in chunks of 10 through
// StoreFB.auditedWrite (operation 'backfill_cost') — auditedWrite
// itself chunks by 10, so one call with the whole writes map is
// enough. Every change is audited with the original items in
// oldValues. `deps` lets tests inject a fake auditedWrite and fake
// orders.
async function executeBackfillPlan(plan, snapshot, deps) {
  deps = deps || {};
  var write = deps.auditedWrite || (typeof window !== 'undefined' && window.StoreFB && window.StoreFB.auditedWrite);
  if (!write) return { error: 'no-writer' };
  var P = deps.planner || bf();
  if (!P) return { error: 'planner-missing' };
  if (!plan || !snapshot) return { error: 'snapshot-invalid' };
  var chk = P.validateSnapshot(plan, snapshot);
  if (!chk || !chk.ok) return { error: 'snapshot-invalid', detail: chk && chk.error };
  var ordersById = {};
  (deps.orders || (typeof storeOrders !== 'undefined' ? storeOrders : [])).forEach(function (o) { ordersById[o.id] = o; });
  var writes = {};
  var oldValues = {};
  var topNew = { runId: plan.runId, orders: [] };
  var stamped = [];
  for (var i = 0; i < plan.orders.length; i++) {
    var po = plan.orders[i];
    var src = ordersById[po.orderId];
    if (!src) continue;
    var next = P.applyPlanToOrder(src, po, plan.runId, plan.by);
    var payload = { items: next.items, backfill: next.backfill };
    // The planner returns the marker only — the order-level
    // approximate flag is the runner's job (B1).
    if (po.lines && po.lines.length) payload.approximate = true;
    writes['orders/' + po.orderId] = payload;
    oldValues['orders/' + po.orderId] = { items: src.items };
    topNew.orders.push(po.orderId);
    stamped.push(po.orderId);
  }
  if (!stamped.length) return { ok: true, stamped: [] };
  await write({ writes: writes, sensitive: {}, oldValues: oldValues, operation: 'backfill_cost', topNewValues: topNew });
  return { ok: true, stamped: stamped };
}

async function revertBackfillPlan(runId, deps) {
  deps = deps || {};
  var read = deps.readSnapshot || (typeof window !== 'undefined' && window.api && window.api.backfillReadSnapshot);
  var write = deps.auditedWrite || (typeof window !== 'undefined' && window.StoreFB && window.StoreFB.auditedWrite);
  if (!read) return { error: 'unavailable' };
  var P = deps.planner || bf();
  if (!P) return { error: 'planner-missing' };
  var back = await read(runId);
  var snap = back && back.snapshot ? back.snapshot : back;
  if (!snap || !snap.orders || !snap.orders.length || !snap.runId) return { error: 'snapshot-invalid' };
  if (!write) return { error: 'no-writer' };
  var ordersById = {};
  (deps.orders || (typeof storeOrders !== 'undefined' ? storeOrders : [])).forEach(function (o) { ordersById[o.id] = o; });
  var plan = P.planRevert(snap);
  if (!plan || !plan.ok) return { error: 'snapshot-invalid', detail: plan && plan.error };
  var writes = {};
  var oldValues = {};
  var reverted = [];
  for (var i = 0; i < plan.orders.length; i++) {
    var ro = plan.orders[i];
    var src = ordersById[ro.orderId];
    if (!src) continue;
    var next = P.applyRevertToOrder(src, ro);
    writes['orders/' + ro.orderId] = { items: next.items, backfill: next.backfill };
    oldValues['orders/' + ro.orderId] = { items: src.items };
    reverted.push(ro.orderId);
  }
  if (reverted.length) {
    await write({ writes: writes, sensitive: {}, oldValues: oldValues, operation: 'backfill_revert', topNewValues: { runId: runId, orders: reverted } });
  }
  if (typeof window !== 'undefined' && window.api && typeof window.api.backfillDeleteSnapshot === 'function') {
    try { await window.api.backfillDeleteSnapshot(runId); } catch (e) {}
  }
  try { if (typeof logActivity === 'function') logActivity('backfill-revert', runId + ' ' + reverted.length + ' orders', { category: 'general' }); } catch (e) {}
  return { ok: true, reverted: reverted };
}

// Settings card (owner only, drawn from applyCfg): the backfill is
// an owner tool — nobody else sees the card at all.
function renderBackfillCard() {
  var host = (typeof $ === 'function') ? $('backfillCardBody') : null;
  if (!host) return;
  if (typeof isOwner !== 'function' || !isOwner()) {
    host.innerHTML = '';
    var card = (typeof $ === 'function') ? $('backfillCard') : null;
    if (card) card.style.display = 'none';
    return;
  }
  var card2 = (typeof $ === 'function') ? $('backfillCard') : null;
  if (card2) card2.style.display = '';
  host.innerHTML = '<div style="font-size:13px;color:var(--t2);margin-bottom:10px">الـ backfill بيختم سعر تكلفة اليوم على سطور طلبات المتجر اللي ملهاش تكلفة (آخر 90 يوم) عشان الربح يتحسب — الملغية والمنتهية والمرتجعة برّه. التشغيل مقفول لحد موافقة صريحة بعد الـ dry-run + نسخة احتياطية شغالة.</div>'
    + '<button class="btn btn-g btn-sm" data-eh-click="runBackfillDryRun">عرض تقرير الـ dry-run</button>';
}

App.backfill = {
  gateStatus: backfillGateStatus,
  dryRun: runBackfillDryRun,
  writeSnapshot: writeBackfillSnapshot,
  verifySnapshot: verifyBackfillSnapshot,
  execute: runBackfillExecute,
  executePlan: executeBackfillPlan,
  revertPlan: revertBackfillPlan,
  renderCard: renderBackfillCard,
  sourceData: backfillSourceData,
};
