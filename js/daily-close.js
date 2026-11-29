// Store Manager 1.1.8 — day-close report (item 21).
// One printable page: today's realised sales, cash collected,
// new credit, sale returns, expenses, cash net, and an optional
// profit line for cost.view holders (Q7). The numbers come from
// js/money.js buildDailyClose — the same collected definition as
// the dashboard and the profits page (S1). The printed sheet
// carries totals only — no customer names, phones or addresses.
// The archive is local only (Q11/D7): localStorage
// sb_daily_close_v1, one snapshot per day; a closed day is never
// silently overwritten — re-closing needs an explicit owner
// confirmation and the old snapshot is kept as a previous version.
globalThis.App = globalThis.App || {};

var DAILY_CLOSE_KEY = 'sb_daily_close_v1';

function loadDailyCloseArchive() {
  try { return JSON.parse(localStorage.getItem(DAILY_CLOSE_KEY) || '{}') || {}; }
  catch (e) { return {}; }
}
function saveDailyCloseArchive(obj) {
  try { localStorage.setItem(DAILY_CLOSE_KEY, JSON.stringify(obj || {})); return true; }
  catch (e) { return false; }
}

function dailyCloseSnapshot(dateStr) {
  var feed = (typeof buildUnifiedFeed === 'function') ? buildUnifiedFeed() : { sales: [], products: [] };
  var codDebts = (typeof syncCodDebts === 'function') ? syncCodDebts(feed) : [];
  var events = buildPaymentEvents(feed.sales || [], codDebts || []);
  var partial = false;
  try {
    if (typeof App !== 'undefined' && App.sync && typeof App.sync.getSyncStatus === 'function') {
      partial = !!App.sync.getSyncStatus().partial;
    }
  } catch (e) { /* partial flag is best-effort */ }
  return buildDailyClose(feed, (typeof returns !== 'undefined' ? returns : []), (typeof expenses !== 'undefined' ? expenses : []), dateStr, events, {
    products: (typeof products !== 'undefined' ? products : []),
    partialSync: partial,
    codDebts: codDebts,
  });
}

function renderDailyCloseCard() {
  var body = (typeof $ === 'function') ? $('dailyCloseBody') : null;
  if (!body) return;
  var dateEl = (typeof $ === 'function') ? $('dcDate') : null;
  var dateStr = (dateEl && dateEl.value) || ((typeof td === 'function') ? td() : new Date().toISOString().split('T')[0]);
  var snap = dailyCloseSnapshot(dateStr);
  var showCost = (typeof canSeeCost === 'function') ? canSeeCost() : true;
  var arch = loadDailyCloseArchive();
  var closed = !!arch[dateStr];
  body.innerHTML = '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">'
    + '<div class="pr-c"><div class="pr-l">مبيعات اليوم (المحققة)</div><div class="pr-v up" style="font-size:20px">' + curr(snap.realised) + '</div><div style="font-size:11px;color:var(--t3)">' + snap.realisedCount + ' عملية</div></div>'
    + '<div class="pr-c"><div class="pr-l">المحصّل اليوم</div><div class="pr-v up" style="font-size:20px">' + curr(snap.collected) + '</div><div style="font-size:11px;color:var(--t3)">' + (snap.paymentEventCount ? snap.paymentEventCount + ' دفعة لديون قديمة' : 'من مبيعات اليوم') + '</div></div>'
    + '<div class="pr-c"><div class="pr-l">صافي اليوم (نقدي)</div><div class="pr-v ' + (snap.net >= 0 ? 'up' : 'dn') + '" style="font-size:20px">' + curr(snap.net) + '</div><div style="font-size:11px;color:var(--t3)">المحصّل − مرتجعات − مصروفات</div></div>'
    + '<div class="pr-c"><div class="pr-l">آجل اليوم</div><div class="pr-v dn" style="font-size:20px">' + curr(snap.credit) + '</div><div style="font-size:11px;color:var(--t3)">' + snap.creditCount + ' فاتورة</div></div>'
    + '<div class="pr-c"><div class="pr-l">مرتجعات المبيعات</div><div class="pr-v dn" style="font-size:20px">' + curr(snap.returnsSale) + '</div><div style="font-size:11px;color:var(--t3)">' + snap.returnCount + ' مرتجع</div></div>'
    + '<div class="pr-c"><div class="pr-l">مصروفات اليوم</div><div class="pr-v dn" style="font-size:20px">' + curr(snap.expenses) + '</div><div style="font-size:11px;color:var(--t3)">' + snap.expenseCount + ' مصروف</div></div>'
    + '</div>'
    + '<div style="font-size:12px;color:var(--t2);margin-top:12px">مدفوع مقدمًا (طلبات اتدفعت ولسه متوصّلتش): <b>' + curr(snap.prepaid) + '</b> — برّه المحصّل والآجل.'
    + (snap.approximate ? ' <span class="bx bx-o">الربح تقريبي — فيه سطور من غير تكلفة أو بتكلفة تقديرية</span>' : '')
    + (showCost ? ' الربح: <b>' + curr(snap.profit) + '</b>' : ' الربح: <b>—</b>')
    + '</div>'
    + (snap.partialSync ? '<div style="font-size:12px;color:var(--goldtx);margin-top:8px">مزامنة جزئية — الأرقام ممكن تكون ناقصة</div>' : '')
    + (snap.codLocalOnly ? '<div style="font-size:11px;color:var(--t3);margin-top:8px">دفعات COD هنا من الجهاز ده بس — دفعة اتسجّلت على جهاز تاني مش هتظهر لحد ما تتزامن حالة الطلب.</div>' : '')
    + '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">'
    + '<button class="btn btn-p btn-sm" onclick="printDailyClose()">طباعة التقرير</button>'
    + '<button class="btn btn-g btn-sm" onclick="closeDailyDay()">إغلاق اليوم وحفظ' + (closed ? ' (مقفول قبل كده)' : '') + '</button>'
    + '</div>';
  renderDailyCloseArchive();
}

function renderDailyCloseArchive() {
  var el = (typeof $ === 'function') ? $('dailyCloseArchive') : null;
  if (!el) return;
  var arch = loadDailyCloseArchive();
  var days = Object.keys(arch).sort().reverse();
  el.innerHTML = days.length ? days.map(function (d) {
    var rec = arch[d] || {};
    var snap = rec.snapshot || {};
    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--br)"><span style="font-size:13px">' + d + ' · صافي ' + curr(snap.net || 0) + ' · محصّل ' + curr(snap.collected || 0) + '</span><button class="btn btn-g btn-sm" onclick="reprintDailyClose(\'' + d + '\')">إعادة طباعة</button></div>';
  }).join('') : '<div style="font-size:12px;color:var(--t3)">مفيش أيام مقفولة لسه.</div>';
}

// Close the day: owner/admin only. A day that is already closed
// needs an explicit owner confirmation; the old snapshot is kept
// as a previous version, never deleted.
async function closeDailyDay(dateStr) {
  var d = dateStr || (($('dcDate') && $('dcDate').value) || ((typeof td === 'function') ? td() : new Date().toISOString().split('T')[0]));
  var own = (typeof isOwner === 'function') ? isOwner() : false;
  var adm = (typeof isAdmin === 'function') ? isAdmin() : false;
  if (!own && !adm) {
    if (typeof toast === 'function') toast('إغلاق اليوم للمالك والأدمن بس', 'err');
    return { error: 'forbidden' };
  }
  var arch = loadDailyCloseArchive();
  if (arch[d]) {
    if (!own) {
      if (typeof toast === 'function') toast('اليوم ده اتقفل قبل كده — إعادة الإغلاق للمالك بس', 'err');
      return { error: 'already-closed' };
    }
    var ok = true;
    if (typeof confirmAction === 'function') {
      try { ok = await confirmAction('اليوم ده اتقفل قبل كده — هتحفظ نسخة جديدة؟ النسخة القديمة هتتأرشف كنسخة سابقة مش هتتمسح.', { ico: 'alert', ok: 'حفظ نسخة جديدة' }); } catch (e) { ok = false; }
    }
    if (!ok) return { error: 'cancelled' };
  }
  var snap = dailyCloseSnapshot(d);
  var prev = arch[d] ? [arch[d].snapshot].concat(arch[d].history || []) : [];
  arch[d] = { snapshot: snap, closedAt: new Date().toISOString(), history: prev };
  if (!saveDailyCloseArchive(arch)) {
    if (typeof toast === 'function') toast('تعذر حفظ الإغلاق', 'err');
    return { error: 'save-failed' };
  }
  try { if (typeof logActivity === 'function') logActivity('daily-close', d + ' net ' + snap.net + ' collected ' + snap.collected, { category: 'general', entityId: d }); } catch (e) {}
  if (typeof toast === 'function') toast('تم إغلاق اليوم وحفظه');
  renderDailyCloseCard();
  return { snapshot: snap };
}

// Print one page, same pattern as printInvoice: a print window
// that calls window.print() on load, with a clear message when the
// popup is blocked. Totals only — no customer data on the sheet.
function printDailyClose(dateStr, snapshot) {
  var d = dateStr || (($('dcDate') && $('dcDate').value) || ((typeof td === 'function') ? td() : new Date().toISOString().split('T')[0]));
  var snap = snapshot || dailyCloseSnapshot(d);
  var showCost = (typeof canSeeCost === 'function') ? canSeeCost() : true;
  // fmt lives in core.js — the print window formats numbers itself
  // when fmt is not loaded (vm tests, headless contexts).
  var fmtFn = (typeof fmt === 'function') ? fmt : function (n) { return String(Math.round((parseFloat(n) || 0) * 100) / 100); };
  var co = (typeof cfg !== 'undefined' && cfg.companyName) || 'Store Manager';
  var cur = (typeof cfg !== 'undefined' && cfg.currency) || 'ج.م';
  function row(label, value, note) {
    return '<tr><td style="padding:10px 14px;font-size:13px;border-bottom:1px solid #ddd">' + label + (note ? '<div style="font-size:11px;color:#999">' + note + '</div>' : '') + '</td><td style="padding:10px 14px;text-align:center;font-size:13px;font-weight:700;border-bottom:1px solid #ddd">' + value + '</td></tr>';
  }
  var html = '<div style="font-family:\'Cairo\',sans-serif;color:#000;max-width:700px;margin:auto;padding:32px 40px">'
    + '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;border-bottom:2px solid #000;padding-bottom:16px">'
    + '<div><div style="font-size:24px;font-weight:900">' + escHtml(co) + '</div><div style="font-size:12px;color:#666;margin-top:4px">تقرير إغلاق اليوم</div></div>'
    + '<div style="text-align:left"><div style="font-size:20px;font-weight:700">' + d + '</div><div style="font-size:12px;color:#666">ورقة واحدة — أرقام إجمالية بس</div></div></div>'
    + '<table style="width:100%;border-collapse:collapse;margin-bottom:24px"><tbody>'
    + row('مبيعات اليوم (المحققة)', fmtFn(snap.realised) + ' ' + cur, snap.realisedCount + ' عملية — المحصّل بس، الآجل برّه')
    + row('المحصّل اليوم', fmtFn(snap.collected) + ' ' + cur, 'مبيعات اليوم + دفعات ديون قديمة اتحصّلت النهاردة' + (snap.paymentEventCount ? ' (' + snap.paymentEventCount + ' دفعة)' : ''))
    + row('آجل اليوم', fmtFn(snap.credit) + ' ' + cur, snap.creditCount + ' فاتورة جديدة لسه متدفعتش')
    + row('مدفوع مقدمًا', fmtFn(snap.prepaid) + ' ' + cur, 'طلبات اتدفعت ولسه متوصّلتش — برّه المحصّل والآجل')
    + row('مرتجعات المبيعات', '− ' + fmtFn(snap.returnsSale) + ' ' + cur, snap.returnCount + ' مرتجع')
    + row('مصروفات اليوم', '− ' + fmtFn(snap.expenses) + ' ' + cur, snap.expenseCount + ' مصروف')
    + row('<b>صافي اليوم (نقدي)</b>', '<b>' + fmtFn(snap.net) + ' ' + cur + '</b>', 'المحصّل − مرتجعات المبيعات − مصروفات اليوم')
    + row('الربح', showCost ? fmtFn(snap.profit) + ' ' + cur : '—', showCost ? (snap.approximate ? 'تقريبي — فيه سطور من غير تكلفة أو بتكلفة تقديرية' : 'محقق − تكلفة البضاعة − مصروفات') : 'محجوب — محتاج صلاحية عرض التكلفة')
    + '</tbody></table>'
    + (snap.partialSync ? '<div style="font-size:12px;color:#666">مزامنة جزئية — الأرقام ممكن تكون ناقصة.</div>' : '')
    + (snap.codLocalOnly ? '<div style="font-size:11px;color:#999;margin-top:6px">دفعات COD في التقرير ده من الجهاز ده بس.</div>' : '')
    + '</div>';
  try { if (typeof SFX !== 'undefined' && SFX.print) SFX.print(); } catch (e) {}
  var pw = window.open('', '_blank', 'width=750,height=900');
  if (!pw) {
    if (typeof toast === 'function') toast('المتصفح منع نافذة الطباعة — اسمح بالنوافذ المنبثقة وحاول تاني', 'err');
    try { if (typeof logActivity === 'function') logActivity('daily-close-print-blocked', d); } catch (e) {}
    return false;
  }
  pw.document.write('<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8">'
    + '<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap" rel="stylesheet">'
    + '<title>إغلاق يوم ' + d + '</title><style>body{margin:0;background:#fff}@media print{body{margin:0}}</style>'
    + '</head><body>' + html + '<script>window.onload=()=>{window.print()}<\\/script></body></html>');
  pw.document.close();
  return true;
}

function reprintDailyClose(dateStr) {
  var arch = loadDailyCloseArchive();
  var rec = arch[dateStr];
  if (!rec || !rec.snapshot) {
    if (typeof toast === 'function') toast('مفيش إغلاق محفوظ لليوم ده', 'err');
    return false;
  }
  return printDailyClose(dateStr, rec.snapshot);
}

App.dailyClose = {
  renderCard: renderDailyCloseCard,
  renderArchive: renderDailyCloseArchive,
  snapshot: dailyCloseSnapshot,
  closeDay: closeDailyDay,
  print: printDailyClose,
  reprint: reprintDailyClose,
  loadArchive: loadDailyCloseArchive,
  saveArchive: saveDailyCloseArchive,
  KEY: DAILY_CLOSE_KEY,
};
