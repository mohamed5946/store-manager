// Store Manager 1.1.6 — auth (Step 0 split from index.html; no behavior change).
// Auth: splash/boot/login/logout, account panel, store sign-in, onboarding tour.
globalThis.App = globalThis.App || {};

// ════════════════════════════════════════
// INIT
// ════════════════════════════════════════
async function init(){
  loadLocal();
  if(window.api){
    cfg=await window.api.getConfig();
    [products,sales,purchases,customers,suppliers,returns,expenses,orders]=await Promise.all([
      window.api.getProducts(),window.api.getSales(),window.api.getPurchases(),
      window.api.getCustomers(),window.api.getSuppliers(),window.api.getReturns(),window.api.getExpenses(),
      window.api.getOrders()
    ]);
  }
  applyCfg();nav('dashboard');updatePendBadge();patchLoggers();
  setTimeout(maybeShowTour,1500); // first-run onboarding tour (once only)
}

function applyCfg(){
  $('cfgCo').value=cfg.companyName||'Store Manager';
  $('cfgCur').value=cfg.currency||'ج.م';
  $('cfgLs').value=cfg.lowStockLimit||5;
  if($('cfgDebtGrace')) $('cfgDebtGrace').value=(cfg.debtGraceDays??0);
  $('cfgAd').value=cfg.address||'';
  $('cfgPh').value=cfg.phone||'';
  $('cfgEm').value=cfg.email||'';
  if($('cfgAutoSync')) $('cfgAutoSync').checked=cfg.autoSync!==false;
  if($('cfgPayTerms')) $('cfgPayTerms').value=cfg.payTerms||'';
  if($('cfgInvNote')) $('cfgInvNote').value=cfg.invNote||'';
  applyBrand();
  try { if (typeof renderBackupSettings === 'function') renderBackupSettings(); } catch (e) {}
  try { if (typeof renderBackfillCard === 'function') renderBackfillCard(); } catch (e) {}
  try { if (typeof renderAiSettings === 'function') renderAiSettings(); } catch (e) {}
  try { if (typeof renderStoreTexts === 'function') renderStoreTexts(); } catch (e) {}
  if($('logoPreview')){
    const logo=localStorage.getItem('sb_logo');
    if(logo){$('logoPreview').innerHTML=`<img src="${logo}" style="width:100%;height:100%;object-fit:contain;border-radius:12px">`;}
    else{$('logoPreview').innerHTML=ic('building');}
  }
}

// ════════════════════════════════════════
// ONBOARDING TOUR — first-run overlay guide (steps + storage in
// tour.js / window.Tour). Shows automatically on first run only
// (localStorage sb_tour_done), Skip on every step, "don't show
// again" checkbox, restartable from Settings via startTour(true).
// Overlay only — no existing feature behaviour is changed.
// ════════════════════════════════════════
let tourIdx=-1, tourActive=false, tourNavTimer=null, tourAutoTries=0, tourRepositionTries=0;
function tourStoreConnected(){ return !!(window.StoreFB&&window.StoreFB.state&&window.StoreFB.state.connected); }
function startTour(manual){
  if(!window.Tour||tourActive) return;
  tourActive=true; tourIdx=0; tourRepositionTries=0;
  if($('tourNever')) $('tourNever').checked=false;
  showTourStep();
}
function tourStepTarget(st){
  // Gated pages refuse nav() while logged out: highlight the
  // sidebar item instead so the step still lands somewhere real.
  if(st.gated && !tourStoreConnected()){
    const ni=document.querySelector('.ni[data-p="'+st.page+'"]');
    if(ni) return {el:ni, gated:true};
  }
  return {el:document.querySelector(st.sel), gated:false};
}
function showTourStep(){
  if(!window.Tour) return;
  const steps=window.Tour.TOUR_STEPS;
  if(tourIdx<0||tourIdx>=steps.length){ endTour(true); return; }
  const st=steps[tourIdx];
  tourRepositionTries=0;
  const gatedBlocked=st.gated && !tourStoreConnected();
  const pg=$('pg-'+st.page);
  const alreadyThere=pg && !pg.classList.contains('hidden');
  const delay=(gatedBlocked||alreadyThere)?60:260; // nav() animates out over ~160ms
  if(st.page && !gatedBlocked && !alreadyThere){ try{ nav(st.page); }catch(e){} }
  clearTimeout(tourNavTimer);
  tourNavTimer=setTimeout(function(){ positionTourStep(st); }, delay);
}
function positionTourStep(st){
  if(!tourActive||!window.Tour) return;
  const t=tourStepTarget(st);
  const ov=$('tourOverlay'), ring=$('tourRing'), card=$('tourCard');
  if(!ov||!ring||!card) return;
  ov.classList.remove('hidden');
  const steps=window.Tour.TOUR_STEPS;
  $('tourStepNo').textContent='خطوة '+(tourIdx+1)+' من '+steps.length;
  $('tourTitle').textContent=st.title;
  $('tourText').textContent=st.text+((st.gated&&t.gated)?window.Tour.TOUR_GATED_NOTE:'');
  $('tourPrevBtn').style.visibility=tourIdx===0?'hidden':'visible';
  $('tourNextBtn').textContent=tourIdx===steps.length-1?'إنهاء':'التالي';
  $('tourDots').innerHTML=steps.map(function(_,i){
    return '<span class="dt'+(i===tourIdx?' on':'')+'" data-eh-click="tourGoTo" data-a0="' + i + '" data-t0="num"></span>';
  }).join('');
  let el=t.el;
  if(!el||!el.getBoundingClientRect||el.getBoundingClientRect().width===0){
    el=document.querySelector('#pg-'+st.page+' .pg-hd')||document.querySelector('#pg-'+st.page)||document.body;
  }
  const r=el.getBoundingClientRect();
  const pad=8;
  ring.style.top=Math.max(4,r.top-pad)+'px';
  ring.style.left=Math.max(4,r.left-pad)+'px';
  ring.style.width=Math.min(window.innerWidth-8,r.width+pad*2)+'px';
  ring.style.height=Math.min(window.innerHeight-8,r.height+pad*2)+'px';
  const cw=Math.min(360,window.innerWidth-32);
  const ch=card.offsetHeight||220;
  let top=r.bottom+16, left=Math.min(Math.max(16,r.left),window.innerWidth-cw-16);
  if(top+ch>window.innerHeight-12){ top=r.top-ch-16; }
  if(top<12){ top=Math.max(12,window.innerHeight-ch-12); }
  card.style.top=Math.max(12,top)+'px';
  card.style.left=Math.max(16,left)+'px';
  // A target that is already fully visible (within a 1px tolerance
  // for sub-pixel / zoom / DPR rounding) or at least as tall as the
  // viewport cannot be moved by scrollIntoView — scrolling it is a
  // no-op, so re-positioning on it would loop forever every 200ms.
  // Skip the scroll + the reschedule and place the ring/card with the
  // clipped values above. The 3-attempt cap is a second belt: after
  // it, the step is placed once with no further reschedule, so no
  // other path (e.g. the resize listener) can loop forever either.
  var fullyVisible=r.top>=0&&r.bottom<=window.innerHeight+1;
  var fullHeight=r.height>=window.innerHeight;
  if(el.scrollIntoView&&!fullyVisible&&!fullHeight&&tourRepositionTries<3){
    tourRepositionTries++;
    el.scrollIntoView({block:'nearest'});
    setTimeout(function(){ if(tourActive) positionTourStep(st); },200);
  }
}
function tourGoTo(i){ tourIdx=i; showTourStep(); }
function tourNext(){
  if($('tourNever')&&$('tourNever').checked){ endTour(true); return; }
  if(tourIdx>=window.Tour.TOUR_STEPS.length-1){ endTour(true); return; }
  tourIdx++; showTourStep();
}
function tourPrev(){ if(tourIdx>0){ tourIdx--; showTourStep(); } }
function tourSkip(){ endTour(true); }
function endTour(markDone){
  tourActive=false; tourIdx=-1; tourRepositionTries=0;
  clearTimeout(tourNavTimer);
  const ov=$('tourOverlay'); if(ov) ov.classList.add('hidden');
  if(markDone&&window.Tour){ try{ Tour.markTourDone(localStorage); }catch(e){} }
  try{ nav('dashboard'); }catch(e){}
}
// First-run auto-show: waits for the daily-summary modal to close
// first (it pops 800ms after login), then starts — once only.
function maybeShowTour(){
  if(!window.Tour) return;
  // Existing install (local state from past use) — never auto-show
  // the tour on the user's real install; fresh installs still get
  // it. Manual restart from Settings bypasses this entirely.
  try{ if(Tour.seedTourDoneForExistingInstall) Tour.seedTourDoneForExistingInstall(localStorage); }catch(e){}
  try{ if(!Tour.shouldShowTour(localStorage)) return; }catch(e){ return; }
  if(tourActive) return;
  const sum=$('mDailySummary');
  if(sum&&!sum.classList.contains('hidden')){
    if(tourAutoTries++<90){ setTimeout(maybeShowTour,1000); }
    return;
  }
  startTour(false);
}
window.addEventListener('resize',function(){
  if(tourActive&&window.Tour){
    const st=window.Tour.TOUR_STEPS[tourIdx]; if(st) positionTourStep(st);
  }
});
// 1.1.8 item 14: Esc is unified in closeTopLayer() (js/core.js),
// where ending the tour is one step in the same top-layer order, so
// one press never closes a layer AND ends the tour together. This
// listener stays only as the fallback for the engine running without
// core.js (the standalone extraction tour-engine.test.js runs): when
// closeTopLayer exists it does nothing.
document.addEventListener('keydown',function(e){
  if(e.key!=='Escape') return;
  if(typeof closeTopLayer==='function') return;
  if(tourActive) endTour(true);
});
function isTourActive(){ return tourActive; }

// Core store sign-in: persistence first (remember-me), then the
// Firebase sign-in. Returns true on success. A failure never throws
// out of here — the caller decides what to show.
async function doStoreSignIn(email, pass, remember){
  const fb=window.StoreFB;
  if(!fb) throw new Error('مكتبة Firebase مش متوفرة');
  email=(email||'').trim();
  if(!email||!pass) throw new Error('اكتب الإيميل وكلمة السر');
  try{ localStorage.setItem('sb_store_email',email); }catch(e){}
  try{ localStorage.setItem('sb_store_remember',remember?'1':'0'); }catch(e){}
  await fb.init();
  if(fb.setPersistenceMode) await fb.setPersistenceMode(!!remember);
  await fb.signIn(email,pass);
  return true;
}

// The login screen's sign-in button: the store sign-in IS the program
// sign-in. On success the auth state change enters the program; on
// failure the message stays on the screen.
async function storeSignInFromLogin(){
  const email=($('loginStoreEmail').value||'').trim();
  const pass=$('loginStorePass').value||'';
  const remember=$('loginStoreRemember')?$('loginStoreRemember').checked:true;
  const btn=$('loginStoreBtn'); if(btn) btn.disabled=true;
  try{
    await doStoreSignIn(email,pass,remember);
    if($('loginStorePass')) $('loginStorePass').value='';
    toast('تم تسجيل الدخول');
  }catch(e){
    const msg=$('loginStoreMsg'); if(msg) msg.textContent=e.message||'تعذر تسجيل الدخول';
    toast(e.message||'تعذر تسجيل الدخول','err');
  }finally{
    if(btn) btn.disabled=false;
  }
}

// ── Entry gates ──
// The minimum app version the store accepts. No owner bypass: an
// old build updates before it may enter. The build's own version is
// NEVER hardcoded here — it comes from package.json through the
// main process (electron app.getVersion() over the preload bridge),
// so the gate can never drift from the shipped build. Until the
// bridge answers, APP_VERSION is null; the gate treats an
// unreadable version like unreadable settings (allow with a stale
// warning, never a block).
let APP_VERSION = null;
let appVersionPromise = null;
function resolveAppVersion() {
  if (APP_VERSION) return Promise.resolve(APP_VERSION);
  if (appVersionPromise) return appVersionPromise;
  appVersionPromise = (async function () {
    try {
      if (typeof window !== 'undefined' && window.api && typeof window.api.getAppVersion === 'function') {
        var v = await window.api.getAppVersion();
        if (typeof v === 'string' && v.trim()) { APP_VERSION = v.trim(); return APP_VERSION; }
      }
    } catch (e) { /* no bridge (tests, old shell): the gate goes stale */ }
    return null;
  })();
  return appVersionPromise;
}
const MIN_VERSION_BLOCK_MSG = 'يوجد إصدار جديد من البرنامج — حدّث للمتابعة';

// Semver compare, mirroring main.js compareVersions: dotted
// numerics, missing parts count as 0.
function compareVersions(a, b) {
  var pa = String(a || '0').split('.'), pb = String(b || '0').split('.');
  var n = Math.max(pa.length, pb.length);
  for (var i = 0; i < n; i++) {
    var x = parseInt(pa[i], 10) || 0, y = parseInt(pb[i], 10) || 0;
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
}

// The minimum version, from the cached storeSettings/settings doc
// first (zero reads), else the snapshot's settings collection.
function cachedMinAppVersion() {
  try {
    if (typeof storeWebsiteSettings !== 'undefined' && storeWebsiteSettings && storeWebsiteSettings.settings) {
      var v = storeWebsiteSettings.settings.minAdminAppVersion;
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    if (typeof storeCache !== 'undefined' && storeCache && storeCache.collections && storeCache.collections.settings) {
      var d = storeCache.collections.settings.settings;
      if (d && typeof d.minAdminAppVersion === 'string' && d.minAdminAppVersion.trim()) return d.minAdminAppVersion.trim();
    }
  } catch (e) { /* no cache in this world */ }
  return null;
}

// Minimum-version gate. Offline/unreadable storeSettings: allow
// sign-in from cache with a stale warning; block ONLY when the
// minimum is readable and this build is below it.
async function checkMinAppVersion(current) {
  var cur = current || (await resolveAppVersion());
  if (!cur) return { ok: true, stale: true };
  var min = cachedMinAppVersion();
  var readable = !!min;
  if (!min) {
    var fb = window.StoreFB;
    if (fb && typeof fb.fetchSettingsDoc === 'function') {
      try {
        var doc = await fb.fetchSettingsDoc('settings');
        if (doc && typeof doc.minAdminAppVersion === 'string' && doc.minAdminAppVersion.trim()) {
          min = doc.minAdminAppVersion.trim();
          readable = true;
        }
      } catch (e) { /* offline: unreadable */ }
    }
  }
  if (!readable) return { ok: true, stale: true };
  if (compareVersions(cur, min) < 0) return { ok: false, min: min, message: MIN_VERSION_BLOCK_MSG };
  return { ok: true, min: min };
}

// The signed-in member's admins/{uid} doc. Null = an Auth account
// with no role attached yet (show the account, offer to attach the
// role — the Team page does the attaching). A failed read (offline)
// allows entry from cache with a stale warning.
async function checkMyAdminDoc() {
  var fb = window.StoreFB;
  if (!fb || typeof fb.getAdminDoc !== 'function') return { ok: true, stale: true };
  var uid = fb.state && fb.state.user && fb.state.user.uid;
  if (!uid) return { ok: true, stale: true };
  try {
    var doc = await fb.getAdminDoc(uid);
    if (!doc) return { ok: false, reason: 'no-role', message: 'هذا الحساب موجود لكن لم تُرفق به صلاحية بعد — اطلب من مالك البرنامج إرفاق دور لحسابك' };
    return { ok: true, doc: doc };
  } catch (e) {
    return { ok: true, stale: true };
  }
}

function setLoginMsg(text) {
  try { var el = $('loginStoreMsg'); if (el) el.textContent = text || ''; } catch (e) {}
}

// Both gates, in order. A blocked entry signs out (the next boot
// must not slip in on the remembered session).
async function runEntryGates() {
  var fb = window.StoreFB;
  var admin = await checkMyAdminDoc();
  if (!admin.ok) {
    try { if (fb && typeof fb.signOut === 'function') await fb.signOut(); } catch (e) {}
    return { ok: false, message: admin.message };
  }
  if (admin.stale) { try { toast('تعذر قراءة صلاحيات الحساب — الدخول من النسخة المحفوظة', 'warn'); } catch (e) {} }
  var ver = await checkMinAppVersion();
  if (!ver.ok) {
    try { if (fb && typeof fb.signOut === 'function') await fb.signOut(); } catch (e) {}
    return { ok: false, message: ver.message };
  }
  if (ver.stale) { try { toast('تعذر قراءة إعدادات الإصدار — الدخول من النسخة المحفوظة', 'warn'); } catch (e) {} }
  return { ok: true, doc: admin.doc || null };
}

// Restore yesterday's usage counters from the snapshot file into the
// factory, so the quota view keeps counting across restarts.
function restoreUsageCounters() {
  try {
    var fb = window.StoreFB;
    if (!fb || typeof fb.setUsageCounters !== 'function') return;
    if (typeof storeCache !== 'undefined' && storeCache && storeCache.counters && storeCache.counters.day) {
      fb.setUsageCounters(storeCache.counters);
    }
  } catch (e) { /* no snapshot in this world */ }
}

// ── Splash → boot ──
// ONE SIGN-IN: the store (Firebase admin/manager) account is the only
// gate. After the splash, the remembered session (Firebase persistence
// LOCAL) is awaited: if it restores, the program opens straight away
// with no login screen at all; otherwise the store login screen shows.
// A fresh sign-in with no network cannot enter — there is no local
// fallback anymore.
let programEntered=false;
function startSplash(){
  setTimeout(()=>{
    $('splash').classList.add('hide');
    setTimeout(()=>{ $('splash').style.display='none'; bootAfterSplash(); }, 500);
  }, 2000);
}

async function bootAfterSplash(){
  try{
    const p=initStoreFirebase();
    if(p) await p;
  }catch(e){ /* the login screen reports the failure */ }
  restoreUsageCounters();
  if(window.StoreFB&&window.StoreFB.state.connected) enterProgram();
  else showLogin();
}

// ── Store login screen ──
function showLogin(){
  programEntered=false;
  // 1.1.8 item 10: a sign-out ends the entry, so the next sign-in in
  // the same boot is a fresh entry and gets its own auto-sync.
  if(typeof resetAutoSyncFlag==='function'){ try{ resetAutoSyncFlag(); }catch(e){} }
  // N4: the drafts knowledge ends with the session too — the next
  // sign-in must wait for its own first drafts delivery instead of
  // trusting the previous account's list.
  if(typeof App!=='undefined'&&App.sync&&typeof App.sync.resetDraftsKnown==='function'){ try{ App.sync.resetDraftsKnown(); }catch(e){} }
  $('loginScreen').classList.remove('hidden');
  try{
    const em=$('loginStoreEmail');
    if(em&&!em.value) em.value=localStorage.getItem('sb_store_email')||'';
    const rm=$('loginStoreRemember');
    if(rm) rm.checked=localStorage.getItem('sb_store_remember')!=='0';
    const pw=$('loginStorePass'); if(pw) pw.value='';
  }catch(e){}
  initStoreFirebase();
  renderStoreConnection();
}

// ── Enter the program (idempotent) ──
// The entry gates run first: a member with no admins doc, or a build
// below minAdminAppVersion, stays on the login screen with the reason.
let entryGatePromise=null;
async function enterProgram(){
  if(programEntered) return;
  if(entryGatePromise) return entryGatePromise;
  entryGatePromise=(async function(){
    var gate=await runEntryGates();
    if(!gate.ok){
      showLogin();
      setLoginMsg(gate.message);
      return;
    }
    programEntered=true;
    if(gate.doc && App.team && typeof App.team.setMyPermissions==='function') App.team.setMyPermissions(gate.doc);
    if(App.team && typeof App.team.installPermissionRefresh==='function') App.team.installPermissionRefresh();
    if(App.team && typeof App.team.refreshMyPermissions==='function') App.team.refreshMyPermissions();
    $('loginScreen').classList.add('hidden');
    renderStoreUserCard();
    // 1.1.8 item 10: init() is awaited so the arrays are loaded
    // before the auto-sync reads them; the auto-sync itself is
    // fire-and-forget and never blocks the dashboard.
    await init();
    if(typeof autoSyncOnce==='function'){ try{ autoSyncOnce(); }catch(e){} }
    logActivity('تسجيل دخول','');
    SFX.login();
    // ملخص اليوم بعد ثانية من تسجيل الدخول
    setTimeout(showDailySummary, 800);
  })();
  try{ await entryGatePromise; }finally{ entryGatePromise=null; }
}

function renderStoreUserCard(){
  const st=window.StoreFB&&window.StoreFB.state;
  const email=st&&st.user?st.user.email:'';
  const prof=getAccProfile(email);
  const name=getDisplayName(email);
  $('sbUserAv').textContent=(name||'S').charAt(0).toUpperCase();
  $('sbUserName').textContent=name;
  $('sbUserPhone').textContent=prof.phone||'أضف رقم الموبايل';
}

// ── Account profile: display name + mobile, per signed-in account ──
// localStorage is the chip's source of truth (keyed by email, so each
// account keeps its own name/phone); the Firestore admins/{uid} doc is
// synced best-effort so the Team page and the mobile app show the same
// name/phone. Default display name is "محمد" until he types his own.
function accProfileKey(email){ return 'sb_profile_' + String(email || '').toLowerCase(); }
function getAccProfile(email){
  try{
    var d=JSON.parse(localStorage.getItem(accProfileKey(email)) || 'null');
    if(d && typeof d === 'object') return { name: (d.name || 'محمد'), phone: (d.phone || '') };
  }catch(e){}
  return { name: 'محمد', phone: '' };
}
// Single source of truth for the name shown in the UI (sidebar chip,
// account modal, daily-summary greeting). getAccProfile() always
// returns the 'محمد' default, so this never returns '' or an email.
function getDisplayName(email){
  return getAccProfile(email).name;
}
function saveAccProfile(email, prof){
  try{ localStorage.setItem(accProfileKey(email), JSON.stringify({ name: prof.name || 'محمد', phone: prof.phone || '' })); }catch(e){}
}
function openAccountM(){
  const st=window.StoreFB&&window.StoreFB.state;
  const email=st&&st.user?st.user.email:'';
  const role=st?st.role:'';
  const prof=getAccProfile(email);
  $('accName').value=getDisplayName(email);
  $('accPhone').value=prof.phone||'';
  $('accEmail').value=email;
  $('accRole').value=(App.team&&App.team.roleLabel)?App.team.roleLabel(role):(role==='admin'?'أدمن':(role==='manager'?'مدير':''));
  $('mAccount').classList.remove('hidden');
}
async function saveAccount(){
  const st=window.StoreFB&&window.StoreFB.state;
  const email=st&&st.user?st.user.email:'';
  const prev=getAccProfile(email);
  const name=($('accName').value||'').trim()||'محمد';
  const phone=($('accPhone').value||'').trim();
  saveAccProfile(email, { name: name, phone: phone });
  renderStoreUserCard();
  closeM('mAccount');
  toast('تم حفظ بيانات حسابك');
  // Sync to the admins/{uid} doc (best-effort, never blocks the chip).
  try{
    if(window.StoreFB && window.StoreFB.saveAccountProfile){
      await window.StoreFB.saveAccountProfile({ name: name, phone: phone, prevPhone: prev.phone || '' });
    }
  }catch(e){}
}

// ── Sign out of the store ──
// The store account is the only session: signing out returns to the
// store login screen. The local data stays on disk untouched.
async function doLogout(){
  logActivity('تسجيل خروج','');
  const fb=window.StoreFB;
  if(fb){
    try{ await fb.signOut(); }catch(e){ toast(e.message||'تعذر تسجيل الخروج','err'); }
  }
  showLogin();
}

// ── Today tasks (1.1.8 items 8/15) ──
// The three task rows share one computation (js/today-tasks.js).
// Debts use the same function the dashboard card and the debts page
// share (buildDebtGroups, js/money.js) over a read-only COD ledger
// (loadCodDebts) — never syncCodDebts(), which writes. When
// buildDebtGroups is not loaded, getTodayTasks falls back to the
// plain uSales filter inside js/today-tasks.js.
function computeTodayTasks(){
  if(typeof getTodayTasks!=='function') throw new Error('getTodayTasks is not loaded');
  var feed=null;
  try{ feed=(typeof buildUnifiedFeed==='function')?buildUnifiedFeed():null; }catch(e){ feed=null; }
  if(!feed||!Array.isArray(feed.products)||!Array.isArray(feed.sales)) feed={products:products,sales:sales};
  var lateCount=orders.filter(function(o){ return getOrderStatus(o)==='late'; }).length;
  var debtCalc=null;
  // N8: debtCalc reads the STORED COD ledger (loadCodDebts) — the
  // ledger is rebuilt from the feed by rDash (syncCodDebts) before
  // the summary is shown, so the stored rows are fresh here; this
  // function never rebuilds (and never writes) the ledger itself.
  if(typeof buildDebtGroups==='function'&&typeof loadCodDebts==='function'){
    debtCalc=function(feedSales){
      try{
        var g=buildDebtGroups(feedSales,loadCodDebts(),{today:td(),graceDays:(typeof debtGraceDaysOf==='function')?debtGraceDaysOf(cfg):0,customerFor:(typeof localCustomerFor==='function')?localCustomerFor:null});
        return {count:g.count,amount:g.total};
      }catch(e){
        if(typeof plainDebtTotals==='function') return plainDebtTotals(feedSales);
        return {count:0,amount:0};
      }
    };
  }
  var draftsKnown=false;
  try{ draftsKnown=(typeof App!=='undefined'&&App.sync&&typeof App.sync.isDraftsKnown==='function')?App.sync.isDraftsKnown():false; }catch(e){ draftsKnown=false; }
  var drafts=(typeof storeDrafts!=='undefined')?storeDrafts:[];
  var tasks=getTodayTasks(feed,drafts,{lowStockLimit:cfg.lowStockLimit||5,draftsKnown:draftsKnown,isCallable:(typeof draftIsCallable==='function')?draftIsCallable:undefined,debtCalc:debtCalc,lateCount:lateCount});
  return {tasks:tasks,lateCount:lateCount};
}

function todaySyncLine(){
  try{
    if(typeof getSyncStatus!=='function') return '';
    var st=getSyncStatus();
    if(st.inProgress) return 'جارٍ المزامنة…';
    if(st.lastSyncAt){
      var d=new Date(st.lastSyncAt);
      if(!isNaN(d.getTime())){
        var p=function(n){ return String(n).padStart(2,'0'); };
        return 'آخر مزامنة '+p(d.getHours())+':'+p(d.getMinutes());
      }
    }
    if(st.stale) return 'بيانات قديمة — آخر مزامنة من فترة';
    return '';
  }catch(e){ return ''; }
}

// Close the welcome modal and move focus off the hidden button, so
// the next Tab starts from the first focusable element on the
// dashboard instead of a hidden button.
function closeDailySummary(){
  closeM('mDailySummary');
  try{ var a=document.activeElement; if(a&&a.blur) a.blur(); }catch(e){}
}

// A task row: close the summary, then go to the row's page. The
// low-stock row goes to the dashboard (lsList shows exactly the
// count in the row); debts to the debts page; incomplete to the
// incomplete page (nav() itself refuses it offline).
function goTodayTask(target){
  closeDailySummary();
  var page=(typeof TODAY_TASK_TARGETS!=='undefined'&&TODAY_TASK_TARGETS[target])?TODAY_TASK_TARGETS[target]:target;
  if(typeof nav==='function') nav(page);
}

// Refresh the task counts in place after a sync finishes, without
// rebuilding the modal (rebuilding would steal the focus from the
// "start" button). No-op while the summary is closed.
function updateTodayTasks(){
  try{
    var sum=$('mDailySummary'); if(!sum||sum.classList.contains('hidden')) return;
    var t=computeTodayTasks().tasks;
    var set=function(id,txt){ var el=$(id); if(el) el.textContent=txt; };
    set('ttLowValue',t.lowStock.count+' منتج');
    set('ttDebtValue',t.debts.count+' فاتورة');
    set('ttDebtSub','إجمالي:'+curr(t.debts.amount));
    if(t.incomplete.offline){ set('ttIncValue','—'); set('ttIncSub','غير متصل — العدد مش معروف'); }
    else{ set('ttIncValue',t.incomplete.count+' طلب'); set('ttIncSub','اضغط لعرض الطلبات الناقصة'); }
    set('ttSyncLine',todaySyncLine());
  }catch(e){
    try{ if(typeof logActivity==='function') logActivity('today-tasks-update-failed',(e&&e.message)||String(e),{category:'general'}); }catch(_){}
  }
}

// ════════════════════════════════════════
// DAILY SUMMARY
// ════════════════════════════════════════
function showDailySummary(){
  const st=window.StoreFB&&window.StoreFB.state;
  const email=st&&st.user?st.user.email:'';
  const todayStr = td();
  const todaySales = sales.filter(s=>s.date?.startsWith(todayStr));
  const todayPurchs = purchases.filter(p=>p.date?.startsWith(todayStr));
  const todayExps = expenses.filter(e=>e.date?.startsWith(todayStr));
  const todayOrders = orders.filter(o=>o.date?.startsWith(todayStr)||o.shipDate===todayStr);
  const lateOrders = orders.filter(o=>getOrderStatus(o)==='late');
  const lowStock = products.filter(p=>(p.stock||0)<=(cfg.lowStockLimit||5));
  const unpaidSales = sales.filter(s=>s.payStatus==='unpaid'||s.payStatus==='partial');

  const totalSalesRev = todaySales.reduce((a,s)=>a+(s.total||0),0);
  const totalDebt = unpaidSales.reduce((a,s)=>a+(s.payStatus==='unpaid'?s.total:(s.total-(s.partialAmt||0))),0);

  // 1.1.8 item 15: the three task rows come from one computation
  // (js/today-tasks.js). If it fails, the summary still shows with
  // the old local rows — a broken counter must never hide the modal.
  var tasks=null;
  try{ tasks=computeTodayTasks().tasks; }catch(e){
    try{ if(typeof logActivity==='function') logActivity('today-tasks-failed',(e&&e.message)||String(e),{category:'general'}); }catch(_){}
    tasks=null;
  }

  const rows = [];

  // مبيعات اليوم
  rows.push({
    ico:'cart', color: 'var(--grng)', textColor: 'var(--grn)',
    label: 'مبيعات اليوم',
    value: todaySales.length + 'فاتورة',
    sub: totalSalesRev > 0 ? 'إجمالي:' + curr(totalSalesRev) : 'لا توجد مبيعات اليوم',
    good: todaySales.length > 0
  });

  // طلبات متأخرة
  if(lateOrders.length > 0) rows.push({
    ico:'alert', color: 'var(--redg)', textColor: 'var(--red)',
    label: 'طلبات متأخرة',
    value: lateOrders.length + 'طلب',
    sub: 'يحتاج مراجعة فورية',
    good: false, urgent: true
  });

  // ديون مستحقة — صف مهمة (لينك لصفحة الديون)
  if(tasks){
    if(tasks.debts.count > 0) rows.push({
      ico:'dot-r', color: 'var(--redg)', textColor: 'var(--red)',
      label: 'ديون مستحقة',
      value: tasks.debts.count + ' فاتورة',
      valueId: 'ttDebtValue',
      sub: 'إجمالي:' + curr(tasks.debts.amount),
      subId: 'ttDebtSub',
      good: false, task: 'debts'
    });
  } else if(unpaidSales.length > 0) rows.push({
    ico:'dot-r', color: 'var(--redg)', textColor: 'var(--red)',
    label: 'ديون مستحقة',
    value: unpaidSales.length + 'فاتورة',
    sub: 'إجمالي:' + curr(totalDebt),
    good: false
  });

  // مخزون منخفض — صف مهمة (لينك للوحة: lsList فيها نفس العدد بالظبط)
  if(tasks){
    if(tasks.lowStock.count > 0) rows.push({
      ico:'box', color: 'var(--accg)', textColor: 'var(--acctx)',
      label: 'مخزون منخفض',
      value: tasks.lowStock.count + ' منتج',
      valueId: 'ttLowValue',
      sub: lowStock.slice(0,3).map(p=>p.name).join('،') + (lowStock.length>3?'...':''),
      good: false, task: 'lowStock'
    });
    // طلبات ناقصة — صف مهمة (لينك لصفحة الطلبات الناقصة).
    // Offline the count is unknown, never 0: the row shows "—" and
    // stays disabled, because nav('incomplete') refuses offline.
    if(tasks.incomplete.offline) rows.push({
      ico:'phone', color: 'var(--accg)', textColor: 'var(--acctx)',
      label: 'طلبات ناقصة',
      value: '—',
      valueId: 'ttIncValue',
      sub: 'غير متصل — العدد مش معروف',
      subId: 'ttIncSub',
      good: false, task: 'incomplete', disabled: true
    });
    else if(tasks.incomplete.count > 0) rows.push({
      ico:'phone', color: 'var(--accg)', textColor: 'var(--acctx)',
      label: 'طلبات ناقصة',
      value: tasks.incomplete.count + ' طلب',
      valueId: 'ttIncValue',
      sub: 'اضغط لعرض الطلبات الناقصة',
      subId: 'ttIncSub',
      good: false, task: 'incomplete'
    });
  } else if(lowStock.length > 0) rows.push({
    ico:'box', color: 'var(--accg)', textColor: 'var(--acctx)',
    label: 'مخزون منخفض',
    value: lowStock.length + 'منتج',
    sub: lowStock.slice(0,3).map(p=>p.name).join('،') + (lowStock.length>3?'...':''),
    good: false
  });

  // مشتريات اليوم
  if(todayPurchs.length > 0) rows.push({
    ico:'download', color: 'var(--accg)', textColor: 'var(--acctx)',
    label: 'مشتريات اليوم',
    value: todayPurchs.length + 'فاتورة',
    sub: 'إجمالي:' + curr(todayPurchs.reduce((a,p)=>a+(p.total||0),0)),
    good: true
  });

  // مصروفات اليوم
  if(todayExps.length > 0) rows.push({
    ico:'wallet', color: 'var(--accg)', textColor: 'var(--acctx)',
    label: 'مصروفات اليوم',
    value: curr(todayExps.reduce((a,e)=>a+(parseFloat(e.amount)||0),0)),
    sub: todayExps.length + 'عملية',
    good: false
  });

  // إذا كل حاجة تمام — على المدخلات الأربعة: لا متأخرة، لا ديون،
  // لا مخزون منخفض، والناقصة معروفة وصفر. عدد مش معروف يمنع
  // الـ all-clear: مينفعش يتقال "كل شيء تمام" على معلومة ناقصة.
  var allClear = tasks ? tasks.allClear : (!lateOrders.length && !unpaidSales.length && !lowStock.length);
  if(allClear) rows.push({
    ico:'check', color: 'var(--grng)', textColor: 'var(--grn)',
    label: 'كل شيء على ما يرام',
    value: 'لا توجد تنبيهات',
    sub: 'استمر في العمل الرائع!',
    good: true
  });

  $('dailySummaryContent').innerHTML = `
    <div style="text-align:center;padding:4px 0 16px;border-bottom:1px solid var(--br);margin-bottom:4px">
      <div style="font-size:14px;color:var(--t2)">مرحباً، <strong style="color:var(--t1)">${escHtml(getDisplayName(email))}</strong> </div>
      <div style="font-size:12px;color:var(--t3);margin-top:4px">${new Date().toLocaleDateString('ar-EG',{weekday:'long',year:'numeric',month:'long',day:'numeric'})}</div>
    </div>
    ${rows.map(r=>{
      const vId=r.valueId?` id="${r.valueId}"`:'';
      const sId=r.subId?` id="${r.subId}"`:'';
      const inner=`
      <div style="font-size:24px;width:36px;text-align:center;display:flex;align-items:center;justify-content:center">${icOrDot(r.ico)}</div>
      <div style="flex:1">
        <div style="font-size:13px;color:var(--t2);font-weight:600">${r.label}</div>
        <div style="font-size:16px;font-weight:700;color:${r.textColor}"${vId}>${r.value}</div>
        <div style="font-size:11px;color:var(--t3);margin-top:2px"${sId}>${r.sub}</div>
      </div>`;
      // Task rows are real <button> elements, so Enter/Space on a
      // focused row follows its link instead of closing the modal.
      if(r.task){
        return `<button type="button" data-task="${r.task}"${r.disabled?' disabled':''} data-eh-click="goTodayTask" data-a0="${r.task}" style="display:flex;align-items:center;gap:14px;padding:12px 16px;background:${r.color};border-radius:12px;width:100%;text-align:right;font-family:inherit;cursor:${r.disabled?'default':'pointer'};border:none;${r.urgent?'border:1px solid var(--red)':''};${r.disabled?'opacity:.65':''}">${inner}</button>`;
      }
      return `<div style="display:flex;align-items:center;gap:14px;padding:12px 16px;background:${r.color};border-radius:12px;${r.urgent?'border:1px solid var(--red)':''}">${inner}</div>`;
    }).join('')}
    <div id="ttSyncLine" style="font-size:11px;color:var(--t3);text-align:center">${todaySyncLine()}</div>`;

  $('mDailySummary').classList.remove('hidden');
  // 1.1.8 item 8: the "start" button is the modal's default action —
  // focused on open, so Enter closes the summary with no mouse.
  var startBtn=$('dailyStartBtn'); if(startBtn&&startBtn.focus) startBtn.focus();
}
// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.auth = {
  init,
  applyConfig: applyCfg,
  tourStoreConnected,
  startTour,
  tourStepTarget,
  showTourStep,
  positionTourStep,
  tourGoTo,
  tourNext,
  tourPrev,
  tourSkip,
  endTour,
  maybeShowTour,
  signInToStore: doStoreSignIn,
  signInFromLogin: storeSignInFromLogin,
  isTourActive,
  computeTodayTasks,
  todaySyncLine,
  closeDailySummary,
  goTodayTask,
  updateTodayTasks,
  compareVersions,
  checkMinAppVersion,
  checkMyAdminDoc,
  runEntryGates,
  restoreUsageCounters,
  setLoginMsg,
  get appVersion() { return APP_VERSION; },
  getAppVersion: resolveAppVersion,
  minVersionBlockMessage: MIN_VERSION_BLOCK_MSG,
  startSplash,
  bootAfterSplash,
  showLogin,
  enterProgram,
  renderStoreUserCard,
  accProfileKey,
  getAccProfile,
  getDisplayName,
  saveAccProfile,
  openAccountModal: openAccountM,
  saveAccount,
  logout: doLogout,
  showDailySummary,
};
