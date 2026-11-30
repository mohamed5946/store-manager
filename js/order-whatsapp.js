// Store Manager 1.1.8 — WhatsApp to the customer (item 20, v1).
// A manual button in the order row and in the order detail that
// opens wa.me on the order's PRIMARY phone with a ready message for
// the order's current status. Manual only: nothing opens or sends
// on its own when the status changes (decision Q13). The button is
// never drawn without a valid phone, or for an expired order.
globalThis.App = globalThis.App || {};

// One normalization source: the factory's normalizeEgyptPhone when
// it is loaded; the fallback below mirrors its rules so the module
// works (and tests) on its own. Valid = a 12-digit '20…' number,
// anything else means no button at all.
function normalizeWhatsAppPhone(raw) {
  try {
    var F = (typeof window !== 'undefined' && window.StoreFBFactory) || null;
    if (F && typeof F.normalizeEgyptPhone === 'function') return F.normalizeEgyptPhone(raw);
  } catch (e) {}
  var digits = String(raw || '').replace(/[\s\-()]/g, '');
  if (digits.charAt(0) === '+') digits = digits.slice(1);
  if (digits.indexOf('00') === 0) digits = digits.slice(2);
  if (digits.length === 11 && digits.indexOf('01') === 0) return '20' + digits.slice(1);
  if (digits.length === 12 && digits.indexOf('20') === 0) return digits;
  if (digits.length === 10 && digits.charAt(0) === '1') return '20' + digits;
  return null;
}

// The order's primary phone only — the second phone is never read
// here, so a status message can never go to someone else's number.
function orderWhatsAppPhone(order) {
  var o = order || {};
  var phone = '';
  try {
    if (typeof storeCust === 'function') phone = storeCust(o).phone || '';
    else phone = o.customerPhone || (o.customer && o.customer.phone) || '';
  } catch (e) { phone = ''; }
  return normalizeWhatsAppPhone(phone);
}

function whatsappAmount(n) {
  var v = Math.round(Number(n || 0) * 100) / 100;
  return String(v);
}

function whatsappCustomerName(order) {
  var name = '';
  try {
    if (typeof storeCust === 'function') name = storeCust(order).name || '';
    else name = order.customerName || (order.customer && order.customer.name) || '';
  } catch (e) { name = ''; }
  return (name || '').trim() || 'عميلنا العزيز';
}

function whatsappStoreName() {
  try {
    if (typeof cfg !== 'undefined' && cfg && cfg.companyName) return String(cfg.companyName);
  } catch (e) {}
  return 'المتجر';
}

// One template per status (draft §3). The amount due rides the
// accepted / ready / in_transit messages — the customer needs the
// cash ready at delivery (COD). The cancelled message is an apology
// with no amount; the delivered message asks for feedback. A new
// order gets the accepted template ("تأكيد الاستلام" is the first
// contact). Returned has no template in the draft — it gets the
// same shape as cancelled, with no amount.
function whatsappMessageFor(order) {
  var o = order || {};
  var st = o.status || 'new';
  var name = whatsappCustomerName(o);
  var no = String(o.id || '').slice(-6);
  var store = whatsappStoreName();
  var due = whatsappAmount(o.amountDue != null ? o.amountDue : (o.total || 0));
  if (st === 'preparing') return 'أهلًا ' + name + '، بنجهز طلبك #' + no + ' دلوقتي في ' + store + '. هنبلغك أول ما يبقى جاهز.';
  if (st === 'ready') return 'أهلًا ' + name + '، طلبك #' + no + ' بقى جاهز في ' + store + '. المبلغ المستحق: ' + due + ' ج.م — الدفع عند الاستلام. في انتظارك!';
  if (st === 'in_transit') return 'أهلًا ' + name + '، طلبك #' + no + ' في الطريق إليك من ' + store + '. المبلغ المستحق: ' + due + ' ج.م — الدفع عند الاستلام. من فضلك خليك متاح على الرقم ده.';
  if (st === 'delivered') return 'أهلًا ' + name + '، تم توصيل طلبك #' + no + ' من ' + store + '. شكرًا لتعاملك معنا، ونتمنى نسمع رأيك في الطلب!';
  if (st === 'cancelled') return 'أهلًا ' + name + '، تم إلغاء طلبك #' + no + ' في ' + store + '. لو الإلغاء ده مش من عندك أو عايز تطلب تاني، رد علينا هنا. بنعتذر عن أي إزعاج.';
  if (st === 'returned') return 'أهلًا ' + name + '، تم استرجاع طلبك #' + no + ' في ' + store + '. لو عندك أي استفسار رد علينا هنا.';
  return 'أهلًا ' + name + '، استلمنا طلبك #' + no + ' في ' + store + ' وهنبدأ نجهزه. المبلغ المستحق: ' + due + ' ج.م — الدفع عند الاستلام. شكرًا لثقتك!';
}

function whatsappButtonLabel(order) {
  var st = (order && order.status) || 'new';
  if (st === 'preparing') return 'واتساب: بنجهز طلبك';
  if (st === 'ready') return 'واتساب: طلبك جاهز';
  if (st === 'in_transit') return 'واتساب: طلبك في الطريق';
  if (st === 'delivered') return 'واتساب: تم التوصيل';
  if (st === 'cancelled') return 'واتساب: إلغاء الطلب';
  if (st === 'returned') return 'واتساب: استرجاع الطلب';
  return 'واتساب: تأكيد الاستلام';
}

// The wa.me link, or null when there is nothing valid to open (no
// valid primary phone, or an expired order). The phone never
// appears in the UI text — only inside the link itself.
function whatsappUrlFor(order) {
  var o = order || {};
  if ((o.status || 'new') === 'expired') return null;
  var intl = orderWhatsAppPhone(o);
  if (!intl) return null;
  return 'https://wa.me/' + intl + '?text=' + encodeURIComponent(whatsappMessageFor(o));
}

// The row/detail button, or '' when there is nothing to open. The
// label says which message will open, before the user presses it.
function orderWhatsAppButtonHtml(order) {
  var url = whatsappUrlFor(order);
  if (!url) return '';
  var id = String((order && order.id) || '');
  return '<button class="ra view" data-eh-click="orderWhatsApp" data-a0="' + id + '" title="' + whatsappButtonLabel(order) + '">' + (typeof icOrDot === 'function' ? icOrDot('chat') : 'واتساب') + '</button>';
}

function logWhatsappDiag(message) {
  try {
    var fb = (typeof window !== 'undefined' && window.StoreFB) || null;
    if (fb && typeof fb.logDiag === 'function') { fb.logDiag(message); return; }
  } catch (e) {}
  try { if (typeof console !== 'undefined' && console.warn) console.warn(message); } catch (e) {}
}

// Opens the chat with the ready message. wa.me only opens the chat
// — the user presses send in WhatsApp; the program never sends on
// its own. The activity log records the open (order id + status
// only, never the number).
function orderWhatsApp(orderId) {
  var list = (typeof storeOrders !== 'undefined' && storeOrders) || [];
  var o = null;
  for (var i = 0; i < list.length; i++) { if (list[i] && list[i].id === orderId) { o = list[i]; break; } }
  if (!o) { if (typeof toast === 'function') toast('الطلب مش موجود', 'err'); return; }
  var url = whatsappUrlFor(o);
  if (!url) {
    logWhatsappDiag('whatsapp refused: no valid phone or expired order ' + orderId);
    if (typeof toast === 'function') toast('مفيش رقم واتساب صالح للعميل ده', 'err');
    return;
  }
  if (typeof openExternalOrCopy === 'function') openExternalOrCopy(url, 'رابط واتساب');
  else if (typeof window !== 'undefined' && window.api && window.api.openExternal) window.api.openExternal(url);
  try {
    if (typeof logActivity === 'function') {
      logActivity('واتساب اتفتح', 'طلب #' + String(orderId).slice(-6) + ' — ' + (o.status || 'new'), { category: 'orders', entityId: orderId });
    }
  } catch (e) {}
}

App.orderWhatsApp = {
  normalizeWhatsAppPhone: normalizeWhatsAppPhone,
  whatsappMessageFor: whatsappMessageFor,
  whatsappButtonLabel: whatsappButtonLabel,
  whatsappUrlFor: whatsappUrlFor,
  orderWhatsAppButtonHtml: orderWhatsAppButtonHtml,
  orderWhatsApp: orderWhatsApp,
};
