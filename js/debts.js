// Store Manager 1.1.8 — debts page (item 11).
// A dedicated page for open credit invoices (local unpaid/partial
// + delivered-but-unpaid store COD). The numbers come from
// js/money.js buildDebtGroups — the same function the profits
// summary uses — so the page and the dashboard card can never
// disagree (S2). COD rows (sb_coddebts_v1) are a reconciliation
// input (partial payment + written-off state), never the total.
// Permissions (Q8): owner/admin/sales-manager see the page;
// collecting needs 'debts.collect'; write-off is owner-only.
// customer-replies never sees the page (TEAM_PAGES).
// No print / CSV export in v1 (Q12) — phones stay on screen.
globalThis.App = globalThis.App || {};

// Expanded groups (default: all expanded). Kept in module state so
// a re-render after a payment does not collapse what the user opened.
var debtExpanded = {};

function debtGroupsData() {
  var feed = (typeof buildUnifiedFeed === 'function') ? buildUnifiedFeed() : { sales: [], products: [] };
  var codDebts = (typeof syncCodDebts === 'function') ? syncCodDebts(feed) : [];
  var groups = buildDebtGroups(feed.sales || [], codDebts || [], {
    today: (typeof td === 'function') ? td() : new Date().toISOString().split('T')[0],
    graceDays: (typeof debtGraceDaysOf === 'function') ? debtGraceDaysOf(typeof cfg !== 'undefined' ? cfg : {}) : 0,
    customerFor: (typeof localCustomerFor === 'function') ? localCustomerFor : null,
  });
  return { feed: feed, codDebts: codDebts, groups: groups };
}

// Outbox payment state for one order: 'pending' when an
// order-payment entry is pending/retrying, 'failed' after
// OUTBOX_MAX_ATTEMPTS=3, null otherwise. The entries come from the
// sync status (outboxEntries) with the raw cache as a fallback.
function hasPendingPayment(orderId) {
  var entries = [];
  try {
    if (typeof App !== 'undefined' && App.sync && typeof App.sync.getSyncStatus === 'function') {
      var st = App.sync.getSyncStatus();
      if (st && st.outboxEntries) entries = st.outboxEntries;
    }
  } catch (e) { /* status read never breaks the page */ }
  if (!entries.length) {
    try { if (typeof storeCache !== 'undefined' && storeCache && storeCache.outbox) entries = storeCache.outbox; } catch (e) {}
  }
  var found = null;
  (entries || []).forEach(function (en) {
    if (!en) return;
    var kind = en.kind || en.type || '';
    var oid = en.orderId || en.docId || '';
    if (kind !== 'order-payment' || oid !== orderId) return;
    if (en.state === 'failed') found = 'failed';
    else if (!found && (en.state === 'pending' || en.state === 'retrying')) found = 'pending';
  });
  return found;
}

// The routing owner for "mark paid": local -> markSalePaid,
// store full -> recordCodPayment + setStoreOrderPayment(...,
// 'cod_paid') through the outbox, store partial -> the COD row
// only, flipping to cod_paid automatically on completion.
// The automatic flip lives here only — never split between this
// and recordCodPaymentUI.
async function recordDebtPayment(ref, amount) {
  if (typeof can === 'function' && !can('debts.collect')) {
    try { if (typeof logActivity === 'function') logActivity('debt-payment-denied', (ref.orderId || ref.id || '') + ' no debts.collect'); } catch (e) {}
    if (typeof toast === 'function') toast('دي مش من صلاحياتك', 'err');
    return { error: 'forbidden' };
  }
  if (ref.kind === 'local') {
    if (typeof markSalePaid !== 'function') return { error: 'unavailable' };
    return await markSalePaid(ref.id, amount);
  }
  var debts = (typeof syncCodDebts === 'function')
    ? syncCodDebts()
    : ((typeof loadCodDebts === 'function') ? loadCodDebts() : []);
  var row = debts.find(function (x) { return x.orderId === ref.orderId; });
  if (!row) return { error: 'not-found' };
  var amt = parseFloat(amount) || 0;
  if (!(amt > 0)) return { error: 'amount' };
  var paidBefore = row.paid || 0;
  var r = recordCodPayment(debts, ref.orderId, amt);
  if (r.error) return r;
  saveCodDebts(r.debts);
  // amount is what was actually recorded — recordCodPayment caps
  // an overpayment at the remainder, so the raw input would lie.
  var res = { debt: r.debt, state: r.debt.state, amount: (r.debt.paid || 0) - paidBefore };
  if (r.debt.state === 'paid') {
    try {
      var from = 'cod_pending';
      try {
        var feed = (typeof buildUnifiedFeed === 'function') ? buildUnifiedFeed() : null;
        var sale = feed ? (feed.sales || []).find(function (s) { return s.orderId === ref.orderId; }) : null;
        if (sale && sale.paymentStatus) from = sale.paymentStatus;
      } catch (e) { /* keep the default */ }
      if (typeof setStoreOrderPayment === 'function') await setStoreOrderPayment(ref.orderId, from, 'cod_paid');
    } catch (e) {
      try { if (typeof logActivity === 'function') logActivity('debt-payment-sync-failed', ref.orderId + ' ' + (e.message || e)); } catch (_) {}
      res.syncFailed = true;
    }
  }
  try { if (typeof logActivity === 'function') logActivity('debt-payment', ref.orderId + ' +' + amt, { category: 'general', entityId: ref.orderId }); } catch (e) {}
  return res;
}

// Owner-only write-off from the debts page (Q8/Q13: local in v1 —
// the order itself stays cod_pending in Firestore; the page
// excludes it from the total through the reconciliation).
async function writeOffDebtFromPage(orderId) {
  if (typeof isOwner === 'function' && !isOwner()) {
    if (typeof toast === 'function') toast('الشطب للمالك بس', 'err');
    return { error: 'forbidden' };
  }
  var inp = (typeof $ === 'function') ? $('woReason_' + orderId) : null;
  var reason = inp ? inp.value : '';
  var debts = (typeof syncCodDebts === 'function')
    ? syncCodDebts()
    : ((typeof loadCodDebts === 'function') ? loadCodDebts() : []);
  var r = writeOffCodDebt(debts, orderId, reason);
  if (r.error === 'reason') { if (typeof toast === 'function') toast('اكتب سبب الشطب الأول', 'err'); return r; }
  if (r.error) { if (typeof toast === 'function') toast('تعذر الشطب', 'err'); return r; }
  saveCodDebts(r.debts);
  if (typeof toast === 'function') toast('تم شطب الدين');
  rDebts();
  return r;
}

function toggleDebtGroup(key) {
  debtExpanded[key] = debtExpanded[key] === false ? true : false;
  rDebts();
}

async function payDebtInvoice(kind, id, orderId) {
  var inp = (typeof $ === 'function') ? $('debtPay_' + (kind === 'local' ? id : orderId)) : null;
  var amt = inp ? parseFloat(inp.value) || 0 : 0;
  if (!(amt > 0)) { if (typeof toast === 'function') toast('اكتب مبلغ صحيح أكبر من صفر', 'err'); return; }
  var ok = true;
  if (typeof confirmAction === 'function') {
    try { ok = await confirmAction('تأكيد دفع ' + curr(amt) + '؟', { ico: 'check', ok: 'تأكيد الدفع' }); } catch (e) { ok = false; }
  }
  if (!ok) return;
  var ref = kind === 'local' ? { kind: 'local', id: id } : { kind: 'store', orderId: orderId };
  var r = await recordDebtPayment(ref, amt);
  if (!r) return;
  if (r.error === 'not-found') { if (typeof toast === 'function') toast('الدين مش موجود', 'err'); return; }
  if (r.error === 'closed') { if (typeof toast === 'function') toast('الدين ده مقفول', 'err'); return; }
  if (r.error === 'amount') { if (typeof toast === 'function') toast('اكتب مبلغ صحيح أكبر من صفر', 'err'); return; }
  if (r.error === 'forbidden') { if (typeof toast === 'function') toast('دي مش من صلاحياتك', 'err'); return; }
  if (r.error) { if (typeof toast === 'function') toast('تعذر تسجيل الدفعة', 'err'); return; }
  if (typeof toast === 'function') toast(r.state === 'paid' ? 'تم تحصيل الدين بالكامل' : 'تم تسجيل الدفعة');
  rDebts();
}

function debtCallBtn(phone) {
  if (!phone) return '<button class="btn btn-g btn-sm" disabled title="مفيش تليفون مسجّل">اتصال</button>';
  return '<button class="btn btn-g btn-sm" data-eh-click="draftCall" data-a0="' + String(phone).replace(/'/g, '') + '">اتصال</button>';
}
function debtWaBtn(phone) {
  if (!phone) return '<button class="btn btn-g btn-sm" disabled title="مفيش تليفون مسجّل">واتساب</button>';
  return '<button class="btn btn-g btn-sm" data-eh-click="draftWhatsApp" data-a0="' + String(phone).replace(/'/g, '') + '">واتساب</button>';
}

// CSP migration (1.1.9 §7.0): the "view invoice" button used to run
// nav('sales') + a setTimeout that filled the sales customer filter
// from an inline onclick — now a named function behind the delegated
// dispatcher (data-eh-click="showSaleInvoiceForCustomer").
function showSaleInvoiceForCustomer(customerId) {
  nav('sales');
  setTimeout(function () {
    if ($('sCustFilter')) { $('sCustFilter').value = customerId; rSales(); }
  }, 100);
}

function rDebts() {
  var host = (typeof $ === 'function') ? $('debtGroups') : null;
  if (!host) return;
  if (typeof canSee === 'function' && !canSee('debts')) {
    host.innerHTML = '<div style="padding:24px;text-align:center;color:var(--t3)">صفحة الديون مش من صلاحياتك.</div>';
    return;
  }
  var data = debtGroupsData();
  var groups = data.groups.groups;
  var q = (($('debtSearch') && $('debtSearch').value) || '').trim().toLowerCase();
  var flt = ($('debtFilter') && $('debtFilter').value) || 'all';
  var canCollect = (typeof can !== 'function') || can('debts.collect');
  var isOwn = (typeof isOwner === 'function') ? isOwner() : false;
  var shown = groups.filter(function (g) {
    if (g.total <= 0 && !g.writtenOff.length) return false;
    if (q && (g.name || '').toLowerCase().indexOf(q) === -1 && String(g.phone || '').indexOf(q) === -1) return false;
    if (flt === 'overdue' && !(g.overdueDays > 0)) return false;
    if (flt === 'partial' && !g.invoices.some(function (i) { return (i.paid || 0) > 0 && (i.remaining || 0) > 0; })) return false;
    return true;
  });
  var sumEl = (typeof $ === 'function') ? $('debtSummary') : null;
  if (sumEl) {
    sumEl.innerHTML = '<span>إجمالي الديون: <b>' + curr(data.groups.total) + '</b></span><span>' + data.groups.count + ' فاتورة آجلة</span>'
      + (data.groups.writtenOffCount ? '<span>مشطوب: <b>' + curr(data.groups.writtenOffTotal) + '</b> (' + data.groups.writtenOffCount + ')</span>' : '');
  }
  if (!shown.length) {
    host.innerHTML = '<div style="padding:24px;text-align:center;color:var(--t3)">' + (q || flt !== 'all' ? 'مفيش ديون مطابقة للفلتر' : 'لا توجد ديون مستحقة') + '</div>';
  } else {
    host.innerHTML = shown.map(function (g) {
      var open = debtExpanded[g.key] !== false;
      var invRows = open ? g.invoices.map(function (inv) {
        var pend = inv.source === 'store' ? hasPendingPayment(inv.orderId) : null;
        var payCell = canCollect
          ? '<div style="display:flex;gap:6px;align-items:center"><input type="number" id="debtPay_' + (inv.source === 'local' ? inv.id : inv.orderId) + '" value="' + inv.remaining + '" min="1" style="width:90px;padding:6px 8px"><button class="btn btn-p btn-sm" data-eh-click="payDebtInvoice" data-a0="' + inv.source + '" data-a1="' + inv.id + '" data-a2="' + inv.orderId + '">تم الدفع</button></div>'
          : '<span style="font-size:12px;color:var(--t3)" title="محتاج صلاحية تحصيل الديون">الدفع مقفول</span>';
        var viewCell = inv.source === 'store'
          ? '<button class="btn btn-g btn-sm" data-eh-click="showStoreOrderDetail" data-a0="' + inv.sourceOrderId + '">عرض الطلب</button>'
          : '<button class="btn btn-g btn-sm" data-eh-click="showSaleInvoiceForCustomer" data-a0="' + inv.customerId + '">عرض الفاتورة</button>';
        var woCell = (inv.source === 'store' && isOwn)
          ? '<div style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="text" id="woReason_' + inv.orderId + '" placeholder="سبب الشطب" style="width:110px;padding:6px 8px"><button class="btn btn-g btn-sm" data-eh-click="writeOffDebtFromPage" data-a0="' + inv.orderId + '">شطب</button></div>'
          : '';
        return '<tr><td><span class="ci">#' + escHtml(String(inv.id || '').slice(-6)) + '</span>' + (inv.source === 'store' ? ' <span class="bx bx-b" style="font-size:9px">متجر</span>' : '') + '</td>'
          + '<td>' + (inv.date ? inv.date.slice(0, 10) : '—') + '</td>'
          + '<td class="mn-t mg">' + curr(inv.total) + '</td>'
          + '<td class="mn-t mo2">' + curr(inv.paid || 0) + '</td>'
          + '<td class="mn-t mr" style="font-weight:700">' + curr(inv.remaining) + '</td>'
          + '<td style="text-align:center">' + (inv.overdueDays > 0 ? '<span class="bx bx-r">' + inv.overdueDays + ' يوم</span>' : '—') + '</td>'
          + '<td>' + (pend === 'pending' ? '<span class="bx bx-o">بانتظار المزامنة</span>' : pend === 'failed' ? '<span class="bx bx-r">فشل المزامنة — إعادة المحاولة</span>' : '') + '</td>'
          + '<td>' + payCell + woCell + '</td>'
          + '<td>' + viewCell + '</td></tr>';
      }).join('') : '';
      var woRows = open ? g.writtenOff.map(function (w) {
        return '<tr style="opacity:.65"><td><span class="ci">#' + escHtml(String(w.id || '').slice(-6)) + '</span> <span class="bx bx-b" style="font-size:9px">متجر</span></td>'
          + '<td>' + (w.date ? w.date.slice(0, 10) : '—') + '</td>'
          + '<td class="mn-t mg">' + curr(w.total) + '</td><td class="mn-t mo2">' + curr(w.paid || 0) + '</td>'
          + '<td class="mn-t mr">' + curr(w.writtenOffAmount || 0) + '</td><td colspan="4" style="font-size:12px;color:var(--t3)">مشطوب — ' + (w.state === 'voided' ? 'ملغي' : 'شطب محلي، مش دين') + '</td></tr>';
      }).join('') : '';
      return '<div class="cd" style="margin-bottom:12px"><div class="cd-hd" style="cursor:pointer" data-eh-click="toggleDebtGroup" data-a0="' + g.key.replace(/'/g, '') + '">'
        + '<div class="cd-t"><span style="font-weight:700">' + escHtml(g.name || 'نقدي') + '</span>'
        + (g.phone ? '<span style="font-size:12px;color:var(--t3);font-weight:400" dir="ltr">' + escHtml(g.phone) + '</span>' : '<span style="font-size:11px;color:var(--t3)">مفيش تليفون مسجّل</span>')
        + '</div>'
        + '<div style="display:flex;gap:8px;align-items:center">'
        + (g.overdueDays > 0 ? '<span class="bx bx-r">متأخر ' + g.overdueDays + ' يوم</span>' : '')
        + '<span class="mn-t mr" style="font-weight:700">' + curr(g.total) + '</span>'
        + '<span style="font-size:12px;color:var(--t3)">' + g.count + ' فاتورة</span>'
        + '<span style="display:flex;gap:8px" data-eh-click="__stopPropagation">' + debtCallBtn(g.phone) + debtWaBtn(g.phone) + '</span>'
        + '<span style="font-size:12px;color:var(--t3)">' + (open ? '▲' : '▼') + '</span>'
        + '</div></div>'
        + (open ? '<table><thead><tr><th>الفاتورة</th><th>التاريخ</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th>التأخير</th><th>المزامنة</th><th>دفع</th><th></th></tr></thead><tbody>' + invRows + woRows + '</tbody></table>' : '')
        + '</div>';
    }).join('');
  }
  // Pending-sync section (J7): COD rows already marked paid locally
  // whose order-payment entry is still in the outbox — the page
  // says "waiting for sync" instead of pretending it is paid.
  var pendEl = (typeof $ === 'function') ? $('debtPending') : null;
  if (pendEl) {
    var pendRows = (data.codDebts || []).filter(function (d) {
      return d.state === 'paid' && hasPendingPayment(d.orderId);
    });
    pendEl.innerHTML = pendRows.length ? '<div class="cd" style="margin-bottom:12px"><div class="cd-hd"><div class="cd-t"><span>بانتظار المزامنة</span></div></div><div style="padding:14px 16px;font-size:13px;color:var(--t2)">'
      + pendRows.map(function (d) {
        var st = hasPendingPayment(d.orderId);
        return '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--br)"><span>#' + escHtml(String(d.orderId || '').slice(-6)) + ' — ' + escHtml(d.customerName || '') + ' · ' + curr(d.amountDue || 0) + '</span><span>'
          + (st === 'failed' ? '<span class="bx bx-r">فشل المزامنة — ' + (typeof manualSync === 'function' ? '<button class="btn btn-g btn-sm" data-eh-click="manualSync">إعادة المحاولة</button>' : 'اضغط مزامنة') + '</span>' : '<span class="bx bx-o">بانتظار المزامنة</span>')
          + '</span></div>';
      }).join('') + '</div></div>' : '';
  }
  // M8: the groups stagger in both directions like every other
  // list, replayed on every render.
  try { if (typeof staggerRows === 'function') staggerRows(host); } catch (e) {}
}

App.debts = {
  render: rDebts,
  recordDebtPayment: recordDebtPayment,
  hasPendingPayment: hasPendingPayment,
  writeOffDebtFromPage: writeOffDebtFromPage,
  payDebtInvoice: payDebtInvoice,
  toggleDebtGroup: toggleDebtGroup,
  debtGroupsData: debtGroupsData,
};
