// Store Manager 1.1.8 — order delete (item 6).
// The owner/admin hard delete of a store order: a button in the order
// row and in the order detail, a warning dialog for sensitive orders
// (1.1.12 group 6), then a custom confirm modal (summary table
// + typing the last 6 characters of the order id), then the factory
// transaction (fb.deleteStoreOrder). No DOM writes here except the
// modals; the row/detail renderers in js/orders.js call in.
// The button is never drawn for anyone but owner/admin — never a
// disabled dead button. Every status is deletable; sensitive states
// only add the warning first.
globalThis.App = globalThis.App || {};

// Pure on the order fields. Returns the warning reason when the order is in a
// sensitive state, null otherwise. NOT a block: every state is deletable by
// owner/admin (1.1.12 group 6) — the reason only decides whether the warning
// dialog (§5) shows before the 6-digit confirm.
// The old Q1 distinction survives in a new form: cancelledFromReturned is
// still the only flag that marks a cancelled order as "came back from a
// return" (returnedAt alone never counts — same rule as 1.1.9). A plain
// cancelled + cod_paid order hits reason 'paid', not 'cancelled_from_returned'.
// A live returned + cod_paid order is directly deletable with reason
// 'returned' — there is no separate 'returned_paid' reason.
function orderDeleteWarningReason(order) {
  var o = order || {};
  var status = o.status || 'new';
  var pay = o.paymentStatus || 'cod_pending';
  if (status === 'delivered' && pay === 'cod_paid') return 'delivered_paid';
  if (status === 'delivered') return 'delivered_unpaid';
  if (status === 'returned') return 'returned';
  if (status === 'cancelled' && !!o.cancelledFromReturned) return 'cancelled_from_returned';
  if (pay === 'cod_paid') return 'paid';
  return null;
}

// Short Arabic labels for the Activity Log (one per warning reason, §7.2).
var warningLabel = {
  delivered_paid: 'اتسلّم واتدفع',
  delivered_unpaid: 'اتسلّم من غير دفع',
  returned: 'مرتجع',
  cancelled_from_returned: 'ملغي بعد مرتجع',
  paid: 'اتدفع'
};

// Slots shared by the warning texts (§5.2): the same name / amount /
// status-label sources as deleteConfirmSummaryHtml below, never a phone.
function orderDeleteWarningSlots(o) {
  var money = (typeof curr === 'function') ? curr : function (n) { return String(n == null ? 0 : n); };
  var name = '';
  try { name = (typeof storeCust === 'function') ? (storeCust(o).name || '-') : ((o.customerName || (o.customer && o.customer.name)) || '-'); } catch (e) { name = '-'; }
  var statusLabel = '';
  try { statusLabel = (typeof STORE_STATUS_LABEL !== 'undefined' && STORE_STATUS_LABEL[o.status || 'new']) || (o.status || 'new'); } catch (e) { statusLabel = o.status || 'new'; }
  var due = money(o.amountDue != null ? o.amountDue : (o.total || 0));
  var payPhrase = (o.paymentStatus === 'cod_refused') ? 'العميل رفض الدفع عند الاستلام'
    : (o.paymentStatus === 'cod_failed') ? 'الدفع فشل' : 'لسه ما اتدفعش';
  var payClause = (o.paymentStatus === 'cod_paid') ? ' — والمبلغ ' + due + ' كان اتحصّل قبل ما البضاعة ترجع' : ' — من غير ما يتدفع';
  return {
    id6: '#' + String(o.id || '').slice(-6),
    name: name, due: due, statusLabel: statusLabel,
    payPhrase: payPhrase, payClause: payClause
  };
}

// Full warning text for the confirmAction dialog (§5.3, verbatim).
function warningTextFor(reason, o) {
  var s = orderDeleteWarningSlots(o || {});
  if (reason === 'delivered_paid') return 'تحذير: الطلب ' + s.id6 + ' بتاع ' + s.name + ' اتسلّم للعميل واتدفع (' + s.due + '). الفاتورة وصلت العميل والمبلغ اتحصّل، والبضاعة اتخصمت من المخزون. حذف الطلب هيمسح الفاتورة نهائيًا ومش هينفع يرجع، وهيتسجّل في سجل النشاط باسمك.';
  if (reason === 'delivered_unpaid') return 'تحذير: الطلب ' + s.id6 + ' بتاع ' + s.name + ' اتسلّم للعميل و' + s.payPhrase + ' (المبلغ المستحق ' + s.due + '). الفاتورة وصلت العميل والبضاعة اتخصمت من المخزون. حذف الطلب هيمسح الفاتورة نهائيًا ومش هينفع يرجع، وهيتسجّل في سجل النشاط باسمك.';
  if (reason === 'returned') return 'تحذير: الطلب ' + s.id6 + ' بتاع ' + s.name + ' اتسلّم للعميل وبعدين رجّع البضاعة (مرتجع)' + s.payClause + '. البضاعة رجعت المخزون خلاص، وحذف الطلب مش هيرجّعها تاني ولا هيخصمها. حذف الطلب هيمسح الفاتورة نهائيًا ومش هينفع يرجع، وهيتسجّل في سجل النشاط باسمك.';
  if (reason === 'cancelled_from_returned') return 'تحذير: الطلب ' + s.id6 + ' بتاع ' + s.name + ' كان مرتجع واتلغى بعد ما البضاعة رجعت (اتسوّى برّه السيستم) — المبلغ المستحق كان ' + s.due + '. حذف الطلب هيمسح الفاتورة نهائيًا ومش هينفع يرجع، وهيتسجّل في سجل النشاط باسمك.';
  if (reason === 'paid') return 'تحذير: الطلب ' + s.id6 + ' بتاع ' + s.name + ' (' + s.statusLabel + ') اتدفع — المبلغ ' + s.due + ' اتحصّل. حذف الطلب هيمسح الفاتورة نهائيًا ومش هينفع يرجع، وهيتسجّل في سجل النشاط باسمك.';
  return '';
}

// Short form for the reminder line in the 6-digit dialog (§5.3/§5.4).
function warningShortFor(reason, o) {
  var s = orderDeleteWarningSlots(o || {});
  if (reason === 'delivered_paid') return 'الطلب ' + s.id6 + ' بتاع ' + s.name + ' اتسلّم واتدفع (' + s.due + ').';
  if (reason === 'delivered_unpaid') return 'الطلب ' + s.id6 + ' بتاع ' + s.name + ' اتسلّم و' + s.payPhrase + ' (' + s.due + ').';
  if (reason === 'returned') return 'الطلب ' + s.id6 + ' بتاع ' + s.name + ' مرتجع بعد ما اتسلّم' + s.payClause + '.';
  if (reason === 'cancelled_from_returned') return 'الطلب ' + s.id6 + ' بتاع ' + s.name + ' كان مرتجع واتلغى (' + s.due + ').';
  if (reason === 'paid') return 'الطلب ' + s.id6 + ' بتاع ' + s.name + ' اتدفع (' + s.due + ').';
  return '';
}

// The render gate: owner OR admin, any order state. Fail-closed while the
// team module is unresolved; sales-manager / customer-replies never pass.
// The 'orders.delete' action is display-only and is never the enforcement
// check (see js/team.js can() — fail-open while unresolved).
function canShowOrderDelete(order) {
  try {
    if (typeof App !== 'undefined' && App.team) {
      if (typeof App.team.isOwner === 'function' && App.team.isOwner()) return true;
      if (typeof App.team.isAdmin === 'function' && App.team.isAdmin()) return true;
    }
  } catch (e) {}
  return false;
}

// The row/detail button, or '' when the gate is closed. One helper
// so the row and the detail cannot drift apart.
function orderDeleteButtonHtml(order) {
  if (!canShowOrderDelete(order)) return '';
  var id = String((order && order.id) || '');
  return '<button class="ra del" data-eh-click="deleteStoreOrderUI" data-a0="' + id + '" title="حذف الطلب نهائياً">' + (typeof icOrDot === 'function' ? icOrDot('trash') : 'حذف') + '</button>';
}

// Pure: the typed confirmation matches the last 6 characters of the
// order id (case-insensitive — ids are hex/uuids, the user types what
// they see in the summary table).
function deleteConfirmMatches(orderId, typed) {
  var want = String(orderId || '').slice(-6).toLowerCase();
  var got = String(typed || '').trim().toLowerCase();
  return want.length > 0 && got === want;
}

// ---- Custom confirm modal (mDeleteConfirm in index.html) ----
let _deleteConfirmResolve = null;
let _deleteConfirmReject = null;
let _deleteConfirmOrderId = '';

function deleteConfirmSummaryHtml(o) {
  var esc = (typeof escHtml === 'function') ? escHtml : function (s) { return String(s == null ? '' : s); };
  var money = (typeof curr === 'function') ? curr : function (n) { return String(n == null ? 0 : n); };
  var when = (typeof fbDateStr === 'function') ? fbDateStr(o.createdAt) : '';
  var name = '';
  try { name = (typeof storeCust === 'function') ? (storeCust(o).name || '-') : ((o.customerName || (o.customer && o.customer.name)) || '-'); } catch (e) { name = '-'; }
  var status = '';
  try { status = (typeof STORE_STATUS_LABEL !== 'undefined' && STORE_STATUS_LABEL[o.status || 'new']) || (o.status || 'new'); } catch (e) { status = o.status || 'new'; }
  var due = (o.amountDue != null ? o.amountDue : (o.total || 0));
  return '<table><tbody>'
    + '<tr><td>رقم الطلب</td><td dir="ltr" style="font-weight:700">#' + esc(String(o.id || '').slice(-6)) + '</td></tr>'
    + '<tr><td>العميل</td><td>' + esc(name) + '</td></tr>'
    + '<tr><td>الإجمالي المستحق</td><td>' + esc(money(due)) + '</td></tr>'
    + '<tr><td>الحالة</td><td>' + esc(status) + '</td></tr>'
    + '<tr><td>تاريخ الإنشاء</td><td>' + esc(when) + '</td></tr>'
    + '</tbody></table>';
}

// Opens the modal and resolves true only when the owner typed the
// last 6 characters and pressed the red button. Esc / backdrop /
// Cancel resolve false (core.js rejects the pending confirm the
// same way it does for mConfirm).
// warningText is the SHORT form (§5.4); absent/empty clears the line.
function openDeleteConfirm(order, warningText) {
  return new Promise(function (resolve) {
    _deleteConfirmResolve = function (v) { _deleteConfirmResolve = null; _deleteConfirmReject = null; resolve(v); };
    _deleteConfirmReject = function () { _deleteConfirmResolve = null; _deleteConfirmReject = null; resolve(false); };
    _deleteConfirmOrderId = String(order.id || '');
    try {
      // 1.1.12 group 7: dismiss any open menu first — a menu open
      // underneath the confirm would swallow the first Esc.
      if(window.Menus&&window.Menus.closeTopPopup) window.Menus.closeTopPopup();
      // Diagnostics (§10.1): opening over another modal is exactly the
      // condition this fix exists for — log it once per open, never on
      // every keypress. Counted BEFORE unhiding, so the count is the
      // number of OTHER open modals; silent on a bare page.
      var openModals = 0;
      try { openModals = document.querySelectorAll('.mo:not(.hidden)').length; } catch (e) { openModals = 0; }
      if (openModals > 0) logOrderDeleteDiag('delete confirm opened over ' + openModals + ' open modal(s)');
      var body = document.getElementById('delConfirmBody');
      if (body) body.innerHTML = deleteConfirmSummaryHtml(order);
      var warn = document.getElementById('delConfirmWarning');
      if (warn) warn.textContent = warningText || '';
      var input = document.getElementById('delConfirmInput');
      if (input) { input.value = ''; }
      updateDeleteConfirmButton();
      var modal = document.getElementById('mDeleteConfirm');
      if (modal) modal.classList.remove('hidden');
      if (input && input.focus) input.focus();
    } catch (e) {
      resolve(false);
    }
  });
}

// Enables the red button only when the typed text matches the last
// 6 characters of the order id. Called from the input's oninput.
function updateDeleteConfirmButton() {
  try {
    var input = document.getElementById('delConfirmInput');
    var btn = document.getElementById('delConfirmBtn');
    if (!input || !btn) return;
    btn.disabled = !deleteConfirmMatches(_deleteConfirmOrderId, input.value);
  } catch (e) {}
}

// Closes the modal and settles the pending confirm (true = the red
// button, false = Cancel / Esc / backdrop).
function closeDeleteConfirm(ok) {
  try {
    var modal = document.getElementById('mDeleteConfirm');
    if (modal) modal.classList.add('hidden');
  } catch (e) {}
  if (ok) {
    if (!_deleteConfirmResolve) return;
    var input = null;
    try { input = document.getElementById('delConfirmInput'); } catch (e) {}
    if (!deleteConfirmMatches(_deleteConfirmOrderId, input ? input.value : '')) return;
    _deleteConfirmResolve(true);
  } else if (_deleteConfirmReject) {
    _deleteConfirmReject();
  }
}

// Logs a delete-side diagnostic through the factory when it is
// available (same in-memory stream as getDiagnostics); the console
// is the fallback so a failure is never silent.
function logOrderDeleteDiag(message) {
  try {
    var fb = (typeof window !== 'undefined' && window.StoreFB) || null;
    if (fb && typeof fb.logDiag === 'function') { fb.logDiag(message); return; }
  } catch (e) {}
  try { if (typeof console !== 'undefined' && console.warn) console.warn(message); } catch (e) {}
}

// The row/detail delete handler: confirm, delete online, drop the
// order from the cache, re-render the affected pages, and leave an
// activity-log entry (category 'orders', entityId = the order id,
// no phone in the detail). Any failure leaves the UI untouched.
async function deleteStoreOrderUI(orderId) {
  var list = (typeof storeOrders !== 'undefined' && storeOrders) || [];
  var o = null;
  for (var i = 0; i < list.length; i++) { if (list[i] && list[i].id === orderId) { o = list[i]; break; } }
  if (!o) { if (typeof toast === 'function') toast('الطلب مش موجود', 'err'); return; }
  if (!canShowOrderDelete(o)) {
    logOrderDeleteDiag('order delete refused in UI: neither owner nor admin, order ' + orderId);
    if (typeof toast === 'function') toast('حذف الطلب للمالك والأدمن بس', 'err');
    return;
  }
  var fb = (typeof window !== 'undefined' && window.StoreFB) || null;
  if (!fb || !fb.state || !fb.state.connected) {
    if (typeof toast === 'function') toast('مفيش اتصال — الحذف لازم أونلاين عشان يتأكد من حالة الطلب والمخزون', 'err');
    return;
  }
  // Sensitive order? The warning dialog first (a decision); only then
  // the 6-digit confirm (a proof). Cancelling either aborts silently.
  var reason = orderDeleteWarningReason(o);
  if (reason) {
    var proceed = false;
    try {
      proceed = await confirmAction(warningTextFor(reason, o), { title: 'تحذير قبل الحذف', ico: 'alert', ok: 'كمّل للحذف', danger: true });
    } catch (e) { proceed = false; }
    if (!proceed) return;
  }
  var ok = false;
  try { ok = await openDeleteConfirm(o, reason ? warningShortFor(reason, o) : undefined); } catch (e) { ok = false; }
  if (!ok) return;
  var fromStatus = o.status || 'new';
  var fromPayment = o.paymentStatus || 'cod_pending';
  var last6 = String(orderId).slice(-6);
  try {
    if (typeof fb.deleteStoreOrder !== 'function') throw new Error('الحذف غير متاح في نسخة المتجر دي');
    var res = await fb.deleteStoreOrder(orderId);
    if (typeof removeCachedOrder === 'function') {
      await removeCachedOrder(orderId);
    } else {
      for (var j = list.length - 1; j >= 0; j--) { if (list[j] && list[j].id === orderId) list.splice(j, 1); }
    }
    if (typeof rStoreOrders === 'function') rStoreOrders();
    if (typeof rRets === 'function') rRets();
    if (typeof rCusts === 'function') rCusts();
    try {
      if (typeof logActivity === 'function') {
        logActivity('حذف طلب متجر', 'طلب #' + last6 + (reason ? ' — ' + warningLabel[reason] : ''),
          { category: 'orders', entityId: orderId,
            fields: { status: res.fromStatus, paymentStatus: fromPayment,
                      warningReason: reason, releasedStock: res.releasedStock,
                      wasReturned: res.wasReturned } });
      }
    } catch (e) {}
    if (typeof toast === 'function') toast('تم حذف الطلب');
  } catch (e) {
    var msg = (e && e.message) || 'تعذر حذف الطلب';
    logOrderDeleteDiag('order delete failed for ' + orderId + ': ' + msg);
    try {
      if (typeof logActivity === 'function') {
        logActivity('order-delete-failed', 'طلب #' + String(orderId).slice(-6) + ' — ' + msg, { category: 'orders', entityId: orderId });
      }
    } catch (e2) {}
    if (typeof toast === 'function') toast(msg, 'err');
  }
}

App.orderDelete = {
  orderDeleteWarningReason: orderDeleteWarningReason,
  warningTextFor: warningTextFor,
  warningShortFor: warningShortFor,
  canShowOrderDelete: canShowOrderDelete,
  orderDeleteButtonHtml: orderDeleteButtonHtml,
  deleteConfirmMatches: deleteConfirmMatches,
  deleteConfirmSummaryHtml: deleteConfirmSummaryHtml,
  openDeleteConfirm: openDeleteConfirm,
  updateDeleteConfirmButton: updateDeleteConfirmButton,
  closeDeleteConfirm: closeDeleteConfirm,
  deleteStoreOrderUI: deleteStoreOrderUI,
};
