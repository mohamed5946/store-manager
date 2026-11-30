// Store Manager 1.1.9 — return requests (items 2 + 4).
// Pure helpers for the "pending approval" return flow: one home for
// the returnRequested flag shape, the pending badge, and the
// approve/withdraw/reopen gates. No DOM, no Firebase here —
// orders.js / sales.js / customers.js call in, never the reverse.
// Loaded right after js/returns.js (index.html) so parseReturnDate
// is available; the local parser below is only the fallback when
// it is not (the unit tests load this file alone).
globalThis.App = globalThis.App || {};

// The ONE legal shape of the flag (draft §7.3c, B6): a single
// object on the order — {by, byName, at, atLocal, reason?, late}.
// `at` is a server timestamp (written by the factory); `atLocal`
// is the requester's device time, display-only. `late` is
// advisory (client clock) — the approval decision reads `at`.
function returnRequestFlag(order) {
  var o = order || {};
  return (o.returnRequested && typeof o.returnRequested === 'object') ? o.returnRequested : null;
}

// True when the order carries a pending return request (synced or
// optimistic — an optimistic flag has at == null and is still a
// pending request, never a duplicate signal).
function isReturnPending(order) {
  return !!returnRequestFlag(order);
}

// Firestore Timestamp / {seconds} / Date / ISO string / number ->
// Date (or null). Uses parseReturnDate from js/returns.js when it
// is loaded; the fallback mirrors its rules.
function parseRequestDate(v) {
  if (typeof parseReturnDate === 'function') return parseReturnDate(v);
  if (!v) return null;
  if (v.toDate) { try { return v.toDate(); } catch (e) { return null; } }
  if (typeof v === 'object' && typeof v.seconds === 'number') return new Date(v.seconds * 1000);
  var d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

// Whole days since the request was made (floor), or null when the
// flag is missing or has no readable date. Prefers the server
// timestamp `at`; falls back to the device `atLocal` (the optimistic
// flag has at == null until the push resolves it).
function returnPendingAgeDays(order, now) {
  var flag = returnRequestFlag(order);
  if (!flag) return null;
  var at = parseRequestDate(flag.at) || parseRequestDate(flag.atLocal);
  if (!at) return null;
  var t = (now instanceof Date) ? now.getTime() : (now != null ? new Date(now).getTime() : Date.now());
  if (isNaN(t)) t = Date.now();
  var days = Math.floor((t - at.getTime()) / (24 * 60 * 60 * 1000));
  return days < 0 ? 0 : days;
}

// The pending badge next to a delivered order (row + detail share
// this one function). It REPLACES the return-window badge while a
// request is pending — the order has one visible state. Older than
// 3 days, the badge names the age so no request sits forgotten.
function returnPendingBadgeHtml(order, now) {
  var age = returnPendingAgeDays(order, now);
  var suffix = (age != null && age > 3) ? ' — معلّق من ' + age + ' يوم' : '';
  return '<span class="bx bx-o">بانتظار موافقة الاسترجاع' + suffix + '</span>';
}

// Approve/reject gate (draft §7.3c, B3): owner/admin only.
// Fail-closed — an unloaded team module or an unknown role means no.
function canApproveReturn() {
  try {
    if (typeof App === 'undefined' || !App.team) return false;
    if (typeof App.team.isOwner === 'function' && App.team.isOwner()) return true;
    if (typeof App.team.isAdmin === 'function' && App.team.isAdmin()) return true;
    return false;
  } catch (e) { return false; }
}

// The signed-in uid, read the same way js/team.js does
// (window.StoreFB.state.user.uid). Null when unknown — the caller
// then treats the actor as "not the requester".
function currentActorUid() {
  try {
    if (typeof window !== 'undefined' && window.StoreFB && window.StoreFB.state
      && window.StoreFB.state.user && window.StoreFB.state.user.uid) {
      return window.StoreFB.state.user.uid;
    }
  } catch (e) {}
  return null;
}

// Withdraw gate (draft §7.3c, B3): the requester, or owner/admin.
// actorUid is injectable for the tests; in the app it defaults to
// the signed-in uid.
function canWithdrawReturn(order, actorUid) {
  var flag = returnRequestFlag(order);
  if (!flag) return false;
  var uid = (actorUid != null) ? actorUid : currentActorUid();
  if (uid && flag.by && uid === flag.by) return true;
  return canApproveReturn();
}

// Reopen gate (draft §7.3c, M5): a cancelled-from-returned order
// never reopens (the return is terminal, D1); any other order
// reopens exactly as before. The three status selects
// (js/orders.js x2, js/sales.js) filter 'new' through this helper,
// and reopenStoreOrder + the customer-row undo button use it too.
function canReopenOrder(order) {
  var o = order || {};
  return !o.cancelledFromReturned;
}

// ---- App namespace: named interface for other modules ----
App.returnRequest = {
  returnRequestFlag: returnRequestFlag,
  isReturnPending: isReturnPending,
  parseRequestDate: parseRequestDate,
  returnPendingAgeDays: returnPendingAgeDays,
  returnPendingBadgeHtml: returnPendingBadgeHtml,
  canApproveReturn: canApproveReturn,
  canWithdrawReturn: canWithdrawReturn,
  canReopenOrder: canReopenOrder,
};
