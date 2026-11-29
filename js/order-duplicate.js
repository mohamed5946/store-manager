// Store Manager 1.1.8 — duplicate-order warning (item 16).
// Before a manual order is created or a draft is converted, the
// candidate is compared with the existing orders: same normalized
// phone + same lines + same amountDue inside a 10-minute window.
// A match shows a warning ("احفظ برضه" / "إلغاء") — advisory only,
// never a block. An override is recorded best-effort in the create
// audit and guaranteed in the local activity log.
globalThis.App = globalThis.App || {};

// The one window constant (draft Q4: a default, not a measured
// number). The factory carries the same value; this copy is the
// fallback when the module loads without it.
var DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

function duplicateFactory() {
  try {
    if (typeof window !== 'undefined' && window.StoreFBFactory) return window.StoreFBFactory;
  } catch (e) {}
  return null;
}

// Delivery-fee settings for the expected-amountDue computation:
// the same storeSettings/settings doc the create transaction reads.
// Missing fee = free, exactly like computeOrderTotals treats it.
// LIMIT (N3): the fee comes from the SYNCED settings cache — a fee
// changed on the server and not yet synced makes the expected
// amountDue stale and can false-negative a real duplicate, the same
// class of staleness as a price that moved after the form was shown
// (the transaction re-prices from the database and throws
// PRICE_CHANGED / TOTAL_CHANGED when they moved; the duplicate
// warning is advisory, so a miss only loses the warning, never the
// save).
function duplicateFeeSettings() {
  try {
    var s = (typeof storeWebsiteSettings !== 'undefined' && storeWebsiteSettings && storeWebsiteSettings.settings) || null;
    if (!s) return {};
    return { deliveryFee: s.deliveryFee, freeDeliveryThreshold: s.freeDeliveryThreshold };
  } catch (e) {
    return {};
  }
}

// The amountDue the new order is expected to carry, from the form
// prices (not the database — the transaction re-prices from the
// database and throws PRICE_CHANGED / TOTAL_CHANGED when they
// moved). One computation, shared by both entry points, through the
// factory's computeOrderTotals when it is loaded.
function expectedAmountDue(pricedLines) {
  var F = duplicateFactory();
  if (F && typeof F.computeOrderTotals === 'function') {
    try { return F.computeOrderTotals(pricedLines, duplicateFeeSettings()).amountDue; } catch (e) {}
  }
  var sum = 0;
  (pricedLines || []).forEach(function (l) { sum += (Number(l.price) || 0) * (Number(l.qty) || 0); });
  return sum;
}

// Candidate for a manual order: phone + lines + the expected
// amountDue. seenPrices carries the per-line prices the form showed.
function buildManualOrderCandidate(opts) {
  var o = opts || {};
  var items = o.items || [];
  var seenPrices = o.seenPrices || {};
  var priced = items.map(function (it) {
    return { productId: it.productId, qty: it.qty || 0, price: Number(seenPrices[it.productId]) || 0 };
  });
  return {
    phone: o.phone || '',
    lines: items.map(function (it) { return { productId: it.productId, qty: it.qty || 0 }; }),
    amountDue: expectedAmountDue(priced)
  };
}

// Candidate for a draft conversion: the edited phone from the modal
// + the draft cart (site prices) + the expected amountDue.
function buildDraftOrderCandidate(draft, edited) {
  var d = draft || {};
  var e = edited || {};
  var cart = d.cart || [];
  var priced = cart.map(function (it) {
    return { productId: it.productId, qty: it.qty || 0, price: Number(it.price) || 0 };
  });
  return {
    phone: e.customerPhone || d.phone || '',
    lines: cart.map(function (it) { return { productId: it.productId, qty: it.qty || 0 }; }),
    amountDue: expectedAmountDue(priced)
  };
}

// Logs a duplicate-check diagnostic through the factory when it is
// available; the console is the fallback so a failure is never
// silent. Never carries a phone number.
function logDuplicateDiag(message) {
  try {
    var fb = (typeof window !== 'undefined' && window.StoreFB) || null;
    if (fb && typeof fb.logDiag === 'function') { fb.logDiag(message); return; }
  } catch (e) {}
  try { if (typeof console !== 'undefined' && console.warn) console.warn(message); } catch (e) {}
}

// The pre-save gate: memory first, then one fallback query when the
// cache cannot be trusted to be complete (empty, or no match while
// online). A failed fallback fails OPEN — the save continues
// without a warning — and the failure is logged, so a real order is
// never blocked by a broken duplicate check. Returns the matching
// order, or null.
async function checkOrderDuplicate(candidate, fb) {
  var F = duplicateFactory();
  var orders = (typeof storeOrders !== 'undefined' && storeOrders) || [];
  var match = null;
  try {
    if (F && typeof F.findDuplicateOrder === 'function') match = F.findDuplicateOrder(candidate, orders);
  } catch (e) { match = null; }
  if (match) return match;
  if (fb && fb.state && fb.state.connected && typeof fb.fetchRecentOrdersByPhone === 'function') {
    try {
      var raw = String((candidate && candidate.phone) || '').replace(/\D/g, '');
      var recent = await fb.fetchRecentOrdersByPhone(raw);
      if (F && typeof F.findDuplicateOrder === 'function') match = F.findDuplicateOrder(candidate, recent || []);
    } catch (e) {
      logDuplicateDiag('duplicate check fallback failed: ' + ((e && e.message) || e));
    }
  }
  return match;
}

// "منذ 4 دقائق" for the warning text. An unreadable createdAt
// counts as right now — the warning is about the match, not the
// clock.
function duplicateMinutesAgoText(createdAt) {
  var at = null;
  try {
    if (typeof fbDate === 'function') at = fbDate(createdAt);
    else if (createdAt) at = new Date(createdAt);
  } catch (e) { at = null; }
  if (!at || isNaN(at.getTime())) return 'دلوقتي';
  var mins = Math.max(0, Math.round((Date.now() - at.getTime()) / 60000));
  if (mins === 0) return 'دلوقتي';
  if (mins === 1) return 'منذ دقيقة';
  if (mins === 2) return 'منذ دقيقتين';
  if (mins <= 10) return 'منذ ' + mins + ' دقائق';
  return 'منذ ' + mins + ' دقيقة';
}

function duplicateWarningText(match) {
  var m = match || {};
  var no = String(m.id || '').slice(-6);
  var money = (typeof curr === 'function') ? curr : function (n) { return String(n == null ? 0 : n); };
  var due = (m.amountDue != null ? m.amountDue : (m.total || 0));
  return 'طلب مشابه موجود — متأكد إنه مش تكرار؟ طلب #' + no + ' (' + duplicateMinutesAgoText(m.createdAt) + ') بإجمالي ' + money(due) + '.';
}

// The warning dialog itself: confirmAction with the similar order's
// data and "احفظ برضه" as the OK label. Resolves true only on an
// explicit "احفظ برضه".
async function confirmDuplicateSave(match) {
  if (typeof confirmAction !== 'function') return false;
  try {
    return await confirmAction(duplicateWarningText(match), { title: 'طلب مشابه موجود', ok: 'احفظ برضه' });
  } catch (e) {
    return false;
  }
}

// The guaranteed override record (Q12): the local activity log,
// category 'orders', entityId = the new order id, the matched order
// in fields. No phone in the detail.
function logDuplicateOverride(orderId, duplicateOf) {
  try {
    if (typeof logActivity === 'function') {
      logActivity('duplicate-override', 'طلب #' + String(orderId).slice(-6) + ' — اتحفظ رغم تحذير التكرار', { category: 'orders', entityId: orderId, fields: { duplicateOf: duplicateOf || '' } });
    }
  } catch (e) {}
}

App.orderDuplicate = {
  DUPLICATE_WINDOW_MS: DUPLICATE_WINDOW_MS,
  buildManualOrderCandidate: buildManualOrderCandidate,
  buildDraftOrderCandidate: buildDraftOrderCandidate,
  checkOrderDuplicate: checkOrderDuplicate,
  duplicateWarningText: duplicateWarningText,
  confirmDuplicateSave: confirmDuplicateSave,
  logDuplicateOverride: logDuplicateOverride,
  duplicateMinutesAgoText: duplicateMinutesAgoText,
};
