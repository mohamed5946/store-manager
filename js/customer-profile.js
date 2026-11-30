// Store Manager 1.1.8 — unified customer profile (item 19).
// One expanded modal for any customer row (local, derived store, or
// cancelled-order store): contact details, stats, every order
// (local + store), debts, and cancelled orders in their own section.
// The customer is keyed by the unified phone key (storeCustKey /
// normalizePhone); a local row resolves through its local id first,
// so its local invoices and debts are exact, and store orders are
// matched by the same key. A name-only match ('nm:' key, no phone)
// is flagged in the modal — two phoneless customers sharing a name
// would otherwise merge. Nothing here copies a store customer into
// the local customers file: store data still lives on the order.
// Totals follow the agreed rule: store total = amountDue (delivery
// fee included) over non-cancelled/non-expired orders; local total
// = invoice totals minus sale returns; cancelled store orders are
// excluded from the total and shown separately. Last order is the
// newest by orderDateValue across both sources (ties prefer store).
globalThis.App = globalThis.App || {};

function cpStoreCustKey(c) {
  if (typeof storeCustKey === 'function') return storeCustKey(c);
  if (typeof projectionStoreCustKey === 'function') return projectionStoreCustKey(c);
  var ph = '', nm = '';
  if (typeof c === 'string') ph = String(c).replace(/\D/g, '');
  else if (c) { ph = String(c.phone || '').replace(/\D/g, ''); nm = String(c.name || '').trim().toLowerCase(); }
  if (ph) return 'ph:' + ph;
  return nm ? 'nm:' + nm : '';
}
function cpStoreCust(o) {
  if (typeof storeCust === 'function') return storeCust(o);
  if (!o) return { name: '', phone: '', email: '', address: '' };
  if (o.customer) return { name: o.customer.name || '', phone: o.customer.phone || '', email: o.customer.email || '', address: o.customer.address || '' };
  return { name: o.customerName || '', phone: o.customerPhone || '', email: o.customerEmail || '', address: o.customerAddress || '' };
}
function cpOrderDate(o) {
  if (typeof orderDateValue === 'function') return orderDateValue(o.createdAt || o.date);
  var d = new Date(o.createdAt || o.date);
  return isNaN(d) ? null : d;
}
function cpOrderAmount(o) {
  if (o.amountDue != null) return o.amountDue;
  return o.total || 0;
}
function cpIsExcludedStoreOrder(o) {
  // C5: a returned order is the reverse of a purchase, like a
  // cancelled / expired one — it never counts in the customer's
  // purchase total.
  var st = (o.status || 'new');
  return st === 'cancelled' || st === 'expired' || st === 'returned';
}
// Resolve any row key into {local, storeKey, nameOnly}.
// Accepts: 'local:<id>', a plain local id, 'store:<key>', or a bare
// 'ph:...' / 'nm:...' key.
function resolveCustomerKey(input, ctx) {
  var c = ctx || {};
  var customers = c.customers || [];
  var storeOrders = c.storeOrders || [];
  var raw = String(input || '');
  var local = null, storeKey = '';
  if (raw.indexOf('local:') === 0) {
    local = customers.find(function (x) { return x && x.id === raw.slice(6); }) || null;
  } else if (raw.indexOf('store:') === 0) {
    storeKey = raw.slice(6);
  } else if (raw.indexOf('ph:') === 0 || raw.indexOf('nm:') === 0) {
    storeKey = raw;
  } else if (raw) {
    local = customers.find(function (x) { return x && x.id === raw; }) || null;
    if (!local) storeKey = raw;
  }
  if (local) {
    var k = cpStoreCustKey(local);
    if (k) storeKey = k;
  }
  if (!storeKey && local) {
    // Local customer with no phone and no name key: store orders
    // cannot match; the profile is local-only.
    storeKey = '';
  }
  // A derived row's id is 'store:<key>' — its latest order gives the
  // contact details when there is no local record.
  var nameOnly = storeKey.indexOf('nm:') === 0;
  return { local: local, storeKey: storeKey, nameOnly: nameOnly };
}
// Debts for one customer, either key form. Local: unpaid/partial
// invoices, remaining = total - partialAmt. Store: open COD debts
// (created / partially-paid) for this customer's store orders.
function debtsForCustomer(input, ctx) {
  var c = ctx || {};
  var resolved = resolveCustomerKey(input, c);
  var debts = [];
  var localId = resolved.local ? resolved.local.id : null;
  (c.sales || []).forEach(function (s) {
    if (localId && s.customerId !== localId) return;
    if (!localId) return;
    if (s.payStatus !== 'unpaid' && s.payStatus !== 'partial') return;
    var remain = (s.total || 0) - (s.payStatus === 'partial' ? (s.partialAmt || 0) : 0);
    if (remain <= 0) return;
    debts.push({ kind: 'local', label: 'فاتورة ' + ((s.invNum || ('#' + String(s.id || '').slice(-6)))), remaining: remain, saleId: s.id, orderId: '', total: s.total || 0, paid: (s.payStatus === 'partial' ? (s.partialAmt || 0) : 0) });
  });
  var storeIds = {};
  (c.storeOrders || []).forEach(function (o) {
    if (!resolved.storeKey) return;
    if (cpStoreCustKey(cpStoreCust(o)) !== resolved.storeKey) return;
    storeIds[o.id || o.clientOrderId] = true;
  });
  (c.codDebts || []).forEach(function (d) {
    if (!d || (d.state !== 'created' && d.state !== 'partially-paid')) return;
    if (!storeIds[d.orderId]) return;
    var remain = (d.amountDue || 0) - (d.paid || 0);
    if (remain <= 0) return;
    debts.push({ kind: 'cod', label: 'طلب متجر #' + String(d.orderId || '').slice(-6), remaining: remain, saleId: '', orderId: d.sourceOrderId || d.orderId, total: d.amountDue || 0, paid: d.paid || 0 });
  });
  return debts;
}
function buildCustomerProfile(input, ctx) {
  var c = ctx || {};
  var customers = c.customers || [];
  var sales = c.sales || [];
  var returns = c.returns || [];
  var storeOrders = c.storeOrders || [];
  var resolved = resolveCustomerKey(input, c);
  var local = resolved.local;
  var storeKey = resolved.storeKey;
  var localOrders = [];
  var storeLive = [];
  var storeCancelled = [];
  var contact = { name: '', phone: '', email: '', address: '' };
  if (local) {
    contact = { name: local.name || '', phone: local.phone || '', email: local.email || '', address: local.address || '' };
    localOrders = sales.filter(function (s) { return s.customerId === local.id; }).map(function (s) {
      return { id: s.id, label: s.invNum || ('#' + String(s.id || '').slice(-6)), date: s.date || '', amount: s.total || 0, status: s.payStatus || 'paid', source: 'local', payStatus: s.payStatus || 'paid' };
    });
  }
  var latestStore = null, latestStoreDate = null;
  storeOrders.forEach(function (o) {
    if (!storeKey) return;
    if (cpStoreCustKey(cpStoreCust(o)) !== storeKey) return;
    var d = cpOrderDate(o);
    var row = {
      id: o.id || o.clientOrderId || '', label: '#' + String(o.id || o.clientOrderId || '').slice(-6),
      date: (d ? d.toISOString() : (o.createdAt || '')), amount: cpOrderAmount(o),
      status: o.status || 'new', source: 'store', payStatus: o.paymentStatus || '',
    };
    if (cpIsExcludedStoreOrder(o)) { storeCancelled.push(row); return; }
    storeLive.push(row);
    if (!latestStoreDate || (d && d > latestStoreDate)) { latestStore = o; latestStoreDate = d; }
  });
  if (!local && latestStore) {
    var sc = cpStoreCust(latestStore);
    contact = { name: sc.name || '', phone: sc.phone || '', email: sc.email || '', address: sc.address || '' };
  }
  var debts = debtsForCustomer(input, c);
  var totalDebt = debts.reduce(function (a, d) { return a + (d.remaining || 0); }, 0);
  var localTotal = localOrders.reduce(function (a, o) { return a + (o.amount || 0); }, 0);
  var retTotal = 0;
  if (local) {
    retTotal = returns.filter(function (r) { return r.returnType === 'sale' && r.partyId === local.id; })
      .reduce(function (a, r) { return a + (r.total || 0); }, 0);
  }
  var storeTotal = storeLive.reduce(function (a, o) { return a + (o.amount || 0); }, 0);
  var totalPurchases = Math.max(0, localTotal - retTotal) + storeTotal;
  var allOrders = localOrders.concat(storeLive).sort(function (a, b) {
    var da = new Date(a.date || 0).getTime(), db = new Date(b.date || 0).getTime();
    if (db !== da) return db - da;
    return (b.source === 'store' ? 1 : 0) - (a.source === 'store' ? 1 : 0);
  });
  var lastOrder = allOrders.length ? allOrders[0] : null;
  var warning = '';
  if (resolved.nameOnly && (storeLive.length || storeCancelled.length)) warning = 'مطابق بالاسم فقط — قد يشمل طلبات عميل آخر بنفس الاسم';
  else if (local && !storeLive.length && !storeCancelled.length) warning = 'لا توجد طلبات متجر مطابقة';
  return {
    name: contact.name || (local ? local.name : '') || 'عميل',
    phone: contact.phone || '', email: contact.email || '', address: contact.address || '',
    source: local ? 'local' : 'store',
    nameOnly: resolved.nameOnly, warning: warning,
    stats: {
      ordersCount: allOrders.length,
      totalPurchases: totalPurchases,
      totalDebt: totalDebt,
      lastOrder: lastOrder,
    },
    localOrders: localOrders,
    storeOrders: storeLive,
    cancelledOrders: storeCancelled,
    allOrders: allOrders,
    debts: debts,
    contact: contact,
  };
}
function openCustomerProfile(input) {
  // 1.1.9 Item 6: the assistant's row context follows the open customer.
  try{ if(typeof setAiSelectedRow==='function'){ var _cid=(input&&typeof input==='object')?input.id:input; if(_cid) setAiSelectedRow('customer', _cid); } }catch(e){}
  var ctx = {
    customers: (typeof customers !== 'undefined') ? customers : [],
    sales: (typeof sales !== 'undefined') ? sales : [],
    returns: (typeof returns !== 'undefined') ? returns : [],
    storeOrders: (typeof storeOrders !== 'undefined') ? storeOrders : [],
    codDebts: (typeof syncCodDebts === 'function') ? syncCodDebts() : [],
  };
  var p = buildCustomerProfile(input, ctx);
  var modal = $('mCustProfile');
  if (!modal) { toast('صفحة العميل مش موجودة', 'err'); return p; }
  var title = $('mCustProfileT');
  if (title) title.textContent = 'ملف العميل — ' + p.name + (p.source === 'store' ? ' (متجر)' : '');
  var stats = $('custProfStats');
  if (stats) {
    var lo = p.stats.lastOrder;
    stats.innerHTML = '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:16px">'
      + '<div class="pr-c"><div class="pr-l">عدد الطلبات</div><div class="pr-v up" style="font-size:22px">' + p.stats.ordersCount + '</div></div>'
      + '<div class="pr-c"><div class="pr-l">إجمالي المشتريات</div><div class="pr-v up" style="font-size:18px">' + (typeof curr === 'function' ? curr(p.stats.totalPurchases) : p.stats.totalPurchases) + '</div></div>'
      + '<div class="pr-c"><div class="pr-l">الديون المتبقية</div><div class="pr-v ' + (p.stats.totalDebt > 0 ? 'dn' : 'up') + '" style="font-size:18px">' + (typeof curr === 'function' ? curr(p.stats.totalDebt) : p.stats.totalDebt) + '</div></div>'
      + '<div class="pr-c"><div class="pr-l">آخر طلب</div><div class="pr-v up" style="font-size:14px">' + (lo ? escHtml(lo.label) + '<br><span style="font-size:12px;color:var(--t3)">' + escHtml(String(lo.date || '').slice(0, 10)) + ' — ' + (typeof curr === 'function' ? curr(lo.amount) : lo.amount) + '</span>' : '—') + '</div></div>'
      + '</div>';
  }
  var contact = $('custProfContact');
  if (contact) {
    contact.innerHTML = (p.warning ? '<div style="font-size:12px;color:var(--red);margin-bottom:8px">' + escHtml(p.warning) + '</div>' : '')
      + '<div style="font-size:13px;line-height:2">'
      + '<div>التليفون: <b dir="ltr">' + escHtml(p.phone || '—') + '</b></div>'
      + '<div>الإيميل: ' + escHtml(p.email || '—') + '</div>'
      + '<div>العنوان: ' + escHtml(p.address || '—') + '</div></div>'
      + '<div style="display:flex;gap:8px;margin-top:10px">'
      + (p.phone ? '<button class="btn btn-p btn-sm" data-eh-click="customerCall" data-a0="' + escHtml(p.phone) + '">اتصال</button><button class="btn btn-g btn-sm" data-eh-click="customerWhatsApp" data-a0="' + escHtml(p.phone) + '">واتساب</button>' : '')
      + '</div>';
  }
  var ordersEl = $('custProfOrders');
  if (ordersEl) {
    ordersEl.innerHTML = p.allOrders.length ? p.allOrders.map(function (o) {
      var viewBtn = o.source === 'store'
        ? '<button class="ra view" data-eh-click="showStoreOrderDetail" data-a0="' + escHtml(o.id) + '" title="عرض الطلب">' + (typeof icOrDot === 'function' ? icOrDot('eye') : 'عرض') + '</button>'
        : '<button class="ra view" data-eh-click="printInvoice" data-a0="' + escHtml(o.id) + '" data-a1="sale" title="طباعة">' + (typeof icOrDot === 'function' ? icOrDot('printer') : 'طباعة') + '</button>';
      return '<tr><td><span class="ci">' + escHtml(o.label) + '</span> ' + (o.source === 'store' ? '<span class="bx bx-b" style="font-size:9px">متجر</span>' : '') + '</td>'
        + '<td>' + escHtml(String(o.date || '').slice(0, 10)) + '</td>'
        + '<td class="mn-t mg">' + (typeof curr === 'function' ? curr(o.amount) : o.amount) + '</td>'
        + '<td>' + escHtml(o.status || '') + '</td><td>' + viewBtn + '</td></tr>';
    }).join('') : '<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--t3)">لا توجد طلبات</td></tr>';
  }
  var debtsEl = $('custProfDebts');
  if (debtsEl) {
    debtsEl.innerHTML = p.debts.length ? p.debts.map(function (d) {
      var btn = d.kind === 'cod' && d.orderId
        ? '<button class="btn btn-g btn-sm" data-eh-click="showStoreOrderDetail" data-a0="' + escHtml(d.orderId) + '">عرض الطلب</button>'
        : (d.saleId ? '<button class="btn btn-g btn-sm" data-eh-click="printInvoice" data-a0="' + escHtml(d.saleId) + '" data-a1="sale">عرض الفاتورة</button>' : '');
      return '<tr><td style="font-weight:700">' + escHtml(d.label) + '</td><td class="mn-t mr" style="font-weight:700">' + (typeof curr === 'function' ? curr(d.remaining) : d.remaining) + '</td><td>' + btn + '</td></tr>';
    }).join('') : '<div style="font-size:12px;color:var(--t3)">مفيش ديون مستحقة.</div>';
  }
  var cancEl = $('custProfCancelled');
  if (cancEl) {
    cancEl.innerHTML = p.cancelledOrders.length
      ? '<div style="font-size:13px;font-weight:700;margin:14px 0 6px">طلبات ملغاة (مش محسوبة في الإجمالي)</div>'
        + p.cancelledOrders.map(function (o) {
          return '<div style="font-size:12px;color:var(--t2);padding:3px 0">' + escHtml(o.label) + ' — ' + escHtml(String(o.date || '').slice(0, 10)) + ' — ' + (typeof curr === 'function' ? curr(o.amount) : o.amount) + '</div>';
        }).join('')
      : '';
  }
  modal.classList.remove('hidden');
  try { if (typeof staggerRows === 'function') staggerRows(modal); } catch (e) {}
  return p;
}
// Contact actions reuse the orders pattern (tel: / wa.me through
// openExternalOrCopy, clipboard fallback — never a dead button).
function customerCall(phone) {
  if (!phone) return;
  if (typeof draftCall === 'function') { draftCall(phone); return; }
  if (typeof openExternalOrCopy === 'function') openExternalOrCopy('tel:' + String(phone).replace(/[^0-9+]/g, ''), phone);
}
function customerWhatsApp(phone) {
  if (!phone) return;
  if (typeof draftWhatsApp === 'function') { draftWhatsApp(phone); return; }
  if (typeof openExternalOrCopy === 'function') {
    var digits = String(phone).replace(/\D/g, '');
    var intl = digits.startsWith('20') ? digits : (digits.startsWith('0') ? '20' + digits.slice(1) : digits);
    openExternalOrCopy('https://wa.me/' + intl, 'رابط واتساب: ' + phone);
  }
}

App.customerProfile = {
  resolveCustomerKey,
  debtsForCustomer,
  buildCustomerProfile,
  openCustomerProfile,
  customerCall,
  customerWhatsApp,
};
