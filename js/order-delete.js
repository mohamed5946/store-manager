// Store Manager 1.1.8 — order delete (item 6).
// The owner-only hard delete of a store order: a button in the order
// row and in the order detail, a custom confirm modal (summary table
// + typing the last 6 characters of the order id), then the factory
// transaction (fb.deleteStoreOrder). No DOM writes here except the
// modal; the row/detail renderers in js/orders.js call in.
// The button is never drawn for a non-owner or for a delivered /
// paid order — never a disabled dead button.
globalThis.App = globalThis.App || {};

// Pure on the order fields: delivered or paid orders are never
// deletable, whoever asks — the factory re-checks this from the
// server, so a stale row cannot delete an order that was just paid.
// 1.1.9 item 2 (Q1): a cancelled-from-returned order IS deletable
// even when cod_paid — cancelling the return means the refund was
// settled outside the system. The EXPLICIT cancelledFromReturned
// flag decides, never returnedAt (which lives forever and would
// open delete for a later lifecycle).
function isOrderDeletable(order) {
  var o = order || {};
  if ((o.status || 'new') === 'delivered') return false;
  if ((o.paymentStatus || 'cod_pending') === 'cod_paid'
    && !((o.status || 'new') === 'cancelled' && !!o.cancelledFromReturned)) return false;
  return true;
}

// The render gate: owner AND deletable. The role check reads
// App.team.isOwner() (fail-closed while unresolved); the action
// 'orders.delete' is display-only and is never the enforcement
// check — an admin holds every action.
function canShowOrderDelete(order) {
  if (!isOrderDeletable(order)) return false;
  try {
    if (typeof App !== 'undefined' && App.team && typeof App.team.isOwner === 'function') {
      return App.team.isOwner();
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
function openDeleteConfirm(order) {
  return new Promise(function (resolve) {
    _deleteConfirmResolve = function (v) { _deleteConfirmResolve = null; _deleteConfirmReject = null; resolve(v); };
    _deleteConfirmReject = function () { _deleteConfirmResolve = null; _deleteConfirmReject = null; resolve(false); };
    _deleteConfirmOrderId = String(order.id || '');
    try {
      var body = document.getElementById('delConfirmBody');
      if (body) body.innerHTML = deleteConfirmSummaryHtml(order);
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
    logOrderDeleteDiag('order delete refused in UI: not owner or not deletable, order ' + orderId);
    if (typeof toast === 'function') toast('حذف الطلب للمالك بس', 'err');
    return;
  }
  var fb = (typeof window !== 'undefined' && window.StoreFB) || null;
  if (!fb || !fb.state || !fb.state.connected) {
    if (typeof toast === 'function') toast('مفيش اتصال — الحذف لازم أونلاين عشان يتأكد من حالة الطلب والمخزون', 'err');
    return;
  }
  var ok = false;
  try { ok = await openDeleteConfirm(o); } catch (e) { ok = false; }
  if (!ok) return;
  var fromStatus = o.status || 'new';
  try {
    if (typeof fb.deleteStoreOrder !== 'function') throw new Error('الحذف غير متاح في نسخة المتجر دي');
    await fb.deleteStoreOrder(orderId);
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
        logActivity('حذف طلب متجر', 'طلب #' + String(orderId).slice(-6), { category: 'orders', entityId: orderId, fields: { status: fromStatus } });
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
  isOrderDeletable: isOrderDeletable,
  canShowOrderDelete: canShowOrderDelete,
  orderDeleteButtonHtml: orderDeleteButtonHtml,
  deleteConfirmMatches: deleteConfirmMatches,
  deleteConfirmSummaryHtml: deleteConfirmSummaryHtml,
  openDeleteConfirm: openDeleteConfirm,
  updateDeleteConfirmButton: updateDeleteConfirmButton,
  closeDeleteConfirm: closeDeleteConfirm,
  deleteStoreOrderUI: deleteStoreOrderUI,
};
