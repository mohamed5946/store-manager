// Store Manager 1.1.6 — projection.
// Converts one Firestore order document into the sale shape the
// dashboard/sales/customers screens consume, and builds the unified
// feed (local manual records + projected website orders). The unified
// view is a projection, not a copy: website orders are never written
// to the local sales file and website customers are never copied into
// the local customers file.
//
// Canonical status mapping (plan Global Constraints):
//   booked   = new, accepted, preparing, ready, in_transit, delivered
//   realised = delivered AND paymentStatus cod_paid (cash collected)
//   excluded = cancelled, expired (listed with a reason, never silent)
//   cod_pending           = booked, not realised
//   cod_refused/cod_failed = booked, not realised, enters COD debt
// Revenue is amountDue (products + delivery fee).
// Idempotency key is clientOrderId: re-projecting the same order
// inside one projection run returns the cached sale and logs one
// 'duplicate-skipped' line; a new run (rebuild after sync) re-projects
// from the current order document, so status changes still flow.
//
// NOTE: firebase-store.js computeStoreProfit counts an order as
// realised when delivered AND cod_paid (firebase-store.js:219),
// and this module follows the same canonical rule — a
// delivered-but-unpaid COD order is a debt, not collected cash.
// The gate test compares the two on the same fixtures and
// reports the difference.
globalThis.App = globalThis.App || {};

var BOOKED_STATUSES = ['new', 'accepted', 'preparing', 'ready', 'in_transit', 'delivered'];
var EXCLUDED_STATUSES = ['cancelled', 'expired', 'returned'];
var COD_DEBT_PAYMENTS = ['cod_pending', 'cod_refused', 'cod_failed'];

// STATUS_MAP: the single status-mapping table (website order status
// -> unified sale status). realised also needs paymentStatus, so it
// is computed by classifyOrder, not stored here.
var STATUS_MAP = {
  new: { booked: true, excluded: false },
  accepted: { booked: true, excluded: false },
  preparing: { booked: true, excluded: false },
  ready: { booked: true, excluded: false },
  in_transit: { booked: true, excluded: false },
  delivered: { booked: true, excluded: false },
  cancelled: { booked: false, excluded: true, reason: 'cancelled' },
  expired: { booked: false, excluded: true, reason: 'expired' },
  returned: { booked: false, excluded: true, reason: 'returned' },
};

function classifyOrder(status, paymentStatus) {
  var st = status || 'new';
  var entry = STATUS_MAP[st];
  if (!entry) return { booked: false, realised: false, excluded: false, unknown: true, status: st };
  var realised = st === 'delivered' && paymentStatus === 'cod_paid';
  var codDebt = st === 'delivered' && COD_DEBT_PAYMENTS.indexOf(paymentStatus || '') !== -1;
  return { booked: entry.booked, realised: realised, excluded: entry.excluded, reason: entry.reason || null, codDebt: codDebt, status: st };
}

// Normalises a phone to the canonical key form: Egyptian mobiles to
// the 12-digit 20-form (015… / 011… / +20… / 155… all merge), anything
// else to digits-only. Same rule as firebase-store.js
// normalizeEgyptPhone, with a digits-only fallback instead of null.
function normalizePhone(raw) {
  var digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits.indexOf('01') === 0) return '20' + digits.slice(1);
  if (digits.length === 10 && digits.charAt(0) === '1') return '20' + digits;
  if (digits.length === 12 && digits.indexOf('20') === 0) return digits;
  return digits;
}

// storeCustKey: the shared phone normalisation (plan interface).
// Accepts a phone string or a customer object ({phone, name}).
// Delegates to the customers module's implementation when it is
// loaded, so there is exactly one key rule in the app.
function projectionStoreCustKey(input) {
  if (typeof storeCustKey === 'function' && storeCustKey !== projectionStoreCustKey) return storeCustKey(input);
  var ph = '', nm = '';
  if (typeof input === 'string') ph = normalizePhone(input);
  else if (input) { ph = normalizePhone(input.phone || ''); nm = String(input.name || '').trim().toLowerCase(); }
  if (ph) return 'ph:' + ph;
  return nm ? 'nm:' + nm : '';
}

// Firestore Timestamp / ISO string / number -> Date (or null).
function orderDateValue(v) {
  if (!v) return null;
  if (v.toDate) { try { return v.toDate(); } catch (e) { return null; } }
  if (typeof v === 'object' && typeof v.seconds === 'number') return new Date(v.seconds * 1000);
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var d = new Date(v);
  return isNaN(d) ? null : d;
}

function orderCustomer(o) {
  if (typeof storeCust === 'function') return storeCust(o);
  if (!o) return { name: '', phone: '', email: '', address: '' };
  if (o.customer) return { name: o.customer.name || '', phone: o.customer.phone || '', email: o.customer.email || '', address: o.customer.address || '', governorate: o.customer.governorate || '' };
  return { name: o.customerName || '', phone: o.customerPhone || '', email: o.customerEmail || '', address: o.customerAddress || '', governorate: o.customerGovernorate || '' };
}

// ---- Projection log + quarantine ledger (in-memory) ----
// The log records every duplicate-skip and quarantine entry; the
// ledger holds one row per failed order (the reconciliation view renders it). Both
// are capped so a rebuild-heavy session cannot grow them without
// bound. Entries never carry secrets — ids and reason codes only.
var _projectionLog = [];
var _quarantine = [];
var _quarantineKeys = {};
var _projectedById = {};
var _projectionRunSeq = 0;
var _projectionRunId = 'run-1';

function _logProjection(event, orderId, extra) {
  var entry = { event: event, orderId: orderId || '', runId: _projectionRunId, at: new Date().toISOString() };
  if (extra) for (var k in extra) entry[k] = extra[k];
  _projectionLog.push(entry);
  if (_projectionLog.length > 200) _projectionLog.shift();
  return entry;
}

function _diagLog(action, detail) {
  try { if (typeof logActivity === 'function') logActivity(action, detail || ''); } catch (e) { /* logging never breaks the projection */ }
}

function addQuarantine(row) {
  var key = (row.orderId || '') + '|' + (row.reasonCode || '');
  if (_quarantineKeys[key]) return null;
  _quarantineKeys[key] = true;
  var entry = {
    orderId: row.orderId || '',
    reasonCode: row.reasonCode || 'unknown',
    offendingField: row.offendingField || '',
    timestamp: new Date().toISOString(),
    rawValues: row.rawValues || {},
  };
  _quarantine.push(entry);
  _logProjection('quarantined', entry.orderId, { reasonCode: entry.reasonCode });
  _diagLog('projection-quarantine', entry.orderId + ' ' + entry.reasonCode);
  return entry;
}

function getQuarantine() { return _quarantine.slice(); }
function getProjectionLog() { return _projectionLog.slice(); }

function resetProjectionState() {
  _projectedById = {};
  _projectionLog = [];
  _quarantine = [];
  _quarantineKeys = {};
}

function beginProjectionRun() {
  _projectionRunSeq += 1;
  _projectionRunId = 'run-' + _projectionRunSeq;
  _projectedById = {};
}

// ---- The projection ----
function storeOrderToSale(orderDoc) {
  var o = orderDoc || {};
  var key = o.clientOrderId || o.id || '';
  if (!key) {
    addQuarantine({ orderId: '', reasonCode: 'missing-id', offendingField: 'clientOrderId', rawValues: { hasItems: !!(o.items || []).length } });
    return null;
  }
  if (_projectedById[key]) {
    _logProjection('duplicate-skipped', key);
    _diagLog('projection-duplicate', key);
    return _projectedById[key];
  }
  var cls = classifyOrder(o.status, o.paymentStatus);
  if (cls.unknown) {
    addQuarantine({ orderId: key, reasonCode: 'unknown-status', offendingField: 'status', rawValues: { status: o.status || '', paymentStatus: o.paymentStatus || '' } });
    return null;
  }
  var cust = orderCustomer(o);
  var phone = normalizePhone(cust.phone || '');
  var custKey = projectionStoreCustKey(cust);
  var lines = (o.items || []).map(function (it) {
    var qty = it.qty || 0;
    var price = it.price || 0;
    var unitCost = (it.unitCost > 0) ? it.unitCost : 0;
    return {
      productId: it.productId || '',
      name: it.name || '',
      qty: qty,
      price: price,
      unitCost: unitCost,
      // 1.1.8 item 9a (B1): a line stamped by the backfill keeps its
      // flag so the profit stays "approximate" for it — today's cost
      // is an estimate, not the cost at sale time.
      backfilled: it.backfilled === true,
      subtotal: (it.subtotal != null) ? it.subtotal : qty * price,
    };
  });
  var lineSum = lines.reduce(function (a, l) { return a + (l.subtotal || 0); }, 0);
  var deliveryFee = (o.deliveryFee != null) ? o.deliveryFee : 0;
  var amountDue = (o.amountDue != null) ? o.amountDue
    : (o.total != null ? o.total : lineSum + deliveryFee);
  // Missing cost (coordinator steer 2026-11-28): the storefront stamps
  // unitCost: 0 on lines whose cost is missing AND writes an
  // order-level missingCostCount. A line with unitCost: 0 is approximate
  // ONLY when the order's missingCostCount > 0 — a genuinely zero-cost
  // product (unitCost: 0, missingCostCount: 0) is exact, not approximate.
  // Legacy orders carry neither: a line with no unitCost stamp at all
  // (null/undefined) is missing, and the count falls back to units.
  // When the order carries its own count it is authoritative (it counts
  // lines) — the flag and the list follow it, not the per-line zeros.
  var orderMissing = (typeof o.missingCostCount === 'number') ? o.missingCostCount : null;
  var missingLines = lines.filter(function (l, i) {
    var raw = (o.items || [])[i] || {};
    if (orderMissing != null) return (raw.unitCost == null || raw.unitCost === 0) && orderMissing > 0;
    return !(raw.unitCost > 0);
  }).map(function (l) { return { productId: l.productId, name: l.name, qty: l.qty }; });
  var missingCount = (orderMissing != null) ? orderMissing
    : missingLines.reduce(function (a, l) { return a + (l.qty || 0); }, 0);
  // 1.1.8 item 9a (B1): backfilled lines are approximate by
  // construction — counted separately from missing-cost lines, with
  // the same "approximate profit" treatment downstream.
  var backfilledLines = lines.filter(function (l) { return l.backfilled; })
    .map(function (l) { return { productId: l.productId, name: l.name, qty: l.qty }; });
  var backfilledCount = backfilledLines.length;
  var d = orderDateValue(o.createdAt);
  // 1.1.8 item 9b/11/21: the projected sale carries the
  // delivery date and the due date (both nullable — deliveredAt is
  // stamped at delivery, dueDate only exists on orders the program
  // itself wrote). s.date stays createdAt: period revenue is dated
  // by creation; the delivery date is used only for "collected
  // today" in the day-close report and for overdue days.
  var delD = orderDateValue(o.deliveredAt);
  var dueD = orderDateValue(o.dueDate);
  var payStatus = o.paymentStatus === 'cod_paid' ? 'paid'
    : (o.status === 'delivered' ? 'unpaid' : 'pending');
  var sale = {
    orderId: key,
    sourceOrderId: o.id || '',
    projectionRunId: _projectionRunId,
    date: d ? d.toISOString() : null,
    phone: phone,
    name: cust.name || '',
    email: cust.email || '',
    address: cust.address || '',
    governorate: cust.governorate || '',
    customerId: custKey ? 'store:' + custKey : '',
    customerName: cust.name || '',
    lines: lines,
    // Legacy sale shape, so rDash / calcPr / rSales consume projected
    // sales exactly like manual ones.
    items: lines.map(function (l) { return { productId: l.productId, qty: l.qty, unitPrice: l.price, unitCost: l.unitCost, backfilled: l.backfilled, subtotal: l.subtotal }; }),
    totals: { products: lineSum, deliveryFee: deliveryFee, amountDue: amountDue },
    deliveryFee: deliveryFee,
    amountDue: amountDue,
    total: amountDue,
    status: cls.status,
    paymentStatus: o.paymentStatus || 'cod_pending',
    payStatus: payStatus,
    booked: cls.booked,
    realised: cls.realised,
    excluded: cls.excluded,
    excludeReason: cls.reason,
    codDebt: cls.codDebt,
    missingCost: missingCount > 0,
    missingCostCount: missingCount,
    missingCostLines: missingLines,
    backfilledCostCount: backfilledCount,
    backfilledCostLines: backfilledLines,
    deliveredAt: delD ? delD.toISOString() : null,
    dueDate: dueD ? dueD.toISOString() : null,
    // N4: the order's last-change stamp — buildCodDebts dates a
    // 'paid' flip from it when the flip is first detected, instead
    // of stamping the detection day.
    updatedAt: (function () { var u = orderDateValue(o.updatedAt); return u ? u.toISOString() : null; })(),
    source: 'store',
  };
  _projectedById[key] = sale;
  _logProjection('projected', key);
  return sale;
}

// ---- Derived customers ----
// Latest non-cancelled order wins for name, governorate, and address.
// No copy, no customers collection: derived rows carry source 'store'
// and the id 'store:<key>' so the screens can look them up.
function deriveCustomers(localCustomers, orders) {
  var seen = {};
  (localCustomers || []).forEach(function (c) {
    var k = projectionStoreCustKey(c);
    if (k) seen[k] = true;
  });
  var byKey = {};
  (orders || []).forEach(function (o) {
    var st = o.status || 'new';
    if (st === 'cancelled' || st === 'expired') return;
    var c = orderCustomer(o);
    var key = projectionStoreCustKey(c);
    if (!key || seen[key]) return;
    var d = orderDateValue(o.createdAt);
    var prev = byKey[key];
    if (prev && prev._d && d && d <= prev._d) return;
    if (prev && !d) return;
    byKey[key] = {
      id: 'store:' + key,
      name: c.name || '',
      phone: c.phone || '',
      email: c.email || '',
      address: c.address || '',
      governorate: c.governorate || '',
      source: 'store',
      orderId: o.id || o.clientOrderId || '',
      _d: d,
    };
  });
  return Object.keys(byKey).map(function (k) {
    var c = byKey[k];
    delete c._d;
    return c;
  });
}

// ---- Unified products ----
// Firestore products + inventory (cost + stock) overlaid on the local
// products by id; local-only products stay. Stock/cost come from the
// inventory map when present, never invented.
function unifiedProducts() {
  var local = (typeof products !== 'undefined') ? products : [];
  var store = (typeof storeProducts !== 'undefined') ? storeProducts : [];
  var invMap = (typeof storeInventoryMap !== 'undefined') ? storeInventoryMap : {};
  var byId = {};
  (local || []).forEach(function (p) {
    if (!p || !p.id) return;
    byId[p.id] = { id: p.id, name: p.name, price: p.price, costPrice: p.costPrice, stock: p.stock, unit: p.unit, category: p.category, source: 'local' };
  });
  (store || []).forEach(function (sp) {
    if (!sp || !sp.id) return;
    var inv = invMap[sp.id] || {};
    var cur = byId[sp.id] || { id: sp.id, source: 'store' };
    var hadLocal = !!byId[sp.id];
    cur.name = sp.name || cur.name;
    if (sp.price != null) cur.price = sp.price;
    if (inv.costPrice != null) cur.costPrice = inv.costPrice;
    if (inv.stock != null) cur.stock = inv.stock;
    cur.reserved = inv.reserved || 0;
    cur.source = hadLocal ? 'both' : 'store';
    byId[sp.id] = cur;
  });
  return Object.keys(byId).map(function (k) { return byId[k]; });
}

// ---- The unified feed ----
function buildUnifiedFeed() {
  beginProjectionRun();
  var localSales = (typeof sales !== 'undefined') ? sales : [];
  var localCustomers = (typeof customers !== 'undefined') ? customers : [];
  var cachedOrders = (typeof storeOrders !== 'undefined') ? storeOrders : [];
  var projected = [];
  var excluded = [];
  (cachedOrders || []).forEach(function (o) {
    var s = storeOrderToSale(o);
    if (!s) return; // failed -> quarantine ledger
    if (s.excluded) { excluded.push({ orderId: s.orderId, sourceOrderId: s.sourceOrderId, reason: s.excludeReason, status: s.status, customer: s.customerName || '', amountDue: s.amountDue || 0 }); return; }
    projected.push(s);
  });
  var feedSales = (localSales || []).concat(projected);
  var feedCustomers = (localCustomers || []).concat(deriveCustomers(localCustomers, cachedOrders));
  var missingLines = [];
  var missingCount = 0;
  var backfilledLines = [];
  var backfilledCount = 0;
  projected.forEach(function (s) {
    missingCount += s.missingCostCount || 0;
    (s.missingCostLines || []).forEach(function (l) { missingLines.push({ orderId: s.orderId, productId: l.productId, name: l.name, qty: l.qty }); });
    backfilledCount += s.backfilledCostCount || 0;
    (s.backfilledCostLines || []).forEach(function (l) { backfilledLines.push({ orderId: s.orderId, productId: l.productId, name: l.name, qty: l.qty }); });
  });
  var localAmount = (localSales || []).reduce(function (a, s) { return a + (s.total || 0); }, 0);
  var projectedAmount = projected.reduce(function (a, s) { return a + (s.amountDue || 0); }, 0);
  var realisedList = projected.filter(function (s) { return s.realised; });
  var realisedAmount = realisedList.reduce(function (a, s) { return a + (s.amountDue || 0); }, 0);
  return {
    sales: feedSales,
    customers: feedCustomers,
    products: unifiedProducts(),
    projected: projected,
    excluded: excluded,
    missingCostCount: missingCount,
    missingCostLines: missingLines,
    backfilledCostCount: backfilledCount,
    backfilledCostLines: backfilledLines,
    splits: {
      local: { count: (localSales || []).length, amount: localAmount },
      projected: { count: projected.length, amount: projectedAmount },
      realised: { count: realisedList.length, amount: realisedAmount },
      booked: { count: projected.filter(function (s) { return s.booked; }).length, amount: projectedAmount },
    },
  };
}

// ---- Reconciliation ----
// Every live order appears exactly once: projected, explicitly
// excluded with its reason (cancelled/expired), or failed (quarantine).
// A duplicated document (same clientOrderId twice) is one row — the
// projection idempotency rule — so the row count matches the live
// order count whenever the ids are unique.
function buildReconciliation() {
  var feed = buildUnifiedFeed();
  var rows = [];
  feed.projected.forEach(function (s) {
    rows.push({ orderId: s.orderId, sourceOrderId: s.sourceOrderId, customer: s.customerName || '', amount: s.amountDue || 0, state: 'projected', reason: '' });
  });
  feed.excluded.forEach(function (e) {
    rows.push({ orderId: e.orderId, sourceOrderId: e.sourceOrderId, customer: e.customer || '', amount: e.amountDue || 0, state: 'excluded', reason: e.reason });
  });
  getQuarantine().forEach(function (q) {
    rows.push({ orderId: q.orderId || '(بدون رقم)', sourceOrderId: '', customer: '', amount: 0, state: 'failed', reason: q.reasonCode });
  });
  var total = (typeof storeOrders !== 'undefined') ? storeOrders.length : rows.length;
  return {
    rows: rows,
    counts: { projected: feed.projected.length, excluded: feed.excluded.length, failed: getQuarantine().length },
    total: total,
  };
}

// ---- Per-KPI source splits with drill-down ----
// Each split carries its contributing records with their source IDs
// (local sale id / Firestore clientOrderId), so any KPI number can be
// traced back to the records that made it.
function kpiSourceSplit(metric) {
  var feed = buildUnifiedFeed();
  var localSales = (typeof sales !== 'undefined') ? sales : [];
  var localCustomers = (typeof customers !== 'undefined') ? customers : [];
  function saleRecs(list) {
    return (list || []).map(function (s) {
      return { id: (s.source === 'store') ? (s.orderId || '') : (s.id || ''), source: s.source || 'local', sourceOrderId: s.sourceOrderId || '', customer: s.customerName || '', amount: collectedAmt(s), date: s.date || '' };
    });
  }
  // 1.1.8 item 9b (M9.7): the revenue split counts collected money
  // only — the same definition as js/money.js. The drill-down
  // separates realised from credit by the record's amount (0 for an
  // open credit sale).
  function collectedAmt(s) {
    if (typeof saleCollectedAmount === 'function') return saleCollectedAmount(s);
    return s.total || 0;
  }
  function sum(list) { return (list || []).reduce(function (a, s) { return a + collectedAmt(s); }, 0); }
  var out = { metric: metric };
  if (metric === 'customers') {
    var derived = deriveCustomers(localCustomers, (typeof storeOrders !== 'undefined') ? storeOrders : []);
    out.local = { count: localCustomers.length, amount: 0, records: localCustomers.map(function (c) { return { id: c.id || '', source: 'local', sourceOrderId: '', customer: c.name || '', amount: 0, date: '' }; }) };
    out.projected = { count: derived.length, amount: 0, records: derived.map(function (c) { return { id: c.id || '', source: 'store', sourceOrderId: c.orderId || '', customer: c.name || '', amount: 0, date: '' }; }) };
    out.merged = { count: localCustomers.length + derived.length, amount: 0, records: out.local.records.concat(out.projected.records) };
    return out;
  }
  var projected = feed.projected;
  var realised = projected.filter(function (s) { return s.realised; });
  var projList = (metric === 'realised') ? realised : projected;
  out.local = { count: localSales.length, amount: sum(localSales), records: saleRecs(localSales) };
  out.projected = { count: projList.length, amount: sum(projList), records: saleRecs(projList) };
  out.merged = { count: localSales.length + projList.length, amount: sum(localSales) + sum(projList), records: out.local.records.concat(out.projected.records) };
  return out;
}

// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.projection = {
  storeOrderToSale,
  buildUnifiedFeed,
  storeCustKey: projectionStoreCustKey,
  normalizePhone,
  deriveCustomers,
  unifiedProducts,
  classifyOrder,
  STATUS_MAP,
  BOOKED_STATUSES,
  EXCLUDED_STATUSES,
  getProjectionLog,
  getQuarantine,
  addQuarantine,
  resetProjectionState,
  beginProjectionRun,
  buildReconciliation,
  kpiSourceSplit,
};
