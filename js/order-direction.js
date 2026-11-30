// Store Manager 1.1.10 — shipping direction (item 4).
// One source of truth for order direction: derived from the order
// status (+ cancelledFromReturned) at render time. No new fields,
// no rules changes, no migration. 'out' = the goods head to the
// customer — the intended destination, even before shipment;
// 'in' = the goods come back to me; 'none' = the order will never
// move (plain cancelled / expired), so no direction is claimed
// for it. The only inbound cases are an explicit 'returned' and a
// cancelled order carrying the cancelledFromReturned flag; every
// other status (including unknown / missing) is outbound by
// default — a fail-safe that never shows a wrong inbound badge.
globalThis.App = globalThis.App || {};

function directionFor(order) {
  var o = order || {};
  var st = o.status || 'new';
  if (st === 'returned') return 'in';
  if (st === 'cancelled') return o.cancelledFromReturned ? 'in' : 'none';
  if (st === 'expired') return 'none';
  return 'out';
}

// The badge HTML for the status cell of the store orders table.
// Emits its own leading <br> (it sits on its own line under the
// status pill); returns '' with no <br> when there is no direction.
function directionBadgeHtml(order) {
  var d = directionFor(order);
  if (d === 'in') return '<br><span class="dir-in">من العميل ← لعندي</span>';
  if (d === 'out') return '<br><span class="dir-out">من عندي ← للعميل</span>';
  return '';
}

// The full sentence for the order detail modal ("· الاتجاه: ...").
// Empty when there is no direction.
function directionText(order) {
  var d = directionFor(order);
  if (d === 'in') return '· الاتجاه: من العميل ← لعندي';
  if (d === 'out') return '· الاتجاه: من عندي ← للعميل';
  return '';
}
