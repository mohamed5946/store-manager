// Store Manager 1.1.6 — sync (Step 0 split from index.html; no behavior change).
// Store connection: Firebase listeners, store state, orphan sweep.
globalThis.App = globalThis.App || {};

// ════════════════════════════════════════
// STORE (FIREBASE) — live orders, templates, feedback, updates
// The store sections read Firestore (project store-3384c) and call
// the same Phase 2 Cloud Functions the phone app uses. The ERP data
// stays local; nothing here touches the local accounts or the local
// JSON files. All admin writes go through StoreFB.auditedWrite()
// (the audit entry the rules enforce). The store connection is
// independent of the local sign-in: it needs a Firebase admin/manager
// account, and the session persists (Firebase Auth, localStorage).
// The sign-in itself lives on the startup login screen (B2) — the
// Settings card is gone — and a remembered session restores at boot.
// ════════════════════════════════════════════════════════════════
let storeOrders=[],storeTemplates=[],storeFeedback=[],storeShipping=[],storeInventoryMap={},storeAttempts=[];
let storePointer={}; // storeSettings/activeTemplate — full pointer doc (id + version + hash + history)
let storeDrafts=[],storeGovernorates={},storeDeletion={autoDeleteDays:0},storeQuota={cutoffLevel:'none'},draftMootByPhone={};
let storeProducts=[],storeCategories=[],storeWebsiteSettings={settings:{},homepage:{},design:{}};
let storeSweepTimer=null;
let storeOrdersSource='store';
let storeUnsubs=[];
let storeFbStarted=false;
let storeFbInitPromise=null;

const STORE_STATUS_LABEL={new:'جديد',accepted:'مقبول',preparing:'قيد التحضير',ready:'جاهز',in_transit:'في الطريق',delivered:'تم التوصيل',cancelled:'ملغي',expired:'منتهي'};
const STORE_STATUS_CLASS={new:'ds-pend',accepted:'ds-pend',preparing:'ds-ship',ready:'ds-ship',in_transit:'ds-ship',delivered:'ds-done',cancelled:'ds-delay',expired:'ds-late'};
const STORE_PAY_LABEL={cod_pending:'بانتظار الدفع',cod_paid:'مدفوع',cod_refused:'مرفوض',cod_failed:'فشل'};

// Returns the auth-settle promise (null when the SDK is missing) so
// the boot sequence can await a remembered session before deciding
// whether to show the login screen at all.
function initStoreFirebase(){
  if(!window.StoreFB){ renderStoreConnection(); return null; }
  if(storeFbStarted) return storeFbInitPromise;
  storeFbStarted=true;
  window.StoreFB.onStateChange(onStoreStateChange);
  storeFbInitPromise=window.StoreFB.init().catch(function(e){ console.warn('store init failed', e); });
  return storeFbInitPromise;
}

function onStoreStateChange(snap){
  renderStoreConnection();
  if(snap.connected){
    startStoreListeners();
    runStoreSweep();
    startStoreSweepTimer();
    if(storeOrdersSource==='store') rStoreOrders();
    rStoreTemplates(); rStoreFeedback();
    rIncompleteOrders(); renderDraftFunnel(); runDraftDeletion();
    enterProgram();
  }else{
    stopStoreListeners();
    stopStoreSweepTimer();
    storeOrders=[]; storeTemplates=[]; storeFeedback=[]; storeShipping=[]; storeInventoryMap={}; storeAttempts=[];
    storeDrafts=[]; storeGovernorates={}; storeDeletion={autoDeleteDays:0}; storeQuota={cutoffLevel:'none'}; draftMootByPhone={};
    storeProducts=[]; storeCategories=[]; storeWebsiteSettings={settings:{},homepage:{},design:{}};
    if(storeOrdersSource==='store'){ setOrdersSource('local'); }
    rStoreTemplates(); rStoreFeedback(); rDash(); rRets(); calcPr();
    // Sign-out while inside the program returns to the store login
    // screen. At boot (before entry) the boot sequence decides.
    if(programEntered) showLogin();
  }
  updateFbBadge();
}

function startStoreListeners(){
  if(!window.StoreFB||!window.StoreFB.state.connected) return;
  stopStoreListeners();
  const fb=window.StoreFB;
  storeUnsubs.push(fb.subscribeOrders(function(list,err){
    if(err){ $('storeOrdersStatus').textContent='تعذر تحميل طلبات المتجر:'+(err.message||err); return; }
    storeOrders=list||[];
    $('storeOrdersStatus').textContent='متصل —'+storeOrders.length+'طلب من المتجر';
    if(storeOrdersSource==='store') rStoreOrders();
    rDash(); rRets(); calcPr();
  }));
  storeUnsubs.push(fb.subscribeTemplates(function(list,err){
    if(err) return;
    storeTemplates=list||[];
    rStoreTemplates();
  }));
  storeUnsubs.push(fb.subscribeFeedback(function(list,err){
    if(err) return;
    storeFeedback=list||[];
    rStoreFeedback(); updateFbBadge();
  }));
  // Team (1.1.5): live list of the admins collection. A manager login
  // gets permission-denied on the list (rules: list = isAdmin() only),
  // which the page shows as an admin-only note instead of an error.
  storeUnsubs.push(fb.subscribeTeam(function(list,err){
    if(err){ teamDenied=true; teamMembers=[]; if(!$('pg-team').classList.contains('hidden')) rTeam(); return; }
    teamDenied=false; teamMembers=list||[];
    if(!$('pg-team').classList.contains('hidden')) rTeam();
  }));
  // Checkout drafts (incomplete orders) + their settings. The draft
  // subscription re-renders the list and the nav badge on every change.
  storeUnsubs.push(fb.subscribeDrafts(function(list,err){
    if(err) return;
    storeDrafts=list||[];
    updateDraftBadge();
    if(!$('pg-incomplete').classList.contains('hidden')) rIncompleteOrders();
    renderDraftFunnel();
  }));
  storeUnsubs.push(fb.subscribeGovernorates(function(doc,err){
    if(err||!doc) return;
    storeGovernorates=doc||{};
    renderGovernoratesSettings();
  }));
  storeUnsubs.push(fb.subscribeDeletionConfig(function(doc,err){
    if(err||!doc) return;
    storeDeletion=doc||{autoDeleteDays:0};
    renderDeletionSettings();
  }));
  storeUnsubs.push(fb.subscribeQuota(function(doc,err){
    if(err||!doc) return;
    storeQuota=doc||{cutoffLevel:'none'};
    renderQuotaSettings();
  }));
  // Checkout attempts for the dashboard pricing counters
  // (Technical Plan §11): rejection / failure rates come from
  // attempt docs, not order docs.
  storeUnsubs.push(fb.subscribeAttempts(function(list,err){
    if(err) return;
    storeAttempts=list||[];
    renderStoreDash();
  }));
  storeUnsubs.push(fb.subscribeShippingCompanies(function(list,err){
    if(err) return;
    storeShipping=list||[];
    fillShipCoSelect();
  }));
  storeUnsubs.push(fb.subscribeInventory(function(map,err){
    if(err) return;
    storeInventoryMap=map||{};
    rStoreLowStock();
  }));
  storeUnsubs.push(fb.subscribeProducts(function(list,err){
    if(err) return;
    storeProducts=list||[];
    rWebsiteProducts(); rStoreLowStock(); fillWebProductSelects();
  }));
  storeUnsubs.push(fb.subscribeCategories(function(list,err){
    if(err) return;
    storeCategories=list||[];
    rWebsiteCategories(); fillWebProductSelects();
  }));
  storeUnsubs.push(fb.subscribeWebsiteSettings(function(docs,err){
    if(err||!docs) return;
    storeWebsiteSettings=docs;
    renderWebsiteSettings();
  }));
  storeUnsubs.push(fb.subscribeActiveTemplate(function(templateId,err){
    if(err||!templateId) return;
    window._storeLiveTemplateId=templateId;
    rStoreTemplates();
    renderWebsiteSettings();
  }));
  storeUnsubs.push(fb.subscribeActiveTemplatePointer(function(doc,err){
    if(err||!doc) return;
    storePointer=doc||{};
    renderTplPointerBox();
    rStoreTemplates();
    renderWebsiteSettings();
  }));
}

function stopStoreListeners(){
  storeUnsubs.forEach(function(u){ try{ u(); }catch(e){} });
  storeUnsubs=[];
}

function updateFbBadge(){
  // One-way cards have no status, so there is no "new" count to badge.
  const b=$('fbBadge'); if(!b) return;
  b.style.display='none';
}

// The store connection state lives on the startup login screen —
// now the screen IS the store sign-in (email + password +
// remember-me). This only reports the state there: an error/hint
// message while signed out, cleared once connected.
function renderStoreConnection(){
  const msg=$('loginStoreMsg');
  if(!msg) return;
  const fb=window.StoreFB;
  if(!fb){
    msg.textContent='مكتبة Firebase مش متوفرة في النسخة دي — حدّث البرنامج.';
    return;
  }
  const st=fb.state;
  if(st.connected){
    msg.textContent='';
  }else{
    msg.textContent=st.error||'سجّل دخول بحساب الأدمن بتاع المتجر (نفس حساب تطبيق الموبايل).';
  }
}

// ---- Open the storefront in the browser (B8) ----
const STORE_SITE_URL='https://store-3384c.web.app';
function openStoreSite(){
  if(window.api&&window.api.openExternal) window.api.openExternal(STORE_SITE_URL);
  else window.open(STORE_SITE_URL,'_blank');
}

// ════════════════════════════════════════
// LAZY SWEEP — contract §5 (boot + orders page + every 30 min)
// ════════════════════════════════════════
function runStoreSweep(){
  const fb=window.StoreFB;
  if(!fb||!fb.state.connected||!fb.runLazySweep) return;
  fb.runLazySweep().then(function(res){
    if(res&&res.swept>0){
      toast('انتهت صلاحية '+res.swept+' طلب قديم وتحرر مخزونهم');
      logActivity('lazy-sweep','expired '+res.swept);
    }
  }).catch(function(e){
    console.warn('lazy sweep failed', e);
    logActivity('lazy-sweep-failed', e.message||String(e));
  });
}
function startStoreSweepTimer(){
  stopStoreSweepTimer();
  storeSweepTimer=setInterval(function(){ runStoreSweep(); }, 30*60*1000);
}
function stopStoreSweepTimer(){
  if(storeSweepTimer){ clearInterval(storeSweepTimer); storeSweepTimer=null; }
}

// ════════════════════════════════════════
// ORPHAN ORDERS — M1 audit-split recovery (orders page, store orders)
// A crash between the order commit and the post-commit audit write
// leaves an order with no matching audit entry. The check below
// scans the 100 most recent orders; repair writes the missing entry
// as the REPAIRING admin with a fresh timestamp (the audit-create
// rule requires actor == request.auth.uid and timestamp ==
// request.time — the order's creator / createdAt cannot be reused).
// ════════════════════════════════════════
let orphanOrdersCache=[];
async function checkOrphanOrders(){
  const fb=window.StoreFB; if(!fb) return;
  const st=$('orphanStatus'), list=$('orphanList');
  if(st) st.textContent='جارٍ الفحص…';
  if(list) list.innerHTML='';
  try{
    const orphans=await fb.findOrphanOrders();
    orphanOrdersCache=orphans||[];
    if(st) st.textContent=orphans.length?('لقينا '+orphans.length+' طلب من غير قيد تدقيق'):'مفيش طلبات يتيمة في آخر 100 طلب — كله تمام';
    if(list) list.innerHTML=orphans.length?orphans.map(function(o){
      const c=storeCust(o);
      return `<div style="display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--bd)">
        <div style="flex:1;min-width:0">
          <div style="font-weight:700">#${escHtml(String(o.id||'').slice(-6))} — ${escHtml(c.name||'-')}</div>
          <div style="font-size:12px;color:var(--t3)">${curr(o.amountDue!=null?o.amountDue:(o.total||0))} · ${fbDateStr(o.createdAt)}</div>
        </div>
        <button class="btn btn-p btn-sm" onclick="repairOrphanOrderRow('${escHtml(o.id)}',this)">إصلاح القيد</button>
      </div>`;
    }).join(''):'';
  }catch(e){
    if(st) st.textContent='تعذر الفحص: '+(e.message||e);
  }
}
async function repairOrphanOrderRow(orderId,btn){
  const fb=window.StoreFB; if(!fb) return;
  const o=orphanOrdersCache.find(function(x){return x.id===orderId;});
  if(!o) return;
  if(btn) btn.disabled=true;
  try{
    await fb.repairOrphanOrder(o);
    orphanOrdersCache=orphanOrdersCache.filter(function(x){return x.id!==orderId;});
    toast('تم إصلاح قيد الطلب');
    checkOrphanOrders(); // re-run: the repaired order must disappear
  }catch(e){
    toast(e.message||'تعذر إصلاح القيد','err');
    if(btn) btn.disabled=false;
  }
}
// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.sync = {
  initStoreFirebase,
  onStoreStateChange,
  startStoreListeners,
  stopStoreListeners,
  updateFbBadge,
  renderStoreConnection,
  openStoreSite,
  runStoreSweep,
  startStoreSweepTimer,
  stopStoreSweepTimer,
  checkOrphanOrders,
  repairOrphanOrderRow,
};
