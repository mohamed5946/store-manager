// Store Manager 1.1.8 — returns (items 5, 7, 12).
// Pure return-window logic: one home for the 14-day policy, the
// deadline badge, and the late-return override gate. No DOM, no
// Firebase here — orders.js / sales.js call in, never the reverse.
// Loaded after js/customers.js so the shared fbDate() is available;
// the local parser below is only the fallback when it is not.
globalThis.App = globalThis.App || {};

// The only return-window constant: 14 x 24h from the delivery moment
// (deliveredAt), never calendar days (draft §3 D3, Q6 applied).
var RETURN_WINDOW_DAYS = 14;
var RETURN_WINDOW_MS = RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000;

// Warning shown when a return is attempted after the window closed
// (draft §6 J2, Q5 applied). The override confirm uses this text.
var RETURN_LATE_WARNING = 'المنتج عدّى 14 يوم على استلامه والعميل مش من حقه يرجعه. — توافق على الاسترجاع رغم كده ولا ترفضه؟';
// Shown to a non-owner/non-admin who tries a late return (draft §6 J3).
var RETURN_OVERRIDE_DENIED = 'الاسترجاع بعد انتهاء المهلة للمالك/الأدمن بس';

// Firestore Timestamp / {seconds} / Date / ISO string / number -> Date
// (or null). Uses the shared fbDate() when it is loaded; the fallback
// below mirrors its rules so the unit tests can load this file alone.
function parseReturnDate(v) {
  if (typeof fbDate === 'function') return fbDate(v);
  if (!v) return null;
  if (v.toDate) { try { return v.toDate(); } catch (e) { return null; } }
  if (typeof v === 'object' && typeof v.seconds === 'number') return new Date(v.seconds * 1000);
  var d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

// Pure: the return window of one order at `now` (default: right now).
// daysLeft = ceil((deliveredAt + 14d - now) / 1d), capped at 14 so a
// future deliveredAt (wrong device clock) never shows more than the
// window. Exactly 14 days out is expired. A missing or unparsable
// deliveredAt is 'unknown' — never guessed from createdAt/updatedAt
// (draft §7.6 J6, Q1 applied: unknown is treated as expired).
function returnWindow(order, now) {
  var at = parseReturnDate(order && order.deliveredAt);
  if (!at) return { state: 'unknown', daysLeft: 0, deliveredAt: null };
  var t = (now instanceof Date) ? now.getTime() : (now != null ? new Date(now).getTime() : Date.now());
  if (isNaN(t)) t = Date.now();
  var remaining = at.getTime() + RETURN_WINDOW_MS - t;
  if (remaining <= 0) return { state: 'expired', daysLeft: 0, deliveredAt: at };
  var daysLeft = Math.ceil(remaining / (24 * 60 * 60 * 1000));
  if (daysLeft > RETURN_WINDOW_DAYS) daysLeft = RETURN_WINDOW_DAYS;
  return { state: 'within', daysLeft: daysLeft, deliveredAt: at };
}

// Shortcut used before any return write: anything but 'within' goes
// through the late-return path (warning + owner/admin override).
function isReturnLate(order, now) {
  return returnWindow(order, now).state !== 'within';
}

// The deadline badge next to a delivered order (row + detail share
// this one function). Only callers render it, and only for delivered
// orders — a returned order has no window any more.
function returnBadgeHtml(order, now) {
  var w = returnWindow(order, now);
  if (w.state === 'within' && w.daysLeft <= 1) return '<span class="bx bx-o">آخر يوم للاسترجاع</span>';
  if (w.state === 'within') return '<span class="bx bx-g">قابل للاسترجاع — باقي ' + w.daysLeft + ' أيام</span>';
  if (w.state === 'expired') return '<span class="bx bx-r">انتهت المهلة</span>';
  return '<span class="bx bx-o">تاريخ الاستلام غير مسجّل</span>';
}

// Late-return override gate (draft §3 D5, Q4 applied): owner/admin
// only. Fail-closed — an unloaded team module or an unknown role
// means no override.
function canOverrideReturn() {
  try {
    if (typeof App === 'undefined' || !App.team) return false;
    if (typeof App.team.isOwner === 'function' && App.team.isOwner()) return true;
    if (typeof App.team.isAdmin === 'function' && App.team.isAdmin()) return true;
    return false;
  } catch (e) { return false; }
}

// ---- App namespace: named interface for other modules ----
App.returns = {
  RETURN_WINDOW_DAYS: RETURN_WINDOW_DAYS,
  RETURN_WINDOW_MS: RETURN_WINDOW_MS,
  RETURN_LATE_WARNING: RETURN_LATE_WARNING,
  RETURN_OVERRIDE_DENIED: RETURN_OVERRIDE_DENIED,
  parseReturnDate: parseReturnDate,
  returnWindow: returnWindow,
  isReturnLate: isReturnLate,
  returnBadgeHtml: returnBadgeHtml,
  canOverrideReturn: canOverrideReturn,
};
