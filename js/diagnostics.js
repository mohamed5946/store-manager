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
  } else {
    p.classList.add('hidden');
  }
}

function clearNotifs(){
  notifList=[];
  $('notifDot').style.display='none';
  renderNotifs();
}

document.addEventListener('click',e=>{
  if(!e.target.closest('#notifPanel')&&!e.target.closest('#notifBtn'))
    $('notifPanel').classList.add('hidden');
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
function confirmAction(msg, opts={}){
  return new Promise(res=>{
    $('confirmMsg').textContent = msg;
    $('confirmTitle').textContent = opts.title||'تأكيد';
    $('confirmIco').innerHTML = ic(opts.ico||'alert');
    const btn=$('confirmOkBtn');
    btn.textContent = opts.ok||'تأكيد';
    btn.style.background = opts.danger ? 'var(--redbtn)' : 'var(--acc)';
    btn.style.color = opts.danger ? '#fff' : 'var(--onacc)';
    _confirmResolve = ()=>res(true);
    _confirmReject  = ()=>res(false);
    $('mConfirm').classList.remove('hidden');
  });
}

// ════════════════════════════════════════
// AUTH SYSTEM
// ════════════════════════════════════════
const LOG_KEY  = 'sb_actlog_v1';

// ── Activity log ──
// The log records the STORE identity (the only sign-in now): the
// admin/manager email + role from Firebase. The local user records
// in storage are never read — they stay in storage,
// untouched, as dead data. Old log rows (local names) still render.
function getLog(){ try{ return JSON.parse(localStorage.getItem(LOG_KEY)||'[]'); }catch(e){return[];} }
function saveLog(log){ localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(-200))); }
function storeIdentity(){
  const st=window.StoreFB&&window.StoreFB.state;
  if(!st||!st.connected||!st.user) return null;
  return { user: st.user.email||'', username: st.user.email||'', role: st.role||'', isAdmin: st.role==='admin' };
}
function logActivity(action, detail=''){
  const idn=storeIdentity();
  if(!idn) return;
  const log = getLog();
  log.unshift({
    id: uid(), user: idn.user, username: idn.username,
    role: idn.role, isAdmin: idn.isAdmin, action, detail,
    time: new Date().toISOString()
  });
  saveLog(log);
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
    if(q && !e.action?.toLowerCase().includes(q) && !e.detail?.toLowerCase().includes(q) && !e.username?.toLowerCase().includes(q)) return false;
    return true;
  });
  actLogPage=0;
  renderActLogPage();
}

function renderActLogPage(){
  const icons={'تسجيل دخول':'dot-g','تسجيل خروج':'dot-r','حفظ بيع':'cart','حذف بيع':'trash','حفظ شراء':'box','حذف شراء':'trash','حفظ منتج':'tag','حذف منتج':'trash','حفظ عميل':'user','حذف عميل':'trash','حفظ طلب':'truck','حفظ مرتجع':'undo','حفظ مصروف':'wallet','تغيير كلمة مرور':'key','إدارة مستخدمين':'users','تعديل سريع':'edit','إعادة تعيين كلمة مرور':'unlock'};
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
    return `<tr>
      <td style="white-space:nowrap;color:var(--t3);font-size:12px">${dateStr}<br><span style="color:var(--t2)">${timeStr}</span></td>
      <td><span style="font-weight:700;color:var(--acctx)">@${e.username||'-'}</span><br><span style="font-size:11px;color:var(--t3)">${e.user||''}</span></td>
      <td><span style="margin-left:6px">${icOrDot(icons[e.action]||'file')}</span>${e.action||'-'}</td>
      <td style="color:var(--t2);font-size:12px">${e.detail||'—'}</td>
    </tr>`;
  }).join('');
  // pager
  const totalPages=Math.ceil(actLogFiltered.length/actLogPageSize);
  let pager='';
  if(totalPages>1){
    pager+=`<span style="color:var(--t3);font-size:12px;align-self:center">${actLogFiltered.length} سجل</span>`;
    for(let i=0;i<totalPages;i++){
      pager+=`<button class="btn ${i===actLogPage?'btn-p':'btn-g'} btn-sm" onclick="actLogPage=${i};renderActLogPage()">${i+1}</button>`;
    }
  }
  $('actLogPager').innerHTML=pager;
}

function exportActLogCSV(){
  const log=actLogFiltered.length?actLogFiltered:getLog();
  const rows=[['التاريخ','الوقت','المستخدم','اسم المستخدم','العملية','التفاصيل']];
  log.forEach(function(e){
    var t=new Date(e.time);
    rows.push([
      t.toLocaleDateString('ar-EG'),
      t.toLocaleTimeString('ar-EG'),
      e.user||'',
      e.username||'',
      e.action||'',
      e.detail||''
    ]);
  });
  var lines=rows.map(function(row){
    return row.map(function(v){var s=String(v);return '"'+s.split('"').join('""')+'"';}).join(',');
  });
  var bom='﻿';
  var blob=new Blob([bom+lines.join('\n')],{type:'text/csv;charset=utf-8'});
  var url=URL.createObjectURL(blob);
  var a=document.createElement('a');a.href=url;a.download='سجل_النشاط_'+td()+'.csv';a.click();URL.revokeObjectURL(url);
  toast('تم تصدير السجل');
}

async function clearActivityLog(){
  const ok=await confirmAction('مسح كل سجل النشاط نهائياً؟',{ico:'trash',ok:'مسح',danger:true});if(!ok)return;
  saveLog([]); rFullActLog();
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
// QUARANTINE (1.1.6 Task 2) — projection-error ledger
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
  return '<button id="quarantineBadge" class="btn btn-g btn-sm" onclick="showQuarantine()" title="طلبات فاشلة في الإسقاط — اضغط للعرض">أخطاء الإسقاط: '+n+'</button>';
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
  btn.setAttribute('onclick','showQuarantine()');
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

// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.diagnostics = {
  showInfoModal,
  buildNotifications: buildNotifs,
  renderNotifications: renderNotifs,
  toggleNotification: toggleNotif,
  clearNotifications: clearNotifs,
  toast,
  confirmAction,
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
};
