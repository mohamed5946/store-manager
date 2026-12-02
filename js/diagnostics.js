// Store Manager 1.1.6 — diagnostics (Step 0 split from index.html; no behavior change).
// Diagnostics: activity log, logging, toasts/confirms, notifications.
globalThis.App = globalThis.App || {};

function showInfoModal(title,html){
  $('mInfoT').textContent=title;
  $('mInfoBody').innerHTML=html;
  $('mInfo').classList.remove('hidden');
}

// ════════════════════════════════════════
// NOTIFICATIONS
// ════════════════════════════════════════
let notifList=[];
function buildNotifs(){
  notifList=[];
  // low stock
  const ls=products.filter(p=>(p.stock||0)<=(cfg.lowStockLimit||5));
  if(ls.length) SFX.lowStock();
  ls.slice(0,3).forEach(p=>notifList.push({type:'warn',ico:'box',title:isArabic?`مخزون منخفض: ${p.name}`:`Low Stock: ${p.name}`,body:isArabic?`المتبقي ${p.stock||0} ${p.unit||'قطعة'} فقط`:`Only ${p.stock||0} ${p.unit||'pcs'} left`}));
  // late orders
  const late=orders.filter(o=>getOrderStatus(o)==='late');
  if(late.length) notifList.push({type:'warn',ico:'truck',title:isArabic?`${late.length} طلبات متأخرة`:`${late.length} Late Orders`,body:isArabic?'يرجى مراجعة صفحة الطلبات':'Please review the orders page'});
  // unpaid debts
  const unpaidS=sales.filter(s=>s.payStatus==='unpaid'||s.payStatus==='partial');
  if(unpaidS.length){const debtAmt=unpaidS.reduce((a,s)=>a+(s.payStatus==='unpaid'?s.total:(s.total-(s.partialAmt||0))),0);notifList.push({type:'warn',ico:'dot-r',title:`${unpaidS.length} فاتورة غير مسددة`,body:`إجمالي الديون: ${curr(debtAmt)}`});}
  // today sales
  const ts=sales.filter(s=>s.date?.startsWith(td()));
  if(ts.length) notifList.push({type:'ok',ico:'cart',title:isArabic?`${ts.length} مبيعات اليوم`:`${ts.length} Sales Today`,body:isArabic?`إجمالي ${curr(ts.reduce((a,s)=>a+(s.total||0),0))}`:`Total ${curr(ts.reduce((a,s)=>a+(s.total||0),0))}`});
  // no products
  if(!products.length) notifList.push({type:'info',ico:'bulb',title:isArabic?'ابدأ بإضافة منتجات':'Start Adding Products',body:isArabic?'أضف منتجاتك من قسم المخزون':'Add products from Inventory section'});

  // update dot
  const dot=$('notifDot');
  if(notifList.filter(n=>n.type==='warn').length>0) dot.style.display='block';
  else dot.style.display='none';
}

function renderNotifs(){
  const list=$('notifList');
  if(!notifList.length){list.innerHTML=`<div class="np-empty">${isArabic?'لا توجد إشعارات':'No notifications'}</div>`;return;}
  list.innerHTML=notifList.map(n=>`
    <div class="notif-item ${n.type==='warn'?'unread':''}">
      <div class="n-ico ${n.type==='warn'?'warn':n.type==='ok'?'ok':n.type==='gold'?'gold':'info'}">${icOrDot(n.ico)}</div>
      <div><div class="n-title">${n.title}</div><div class="n-body">${n.body}</div></div>
    </div>`).join('');
}

function toggleNotif(){
  const p=$('notifPanel');
  if(p.classList.contains('hidden')){
    buildNotifs();renderNotifs();
    p.classList.remove('hidden');
    notifOpen=true;
  } else {
    p.classList.add('hidden');
    notifOpen=false;
  }
}

// 1.1.8 item 14: the notifications panel's open state, for the
// unified Esc path (closeTopLayer). Same flag-not-class rule as the
// Spotlight/kbOverlay: stub-DOM worlds fabricate elements, so a
// class read there would lie.
let notifOpen=false;
function isNotifOpen(){ return notifOpen; }
function hideNotifPanel(){
  var p=$('notifPanel'); if(p) p.classList.add('hidden');
  notifOpen=false;
}

function clearNotifs(){
  notifList=[];
  $('notifDot').style.display='none';
  renderNotifs();
}

document.addEventListener('click',e=>{
  if(!e.target.closest('#notifPanel')&&!e.target.closest('#notifBtn')){
    $('notifPanel').classList.add('hidden');
    notifOpen=false;
  }
});


// ════════════════════════════════════════
// TOAST
// ════════════════════════════════════════
let _tt;
function toast(msg,type='suc'){
  if(type==='err') SFX.error();
  else if(type==='warn') SFX.notify();
  const t=$('toast');$('toastTxt').textContent=msg;
  const tic=$('toastIco'); if(tic) tic.innerHTML=type==='err'?ic('x'):type==='warn'?ic('alert'):ic('check');
  t.className='show '+type;
  const dot=t.querySelector('.td');dot.className='td';
  if(type==='suc')dot.style.cssText='background:var(--grn);box-shadow:0 0 8px var(--grn)';
  else dot.style.cssText='background:var(--red);box-shadow:0 0 8px var(--red)';
  clearTimeout(_tt);_tt=setTimeout(()=>t.className='',3000);
}

// ════════════════════════════════════════
// CONFIRM DIALOG (replaces browser confirm)
// ════════════════════════════════════════
let _confirmResolve=null, _confirmReject=null;
let _confirmReasonValue='';
function confirmAction(msg, opts={}){
  return new Promise(res=>{
    // 1.1.12 group 7: dismiss any open menu first, same as openDeleteConfirm.
    if(window.Menus&&window.Menus.closeTopPopup) window.Menus.closeTopPopup();
    $('confirmMsg').textContent = msg;
    $('confirmTitle').textContent = opts.title||'تأكيد';
    $('confirmIco').innerHTML = ic(opts.ico||'alert');
    const btn=$('confirmOkBtn');
    btn.textContent = opts.ok||'تأكيد';
    btn.style.background = opts.danger ? 'var(--redbtn)' : 'var(--accbtn)';
    btn.style.color = opts.danger ? '#fff' : 'var(--onacc)';
    // M4 (C4): an optional free-text reason field (e.g. the return
    // reason, Q7). Empty means "no reason". Read it with
    // confirmActionReason() after the promise resolves; cleared on
    // every open so a stale reason never rides the next confirm.
    _confirmReasonValue='';
    const ri=$('confirmReasonInput');
    if(ri){ if(opts.reason){ ri.style.display=''; ri.placeholder=opts.reason; ri.value=''; } else { ri.style.display='none'; ri.value=''; } }
    _confirmResolve = ()=>{ try{ _confirmReasonValue=(ri&&ri.value)?String(ri.value).trim():''; }catch(e){ _confirmReasonValue=''; } res(true); };
    _confirmReject  = ()=>res(false);
    $('mConfirm').classList.remove('hidden');
  });
}

// The reason typed in the confirm dialog ('' when the field was
// hidden or left empty). Valid only right after confirmAction
// resolves true — the next confirm clears it.
function confirmActionReason(){ return _confirmReasonValue||''; }

// 1.1.8 item 14: reject the pending confirmAction (same as the
// Cancel button). A function declaration, so closeTopLayer() in
// js/core.js can call it without depending on the `let` bindings
// above. Resolves only — the caller hides the modal.
function rejectConfirm(){
  try{
    _confirmReasonValue='';
    if(typeof _confirmReject==='function'){ var r=_confirmReject; _confirmReject=null; _confirmResolve=null; r(); }
  }catch(e){}
}

// ════════════════════════════════════════
// AUTH SYSTEM
// ════════════════════════════════════════
// Activity log — file-backed (one localStorage key per day), daily
// rotation, 30-day retention, entry taxonomy, export-before-clear.
// The cap is 200 rows PER DAY, not per lifetime.
const LOG_KEY  = 'sb_actlog_v1'; // legacy single key — migration only
const LOG_DAY_PREFIX = 'sb_actlog_';
const LOG_INDEX_KEY = 'sb_actlog_index'; // JSON list of day strings in use
const LOG_EXPORT_KEY = 'sb_actlog_exported'; // {throughId, count, at}
const LOG_PER_DAY_CAP = 200;
const LOG_RETENTION_DAYS = 30;
// Entry taxonomy (1.1.6): every log entry carries one of these
// categories + the entity id + key fields. 'general' is the fallback
// for the older two-arg call sites, which stay valid.
const LOG_CATEGORIES = ['projection', 'sync', 'auth', 'permission', 'write-through', 'price', 'orders', 'general'];

// Cairo calendar day (YYYY-MM-DD) for a timestamp — the rotation and
// the retention window both run on Africa/Cairo, like the rest of the
// app's dates.
function actLogDay(time){
  try{
    var d = (time instanceof Date) ? time : new Date(time);
    if (isNaN(d.getTime())) return null;
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
  }catch(e){
    try{
      var d2 = (time instanceof Date) ? time : new Date(time);
      if (isNaN(d2.getTime())) return null;
      var c = new Date(d2.getTime() + 2 * 60 * 60 * 1000);
      return c.toISOString().slice(0, 10);
    }catch(e2){ return null; }
  }
}
function readLogIndex(){
  try{
    var raw = localStorage.getItem(LOG_INDEX_KEY);
    if (!raw) return [];
    var list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(function (s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); });
  }catch(e){ return []; }
}
function writeLogIndex(days){
  try{ localStorage.setItem(LOG_INDEX_KEY, JSON.stringify(days)); }catch(e){ /* storage full — the log degrades, it never throws */ }
}
let legacyLogMigrated = false;
// One-time: re-file the pre-1.1.6 single-key log under its own days.
function migrateLegacyLog(){
  if (legacyLogMigrated) return;
  legacyLogMigrated = true;
  try{
    var raw = localStorage.getItem(LOG_KEY);
    if (!raw) return;
    var old = JSON.parse(raw);
    if (!Array.isArray(old) || !old.length) { localStorage.removeItem(LOG_KEY); return; }
    var byDay = {};
    old.forEach(function (e) {
      var day = actLogDay(e.time) || actLogDay(Date.now());
      (byDay[day] = byDay[day] || []).push(e);
    });
    var days = readLogIndex();
    Object.keys(byDay).forEach(function (day) {
      var existing = [];
      try{ existing = JSON.parse(localStorage.getItem(LOG_DAY_PREFIX + day) || '[]'); }catch(e){ existing = []; }
      var merged = byDay[day].concat(Array.isArray(existing) ? existing : []);
      merged.sort(function (a, b) { return new Date(b.time || 0) - new Date(a.time || 0); });
      localStorage.setItem(LOG_DAY_PREFIX + day, JSON.stringify(merged.slice(0, LOG_PER_DAY_CAP)));
      if (days.indexOf(day) === -1) days.push(day);
    });
    writeLogIndex(days);
    localStorage.removeItem(LOG_KEY);
  }catch(e){ /* a corrupt legacy log never blocks the app */ }
}
// ── Activity log ──
// The log records the STORE identity (the only sign-in now): the
// admin/manager email + role from Firebase. The local user records
// in storage are never read — they stay in storage,
// untouched, as dead data. Old log rows (local names) still render.
function getLog(){
  migrateLegacyLog();
  var days = readLogIndex();
  var cutoff = actLogDay(Date.now() - LOG_RETENTION_DAYS * 86400000);
  var kept = [], pruned = false;
  var all = [];
  days.forEach(function (day) {
    if (cutoff && day < cutoff) { try{ localStorage.removeItem(LOG_DAY_PREFIX + day); }catch(e){} pruned = true; return; }
    kept.push(day);
    try{
      var rows = JSON.parse(localStorage.getItem(LOG_DAY_PREFIX + day) || '[]');
      if (Array.isArray(rows)) all = all.concat(rows);
    }catch(e){ /* a corrupt day key is skipped, not fatal */ }
  });
  if (pruned) writeLogIndex(kept);
  all.sort(function (a, b) { return new Date(b.time || 0) - new Date(a.time || 0); });
  return all;
}
// Replaces the whole log with the given entries (grouped per day,
// capped at LOG_PER_DAY_CAP per day). saveLog([]) clears everything.
function saveLog(log){
  try{
    var byDay = {};
    (log || []).forEach(function (e) {
      var day = actLogDay(e.time) || actLogDay(Date.now());
      (byDay[day] = byDay[day] || []).push(e);
    });
    var days = Object.keys(byDay);
    days.forEach(function (day) {
      byDay[day].sort(function (a, b) { return new Date(b.time || 0) - new Date(a.time || 0); });
      localStorage.setItem(LOG_DAY_PREFIX + day, JSON.stringify(byDay[day].slice(0, LOG_PER_DAY_CAP)));
    });
    // Drop day keys that are no longer in the log (incl. clear-all).
    readLogIndex().forEach(function (day) {
      if (days.indexOf(day) === -1) { try{ localStorage.removeItem(LOG_DAY_PREFIX + day); }catch(e){} }
    });
    writeLogIndex(days);
    return true;
  }catch(e){ return false; }
}
function storeIdentity(){
  const st=window.StoreFB&&window.StoreFB.state;
  if(!st||!st.connected||!st.user) return null;
  return { user: st.user.email||'', username: st.user.email||'', role: st.role||'', isAdmin: st.role==='admin' };
}
// opts: {category, entityId, fields} — category must be one of
// LOG_CATEGORIES (unknown → 'general'); fields are the key fields
// for the entry (e.g. {from, to} for a change). Returns the entry,
// or null when signed out / the save failed.
function logActivity(action, detail='', opts){
  const idn=storeIdentity();
  if(!idn) return null;
  var o = opts || {};
  var cat = LOG_CATEGORIES.indexOf(o.category) !== -1 ? o.category : 'general';
  var entry = {
    id: uid(), user: idn.user, username: idn.username,
    role: idn.role, isAdmin: idn.isAdmin, action, detail,
    time: new Date().toISOString(),
    category: cat, entityId: (o.entityId != null) ? String(o.entityId) : '',
    fields: (o.fields && typeof o.fields === 'object') ? o.fields : {}
  };
  const log = getLog();
  log.unshift(entry);
  if (!saveLog(log)) return null;
  return entry;
}

// ── Patch save functions to log activity ──
function wrapWithLog(origFn, actionLabel){
  return function(...args){
    const result = origFn.apply(this, args);
    logActivity(actionLabel);
    return result;
  };
}

// ════════════════════════════════════════
// FULL ACTIVITY LOG PAGE
// ════════════════════════════════════════
let actLogPage=0, actLogPageSize=50, actLogFiltered=[];

function rFullActLog(){
  // populate user filter
  const log=getLog();
  const users=[...new Set(log.map(e=>e.username))];
  const uf=$('actUserFilter');
  if(uf){
    const cur=uf.value;
    uf.innerHTML='<option value="">كل المستخدمين</option>'+users.map(u=>`<option value="${u}">@${u}</option>`).join('');
    uf.value=cur;
  }
  filterActLog();
}

function filterActLog(){
  const log=getLog();
  const q=($('actSearch')?.value||'').toLowerCase();
  const u=$('actUserFilter')?.value||'';
  actLogFiltered=log.filter(e=>{
    if(u && e.username!==u) return false;
    if(q && !e.action?.toLowerCase().includes(q) && !e.detail?.toLowerCase().includes(q) && !e.username?.toLowerCase().includes(q)
      && !(e.category||'').toLowerCase().includes(q) && !(e.entityId||'').toLowerCase().includes(q)) return false;
    return true;
  });
  actLogPage=0;
  renderActLogPage();
}

// CSP migration (1.1.9 §7.0): the pager button used to assign
// actLogPage inline — now a named function behind the delegated
// dispatcher (data-eh-click="gotoActLogPage").
function gotoActLogPage(i) { actLogPage = i; renderActLogPage(); }

function renderActLogPage(){  const icons={'تسجيل دخول':'dot-g','تسجيل خروج':'dot-r','حفظ بيع':'cart','حذف بيع':'trash','حفظ شراء':'box','حذف شراء':'trash','حفظ منتج':'tag','حذف منتج':'trash','حفظ عميل':'user','حذف عميل':'trash','حفظ طلب':'truck','حفظ مرتجع':'undo','حفظ مصروف':'wallet','تغيير كلمة مرور':'key','إدارة مستخدمين':'users','تعديل سريع':'edit','إعادة تعيين كلمة مرور':'unlock'};
  const start=actLogPage*actLogPageSize;
  const page=actLogFiltered.slice(start,start+actLogPageSize);
  const tbl=$('actLogTable');
  if(!tbl) return;
  if(!actLogFiltered.length){
    tbl.innerHTML='<tr><td colspan="4">'+es(icOrDot('list'),'لا توجد سجلات')+'</td></tr>';
    $('actLogPager').innerHTML=''; return;
  }
  tbl.innerHTML=page.map(e=>{
    const t=new Date(e.time);
    const dateStr=t.toLocaleDateString('ar-EG',{month:'short',day:'numeric',year:'numeric'});
    const timeStr=t.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    // The taxonomy badge (named categories only — 'general' rows stay plain).
    const cat=(e.category && e.category!=='general') ? '<span class="bx" style="margin-left:6px">'+escHtml(e.category)+'</span>' : '';
    return `<tr>
      <td style="white-space:nowrap;color:var(--t3);font-size:12px">${dateStr}<br><span style="color:var(--t2)">${timeStr}</span></td>
      <td><span style="font-weight:700;color:var(--acctx)">@${e.username||'-'}</span><br><span style="font-size:11px;color:var(--t3)">${e.user||''}</span></td>
      <td>${cat}<span style="margin-left:6px">${icOrDot(icons[e.action]||'file')}</span>${e.action||'-'}</td>
      <td style="color:var(--t2);font-size:12px">${e.detail||'—'}</td>
    </tr>`;
  }).join('');
  // pager
  const totalPages=Math.ceil(actLogFiltered.length/actLogPageSize);
  let pager='';
  if(totalPages>1){
    pager+=`<span style="color:var(--t3);font-size:12px;align-self:center">${actLogFiltered.length} سجل</span>`;
    for(let i=0;i<totalPages;i++){
      pager+=`<button class="btn ${i===actLogPage?'btn-p':'btn-g'} btn-sm" data-eh-click="gotoActLogPage" data-a0="${i}" data-t0="num">${i+1}</button>`;
    }
  }
  $('actLogPager').innerHTML=pager;
}

function exportActLogCSV(){
  const log=actLogFiltered.length?actLogFiltered:getLog();
  const rows=[['التاريخ','الوقت','المستخدم','اسم المستخدم','العملية','التفاصيل','التصنيف','المعرف']];
  log.forEach(function(e){
    var t=new Date(e.time);
    rows.push([
      t.toLocaleDateString('ar-EG'),
      t.toLocaleTimeString('ar-EG'),
      e.user||'',
      e.username||'',
      e.action||'',
      e.detail||'',
      e.category||'general',
      e.entityId||''
    ]);
  });
  var lines=rows.map(function(row){
    return row.map(function(v){var s=String(v);return '"'+s.split('"').join('""')+'"';}).join(',');
  });
  var bom='﻿';
  var blob=new Blob([bom+lines.join('\n')],{type:'text/csv;charset=utf-8'});
  var url=URL.createObjectURL(blob);
  var a=document.createElement('a');a.href=url;a.download='سجل_النشاط_'+td()+'.csv';a.click();URL.revokeObjectURL(url);
  // Export receipt — the clear gate only accepts an export that
  // covers every entry currently in the log (newest id + count).
  if(log.length){
    try{ localStorage.setItem(LOG_EXPORT_KEY, JSON.stringify({ throughId: log[0].id, count: log.length, at: new Date().toISOString() })); }catch(e){}
  }
  toast('تم تصدير السجل');
}

// Clear is refused unless an export covers the current log — a new
// entry after the export re-arms the gate. Returns true when the
// log was actually cleared.
async function clearActivityLog(){
  const log=getLog();
  if(!log.length){ toast('مفيش سجل أصلًا','warn'); return false; }
  let receipt=null;
  try{ receipt=JSON.parse(localStorage.getItem(LOG_EXPORT_KEY)||'null'); }catch(e){ receipt=null; }
  if(!receipt || receipt.throughId!==log[0].id || receipt.count!==log.length){
    toast('صدّر السجل (CSV) الأول قبل المسح — المسح مسموح بس بعد تصدير يغطي كل الإدخالات الحالية','warn');
    return false;
  }
  const ok=await confirmAction('مسح كل سجل النشاط نهائياً؟',{ico:'trash',ok:'مسح',danger:true});if(!ok)return false;
  saveLog([]); try{ localStorage.removeItem(LOG_EXPORT_KEY); }catch(e){}
  rFullActLog(); toast('تم مسح السجل'); return true;
}

// ── Inject log calls into existing save/del functions ──
// We'll wrap after they're defined by monkey-patching in init
function patchLoggers(){
  if(patchLoggers.done) return; patchLoggers.done=true;
  const orig={
    saveSale:window.saveSale, delSale:window.delSale,
    savePurch:window.savePurch, delPurch:window.delPurch,
    saveProd:window.saveProd, delProd:window.delProd,
    saveCust:window.saveCust, delCust:window.delCust,
    saveSup:window.saveSup, saveOrder:window.saveOrder,
    saveRet:window.saveRet, saveExp:window.saveExp
  };
  const map={saveSale:'حفظ بيع',delSale:'حذف بيع',savePurch:'حفظ شراء',delPurch:'حذف شراء',
    saveProd:'حفظ منتج',delProd:'حذف منتج',saveCust:'حفظ عميل',delCust:'حذف عميل',
    saveSup:'حفظ مورد',saveOrder:'حفظ طلب',saveRet:'حفظ مرتجع',saveExp:'حفظ مصروف'};
  Object.keys(map).forEach(fn=>{
    if(orig[fn]) window[fn]=function(...a){logActivity(map[fn],'');return orig[fn].apply(this,a);};
  });
}
// ════════════════════════════════════════
// QUARANTINE — projection-error ledger
// A failed or skipped order is never silent: the ledger holds one row
// per failure (order id, reason code, offending field, timestamp, raw
// values). The dashboard shows a visible error-count badge; this
// page lists the failed orders. The ledger is in-memory and rebuilds
// itself from the live orders on every launch (a re-projection
// re-quarantines the same order), so a restart never hides a failure.
// ════════════════════════════════════════
function quarantineBadgeHtml(){
  var n=(typeof getQuarantine==='function')?getQuarantine().length:0;
  if(!n) return '';
  return '<button id="quarantineBadge" class="btn btn-g btn-sm" data-eh-click="showQuarantine" title="طلبات فاشلة في الإسقاط — اضغط للعرض">أخطاء الإسقاط: '+n+'</button>';
}
function renderQuarantineBadge(){
  var host=document.querySelector('#pg-dashboard .pg-hd');
  if(!host) return;
  var old=document.getElementById('quarantineBadge');
  if(old&&old.remove) old.remove();
  if((typeof getQuarantine!=='function')||!getQuarantine().length) return;
  var btn=document.createElement('button');
  btn.id='quarantineBadge';
  btn.className='btn btn-g btn-sm';
  btn.textContent='أخطاء الإسقاط: '+getQuarantine().length;
  btn.setAttribute('title','طلبات فاشلة في الإسقاط — اضغط للعرض');
  if(btn.addEventListener) btn.addEventListener('click',showQuarantine);
  host.appendChild(btn);
}
function showQuarantine(){
  var rows=(typeof getQuarantine==='function')?getQuarantine():[];
  if(!rows.length){ toast('مفيش طلبات فاشلة في الإسقاط'); return; }
  var body=rows.map(function(q){
    return '<tr><td><span class="ci">'+escHtml(q.orderId||'(بدون رقم)')+'</span></td>'
      +'<td style="font-weight:700">'+escHtml(q.reasonCode||'-')+'</td>'
      +'<td>'+escHtml(q.offendingField||'—')+'</td>'
      +'<td style="font-size:12px;color:var(--t3)">'+escHtml(q.timestamp||'')+'</td>'
      +'<td style="font-size:12px;color:var(--t2)">'+escHtml(JSON.stringify(q.rawValues||{}))+'</td></tr>';
  }).join('');
  showInfoModal('طلبات فاشلة في الإسقاط (حجر صحي)',
    '<div style="font-size:13px;color:var(--t2);margin-bottom:10px">دي الطلبات اللي الإسقاط مقدرش يحوّلها لمبيعات — متسجلة هنا بدل ما تضيع في صمت. صحّح الطلب في المتجر واضغط مزامنة عشان تتحوّل.</div>'
    +'<table><thead><tr><th>الطلب</th><th>سبب الفشل</th><th>الحقل</th><th>الوقت</th><th>القيم</th></tr></thead><tbody>'+body+'</tbody></table>');
}

// ════════════════════════════════════════
// STORE-ACCOUNT BOX GATE
// The unified feed and the 'store account' box (computeStoreProfit)
// must agree on the same data set — tolerance 0 for counts, 0.01 EGP
// for amounts — before the box is demoted to a reconciliation line.
// The box has no order/customer count of its own, so those checks
// compare unified vs console (direct counts over the cached docs);
// the realised checks compare all three. The box's realised rule is
// mirrored here (delivered AND cod_paid on amountDue —
// computeStoreProfit's filter) and the mirror is
// self-checked against the box's own revenue: if
// the box's rule ever changes, mirrorOk goes false and the gate
// reports 'mirror-drift' instead of comparing the wrong thing.
// boxFn defaults to the factory's computeStoreProfit; products is
// passed through to it (COGS is not part of the gate).
function compareStoreGate(boxFn, products){
  var box = boxFn || (window.StoreFBFactory && window.StoreFBFactory.computeStoreProfit);
  if (typeof box !== 'function') return { pass: false, reason: 'box-unavailable', checks: [] };
  if (typeof storeOrders === 'undefined' || !storeOrders) return { pass: false, reason: 'no-orders', checks: [] };
  var feed = (typeof App !== 'undefined' && App.projection) ? App.projection.buildUnifiedFeed() : null;
  if (!feed) return { pass: false, reason: 'projection-unavailable', checks: [] };
  var orders = storeOrders;
  function isExcluded(o){ return o.status === 'cancelled' || o.status === 'expired' || o.status === 'returned'; }
  // The customers check compares the same population deriveCustomers
  // sees: a returned order's customer is still a customer (1.1.8 item
  // 5 — deriveCustomers skips cancelled/expired only), so the console
  // side counts non-cancelled/non-expired orders, not the booked set
  // above. Using `booked` here would undercount the console side by
  // every returned-only customer and turn the gate red.
  function isCustomerOrder(o){ return o.status !== 'cancelled' && o.status !== 'expired'; }
  // Canonical realised: delivered AND cod_paid (a delivered-but-unpaid
  // COD order is a debt, not collected cash).
  function isRealised(o){ return o.status === 'delivered' && o.paymentStatus === 'cod_paid'; }
  // The box's realised rule, mirrored from computeStoreProfit.
  function isBoxRealised(o){ return o.status === 'delivered' && o.paymentStatus === 'cod_paid'; }
  function amt(o){ return (o.amountDue != null) ? o.amountDue : (o.total || 0); }
  var booked = orders.filter(function (o) { return !isExcluded(o); });
  var consoleRealised = orders.filter(isRealised);
  var boxRealised = orders.filter(isBoxRealised);
  var boxRes = box(orders, products || []);
  var mirrorRevenue = boxRealised.reduce(function (a, o) { return a + amt(o); }, 0);
  var mirrorOk = Math.abs(mirrorRevenue - (boxRes.revenue || 0)) <= 0.01;
  var norm = (App.projection && App.projection.normalizePhone) ? App.projection.normalizePhone : function (p) { return String(p || ''); };
  var consolePhones = {};
  orders.filter(isCustomerOrder).forEach(function (o) {
    var c = o.customer || {};
    var k = norm(c.phone || o.phone || '');
    if (k) consolePhones[k] = true;
  });
  var unifiedCustomers = (feed.customers || []).filter(function (c) { return c.source === 'store'; }).length;
  function check(metric, unified, boxV, consoleV, tol){
    var uOk = (boxV == null) ? true : Math.abs(unified - boxV) <= tol;
    var cOk = (consoleV == null) ? true : Math.abs(unified - consoleV) <= tol;
    var bOk = (boxV == null || consoleV == null) ? true : Math.abs(boxV - consoleV) <= tol;
    return { metric: metric, unified: unified, box: boxV, console: consoleV, tol: tol,
      delta: (boxV == null) ? null : +(unified - boxV).toFixed(2), pass: uOk && cOk && bOk };
  }
  var checks = [
    check('realised-count', feed.splits.realised.count, boxRealised.length, consoleRealised.length, 0),
    check('realised-revenue', feed.splits.realised.amount, boxRes.revenue || 0,
      consoleRealised.reduce(function (a, o) { return a + amt(o); }, 0), 0.01),
    check('booked-count', feed.splits.booked.count, null, booked.length, 0),
    check('booked-revenue', feed.splits.booked.amount, null,
      booked.reduce(function (a, o) { return a + amt(o); }, 0), 0.01),
    check('customers', unifiedCustomers, null, Object.keys(consolePhones).length, 0),
  ];
  return {
    pass: mirrorOk && checks.every(function (c) { return c.pass; }),
    mirrorOk: mirrorOk, mirrorRevenue: mirrorRevenue, boxRevenue: boxRes.revenue || 0,
    checks: checks,
  };
}

// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.diagnostics = {
  showInfoModal,
  buildNotifications: buildNotifs,
  renderNotifications: renderNotifs,
  toggleNotification: toggleNotif,
  clearNotifications: clearNotifs,
  toast,
  confirmAction,
  confirmActionReason,
  rejectConfirm,
  isNotifOpen,
  hideNotifPanel,
  getLog,
  saveLog,
  storeIdentity,
  logActivity,
  wrapWithLog,
  renderFullActivityLog: rFullActLog,
  filterActivityLog: filterActLog,
  renderActivityLogPage: renderActLogPage,
  exportActivityLogCsv: exportActLogCSV,
  clearActivityLog,
  patchLoggers,
  quarantineBadgeHtml,
  renderQuarantineBadge,
  showQuarantine,
  compareStoreGate,
};
