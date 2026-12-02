// Store Manager 1.1.6 — sync (cache + manual sync + outbox).
// Store connection: Firebase sign-in, the offline snapshot cache, the
// manual sync press, the outbox, and the remaining live listeners.
// The quota-critical collections (orders, products, inventory) are
// CACHE-ONLY since 1.1.6: no listener, no read outside a sync
// press. The other collections (templates, feedback, drafts, attempts,
// shipping, categories, admins, settings docs) still have live
// listeners — they are small, and the snapshot pull records them for
// offline use. The sync press does four steps, in order: (1) push the
// outbox, (2) paged pull, (3) rebuild the projection, (4) update
// lastSyncAt. lastSyncAt advances ONLY when the push and the pull both
// succeed — a failure on either side leaves the watermark where it was
// and the stale badge shows.
globalThis.App = globalThis.App || {};

// ════════════════════════════════════════
// STORE (FIREBASE) — sign-in, cache, sync, outbox
// The store sections read Firestore (project store-3384c). The ERP
// data stays local; nothing here touches the local accounts or the
// local JSON files. All admin writes go through StoreFB.auditedWrite()
// (the audit entry the rules enforce) — and, since 1.1.6, through the
// outbox: a status/role change is recorded locally first and pushed
// on the next sync press, so it works offline and never silently
// disappears. The store connection is independent of the local
// sign-in: it needs a Firebase admin/manager account, and the session
// persists (Firebase Auth, localStorage). The sign-in itself lives on
// the startup login screen (B2) — the Settings card is gone — and a
// remembered session restores at boot.
// ════════════════════════════════════════════════════════════════
let storeOrders=[],storeTemplates=[],storeFeedback=[],storeShipping=[],storeInventoryMap={},storeAttempts=[];
let storePointer={}; // storeSettings/activeTemplate — full pointer doc (id + version + hash + history)
let storeDrafts=[],storeGovernorates={},storeDeletion={autoDeleteDays:0},storeQuota={cutoffLevel:'none'},draftMootByPhone={};
// 1.1.8 item 15: drafts arrive ONLY through the live listener, so
// before its first callback the incomplete count is unknown, not
// zero — draftsKnown flips true on the first delivery and stays.
let draftsKnown=false;
let storeProducts=[],storeCategories=[],storeWebsiteSettings={settings:{},homepage:{},design:{}};
let storeProductCosts={}; // productCosts/{productId} -> costPrice (the cost column reads this)
let storeOrdersSource='store';
let storeUnsubs=[];
let storeFbStarted=false;
let storeFbInitPromise=null;

const STORE_STATUS_LABEL={new:'جديد',accepted:'مقبول',preparing:'قيد التحضير',ready:'جاهز',in_transit:'في الطريق',delivered:'تم التوصيل',cancelled:'ملغي',expired:'منتهي',returned:'مرتجع'};
const STORE_STATUS_CLASS={new:'ds-pend',accepted:'ds-pend',preparing:'ds-ship',ready:'ds-ship',in_transit:'ds-ship',delivered:'ds-done',cancelled:'ds-delay',expired:'ds-late',returned:'ds-ret'};
const STORE_PAY_LABEL={cod_pending:'بانتظار الدفع',cod_paid:'مدفوع',cod_refused:'مرفوض',cod_failed:'فشل'};

// ════════════════════════════════════════
// CACHE + SYNC
// Snapshot schema v1, file-backed through window.api (main process:
// userData/cache/snapshot.json). The design doc forbids localStorage
// for the cache — the file is the cache. Without the Electron api
// (plain-browser load) the snapshot lives in memory only.
// ════════════════════════════════════════
const CACHE_SCHEMA_VERSION=1;
const CACHE_PAGE_SIZE=500;          // documents per page, startAfter cursors, never offset
const SYNC_READ_BUDGET=5000;        // reads per sync press; over it -> partial, resume next press
const DAILY_READ_GUARDRAIL=40000;   // reads/day (Android storeDailyReadGuardrail): past it -> serve cache, no fresh reads until midnight Africa/Cairo
const HISTORY_DAYS=90;              // the cache holds the 90-day window only
const STALE_MS=24*60*60*1000;       // lastSyncAt older than this -> stale badge
const CACHE_MAX_BYTES=10*1024*1024; // snapshot cap; eviction drops the oldest orders first
const OUTBOX_MAX_ATTEMPTS=3;        // push attempts per entry, then failed (kept, manual retry)
const SETTINGS_DOC_IDS=['governorates','deletion','quota','activeTemplate','settings','homepage','design','waybill'];
// D2: the outbox pushes order-status changes and role edits ONLY.
// Manual sales stay local-only in 1.1.6 — no inventory-decrement push.
// 1.1.9 item 4: the four return-request kinds join the whitelist
// (M7) — enqueueOutbox refuses any kind not listed here, so a
// missing kind fails the request with a silent 'not-allowed'.
const OUTBOX_KINDS=['order-status','order-payment','role-edit','return-request','return-approve','return-reject','return-withdraw'];

let storeCache=null; // the in-memory snapshot (schema v1)
let syncStatus={ lastSyncAt:null, lastError:null, partial:false, guardrailHit:false, readsToday:0, readsUsed:0, perCollection:{}, outbox:{pending:0,retrying:0,failed:0,total:0}, stale:true };
let syncInProgress=false;

function emptySnapshot(){
  return {
    schemaVersion: CACHE_SCHEMA_VERSION,
    lastSyncAt: null,
    lastSyncError: null,
    sync: { partial:false, cursors:{} },
    collections: { orders:[], products:[], inventory:[], productCosts:{}, admins:[], settings:{} },
    outbox: [],
    counters: { day: cairoDay(), reads:0, writes:0 },
  };
}
function cairoDay(){
  try{ return new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Cairo'}); }
  catch(e){ return new Date().toISOString().slice(0,10); }
}
// ---- Daily read guardrail (M1, mirrors Android QuotaStore) ----
// Counted reads past 40,000 in a day trip it; exactly 40,000 does
// not (Android: guardrailHit(reads) => reads > 40000). Checked once
// at the start of a sync press, like Android's sync() — a press that
// starts under the guardrail may still add up to one per-sync budget
// (5,000) of reads; the next press then serves cache.
function guardrailHit(readsToday){ return (readsToday||0) > DAILY_READ_GUARDRAIL; }
function guardrailMessage(){ return 'قراءات اليوم تجاوزت 40,000 — نعرض النسخة المحفوظة حتى منتصف الليل'; }
// Counted reads for today (Africa/Cairo day): the wrapper counters
// from firebase-store (getUsageCounters — every counted Firestore
// read on this device, reset at midnight Cairo) when available, else
// the snapshot's own pull counters for the current Cairo day (0 on a
// new day — the reset). Either shape is accepted: the wrapper reports
// reads as {total}, the snapshot as a plain number.
function readsToday(snap){
  try{
    var fb=window.StoreFB;
    if(fb&&typeof fb.getUsageCounters==='function'){
      var c=fb.getUsageCounters();
      if(c&&c.reads!=null) return (typeof c.reads==='number') ? c.reads : (c.reads.total||0);
    }
  }catch(e){}
  try{
    if(snap&&snap.counters&&snap.counters.day===cairoDay()){
      var r=snap.counters.reads;
      if(typeof r==='number') return r;
      if(r&&typeof r.total==='number') return r.total;
    }
  }catch(e){}
  return 0;
}
function isValidSnapshot(s){
  if(!s||typeof s!=='object') return false;
  if(s.schemaVersion!==CACHE_SCHEMA_VERSION) return false;
  if(!s.collections||typeof s.collections!=='object') return false;
  if(!Array.isArray(s.outbox)) return false;
  return true;
}
function isSnapshotStale(snap, nowMs){
  if(!snap) return true;
  if(snap.lastSyncError) return true;
  if(!snap.lastSyncAt) return true;
  var at=new Date(snap.lastSyncAt).getTime();
  if(isNaN(at)) return true;
  return (nowMs||Date.now())-at>STALE_MS;
}
// Date parsing for order docs: Firestore Timestamps, Dates, ISO
// strings, epoch numbers. Prefers the shared orderDateValue (projection)
// when it is loaded; falls back to a local parse.
function syncOrderDate(v){
  if(typeof orderDateValue==='function'){
    try{ var d=orderDateValue(v); if(d) return d; }catch(e){}
  }
  if(!v) return null;
  if(v instanceof Date) return isNaN(v.getTime())?null:v;
  if(typeof v==='number') return new Date(v);
  if(typeof v==='string'){ var d2=new Date(v); return isNaN(d2.getTime())?null:d2; }
  if(typeof v.toDate==='function'){ try{ return v.toDate(); }catch(e){ return null; } }
  if(typeof v.seconds==='number') return new Date(v.seconds*1000);
  return null;
}
// Eviction: the 90-day window, then the size cap, oldest first.
// Returns {snapshot, evicted}. Only orders are evicted (the other
// collections are small); a dropped order is gone from the cache, not
// from the server — the next full-window pull brings back anything
// still inside the window.
function evictSnapshot(snap, nowMs, maxBytes){
  var now=nowMs||Date.now();
  var evicted=0;
  var cutoff=now-HISTORY_DAYS*24*3600*1000;
  var orders=((snap.collections&&snap.collections.orders)||[]).slice();
  orders=orders.filter(function(o){
    var d=syncOrderDate(o.createdAt);
    if(d&&d.getTime()<cutoff){ evicted++; return false; }
    return true;
  });
  orders.sort(function(a,b){
    var da=syncOrderDate(a.createdAt), db=syncOrderDate(b.createdAt);
    return (da?da.getTime():0)-(db?db.getTime():0);
  });
  var cap=(maxBytes!=null)?maxBytes:CACHE_MAX_BYTES;
  // Size the snapshot with the current order list (other collections
  // are small and stable); drop the oldest order until it fits.
  function snapSize(list){
    var s=0;
    try{
      s+=JSON.stringify(list).length;
      s+=JSON.stringify(snap.collections.products||[]).length;
      s+=JSON.stringify(snap.collections.inventory||[]).length;
      s+=JSON.stringify(snap.collections.admins||[]).length;
      s+=JSON.stringify(snap.collections.settings||{}).length;
      s+=JSON.stringify(snap.outbox||[]).length;
    }catch(e){}
    return s;
  }
  while(orders.length&&snapSize(orders)>cap){ orders.shift(); evicted++; }
  snap.collections.orders=orders;
  return { snapshot:snap, evicted:evicted };
}

// ---- Cache persistence (file via Electron IPC; memory-only without it) ----
// ---- Snapshot serialization (coordinator steer follow-up) ----
// A Firestore Timestamp does not survive JSON: stringify keeps its
// {seconds, nanoseconds} data but drops toDate()/toMillis(), and other
// Firestore values (references, sentinels, circular structures,
// bigint) break stringify outright. The snapshot is therefore
// SANITIZED before it crosses IPC and REVIVED after it comes back, so
// the file always holds JSON-safe data and the app always gets
// Timestamp-like values back:
//   Date / Timestamp  -> {__ts: <millis>}  (tagged; revives to a
//     Timestamp-like {seconds, nanoseconds, toDate(), toMillis()})
//   circular / function / bigint / symbol / non-plain object
//     -> {__dropped: <reason>}  (the value is lost, the save is not)
// A dropped value and a failed save are BOTH diagnostics entries
// (syncLog -> activity log), never silent swallows.
function isTimestampLike(v){
  return !!v&&typeof v==='object'
    &&typeof v.seconds==='number'&&typeof v.nanoseconds==='number'
    &&typeof v.toDate==='function';
}
function revivedTimestamp(millis){
  var ms=Math.round(millis)||0;
  var s=Math.floor(ms/1000), n=Math.round((ms-s*1000)*1e6);
  return {
    seconds: s, nanoseconds: n,
    toDate: function(){ return new Date(ms); },
    toMillis: function(){ return ms; },
  };
}
function isPlainObject(v){
  if(!v||typeof v!=='object') return false;
  var p=Object.getPrototypeOf(v);
  return p===Object.prototype||p===null;
}
// Deep-walk the snapshot into JSON-safe form. Shared (non-circular)
// references are kept; true cycles are dropped with a marker. Returns
// {snapshot, dropped: [paths]}.
function sanitizeSnapshotForSave(snap){
  var dropped=[];
  var ancestors=new Set();
  function walk(v, path){
    if(v===null||v===undefined) return v;
    var t=typeof v;
    if(t==='string'||t==='number'||t==='boolean') return v;
    if(t==='bigint'||t==='function'||t==='symbol'){
      dropped.push(path+' ('+t+')');
      return { __dropped: t };
    }
    if(v instanceof Date) return { __ts: v.getTime() };
    if(isTimestampLike(v)) return { __ts: v.seconds*1000+Math.floor(v.nanoseconds/1e6) };
    if(Array.isArray(v)){
      if(ancestors.has(v)){ dropped.push(path+' (circular)'); return { __dropped: 'circular' }; }
      ancestors.add(v);
      var arr=v.map(function(item, i){ return walk(item, path+'['+i+']'); });
      ancestors.delete(v);
      return arr;
    }
    if(!isPlainObject(v)){
      var name=(v.constructor&&v.constructor.name)||'object';
      dropped.push(path+' (unserializable:'+name+')');
      return { __dropped: 'unserializable:'+name };
    }
    if(ancestors.has(v)){ dropped.push(path+' (circular)'); return { __dropped: 'circular' }; }
    ancestors.add(v);
    var out={};
    Object.keys(v).forEach(function(k){
      var val=v[k];
      var vt=typeof val;
      if(val===undefined||vt==='function'||vt==='symbol'||vt==='bigint'){
        dropped.push(path?path+'.'+k:k+' ('+vt+')');
        return; // key dropped, like JSON.stringify drops it
      }
      out[k]=walk(val, path?path+'.'+k:k);
    });
    ancestors.delete(v);
    return out;
  }
  return { snapshot: walk(snap, ''), dropped: dropped };
}
// Reverse of sanitize: {__ts} tags become Timestamp-like values.
// Plain {seconds, nanoseconds} maps (never tagged) pass through as-is
// — orderDateValue already reads them.
function reviveSnapshotFromLoad(raw){
  if(raw===null||raw===undefined) return raw;
  function walk(v){
    if(!v||typeof v!=='object') return v;
    if(Array.isArray(v)) return v.map(walk);
    var keys=Object.keys(v);
    if(keys.length===1&&keys[0]==='__ts'&&typeof v.__ts==='number') return revivedTimestamp(v.__ts);
    var out={};
    keys.forEach(function(k){ out[k]=walk(v[k]); });
    return out;
  }
  return walk(raw);
}
async function cacheRead(){
  var raw=null;
  try{
    if(window.api&&window.api.cacheRead) raw=await window.api.cacheRead();
  }catch(e){
    syncLog('cache-load-failed',(e&&e.message)||String(e));
    return null;
  }
  try{ return reviveSnapshotFromLoad(raw); }
  catch(e){
    syncLog('cache-load-failed','revive: '+((e&&e.message)||e));
    return null;
  }
}
async function cacheWrite(snap){
  var clean;
  try{ clean=sanitizeSnapshotForSave(snap); }
  catch(e){
    syncLog('cache-save-failed','sanitize: '+((e&&e.message)||e));
    return false;
  }
  if(clean.dropped.length) syncLog('cache-save-dropped', clean.dropped.join(', '));
  try{
    if(window.api&&window.api.cacheWrite){
      var ok=await window.api.cacheWrite(clean.snapshot);
      if(ok===false){
        syncLog('cache-save-failed','main process could not write the snapshot file');
        return false;
      }
      return true;
    }
  }catch(e){
    syncLog('cache-save-failed',(e&&e.message)||String(e));
    return false;
  }
  return false; // no api: memory-only, nothing persisted
}
function persistCache(){
  if(!storeCache) return Promise.resolve(false);
  return cacheWrite(storeCache);
}

// ---- Sync status + badges ----
// The backup/restore flow needs to know whether a sync is running
// (inProgress) and whether a restore is holding the sync lock
// (restoreLocked), plus the pending outbox entries themselves —
// the restore summary lists them before asking to discard them.
let restoreLock = false;
function setRestoreLock(v) { restoreLock = !!v; return restoreLock; }
function getOutboxBacklog(){
  var list=(storeCache&&storeCache.outbox)||[];
  var b={pending:0,retrying:0,failed:0,total:list.length};
  list.forEach(function(e){ if(e.state==='pending') b.pending++; else if(e.state==='retrying') b.retrying++; else if(e.state==='failed') b.failed++; });
  return b;
}
function getSyncStatus(){
  var s=syncStatus||{};
  var stale=isSnapshotStale(storeCache, Date.now());
  return {
    lastSyncAt: s.lastSyncAt||(storeCache&&storeCache.lastSyncAt)||null,
    lastError: s.lastError||(storeCache&&storeCache.lastSyncError)||null,
    partial: !!(s.partial||(storeCache&&storeCache.sync&&storeCache.sync.partial)),
    guardrailHit: !!(s.guardrailHit||(storeCache&&storeCache.sync&&storeCache.sync.guardrailHit)),
    readsToday: s.readsToday||0,
    readsUsed: s.readsUsed||0,
    perCollection: s.perCollection||{},
    outbox: getOutboxBacklog(),
    outboxEntries: ((storeCache && storeCache.outbox) || []).map(function (e) {
      return { id: e.id || '', type: e.type || e.kind || 'تعديل', state: e.state || '', orderId: e.orderId || e.docId || e.id || '' };
    }),
    inProgress: syncInProgress,
    restoreLocked: restoreLock,
    stale: stale,
  };
}
// Pure badge HTML: '' when fresh with an empty outbox, else the state.
// Rendered into the dashboard header by renderSyncBadge(). The last
// error (when there is one) rides as its own line under the state
// line, HTML-escaped, truncated to 120 chars with an ellipsis, and
// single-line — so a stale snapshot and an error show together.
function syncEscHtml(s){
  return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function syncBadgeHtml(st){
  var lines=[];
  if(st.guardrailHit) lines.push('وصلنا لحد القراءات اليومي (40,000) — نعرض النسخة المحفوظة حتى منتصف الليل');
  else if(st.partial) lines.push('مزامنة جزئية — اضغط تاني لاستكمالها');
  else if(st.stale) lines.push('البيانات قديمة — آخر مزامنة من فترة');
  if(st.backlog&&st.backlog>0) lines.push('بانتظار الإرسال: '+st.backlog);
  if(st.lastError){
    var msg=String(st.lastError);
    if(msg.length>120) msg=msg.slice(0,120)+'…';
    lines.push('<span style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">آخر خطأ: '+syncEscHtml(msg)+'</span>');
  }
  if(!lines.length) return '';
  return '<button id="syncBadge" class="btn btn-g btn-sm" data-eh-click="manualSync" title="اضغط للمزامنة">'+lines.join('<br>')+'</button>';
}
function canRender(){ return (typeof $==='function')&&typeof document!=='undefined'&&!!document.querySelector; }
// ---- Per-collection sync times ----
// One muted line in the dashboard header: each collection's last
// successful sync time, '—' when it never synced. Today shows
// HH:MM; an older sync carries its date too.
var SYNC_COLLECTION_LABELS={ orders:'الطلبات', products:'المنتجات', inventory:'المخزون', productCosts:'التكلفة', admins:'الفريق', settings:'الإعدادات' };
var SYNC_COLLECTION_ORDER=['orders','products','inventory','productCosts','admins','settings'];
function fmtSyncTime(iso){
  if(!iso) return '—';
  var d=new Date(iso);
  if(isNaN(d.getTime())) return '—';
  var p=function(n){ return String(n).padStart(2,'0'); };
  var hm=p(d.getHours())+':'+p(d.getMinutes());
  var now=new Date();
  if(d.getFullYear()===now.getFullYear()&&d.getMonth()===now.getMonth()&&d.getDate()===now.getDate()) return hm;
  return p(d.getDate())+'/'+p(d.getMonth()+1)+' '+hm;
}
function syncTimesText(perCollection){
  var pc=perCollection||{};
  return SYNC_COLLECTION_ORDER.map(function(c){
    var t=pc[c]&&pc[c].lastSyncAt;
    return SYNC_COLLECTION_LABELS[c]+' '+(t?fmtSyncTime(t):'—');
  }).join(' · ');
}
function renderSyncBadge(){
  if(!canRender()) return;
  try{
    var host=document.querySelector('#pg-dashboard .pg-hd');
    if(!host) return;
    var old=document.getElementById('syncBadge');
    if(old&&old.remove) old.remove();
    var st=getSyncStatus();
    // The per-collection times line renders whenever the header
    // exists — even when the badge itself has nothing to say.
    var det=document.getElementById('syncDetail');
    if(!det){
      det=document.createElement('span');
      det.id='syncDetail';
      det.style.cssText='font-size:11px;color:var(--t3);margin-inline-start:8px';
      host.appendChild(det);
    }
    det.textContent=syncInProgress?'جارٍ المزامنة…':'آخر مزامنة: '+syncTimesText(st.perCollection);
    var html=syncBadgeHtml({ stale:st.stale, partial:st.partial, guardrailHit:st.guardrailHit, backlog:st.outbox.pending+st.outbox.retrying+st.outbox.failed, lastError:st.lastError });
    if(!html) return;
    var btn=document.createElement('button');
    btn.id='syncBadge';
    btn.className='btn btn-g btn-sm';
    btn.textContent=html.replace(/<br\s*\/?>/gi,' · ').replace(/<[^>]*>/g,'');
    btn.setAttribute('title','اضغط للمزامنة');
    if(btn.addEventListener) btn.addEventListener('click',function(){ manualSync(); });
    host.appendChild(btn);
  }catch(e){}
}
function renderSyncButton(){
  if(!canRender()) return;
  try{
    var host=document.querySelector('#pg-dashboard .pg-hd');
    if(!host) return;
    var existing=document.getElementById('syncBtn');
    if(existing){ existing.disabled=syncInProgress; return; }
    var btn=document.createElement('button');
    btn.id='syncBtn';
    btn.className='btn btn-p btn-sm';
    btn.textContent='مزامنة';
    btn.disabled=syncInProgress;
    btn.setAttribute('title','مزامنة مع المتجر: إرسال التغييرات المعلقة ثم سحب أحدث البيانات');
    if(btn.addEventListener) btn.addEventListener('click',function(){ manualSync(); });
    host.appendChild(btn);
  }catch(e){}
}
// Best-effort activity-log write (never breaks a sync when signed out).
// Category 'sync' (the taxonomy in diagnostics.js). logActivity
// drops the entry silently while signed out, so a dropped entry is
// queued in localStorage instead and flushed on the next sign-in
// (flushPendingSyncLogs, called from onStoreStateChange).
function syncLog(action, detail){
  try{
    if(typeof logActivity==='function'){
      var entry=logActivity(action, detail, { category:'sync' });
      if(!entry) queuePendingSyncLog(action, detail);
    }
  }catch(e){}
}

// ---- Signed-out sync-failure fallback (1.1.7) ----
// diagnostics.js has no identity-free persistence path: logActivity
// returns null unless a user is connected (storeIdentity() requires
// connected + user), so a sync failure that happens signed out would
// vanish. The queue below (localStorage, capped) holds those entries
// until the next successful sign-in flushes them into the activity
// log — the flush runs in onStoreStateChange, after auth completes.
const PENDING_SYNC_LOG_KEY='sb_sync_pending_log';
const PENDING_SYNC_LOG_CAP=50;
function readPendingSyncLogs(){
  try{
    if(typeof localStorage==='undefined'||!localStorage.getItem) return [];
    var raw=localStorage.getItem(PENDING_SYNC_LOG_KEY);
    if(!raw) return [];
    var list=JSON.parse(raw);
    return Array.isArray(list)?list:[];
  }catch(e){ return []; }
}
function writePendingSyncLogs(list){
  try{
    if(typeof localStorage==='undefined'||!localStorage.setItem) return false;
    localStorage.setItem(PENDING_SYNC_LOG_KEY, JSON.stringify((list||[]).slice(0,PENDING_SYNC_LOG_CAP)));
    return true;
  }catch(e){ return false; }
}
function queuePendingSyncLog(action, detail){
  var list=readPendingSyncLogs();
  list.push({ action:action, detail:detail, at:new Date().toISOString() });
  writePendingSyncLogs(list);
  return list.length;
}
function getPendingSyncLogs(){ return readPendingSyncLogs(); }
function flushPendingSyncLogs(){
  var list=readPendingSyncLogs();
  if(!list.length) return 0;
  var flushed=0;
  list.forEach(function(e){
    try{
      if(typeof logActivity==='function'&&logActivity(e.action, e.detail, { category:'sync' })) flushed++;
    }catch(err){}
  });
  // Keep what could not be written (still signed out) for the next
  // sign-in; clear only what landed.
  if(flushed>=list.length) writePendingSyncLogs([]);
  else if(flushed>0) writePendingSyncLogs(list.slice(flushed));
  return flushed;
}

// Per-run dedup for sync-failure entries: the same reason is logged
// once per runSync, so repeated offline attempts do not flood the
// log. Reset at the start of every runSync; applies to every
// sync-failure entry (the early returns + the pull/push entries).
let syncFailLogged=new Set();
function syncFailLog(key, action, detail){
  if(syncFailLogged.has(key)) return false;
  syncFailLogged.add(key);
  syncLog(action, detail);
  return true;
}

// ---- Cache load (boot + sign-in): file only, zero Firestore reads ----
async function loadCacheIntoState(){
  var raw=null;
  try{ raw=await cacheRead(); }catch(e){ raw=null; }
  var snap=isValidSnapshot(raw)?raw:emptySnapshot();
  if(raw&&!isValidSnapshot(raw)){
    snap.lastSyncError='schema-mismatch';
    syncLog('cache-schema-mismatch','snapshot v'+(raw.schemaVersion||'?')+' discarded');
  }
  snap=evictSnapshot(snap, Date.now()).snapshot;
  storeCache=snap;
  // 1.1.9 item 4 (B1/N6/N7): drop stale direct-return entries —
  // order-status entries with to === 'returned' in 'pending' state
  // can never push any more (the factory rejects them outright),
  // so they are cleaned idempotently at every boot / sign-in,
  // BEFORE the first push. 'failed' entries stay: they may be real
  // requests that failed for another reason (J11 — the rules were
  // not deployed yet) and are retried by hand with retryOutbox.
  // The cleanup is persisted so the entries never come back.
  var _cleanedReturnEntries=cleanStaleReturnEntries();
  applySnapshotToState(snap);
  syncStatus.lastSyncAt=snap.lastSyncAt||null;
  syncStatus.lastError=snap.lastSyncError||null;
  syncStatus.partial=!!(snap.sync&&snap.sync.partial);
  syncStatus.guardrailHit=!!(snap.sync&&snap.sync.guardrailHit);
  syncStatus.perCollection=(snap.sync&&snap.sync.perCollection)||{};
  syncStatus.outbox=getOutboxBacklog();
  renderSyncBadge();
  renderSyncButton();
  rerenderFromCache();
  if(_cleanedReturnEntries.length){
    try{ await persistCache(); }catch(e){}
  }
  return snap;
}
// 1.1.9 item 4 (B1/N6): the stale-entry cleanup for loadCacheIntoState.
// Returns the removed order ids (empty when nothing was stale).
// Drops pending AND failed direct-return entries: updateOrderStatus
// rejects to==='returned' unconditionally, so a failed entry's retry
// can never succeed (Goldfish M1, re-review) — it would re-fail on
// every retryOutbox and linger forever. The N6 retry rationale only
// applies to the new return-request kind, which this never touches.
function cleanStaleReturnEntries(){
  if(!storeCache||!Array.isArray(storeCache.outbox)) return [];
  var removed=[];
  storeCache.outbox=storeCache.outbox.filter(function(e){
    if(e&&e.kind==='order-status'&&e.to==='returned'&&(e.state==='pending'||e.state==='failed')){
      removed.push(e.orderId||'');
      return false;
    }
    return true;
  });
  if(removed.length){
    var ids=removed.map(function(id){ return '#'+String(id||'').slice(-6); }).join('، ');
    syncLog('outbox-cleanup','مسار الاسترجاع المباشر اتلغى — أعد الطلب من قايمة المرتجع ('+ids+')');
    try{ if(typeof toast==='function') toast('مسار الاسترجاع المباشر اتلغى — أعد الطلب من قايمة المرتجع ('+ids+')'); }catch(e){}
  }
  return removed;
}
function applySnapshotToState(snap){
  var c=snap.collections||{};
  storeOrders=c.orders||[];
  // 1.1.9 item 4 (M6): re-apply optimistic return-request flags
  // from the outbox after every sync load. applySnapshotToState
  // replaces storeOrders wholesale, which would silently drop the
  // optimistic flag (at == null) of a request still waiting for
  // its push — the J9 guarantee ("the pending order stays visible
  // until a manual retry") needs this step, in this function.
  reapplyOptimisticReturnFlags(snap);
  storeProducts=c.products||[];
  storeInventoryMap={};
  (c.inventory||[]).forEach(function(inv){
    if(!inv||!inv.id) return;
    storeInventoryMap[inv.id]={ stock:inv.stock||0, reserved:inv.reserved||0, costPrice:inv.costPrice||0 };
  });
  storeProductCosts=c.productCosts||{};
  teamMembers=c.admins||[];
  var st=c.settings||{};
  storeGovernorates=st.governorates||{};
  storeDeletion=st.deletion||{autoDeleteDays:0};
  storeQuota=st.quota||{cutoffLevel:'none'};
  storePointer=st.activeTemplate||{};
  if(st.activeTemplate&&st.activeTemplate.templateId) window._storeLiveTemplateId=st.activeTemplate.templateId;
  storeWebsiteSettings={ settings:st.settings||{}, homepage:st.homepage||{}, design:st.design||{} };
}
// 1.1.9 item 4 (M6): re-apply optimistic return-request flags
// onto the freshly loaded orders, from return-request outbox
// entries (pending, retrying or failed). The flag is rebuilt from
// the entry itself ({by, byName, at: null, atLocal}) — the entry
// carries the requester's identity and the local request date for
// exactly this. State guard: an order that is no longer
// 'delivered' never gets a pending badge (e.g. returned later by
// a 1.1.8 client); a synced flag already on the order wins.
function reapplyOptimisticReturnFlags(snap){
  var outbox=(snap&&snap.outbox)||[];
  if(!outbox.length||!storeOrders||!storeOrders.length) return;
  outbox.forEach(function(entry){
    if(!entry||entry.kind!=='return-request') return;
    if(entry.state!=='pending'&&entry.state!=='retrying'&&entry.state!=='failed') return;
    var o=null;
    for(var i=0;i<storeOrders.length;i++){ if(storeOrders[i]&&storeOrders[i].id===entry.orderId){ o=storeOrders[i]; break; } }
    if(!o) return;
    if((o.status||'new')!=='delivered') return;
    if(o.returnRequested) return;
    o.returnRequested={ by:entry.by||null, byName:entry.byName||'', at:null, atLocal:entry.atLocal||entry.createdAt||null };
    // Goldfish M6 (re-review): the entry carries the reason (orders.js
    // stamps it when the user gave one) — copy it, or the pending row
    // loses its reason text after any sync load until the push lands.
    if(entry.reason) o.returnRequested.reason=entry.reason;
  });
}
function rerenderFromCache(){
  if(!canRender()) return;
  ['rDash','rStoreOrders','calcPr'].forEach(function(fn){
    try{ if(typeof window[fn]==='function') window[fn](); }catch(e){}
  });
  // 1.1.8 item 15: refresh the daily-summary task counts in place
  // when a sync lands while the summary is still open.
  try{ if(typeof updateTodayTasks==='function') updateTodayTasks(); }catch(e){}
}
// Patch one cached order (optimistic outbox edit) and persist the file.
// Patches both the snapshot array and the live storeOrders array when
// they are different references.
function updateCachedOrder(orderId, patch){
  if(!storeCache||!storeCache.collections) return Promise.resolve(false);
  var now=new Date().toISOString();
  var found=false;
  [storeCache.collections.orders, storeOrders].forEach(function(list){
    (list||[]).forEach(function(o){
      if(o&&o.id===orderId){ Object.assign(o, patch, { updatedAt: now }); found=true; }
    });
  });
  if(!found) return Promise.resolve(false);
  return persistCache();
}

// Remove one cached order (1.1.8 item 6): the order is gone from
// the snapshot array AND from the live storeOrders array, then the
// file is persisted — otherwise a deleted order comes back from
// the cache after a restart (orders load from a paged pull, not a
// live subscription).
function removeCachedOrder(orderId){
  if(!storeCache||!storeCache.collections) return Promise.resolve(false);
  var before=((storeCache.collections.orders)||[]).length;
  storeCache.collections.orders=((storeCache.collections.orders)||[]).filter(function(o){return o&&o.id!==orderId;});
  if(typeof storeOrders!=='undefined'&&Array.isArray(storeOrders)){
    for(var i=storeOrders.length-1;i>=0;i--){ if(storeOrders[i]&&storeOrders[i].id===orderId) storeOrders.splice(i,1); }
  }
  if(storeCache.collections.orders.length===before) return Promise.resolve(false);
  return persistCache();
}

// ---- Outbox (D2: order-status / order-payment / role-edit ONLY) ----
function newOutboxId(){
  return 'ob-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
}
async function enqueueOutbox(entry){
  if(!entry||OUTBOX_KINDS.indexOf(entry.kind)===-1){
    return { ok:false, error:'not-allowed' };
  }
  if(!storeCache) storeCache=emptySnapshot();
  var full=Object.assign({}, entry, {
    id: newOutboxId(),
    state: 'pending',
    attempts: 0,
    reason: '',
    createdAt: new Date().toISOString(),
  });
  storeCache.outbox.push(full);
  try{
    if(window.api&&window.api.outboxPush) await window.api.outboxPush(full);
    else await persistCache();
  }catch(e){}
  syncStatus.outbox=getOutboxBacklog();
  renderSyncBadge();
  return { ok:true, entry: full };
}
function pushOne(fb, entry){
  if(entry.kind==='order-status'){
    // The factory reads `from` off the passed order and no-ops when
    // from === to — so the push carries the PRE-change status recorded
    // at enqueue time, never the optimistic cached value. No opts:
    // updateOrderStatus only reads opts.cancelReason, and these
    // entries never carry it (Goldfish N3 — the old returnReason /
    // returnOverride forwards were dead).
    return fb.updateOrderStatus({ id:entry.orderId, status:entry.from||'new' }, entry.to);
  }
  if(entry.kind==='order-payment'){
    return fb.updateOrderPaymentStatus({ id:entry.orderId, paymentStatus:entry.from||'cod_pending' }, entry.to);
  }
  if(entry.kind==='role-edit'){
    if(typeof fb.updateAdminRole!=='function'){
      return Promise.reject(new Error('role-edit has no pusher yet'));
    }
    // The whole member submit rides in the one role-edit
    // write — name/email travel with role + picks, never separately.
    return fb.updateAdminRole(entry.uid, entry.role, entry.pages, entry.actions, { name: entry.name, email: entry.email });
  }
  // 1.1.9 item 4: the return-request kinds. The factory functions
  // take the FULL cached order (M3) — the factory never reads the
  // outbox or storeOrders itself. Approve is the exception: it
  // reads a FRESH snapshot inside its transaction and ignores
  // everything but the id (D5), so a stale cache can never decide
  // it. Approve must never ride kind 'order-status' (B-N1): that
  // path has no pending-flag check and computes lateness from
  // deliveredAt — exactly the race D7 exists to close.
  if(entry.kind==='return-request'||entry.kind==='return-reject'||entry.kind==='return-withdraw'){
    var cached=null;
    (storeOrders||[]).forEach(function(x){ if(x&&x.id===entry.orderId) cached=x; });
    if(!cached) return Promise.reject(new Error('الطلب مش موجود في النسخة المحفوظة'));
    if(entry.kind==='return-request'){
      if(typeof fb.requestStoreReturn!=='function'){
        return Promise.reject(new Error('return-request has no pusher yet'));
      }
      return fb.requestStoreReturn(cached, { reason: entry.reason, by: entry.by, byName: entry.byName, atLocal: entry.atLocal });
    }
    if(entry.kind==='return-reject'){
      if(typeof fb.rejectStoreReturn!=='function'){
        return Promise.reject(new Error('return-reject has no pusher yet'));
      }
      return fb.rejectStoreReturn(cached, { reason: entry.reason });
    }
    if(typeof fb.withdrawStoreReturn!=='function'){
      return Promise.reject(new Error('return-withdraw has no pusher yet'));
    }
    return fb.withdrawStoreReturn(cached);
  }
  if(entry.kind==='return-approve'){
    if(typeof fb.approveStoreReturn!=='function'){
      return Promise.reject(new Error('return-approve has no pusher yet'));
    }
    return fb.approveStoreReturn({ id: entry.orderId });
  }
  return Promise.reject(new Error('unknown outbox kind: '+entry.kind));
}
function defaultSleep(ms){
  return new Promise(function(res){ setTimeout(res, ms); });
}
async function pushOutbox(fb, snap, opts){
  var sleep=(opts&&opts.sleep)||defaultSleep;
  var queue=(snap.outbox||[]).filter(function(e){ return e.state==='pending'||e.state==='retrying'; });
  var pushed=0, failed=0;
  for(var i=0;i<queue.length;i++){
    var entry=queue[i];
    // 1.1.9 item 4 (§7.3d): one pending request per order — a
    // second return-request for the same order, queued behind an
    // earlier pending/retrying one, is a duplicate: drop it from
    // the outbox and log it (never a push, never a failure). The
    // "behind the current entry" order is load-bearing: without
    // it the FIRST entry would see the second one behind it and
    // drop itself.
    if(entry.kind==='return-request'){
      var _dup=false;
      for(var j=0;j<i;j++){
        var _e=queue[j];
        if(_e&&_e.kind==='return-request'&&_e.orderId===entry.orderId&&(_e.state==='pending'||_e.state==='retrying')){ _dup=true; break; }
      }
      if(_dup){
        snap.outbox=snap.outbox.filter(function(e){ return e!==entry; });
        syncLog('outbox-duplicate','return-request '+(entry.orderId||'')+' dropped as a duplicate of an earlier pending request');
        continue;
      }
    }
    var ok=false, lastErr=null;
    while(entry.attempts<OUTBOX_MAX_ATTEMPTS&&!ok){
      try{ await pushOne(fb, entry); ok=true; }
      catch(e){
        lastErr=e;
        entry.attempts++;
        entry.state='retrying';
        entry.reason=(e&&e.message)||String(e);
        if(entry.attempts<OUTBOX_MAX_ATTEMPTS) await sleep(1000*Math.pow(2, entry.attempts-1));
      }
    }
    if(ok){
      snap.outbox=snap.outbox.filter(function(e){ return e!==entry; });
      pushed++;
    }else{
      entry.state='failed';
      entry.reason=(lastErr&&lastErr.message)||entry.reason||'push failed';
      failed++;
      syncLog('outbox-failed',(entry.kind||'')+' '+(entry.orderId||entry.uid||'')+' '+entry.reason);
    }
  }
  return { pushed:pushed, failed:failed, remaining:(snap.outbox||[]).filter(function(e){ return e.state==='pending'||e.state==='retrying'; }).length };
}
// Manual retry of FAILED entries only — a failed entry is never
// auto-retried by the next sync press; the owner retries it.
async function retryOutbox(opts){
  var fb=window.StoreFB;
  if(!fb) return { ok:false, step:'no-connection', pushed:0, failed:0 };
  if(!storeCache) storeCache=emptySnapshot();
  (storeCache.outbox||[]).forEach(function(e){
    if(e.state==='failed'){ e.state='pending'; e.attempts=0; e.reason=''; }
  });
  var res=await pushOutbox(fb, storeCache, opts||{});
  await persistCache();
  syncStatus.outbox=getOutboxBacklog();
  renderSyncBadge();
  return Object.assign({ ok:res.failed===0 }, res);
}

// ---- Merge: last write wins by updatedAt; the loser is reported ----
function applyPulledOrders(cached, pulled, opts){
  var byId={};
  (cached||[]).forEach(function(o){ if(o&&o.id) byId[o.id]=o; });
  var conflicts=[];
  (pulled||[]).forEach(function(p){
    if(!p||!p.id) return;
    var cur=byId[p.id];
    if(cur){
      var curAt=syncOrderDate(cur.updatedAt||cur.createdAt);
      var newAt=syncOrderDate(p.updatedAt||p.createdAt);
      if(curAt&&newAt&&curAt.getTime()>newAt.getTime()){
        conflicts.push({ id:p.id, kept:'local', dropped:'server', keptAt:cur.updatedAt||cur.createdAt, droppedAt:p.updatedAt||p.createdAt });
        return; // local wins — the server version is the loser
      }
    }
    byId[p.id]=p;
  });
  var list=Object.keys(byId).map(function(k){ return byId[k]; });
  if(opts&&opts.dropMissing&&opts.windowStart){
    var win=new Date(opts.windowStart).getTime();
    var pulledIds={};
    (pulled||[]).forEach(function(p){ if(p&&p.id) pulledIds[p.id]=true; });
    list=list.filter(function(o){
      var d=syncOrderDate(o.createdAt);
      if(d&&d.getTime()>=win&&!pulledIds[o.id]) return false; // gone server-side
      return true;
    });
  }
  list.sort(function(a,b){
    var da=syncOrderDate(a.createdAt), db=syncOrderDate(b.createdAt);
    return (db?db.getTime():0)-(da?da.getTime():0);
  });
  return { orders:list, conflicts:conflicts };
}
function applyPulledById(cached, pulled, dropMissing){
  var byId={};
  (cached||[]).forEach(function(d){ if(d&&d.id) byId[d.id]=d; });
  (pulled||[]).forEach(function(p){ if(p&&p.id) byId[p.id]=p; }); // server wins
  var list=Object.keys(byId).map(function(k){ return byId[k]; });
  if(dropMissing){
    var pulledIds={};
    (pulled||[]).forEach(function(p){ if(p&&p.id) pulledIds[p.id]=true; });
    list=list.filter(function(d){ return pulledIds[d.id]; });
  }
  return list;
}

// ---- Paged pull (budget-aware; never exceeds SYNC_READ_BUDGET) ----
async function pullCollectionPaged(fb, coll, state, opts){
  var pageSize=(opts&&opts.pageSize)||CACHE_PAGE_SIZE;
  var docs=[], lastDoc=null, complete=true;
  var orderBy=(coll==='products')?'name':'__name__';
  do{
    var room=SYNC_READ_BUDGET-state.readsUsed;
    if(room<=0){ complete=false; break; }
    var size=Math.min(pageSize, room);
    var q={ pageSize:size, orderBy:orderBy };
    if(lastDoc) q.startAfter=lastDoc;
    var res=await fb.fetchCollectionPage(coll, q);
    var page=res.docs||[];
    state.readsUsed+=page.length;
    docs=docs.concat(page);
    lastDoc=(page.length<size)?null:res.lastDoc;
    if(page.length<size) break;
  }while(lastDoc);
  return { docs:docs, complete:complete };
}
async function pullAll(fb, snap, opts){
  var pageSize=(opts&&opts.pageSize)||CACHE_PAGE_SIZE;
  var state={ readsUsed:0 };
  var perCollection={};
  var partial=false;
  var cursors={};
  var now=Date.now();
  // Settings docs first (8 reads): small, and the pages depend on
  // nothing. A missing fetchSettingsDoc is a programming error — fail.
  if(typeof fb.fetchSettingsDoc!=='function') throw new Error('fetchSettingsDoc is not available');
  var settings={};
  for(var s=0;s<SETTINGS_DOC_IDS.length;s++){
    var docId=SETTINGS_DOC_IDS[s];
    settings[docId]=await fb.fetchSettingsDoc(docId)||{};
    state.readsUsed++;
  }
  perCollection.settings={ count:SETTINGS_DOC_IDS.length, complete:true };
  // Small collections, paged.
  var small=['admins','products','inventory','productCosts'];
  var pulledSmall={};
  for(var c=0;c<small.length;c++){
    var coll=small[c];
    var r=await pullCollectionPaged(fb, coll, state, { pageSize:pageSize });
    pulledSmall[coll]=r.docs;
    perCollection[coll]={ count:r.docs.length, complete:r.complete };
    if(!r.complete) partial=true;
  }
  // Orders: delta when a watermark exists, resume when a previous pull
  // stopped at the budget, else a full 90-day window pull.
  var mode='window';
  if(snap.sync&&snap.sync.cursors&&snap.sync.cursors.orders) mode='resume';
  else if(snap.lastSyncAt) mode='delta';
  var windowStart=new Date(now-HISTORY_DAYS*24*3600*1000).toISOString();
  var pulledOrders=[], lastDoc=null, ordersComplete=true;
  do{
    var room=SYNC_READ_BUDGET-state.readsUsed;
    if(room<=0){ ordersComplete=false; partial=true; break; }
    var size=Math.min(pageSize, room);
    var q={ pageSize:size };
    if(mode==='delta') q.updatedAfter=snap.lastSyncAt;
    else{
      q.windowStart=windowStart;
      if(mode==='resume'&&snap.sync.cursors.orders) q.resumeAfter=snap.sync.cursors.orders;
    }
    if(lastDoc) q.startAfter=lastDoc;
    var page=await fb.fetchOrdersPage(q);
    var docs=page.docs||[];
    state.readsUsed+=docs.length;
    pulledOrders=pulledOrders.concat(docs);
    lastDoc=(docs.length<size)?null:page.lastDoc;
    if(docs.length<size) break;
  }while(lastDoc);
  if(!ordersComplete&&pulledOrders.length){
    var last=pulledOrders[pulledOrders.length-1];
    cursors.orders={ createdAt:last.createdAt, id:last.id };
  }
  perCollection.orders={ count:pulledOrders.length, complete:ordersComplete, mode:mode };
  if(!ordersComplete) partial=true;
  return {
    ok:true, readsUsed:state.readsUsed, partial:partial, perCollection:perCollection,
    cursors:cursors, settings:settings, small:pulledSmall,
    orders:pulledOrders, ordersMode:mode, ordersComplete:ordersComplete, windowStart:windowStart,
  };
}

// ---- The sync press: push -> pull -> rebuild -> lastSyncAt ----
async function runSync(opts){
  syncFailLogged=new Set();
  var fb=window.StoreFB;
  if(!fb){ syncFailLog('no-connection','sync-failed','no-connection: no store connection (signed out or offline)'); return { ok:false, step:'no-connection' }; }
  if(fb.state&&!fb.state.connected){ syncFailLog('no-connection','sync-failed','no-connection: store is disconnected'); return { ok:false, step:'no-connection' }; }
  if(typeof fb.fetchOrdersPage!=='function'||typeof fb.fetchCollectionPage!=='function'){
    syncFailLog('no-fetch','sync-failed','no-fetch: fetchOrdersPage/fetchCollectionPage is not available');
    return { ok:false, step:'no-fetch' };
  }
  if(!storeCache) await loadCacheIntoState();
  var snap=storeCache;
  var nowIso=new Date().toISOString();
  // (0) Daily read guardrail: past 40,000 counted reads today
  // the press issues NO fresh reads — not even the outbox push, like
  // Android's sync() which returns before pushing — and serves the
  // cache with a stale badge until midnight Africa/Cairo, when the
  // counters reset and the next press syncs again. lastSyncAt does
  // not move; the flag rides in snap.sync so it survives a restart.
  var todayReads=readsToday(snap);
  syncStatus.readsToday=todayReads;
  if(guardrailHit(todayReads)){
    var guardMsg=guardrailMessage();
    syncLog('guardrail-hit','reads today '+todayReads+' > '+DAILY_READ_GUARDRAIL+' — serving cache');
    snap.lastSyncError=guardMsg;
    if(!snap.sync) snap.sync={ partial:false, cursors:{} };
    snap.sync.guardrailHit=true;
    syncStatus.lastError=guardMsg;
    syncStatus.guardrailHit=true;
    syncStatus.readsUsed=0;
    await persistCache();
    applySnapshotToState(snap);
    renderSyncBadge();
    renderSyncButton();
    rerenderFromCache();
    return { ok:false, step:'guardrail', guardrailHit:true, readsUsed:0, readsToday:todayReads };
  }
  // (1) Push the outbox first, so the pull that follows sees the
  // server state AFTER our writes (no self-conflict on merge).
  var pushRes=await pushOutbox(fb, snap, opts||{});
  // (2) Paged pull.
  var pullRes=null, pullErr=null;
  try{ pullRes=await pullAll(fb, snap, opts||{}); }
  catch(e){ pullErr=e; pullRes={ ok:false, readsUsed:0, partial:true, perCollection:{}, cursors:{}, error:(e&&e.message)||String(e) }; }
  // (3) Merge + rebuild. The merge runs even when the pull failed
  // partially — what was pulled is valid; the watermark just does not
  // move (step 4). Conflicts go to the activity log.
  if(pullRes&&pullRes.ok){
    var merged=applyPulledOrders(snap.collections.orders||[], pullRes.orders||[], {
      dropMissing: pullRes.ordersMode==='window'&&pullRes.ordersComplete,
      windowStart: pullRes.windowStart,
    });
    snap.collections.orders=merged.orders;
    merged.conflicts.forEach(function(cf){
      syncLog('sync-conflict','order '+cf.id+' kept local ('+cf.keptAt+'), server version dropped ('+cf.droppedAt+')');
    });
    ['admins','products','inventory'].forEach(function(coll){
      var complete=pullRes.perCollection[coll]&&pullRes.perCollection[coll].complete;
      snap.collections[coll]=applyPulledById(snap.collections[coll]||[], (pullRes.small||{})[coll]||[], !!complete);
    });
    // productCosts: the pulled collection wins; when it is empty,
    // derive from inventory.costPrice (inventory wins on disagreement,
    // and the disagreement is logged).
    var pcDocs=(pullRes.small||{}).productCosts||[];
    var pcMap={};
    pcDocs.forEach(function(d){ if(d&&d.productId) pcMap[d.productId]=d.costPrice||0; });
    if(!pcDocs.length){
      (snap.collections.inventory||[]).forEach(function(inv){
        if(inv&&inv.id) pcMap[inv.id]=inv.costPrice||0;
      });
    }else{
      (snap.collections.inventory||[]).forEach(function(inv){
        if(inv&&inv.id&&pcMap[inv.id]!=null&&pcMap[inv.id]!==inv.costPrice){
          syncLog('cost-mismatch','product '+inv.id+': productCosts '+pcMap[inv.id]+' vs inventory '+inv.costPrice+' — inventory wins');
          pcMap[inv.id]=inv.costPrice||0;
        }
      });
    }
    snap.collections.productCosts=pcMap;
    snap.collections.settings=Object.assign({}, snap.collections.settings||{}, pullRes.settings||{});
    snap=evictSnapshot(snap, Date.now()).snapshot;
  }
  // Per-collection last-sync times (M5, design Technical Plan B6): a
  // collection that pulled completely stamps this sync; one that
  // stopped at the per-sync budget keeps its previous stamp. The
  // stamps persist in snap.sync.perCollection so they survive a
  // restart; the dashboard header shows them (syncTimesText).
  var prevPc=(snap.sync&&snap.sync.perCollection)||{};
  var mergedPc={};
  if(pullRes&&pullRes.ok){
    Object.keys(pullRes.perCollection||{}).forEach(function(coll){
      var pc=pullRes.perCollection[coll]||{};
      mergedPc[coll]={ count:pc.count||0, complete:!!pc.complete,
        lastSyncAt: pc.complete ? nowIso : ((prevPc[coll]&&prevPc[coll].lastSyncAt)||null) };
      if(pc.mode) mergedPc[coll].mode=pc.mode;
    });
    Object.keys(prevPc).forEach(function(coll){ if(!mergedPc[coll]) mergedPc[coll]=prevPc[coll]; });
  }
  // (4) Watermark: advances ONLY when the push and the pull both fully
  // succeeded. A failed entry, a partial pull, or a pull error leaves
  // it where it was, and the stale badge shows. NOTE the split: `ok`
  // means the sync RAN without error — a budget-capped partial sync is
  // ok:true with partial:true (it degrades, it does not fail); the
  // watermark is the stricter condition.
  var failedLeft=(snap.outbox||[]).filter(function(e){ return e.state==='failed'; }).length;
  var pushOk=pushRes.failed===0&&pushRes.remaining===0&&failedLeft===0;
  var pullRan=!!(pullRes&&pullRes.ok);
  var pullComplete=pullRan&&!pullRes.partial;
  // Sync-failure entries for the activity log (deduped once per run):
  // the pull error with its full message, and the run-level push
  // failure with the failed entries' reasons. (A single failed entry
  // is already logged by pushOutbox as 'outbox-failed'; this is the
  // run-level record.) in-progress in manualSync is NOT a failure
  // and is never logged here.
  if(pullErr||(pullRes&&!pullRes.ok)){
    syncFailLog('pull','sync-failed','pull: '+((pullRes&&pullRes.error)||(pullErr&&pullErr.message)||'sync failed'));
  }
  if(!pushOk){
    var failedReasons=(snap.outbox||[]).filter(function(e){ return e.state==='failed'; }).map(function(e){ return e.reason||''; }).filter(Boolean);
    syncFailLog('push','sync-failed','push: '+(failedReasons.join('; ')||'outbox-failed'));
  }
  if(pushOk&&pullComplete){
    snap.lastSyncAt=nowIso;
    snap.lastSyncError=null;
    snap.sync={ partial:false, cursors:{} };
  }else{
    snap.sync={ partial:!!(pullRes&&pullRes.partial)||!pullComplete, cursors:(pullRes&&pullRes.cursors)||{} };
    if(pullErr||(pullRes&&!pullRes.ok)) snap.lastSyncError=(pullRes&&pullRes.error)||(pullErr&&pullErr.message)||'sync failed';
    else if(!pushOk) snap.lastSyncError='outbox-failed';
  }
  // The watermark reassignment above wipes snap.sync, so the
  // per-collection stamps are re-attached here. A failed pull keeps
  // the previous stamps (mergedPc is empty then).
  snap.sync.perCollection=(pullRes&&pullRes.ok)?mergedPc:prevPc;
  // Per-day counters live in the snapshot (extended for role edits).
  var day=cairoDay();
  if(!snap.counters||snap.counters.day!==day) snap.counters={ day:day, reads:0, writes:0 };
  snap.counters.reads+=(pullRes?pullRes.readsUsed:0);
  snap.counters.writes+=pushRes.pushed;
  await persistCache();
  applySnapshotToState(snap);
  if(typeof buildUnifiedFeed==='function'){ try{ buildUnifiedFeed(); }catch(e){} }
  syncStatus.lastSyncAt=snap.lastSyncAt||null;
  syncStatus.lastError=snap.lastSyncError||null;
  syncStatus.partial=!!(snap.sync&&snap.sync.partial);
  syncStatus.guardrailHit=!!(snap.sync&&snap.sync.guardrailHit);
  syncStatus.readsUsed=pullRes?pullRes.readsUsed:0;
  syncStatus.perCollection=(pullRes&&pullRes.ok)?mergedPc:(syncStatus.perCollection||{});
  syncStatus.outbox=getOutboxBacklog();
  renderSyncBadge();
  renderSyncButton();
  rerenderFromCache();
  // Lazy sweep (contract §5) now runs inside the sync press, after a
  // pull that ran without error — never on a timer, never at boot: no
  // reads outside sync.
  if(pullRan&&typeof fb.runLazySweep==='function'){
    try{
      var swept=await fb.runLazySweep();
      // 1.1.8 item 10: the sweep reads/writes outside the pull
      // budget, so they are counted, not hidden — checked reads and
      // swept writes join the day counters, and every run is logged
      // (not only the ones that expired something).
      var sweptChecked=(swept&&swept.checked)||0, sweptExpired=(swept&&swept.swept)||0;
      syncLog('lazy-sweep','checked '+sweptChecked+', expired '+sweptExpired);
      if(sweptChecked||sweptExpired){
        if(!snap.counters) snap.counters={day:cairoDay(),reads:0,writes:0};
        snap.counters.reads+=sweptChecked;
        snap.counters.writes+=sweptExpired;
        syncStatus.readsUsed+=sweptChecked;
        await persistCache();
      }
    }catch(e){ syncLog('lazy-sweep-failed',(e&&e.message)||String(e)); }
  }
  return {
    ok: pushOk&&pullRan,
    step: (pushOk&&pullRan)?(pullComplete?'ok':'partial'):(!pushOk?'push-failed':'pull-failed'),
    readsUsed: pullRes?pullRes.readsUsed:0,
    partial: !!(pullRes&&pullRes.partial),
    pushed: pushRes.pushed,
    failed: pushRes.failed,
  };
}
// ---- Auto-sync on entry (1.1.8 item 10) ----
// One automatic manualSync({source:'auto'}) per entry, after
// enterProgram() has awaited init(). Fire-and-forget: the caller
// never awaits it, so the dashboard never waits on the network. The
// flag lives in memory only — a fresh boot is a fresh entry — and
// showLogin() resets it, so a second sign-in in the same boot syncs
// again. The checkbox (cfg.autoSync, default on: any value except
// false means on) is the kill-switch.
let autoSyncDoneThisEntry=false;
function resetAutoSyncFlag(){ autoSyncDoneThisEntry=false; }
function isAutoSyncEnabled(){
  try{ if(typeof cfg!=='undefined'&&cfg&&cfg.autoSync===false) return false; }catch(e){}
  return true;
}
function autoSyncOnce(){
  if(autoSyncDoneThisEntry) return Promise.resolve(false);
  if(!isAutoSyncEnabled()) return Promise.resolve(false);
  autoSyncDoneThisEntry=true;
  var p;
  try{ p=Promise.resolve(manualSync({source:'auto'})); }
  catch(e){ p=Promise.reject(e); }
  return p.catch(function(e){ syncLog('auto-sync-failed',(e&&e.message)||String(e)); return {ok:false,step:'auto-sync-failed'}; });
}
function isDraftsKnown(){ return draftsKnown; }

// N4: a sign-out ends the drafts knowledge with the session —
// after sign-out + sign-in, the first listener delivery must flip
// draftsKnown again instead of trusting the previous account's
// list (and its stale count) before any delivery arrives.
function resetDraftsKnown(){
  draftsKnown=false;
  storeDrafts=[];
  try{ if(typeof updateDraftBadge==='function') updateDraftBadge(); }catch(e){}
}

// Sync-in-progress chrome (1.1.8 item 10): the header shows
// "جارٍ المزامنة…" and the sync button is disabled while a sync
// runs. No cancel button in v1 — the press always runs to
// completion; the button just cannot be pressed twice.
function setSyncRunningUI(){
  if(!canRender()) return;
  try{
    var btn=document.getElementById('syncBtn');
    if(btn) btn.disabled=syncInProgress;
    var det=document.getElementById('syncDetail');
    if(det&&syncInProgress) det.textContent='جارٍ المزامنة…';
    else if(det) renderSyncBadge();
  }catch(e){}
}

// Toast matrix (1.1.8 item 10): the auto-sync is quiet on success
// and on partial (the badge says the state) and warns once on
// failure; the manual press toasts as before. In-progress is silent
// in both cases — a manual press during an auto-sync used to show a
// false "sync failed" error.
async function manualSync(opts){
  if(restoreLock) return { ok:false, step:'restore-in-progress' };
  if(syncInProgress) return { ok:false, step:'in-progress' };
  syncInProgress=true;
  var source=(opts&&opts.source)||'manual';
  try{
    setSyncRunningUI();
    var res=await runSync(opts||{});
    if(canRender()){
      try{
        if(typeof toast==='function'){
          if(res.ok){
            if(source==='manual') toast(res.partial?'تمت مزامنة جزئية — اضغط تاني لاستكمالها':'تمت المزامنة');
          }else if(source==='auto'){
            toast('تعذرت المزامنة التلقائية — البيانات من آخر نسخة محفوظة','warn');
          }else{
            toast('تعذرت المزامنة — جرّب تاني','err');
          }
        }
      }catch(e){}
    }
    return res;
  }finally{
    syncInProgress=false;
    setSyncRunningUI();
  }
}

// Returns the auth-settle promise (null when the SDK is missing) so
// the boot sequence can await a remembered session before deciding
// whether to show the login screen at all.
function initStoreFirebase(){
  // Offline-first: the cache loads even before (or without) sign-in,
  // so the app serves the last snapshot with a stale badge instead of
  // an empty screen. The cache load issues zero Firestore reads.
  // 1.1.9 item 4 (N7): the load is AWAITED before the first sync
  // can run — the stale-entry cleanup inside loadCacheIntoState
  // must finish before any push, or a very fast sync press could
  // push a stale direct-return entry first. A load failure never
  // blocks the StoreFB init (the old fire-and-forget behavior).
  var loadP=loadCacheIntoState();
  loadP=loadP.catch(function(e){ try{ console.warn('cache load failed', e); }catch(_){} return null; });
  if(!window.StoreFB){ renderStoreConnection(); return loadP.then(function(){ return null; }); }
  if(storeFbStarted) return storeFbInitPromise;
  storeFbStarted=true;
  window.StoreFB.onStateChange(onStoreStateChange);
  storeFbInitPromise=loadP.then(function(){ return window.StoreFB.init(); }).catch(function(e){ console.warn('store init failed', e); });
  return storeFbInitPromise;
}

function onStoreStateChange(snap){
  renderStoreConnection();
  if(snap.connected){
    loadCacheIntoState();
    // A sync failure that happened signed out was queued, not lost:
    // the identity exists again now, so flush it into the log.
    flushPendingSyncLogs();
    startLiveListeners();
    if(storeOrdersSource==='store') rStoreOrders();
    rStoreTemplates(); rStoreFeedback();
    rIncompleteOrders(); renderDraftFunnel(); runDraftDeletion();
    enterProgram();
  }else{
    stopLiveListeners();
    // Offline keeps the CACHED state: the snapshot stays on screen
    // (with its stale badge) instead of an empty store. Nothing is
    // cleared here anymore.
    rStoreTemplates(); rStoreFeedback(); rDash(); rRets(); calcPr();
    renderSyncBadge();
    // Sign-out while inside the program returns to the store login
    // screen. At boot (before entry) the boot sequence decides.
    if(programEntered) showLogin();
  }
  updateFbBadge();
}

// Live listeners — ONLY the collections that are NOT in
// the cache schema. Orders, products, and inventory are cache-only
// (their listeners are gone: no read outside a sync press). The rest
// are small and stay live; the sync pull records them in the snapshot
// for offline use.
function startLiveListeners(){
  if(!window.StoreFB||!window.StoreFB.state.connected) return;
  stopLiveListeners();
  const fb=window.StoreFB;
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
    draftsKnown=true;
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
  storeUnsubs.push(fb.subscribeCategories(function(list,err){
    if(err) return;
    storeCategories=list||[];
    rWebsiteCategories(); fillWebProductSelects();
  }));
  storeUnsubs.push(fb.subscribeWebsiteSettings(function(docs,err){
    if(err||!docs) return;
    storeWebsiteSettings=docs;
    renderWebsiteSettings();
    try { if (typeof renderStoreTexts === 'function') renderStoreTexts(); } catch (e) {}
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
    // 1.1.12: the template tab is gone, so the pointer no longer
    // affects the store-texts section; the re-render is kept for the
    // shared docs.
    try { if (typeof renderStoreTexts === 'function') renderStoreTexts(); } catch (e) {}
  }));
}

function stopLiveListeners(){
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
// LAZY SWEEP — contract §5 (inside the sync press)
// The sweep expires stale unpaid orders and frees their reserved
// stock. It runs after a good pull inside manualSync — never on a
// timer, never at boot — so it issues no reads outside a sync press.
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

// ════════════════════════════════════════
// ORPHAN ORDERS — M1 audit-split recovery (orders page, store orders)
// A crash between the order commit and the post-commit audit write
// leaves an order with no matching audit entry. The check below
// scans the 100 most recent orders; repair writes the missing entry
// as the REPAIRING admin with a fresh timestamp (the audit-create
// rule requires actor == request.auth.uid and timestamp ==
// request.time — the order's creator / createdAt cannot be reused).
// NOTE: the orphan check is an explicit on-demand
// admin action from the orders page (button press), not a background
// read — it still reads live until a later task moves it to the cache.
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
        <button class="btn btn-p btn-sm" data-eh-click="repairOrphanOrderRow" data-a0="${escHtml(o.id)}" data-a1="__THIS__">إصلاح القيد</button>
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
  startLiveListeners,
  stopLiveListeners,
  updateFbBadge,
  renderStoreConnection,
  openStoreSite,
  runStoreSweep,
  checkOrphanOrders,
  repairOrphanOrderRow,
  emptySnapshot,
  isValidSnapshot,
  isSnapshotStale,
  evictSnapshot,
  sanitizeSnapshotForSave,
  reviveSnapshotFromLoad,
  saveSnapshot: persistCache,
  loadCacheIntoState,
  manualSync,
  autoSyncOnce,
  resetAutoSyncFlag,
  isAutoSyncEnabled,
  isDraftsKnown,
  resetDraftsKnown,
  runSync,
  retryOutbox,
  enqueueOutbox,
  pushOutbox,
  pullAll,
  applyPulledOrders,
  applyPulledById,
  updateCachedOrder,
  getSyncStatus,
  setRestoreLock,
  getOutboxBacklog,
  flushPendingSyncLogs,
  getPendingSyncLogs,
  guardrailHit,
  readsToday,
  syncTimesText,
  syncBadgeHtml,
  renderSyncBadge,
  renderSyncButton,
};
