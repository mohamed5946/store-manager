// Store Manager 1.1.8 — price history (item 17).
// Every real price / base-price / cost change made inside the PC app
// is recorded as one permanent row: {product, field, from, to, actor,
// time, source}. The file is append-only and lives in userData/data/
// price-history.json; the activity log only carries a summary row
// (category 'price'). Recording always happens, viewing is gated:
// cost rows are hidden from anyone without cost.view.
// A failed recording never blocks the save itself (fail-open, loud):
// the save succeeds and a 'price-log-failed' entry is written to the
// activity log so the lost row is detectable, never silent.
globalThis.App = globalThis.App || {};

var PRICE_HISTORY_FIELDS = ['price', 'basePrice', 'costPrice'];
var PRICE_FIELD_LABEL = { price: 'سعر البيع', basePrice: 'السعر قبل الخصم', costPrice: 'التكلفة' };

// A row is recorded only for a real change. A new product has no
// "from" — its first price is never a history row.
function shouldRecordPriceChange(from, to) {
  if (from == null || to == null) return false;
  var f = Number(from), t = Number(to);
  if (isNaN(f) || isNaN(t)) return String(from) !== String(to);
  return f !== t;
}
function priceActor() {
  try {
    var idn = (typeof storeIdentity === 'function') ? storeIdentity() : null;
    if (idn) return { user: idn.user || '', username: idn.username || idn.user || '', role: idn.role || '' };
  } catch (e) {}
  return { user: 'local', username: 'local', role: '' };
}
// Client-side mirror of the main-process filter (same rules): field,
// actor, date range, free text over name/field/source/actor/id.
// Cost rows are dropped here when the viewer may not see costs.
function filterPriceRows(rows, opts) {
  var o = opts || {};
  var q = String(o.query || '').toLowerCase().trim();
  var fromMs = o.from ? new Date(o.from).getTime() : null;
  var toMs = o.to ? new Date(o.to).getTime() : null;
  return (rows || []).filter(function (r) {
    if (o.field && r.field !== o.field) return false;
    if (o.actor && (r.actor && (r.actor.username || r.actor.user)) !== o.actor) return false;
    if (o.canSeeCost === false && r.field === 'costPrice') return false;
    if (fromMs != null && !isNaN(fromMs)) { var t = new Date(r.at || 0).getTime(); if (isNaN(t) || t < fromMs) return false; }
    if (toMs != null && !isNaN(toMs)) { var t2 = new Date(r.at || 0).getTime(); if (isNaN(t2) || t2 > toMs) return false; }
    if (q) {
      var hay = [r.productName, r.field, r.source, r.actor && (r.actor.username || r.actor.user), r.productId].join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  }).sort(function (a, b) { return new Date(b.at || 0) - new Date(a.at || 0); });
}
function priceLogFailed(detail) {
  try { if (typeof logActivity === 'function') logActivity('price-log-failed', detail || '', { category: 'price' }); } catch (e) {}
  try { if (typeof syncLog === 'function') syncLog('price-log-failed', detail || ''); } catch (e) {}
}
async function recordPriceChange(input) {
  var o = input || {};
  if (!shouldRecordPriceChange(o.from, o.to)) return { recorded: false, reason: 'no-change' };
  var entry = {
    id: (typeof uid === 'function' ? uid() : String(Date.now()) + Math.random().toString(36).slice(2, 6)),
    productId: String(o.productId || ''),
    productName: o.productName || '',
    field: o.field || 'price',
    from: Number(o.from),
    to: Number(o.to),
    actor: priceActor(),
    at: new Date().toISOString(),
    source: o.source || 'local-product',
  };
  try {
    if (window.api && typeof window.api.appendPriceHistory === 'function') {
      var res = await window.api.appendPriceHistory(entry);
      if (!res || res.ok === false) {
        priceLogFailed('تعذر تسجيل تغيير سعر ' + (entry.productName || entry.productId) + ' من ' + entry.from + ' إلى ' + entry.to + ' — ' + ((res && res.error) || 'IPC'));
        return { recorded: false, error: (res && res.error) || 'append-failed' };
      }
    } else {
      priceLogFailed('تسجيل سعر بلا قناة IPC — السطر ضاع: ' + (entry.productName || entry.productId) + ' ' + entry.from + ' → ' + entry.to);
      return { recorded: false, error: 'no-ipc' };
    }
  } catch (e) {
    priceLogFailed('تعذر تسجيل تغيير سعر ' + (entry.productName || entry.productId) + ' — ' + ((e && e.message) || e));
    return { recorded: false, error: (e && e.message) || String(e) };
  }
  try {
    if (typeof logActivity === 'function') {
      logActivity('تغيير سعر/تكلفة', (entry.productName || entry.productId) + ' — ' + (PRICE_FIELD_LABEL[entry.field] || entry.field) + ': من ' + entry.from + ' إلى ' + entry.to,
        { category: 'price', entityId: entry.productId, fields: { from: entry.from, to: entry.to } });
    }
  } catch (e) {}
  return { recorded: true, entry: entry };
}
// Marker row for a restore: the restore itself is recorded in the
// price history so the audit trail shows the break in continuity.
async function recordRestoreMarker(counts) {
  var entry = {
    id: (typeof uid === 'function' ? uid() : String(Date.now()) + Math.random().toString(36).slice(2, 6)),
    productId: '', productName: 'استعادة نسخة احتياطية',
    field: 'restore', from: null, to: null,
    actor: priceActor(), at: new Date().toISOString(), source: 'restore',
  };
  try {
    if (window.api && typeof window.api.appendPriceHistory === 'function') {
      await window.api.appendPriceHistory(entry);
    }
  } catch (e) { priceLogFailed('تعذر تسجيل سطر الاستعادة — ' + ((e && e.message) || e)); }
  return entry;
}

// ---- Price-history tab (inside the activity-log page) ----
let priceHistPage = 0, priceHistPageSize = 50, priceHistTotal = 0;
function switchActLogTab(tab) {
  var actTable = $('actLogTable');
  var actPager = $('actLogPager');
  var phSection = $('priceHistSection');
  var tabAct = $('actTabActivity'), tabPrice = $('actTabPrice');
  if (tabAct) tabAct.className = 'btn btn-sm' + (tab === 'activity' ? ' btn-p' : ' btn-g');
  if (tabPrice) tabPrice.className = 'btn btn-sm' + (tab === 'price' ? ' btn-p' : ' btn-g');
  var actCard = actTable && actTable.closest ? actTable.closest('.cd') : null;
  if (tab === 'price') {
    if (actCard) actCard.style.display = 'none';
    if (actPager) actPager.style.display = 'none';
    if (phSection) phSection.classList.remove('hidden');
    priceHistPage = 0;
    renderPriceHistoryPage();
  } else {
    if (actCard) actCard.style.display = '';
    if (actPager) actPager.style.display = '';
    if (phSection) phSection.classList.add('hidden');
    if (typeof renderActLogPage === 'function') renderActLogPage();
  }
}
function canSeeCostForHistory() {
  try { if (typeof canSeeCost === 'function') return canSeeCost(); } catch (e) {}
  return true;
}
// CSP migration (1.1.9 §7.0): the pager button used to assign
// priceHistPage inline — now a named function behind the delegated
// dispatcher (data-eh-click="gotoPriceHistoryPage").
function gotoPriceHistoryPage(i) { priceHistPage = i; renderPriceHistoryPage(); }

async function renderPriceHistoryPage() {
  var tbl = $('priceHistTable');
  if (!tbl) return;
  var q = ($('phSearch') || {}).value || '';
  var field = ($('phFieldFilter') || {}).value || '';
  var actor = ($('phActorFilter') || {}).value || '';
  var from = ($('phFromFilter') || {}).value || '';
  var to = ($('phToFilter') || {}).value || '';
  var showCost = canSeeCostForHistory();
  var res = { total: 0, rows: [] };
  try {
    if (window.api && typeof window.api.getPriceHistoryPage === 'function') {
      // N1: the total must be the FILTERED total — pass the cost
      // gate to Main so its total (and pager) never count cost rows
      // this viewer cannot see. The client-side filter below stays
      // as a second layer for direct callers.
      res = await window.api.getPriceHistoryPage({ page: priceHistPage, pageSize: priceHistPageSize, query: q, field: field, actor: actor, from: from, to: to, canSeeCost: showCost });
    }
  } catch (e) {
    tbl.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--red)">تعذرت قراءة سجل الأسعار — ' + ((e && e.message) || e) + '</td></tr>';
    return;
  }
  if (res && res.error) {
    tbl.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--red)">' + (res.error || 'تعذرت قراءة سجل الأسعار') + '</td></tr>';
    return;
  }
  var rows = (res.rows || []).filter(function (r) { return showCost || r.field !== 'costPrice'; });
  priceHistTotal = res.total || 0;
  if (!rows.length) {
    tbl.innerHTML = '<tr><td colspan="6">' + (typeof es === 'function' ? es(typeof icOrDot === 'function' ? icOrDot('list') : '', 'لا توجد تغييرات أسعار مسجلة') : 'لا توجد تغييرات أسعار مسجلة') + '</td></tr>';
  } else {
    tbl.innerHTML = rows.map(function (r) {
      var t = new Date(r.at || 0);
      var dateStr = isNaN(t) ? '—' : t.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric', year: 'numeric' });
      var timeStr = isNaN(t) ? '' : t.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      var fromTo = (r.field === 'restore')
        ? '<span style="color:var(--t3)">سطر استعادة</span>'
        : '<span>' + (r.from != null ? r.from : '—') + ' ← ' + (r.to != null ? r.to : '—') + '</span>';
      return '<tr><td style="white-space:nowrap;color:var(--t3);font-size:12px">' + dateStr + '<br><span style="color:var(--t2)">' + timeStr + '</span></td>'
        + '<td style="font-weight:700">' + (typeof escHtml === 'function' ? escHtml(r.productName || r.productId || '—') : (r.productName || '—')) + '</td>'
        + '<td>' + (PRICE_FIELD_LABEL[r.field] || r.field || '—') + '</td>'
        + '<td class="mn-t">' + fromTo + '</td>'
        + '<td><span style="font-weight:700;color:var(--acctx)">@' + (typeof escHtml === 'function' ? escHtml((r.actor && (r.actor.username || r.actor.user)) || '—') : ((r.actor && (r.actor.username || r.actor.user)) || '—')) + '</span></td>'
        + '<td style="color:var(--t2);font-size:12px">' + (typeof escHtml === 'function' ? escHtml(r.source || '') : (r.source || '')) + '</td></tr>';
    }).join('');
  }
  var pager = $('priceHistPager');
  if (pager) {
    var totalPages = Math.ceil(priceHistTotal / priceHistPageSize);
    var html = '';
    if (totalPages > 1) {
      html += '<span style="color:var(--t3);font-size:12px;align-self:center">' + priceHistTotal + ' سطر</span>';
      for (var i = 0; i < totalPages; i++) {
        html += '<button class="btn ' + (i === priceHistPage ? 'btn-p' : 'btn-g') + ' btn-sm" data-eh-click="gotoPriceHistoryPage" data-a0="' + i + '" data-t0="num">' + (i + 1) + '</button>';
      }
    } else if (priceHistTotal) {
      html = '<span style="color:var(--t3);font-size:12px;align-self:center">' + priceHistTotal + ' سطر</span>';
    }
    pager.innerHTML = html;
  }
  try { if (typeof staggerRows === 'function') staggerRows(tbl.closest ? tbl.closest('.cd') || document : document); } catch (e) {}
}

App.priceHistory = {
  fields: PRICE_HISTORY_FIELDS,
  fieldLabel: PRICE_FIELD_LABEL,
  shouldRecordPriceChange,
  filterPriceRows,
  recordPriceChange,
  recordRestoreMarker,
  switchActLogTab,
  renderPriceHistoryPage,
};
