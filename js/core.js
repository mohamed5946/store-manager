// Store Manager 1.1.6 — core (Step 0b split from index.html; no behavior change).
// Shared shell core: state + storage, generic utils, icons, nav/showPage,
// global UI chrome (stagger, ripple, FAB, modals, spotlight, drag-drop,
// sparklines, quick edit, keyboard shortcuts) and startup.
globalThis.App = globalThis.App || {};




// ════════════════════════════════════════
// STAT CARD MOUSE TRACKING
// ════════════════════════════════════════
document.addEventListener('mousemove', e => {
  const card = e.target.closest('.sc');
  if (!card) return;
  const rect = card.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width  * 100).toFixed(1) + '%';
  const y = ((e.clientY - rect.top)  / rect.height * 100).toFixed(1) + '%';
  card.style.setProperty('--mx', x);
  card.style.setProperty('--my', y);
});

// ════════════════════════════════════════
// STATE + STORAGE
// ════════════════════════════════════════
let cfg={companyName:'Store Manager',currency:'ج.م',lowStockLimit:5};
let products=[],sales=[],purchases=[],customers=[],suppliers=[],returns=[],expenses=[],orders=[];

// LocalStorage auto-save (for demo/preview; Electron uses window.api)
const STORE_KEY='smartbulse_v1';
function saveAll(){
  const d={cfg,products,sales,purchases,customers,suppliers,returns,expenses,orders};
  try{
    localStorage.setItem(STORE_KEY,JSON.stringify(d));
    localStorage.setItem('sb_data_v1',JSON.stringify(d));
  }catch(e){}
  // Backup/restore lock (1.1.8 item 13): while a backup or restore
  // runs, localStorage still updates synchronously, but the disk
  // snapshot write is deferred until the lock lifts — otherwise a
  // save mid-backup would mix a newer disk state into a frozen
  // backup payload. backup.js flushes the pending write on unlock.
  if(globalThis.__backupLock){
    globalThis.__backupSnapshotPending=true;
  } else if(window.api?.writeLocalSnapshot){
    window.api.writeLocalSnapshot({
      products,sales,purchases,customers,suppliers,returns,expenses,orders
    })?.catch?.(e=>console.warn('local snapshot failed',e));
  }
  showAutoSave();
}
function loadLocal(){
  try{
    const d=JSON.parse(localStorage.getItem(STORE_KEY)||'{}');
    if(d.cfg) cfg=d.cfg;
    if(d.products) products=d.products;
    if(d.sales) sales=d.sales;
    if(d.purchases) purchases=d.purchases;
    if(d.customers) customers=d.customers;
    if(d.suppliers) suppliers=d.suppliers;
    if(d.returns) returns=d.returns;
    if(d.expenses) expenses=d.expenses;
    if(d.orders) orders=d.orders;
  }catch(e){}
}

let _asT;
function showAutoSave(){const el=document.getElementById('autosave');el.classList.add('show');clearTimeout(_asT);_asT=setTimeout(()=>el.classList.remove('show'),2200);}

// ════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════
const fmt=n=>parseFloat(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const curr=n=>fmt(n)+' '+(cfg.currency||'ج.م');
const td=()=>new Date().toISOString().split('T')[0];
const fdt=iso=>iso?new Date(iso).toLocaleDateString('en-US',{year:'numeric',month:'2-digit',day:'2-digit'}):'-';
const uid=()=>Date.now().toString()+Math.random().toString(36).slice(2,6);
function nextInvNum(type='sale'){
  const key='sb_inv_'+type;
  const n=(parseInt(localStorage.getItem(key)||'0'))+1;
  localStorage.setItem(key,n);
  const prefix={sale:'INV',purchase:'PUR',return:'RET'}[type]||'DOC';
  return prefix+'-'+String(n).padStart(4,'0');
}
function getInvDisplay(id,invNum){return invNum||('#'+( id?id.slice(-6):''));}
const $=id=>document.getElementById(id);
const es=(ic,txt)=>`<div class="es"><span class="es-ic">${ic}</span><p>${txt}</p></div>`;
function escHtml(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}

// CSP migration (1.1.9 §7.0): print windows used to carry an inline
// <script>window.onload=()=>{window.print()}</script> in the written
// document — a print window opened with window.open() inherits the
// opener's CSP, so the inline script would be blocked and printing
// would stop. The opener now prints instead: call this after
// pw.document.close(). The load event is the primary trigger (fonts
// and the Cairo stylesheet are loaded by then); readyState covers a
// window that already finished; the 2s fallback covers a load event
// that never fires (e.g. a hanging subresource) so the user still
// gets a print dialog instead of a dead window.
function printWindowAfterLoad(pw){
  if(!pw) return;
  var done=false;
  function go(){
    if(done) return;
    done=true;
    try{ pw.focus(); pw.print(); }catch(e){}
  }
  try{
    if(pw.document && pw.document.readyState==='complete'){ go(); return; }
    if(pw.addEventListener) pw.addEventListener('load', go);
    setTimeout(go, 2000);
  }catch(e){ setTimeout(go, 300); }
}

// ════════════════════════════════════════
// LINE ICONS — the whole UI uses these inline SVGs (Feather-style,
// 24×24, stroke = current text colour). No emoji anywhere.
// ic('name')  '<svg …>…</svg>'; unknown names fall back to a
// help-circle so a typo is visible instead of silent.
// ════════════════════════════════════════
const ICONS={
check:'<polyline points="20 6 9 17 4 12"/>',
x:'<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
plus:'<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
edit:'<path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
eye:'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
search:'<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
box:'<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
cart:'<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>',
users:'<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
user:'<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
truck:'<rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
chart:'<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>',
money:'<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
wallet:'<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
settings:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
store:'<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>',
palette:'<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
chat:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
lock:'<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
unlock:'<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
key:'<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/>',
globe:'<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
bell:'<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
sun:'<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
moon:'<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
printer:'<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
upload:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
refresh:'<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
alert:'<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
info:'<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
calendar:'<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
phone:'<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>',
mail:'<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>',
pin:'<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
building:'<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="9" y1="22" x2="9" y2="18"/><line x1="15" y1="22" x2="15" y2="18"/><line x1="9" y1="6" x2="10" y2="6"/><line x1="14" y1="6" x2="15" y2="6"/><line x1="9" y1="10" x2="10" y2="10"/><line x1="14" y1="10" x2="15" y2="10"/><line x1="9" y1="14" x2="10" y2="14"/><line x1="14" y1="14" x2="15" y2="14"/>',
factory:'<path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M17 18h1"/><path d="M12 18h1"/><path d="M7 18h1"/>',
tag:'<path d="M20.59 13.41 12 22 2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
receipt:'<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><line x1="8" y1="7" x2="16" y2="7"/><line x1="8" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="12" y2="15"/>',
file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
list:'<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
clock:'<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
arrowRight:'<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
arrowLeft:'<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
arrowUp:'<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>',
arrowDown:'<line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/>',
power:'<path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/>',
image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
folder:'<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
wrench:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
star:'<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
award:'<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>',
undo:'<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
external:'<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
save:'<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
help:'<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
grid:'<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
percent:'<line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
zap:'<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
send:'<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
filter:'<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
bulb:'<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
keyboard:'<rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6.01" y2="10"/><line x1="10" y1="10" x2="10.01" y2="10"/><line x1="14" y1="10" x2="14.01" y2="10"/><line x1="18" y1="10" x2="18.01" y2="10"/><line x1="7" y1="14" x2="17" y2="14"/>',
ruler:'<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.4 2.4 0 0 1 0-3.4l2.6-2.6a2.4 2.4 0 0 1 3.4 0z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/>',
enter:'<polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/>',
sunrise:'<path d="M17 18a5 5 0 0 0-10 0"/><line x1="12" y1="2" x2="12" y2="9"/><polyline points="4.22 10.22 5.64 11.64"/><polyline points="1 18 23 18"/><polyline points="18.36 11.64 19.78 10.22"/><line x1="23" y1="22" x2="1" y2="22"/><polyline points="8 6 12 2 16 6"/>'
};
function ic(name){
  var inner=ICONS[name]||ICONS.help;
  return '<svg class="ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+inner+'</svg>';
}
// Status dots are data, not icons: 'dot-r'/'dot-g'/… render a coloured
// dot instead of an SVG. icOrDot() picks the right one for a name
// that may be either an icon or a dot.
function icOrDot(name){
  if(!name) return '';
  if(name.indexOf('dot-')===0) return '<span class="dot '+name+'"></span>';
  return ic(name);
}

// ════════════════════════════════════════
// NAV
// ════════════════════════════════════════
document.querySelectorAll('.ni').forEach(el=>el.addEventListener('click',()=>nav(el.dataset.p)));
function nav(p){
  // store pages need the Firebase connection (admin/manager)
  if((p==='templates'||p==='feedback'||p==='incomplete'||p==='team')&&(!window.StoreFB||!window.StoreFB.state.connected)){
    toast('سجّل دخول المتجر الأول من شاشة الدخول','err'); return;
  }

  // animate out current page
  const current=document.querySelector('.pg:not(.hidden)');
  if(current){
    current.classList.add('pg-leave');
    setTimeout(()=>{
      current.classList.add('hidden');
      current.classList.remove('pg-leave');
      showPage(p);
    },160);
  } else {
    showPage(p);
  }
}

function showPage(p){
  document.querySelectorAll('.pg').forEach(x=>x.classList.add('hidden'));
  document.querySelectorAll('.ni').forEach(x=>x.classList.remove('active'));
  const pg=$('pg-'+p);
  if(pg){
    pg.classList.remove('hidden');
    void pg.offsetWidth; // reflow trigger
    pg.style.animation='none';
    requestAnimationFrame(()=>{
      pg.style.animation='';
      staggerRows(pg);
    });
  }
  const ni=document.querySelector(`[data-p="${p}"]`);if(ni)ni.classList.add('active');
  ({dashboard:rDash,inventory:rProductsMerged,sales:rSales,purchases:rPurchs,customers:rCusts,suppliers:rSups,returns:rRets,profits:()=>{calcPr();},debts:rDebts,expenses:rExps,settings:applyCfg,updates:renderUpdatesPage,orders:()=>{ if(storeOrdersSource==='store'){ rStoreOrders(); runStoreSweep(); } else rOrders(); },activitylog:rFullActLog,shortcuts:renderShortcutsPage,team:rTeam,templates:rStoreTemplates,feedback:rStoreFeedback,incomplete:rIncompleteOrders,'website-categories':rWebsiteCategories,'website-homepage':()=>{ renderWebsiteSettings(true); renderStoreTexts(); },'website-preview':()=>{ reloadWebsitePreview(); }})[p]?.();
  // 1.1.9 Item 6: navigating behind an open drawer refreshes its
  // context chip (page label + quick questions).
  try{ if(typeof refreshAiContext==='function') refreshAiContext(); }catch(e){}
}

// ════════════════════════════════════════
// STAGGERED ROWS
// ════════════════════════════════════════
// Standing rule (AGENTS.md 2026-11-21): every list enters with the
// stagger, replaying on view re-open AND as items scroll into view,
// in BOTH directions — scrolling up must not show items as one solid
// block. Page open alone is not enough: rows below the fold would
// otherwise finish their entrance off-screen and sit static.
// With an IntersectionObserver the rows start paused and play when
// they enter the viewport; re-entering (down or up) restarts the
// entrance from the start. Without an observer the rows play once
// at open, exactly as before. One shared observer: each page open
// disconnects it and observes the new page's rows only (rows from a
// previous page are detached and never fire again).
let staggerObserver=null;
let staggerSeen=null;
function staggerRows(container){
  const rows=[...(container||document).querySelectorAll('tbody tr')];
  rows.forEach((tr,i)=>{
    tr.style.animationDelay=`${i*28}ms`;
    tr.style.animationFillMode='both';
  });
  if(typeof IntersectionObserver==='undefined') return;
  if(!staggerSeen) staggerSeen=new WeakSet();
  rows.forEach((tr)=>{ tr.style.animationPlayState='paused'; });
  if(!staggerObserver){
    staggerObserver=new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        const tr=en.target;
        if(!en.isIntersecting) return;
        if(staggerSeen.has(tr)){
          // Re-entry, either direction: restart the entrance.
          tr.style.animation='none';
          void tr.offsetWidth;
          tr.style.animation='';
        }
        tr.style.animationPlayState='running';
        staggerSeen.add(tr);
      });
    },{threshold:0.01});
  }
  staggerObserver.disconnect();
  rows.forEach(function(tr){ staggerObserver.observe(tr); });
}

// ════════════════════════════════════════
// RIPPLE EFFECT
// ════════════════════════════════════════
document.addEventListener('click',e=>{
  const btn=e.target.closest('.btn,.ra,.ni');
  if(!btn) return;
  const circle=document.createElement('span');
  const diameter=Math.max(btn.clientWidth,btn.clientHeight);
  const rect=btn.getBoundingClientRect();
  // color: white for dark buttons, accent-tinted for light
  const isDark=btn.classList.contains('btn-p')||btn.classList.contains('active');
  circle.className='ripple';
  circle.style.cssText=`
    width:${diameter}px;height:${diameter}px;
    left:${e.clientX-rect.left-diameter/2}px;
    top:${e.clientY-rect.top-diameter/2}px;
    background:${isDark?'rgba(255,255,255,.22)':'rgba(10,132,255,.14)'};
  `;
  btn.querySelector('.ripple')?.remove();
  btn.appendChild(circle);
  setTimeout(()=>circle.remove(),550);
});



// ════════════════════════════════════════
// FAB
// ════════════════════════════════════════
let fabOpen=false;
function toggleFab(){fabOpen=!fabOpen;$('fabMenu').classList.toggle('open',fabOpen);$('fabBg').classList.toggle('open',fabOpen);$('fabBtn').textContent=fabOpen?'':'＋';$('fabBtn').style.transform=fabOpen?'scale(1.1) rotate(45deg)':'';}
function closeFab(){fabOpen=false;$('fabMenu').classList.remove('open');$('fabBg').classList.remove('open');$('fabBtn').textContent='＋';$('fabBtn').style.transform='';}
const statusLabel=()=>({pending:t('status_pending'),shipped:t('status_shipped'),delivered:t('status_delivered'),late:t('status_late'),delayed:t('status_delayed')});
const statusClass={pending:'ds-pend',shipped:'ds-ship',delivered:'ds-done',late:'ds-late',delayed:'ds-delay'};

// ════════════════════════════════════════
// MODALS
// ════════════════════════════════════════
function closeM(id){$(id).classList.add('hidden');}
// 1.1.8 item 14: one Esc path for every overlay, top layer first —
// one press closes exactly one layer, never all of them at once.
// Order: menus popup, Spotlight, confirm dialog (a close without the
// confirm button counts as a refusal), tour, topmost modal, FAB /
// notifications, shortcuts overlay. Nothing happens when no layer
// is open. Returns true when it closed something.
// Open-state is read from JS flags and from the open-modals list,
// never from a bare getElementById: stub-DOM worlds fabricate an
// element for any id, so a class check there would read "open" for
// a layer that was never shown.
function closeTopLayer(){
  if(window.Menus&&window.Menus.closeTopPopup&&window.Menus.closeTopPopup()) return true;
  if(typeof spotlightOpen!=='undefined'&&spotlightOpen){ closeSpotlight(); return true; }
  var open=[];
  try{ open=document.querySelectorAll('.mo:not(.hidden)')||[]; }catch(e){ open=[]; }
  var find=function(id){ for(var i=0;i<open.length;i++){ if(open[i]&&open[i].id===id) return open[i]; } return null; };
  // 1.1.12 group 7: the delete dialog paints ABOVE the generic confirm
  // (both at the top z-index, DOM order decides), so Esc closes it first.
  var md=find('mDeleteConfirm');
  if(md){
    if(typeof closeDeleteConfirm==='function') closeDeleteConfirm(false);
    else { if(typeof _deleteConfirmReject==='function') _deleteConfirmReject(); md.classList.add('hidden'); }
    return true;
  }
  var mc=find('mConfirm');
  if(mc){
    mc.classList.add('hidden');
    if(typeof rejectConfirm==='function') rejectConfirm();
    else if(typeof _confirmReject==='function') _confirmReject();
    return true;
  }
  try{
    if(typeof App!=='undefined'&&App.auth&&typeof App.auth.isTourActive==='function'&&App.auth.isTourActive()){
      App.auth.endTour(true); return true;
    }
  }catch(e){}
  // N7: the daily summary closes through closeDailySummary() (which
  // blurs the focused button), not through the generic hide — Esc
  // must match the Enter path, not leave focus on a hidden button.
  if(open&&open.length){
    var top=open[open.length-1];
    if(top&&top.id==='mDailySummary'&&typeof closeDailySummary==='function'){ closeDailySummary(); return true; }
    // Hide the element itself, not closeM(top.id): a stub-world
    // modal may have no id, and closeM would fabricate a new one.
    if(top&&top.classList) top.classList.add('hidden');
    return true;
  }
  if(typeof fabOpen!=='undefined'&&fabOpen){ closeFab(); return true; }
  try{
    if(typeof App!=='undefined'&&App.diagnostics&&typeof App.diagnostics.isNotifOpen==='function'&&App.diagnostics.isNotifOpen()){
      if(typeof App.diagnostics.hideNotifPanel==='function') App.diagnostics.hideNotifPanel();
      else $('notifPanel').classList.add('hidden');
      return true;
    }
  }catch(e){}
  if(typeof isKbOverlayOpen==='function'&&isKbOverlayOpen()){
    if(typeof closeKbOverlay==='function') closeKbOverlay();
    else $('kbOverlay').classList.add('hidden');
    return true;
  }
  // 1.1.9 Item 6: the AI drawer is the lowest layer — Esc closes it
  // only when nothing else is open.
  if(typeof isAiDrawerOpen==='function'&&isAiDrawerOpen()){
    if(typeof closeAssistant==='function') closeAssistant();
    return true;
  }
  return false;
}
// 1.1.8 item 7: a backdrop click on the confirm modal rejects the
// pending confirmAction (same as the Cancel button) — before this fix
// the modal hid while its promise hung forever.
document.querySelectorAll('.mo').forEach(el=>el.addEventListener('click',e=>{if(e.target===el){if(el.id==='mConfirm'){ if(typeof rejectConfirm==='function') rejectConfirm(); else if(typeof _confirmReject==='function')_confirmReject(); }if(el.id==='mDeleteConfirm'&&typeof _deleteConfirmReject==='function')_deleteConfirmReject();el.classList.add('hidden');}}));
// 1.1.9 item 1 (D3): diagnostics for close failures ONLY —
// never on every keypress, or the log would spam. Payload: the
// shortcut, the focus at the moment of failure, the result, and
// the exception message when one was thrown. logActivity is a
// no-op without a signed-in store identity, so this is safe in
// stub worlds too.
function logShortcutDiagnostics(shortcut, result, exceptionMsg){
  try{
    if(typeof logActivity!=='function') return;
    var ae=null;
    try{ ae=document.activeElement; }catch(e){}
    var fields={ shortcut: shortcut, activeTag: (ae&&ae.tagName)||'body', activeId: (ae&&ae.id)||'', result: result };
    if(exceptionMsg) fields.exception=String(exceptionMsg);
    var detail = result==='on-task' ? 'Enter على صف مهمة — التفعيل الأصلي يعمل' : (shortcut==='Esc' ? 'Esc فشل يقفل طبقة مفتوحة' : (shortcut==='Enter' ? 'Enter فشل يقفل ملخص اليوم' : 'اختصار فشل: '+shortcut));
    logActivity('shortcut-diagnostics', detail, { fields: fields });
  }catch(e){}
}
// 1.1.9 item 1 (§10.3): how many layers are open, read from the
// same seven signals closeTopLayer() reads — never by calling it
// or by reading its return value. One layer closing is a success
// (2→1 is the correct J5 behaviour), so failure is strictly
// "something was open and the count did not move at all".
function countOpenLayers(){
  var n=0;
  try{ if(window.Menus&&window.Menus.hasOpenPopup&&window.Menus.hasOpenPopup()) n++; }catch(e){}
  try{ if(typeof spotlightOpen!=='undefined'&&spotlightOpen) n++; }catch(e){}
  try{ if(typeof App!=='undefined'&&App.auth&&typeof App.auth.isTourActive==='function'&&App.auth.isTourActive()) n++; }catch(e){}
  try{ var open=document.querySelectorAll('.mo:not(.hidden)')||[]; n+=open.length; }catch(e){}
  try{ if(typeof fabOpen!=='undefined'&&fabOpen) n++; }catch(e){}
  try{ if(typeof App!=='undefined'&&App.diagnostics&&typeof App.diagnostics.isNotifOpen==='function'&&App.diagnostics.isNotifOpen()) n++; }catch(e){}
  try{ if(typeof isKbOverlayOpen==='function'&&isKbOverlayOpen()) n++; }catch(e){}
  return n;
}
document.addEventListener('keydown',e=>{
  // 1.1.9 item 1: the Esc branch itself changed (count before/after
  // + a diagnostics line on failure only) — closeTopLayer() and its
  // order did not. An idle Esc (nothing open) is not a failure.
  if(e.key==='Escape'){
    var openBefore=countOpenLayers();
    var escErr=null;
    try{ closeTopLayer(); }catch(err){ escErr=err; }
    var openAfter=countOpenLayers();
    if(escErr) logShortcutDiagnostics('Esc','exception',escErr&&escErr.message);
    else if(openBefore>0&&openAfter===openBefore) logShortcutDiagnostics('Esc','not-closed');
  }
  // 1.1.8 item 8: Enter closes the daily summary when its "start"
  // button has the focus (or the focus is on the modal body). A
  // focused task row is left alone: the button's own Enter fires
  // its link instead of closing the modal.
  if(e.key==='Enter'){
    var openMods=[];
    try{ openMods=document.querySelectorAll('.mo:not(.hidden)')||[]; }catch(err){ openMods=[]; }
    var sumOpen=false;
    for(var mi=0;mi<openMods.length;mi++){ if(openMods[mi]&&openMods[mi].id==='mDailySummary'){ sumOpen=true; break; } }
    if(sumOpen){
      var t=e.target;
      var onTask=t&&t.closest?t.closest('[data-task]'):null;
      if(!onTask&&(t===$('dailyStartBtn')||t===document.body)){
        e.preventDefault();
        try{
          if(typeof closeDailySummary==='function') closeDailySummary();
          else closeM('mDailySummary');
        }catch(err){ logShortcutDiagnostics('Enter','exception',err&&err.message); }
      } else if(onTask){
        // 1.1.10 item 8 (G8): the branch deliberately leaves the
        // native button activation alone — log the state so the
        // field log can arbitrate whether Enter reached the row.
        // (logShortcutDiagnostics reads document.activeElement,
        // which is the focused row for a keydown — the same
        // element this branch tested via e.target.)
        logShortcutDiagnostics('Enter','on-task');
      } else {
        // 1.1.9 item 1 (D3): the summary stayed open and the focus
        // was somewhere else — log the focus so the field check
        // (U2) is decided by data, not by a verbal report.
        logShortcutDiagnostics('Enter','not-closed');
      }
    }
  }
  // 1.1.9 item 1: Ctrl+K / Ctrl+P match by physical key (e.code)
  // through the registry, so they work on any keyboard layout.
  // Scope 'h1': this handler only dispatches its own rows.
  if(typeof matchShortcut==='function'){
    var row1=matchShortcut(e,{_gPressed:false});
    if(row1&&row1.scope==='h1'&&row1.action) dispatchShortcut(row1,e);
  }
});

// ════════════════════════════════════════
// SPOTLIGHT SEARCH
// ════════════════════════════════════════
let spIdx=-1;
let spotlightOpen=false;
function openSpotlight(){
  $('spotlight').classList.remove('hidden');
  spotlightOpen=true;
  $('spInput').value='';
  spSearch('');
  setTimeout(()=>$('spInput').focus(),50);
}
function closeSpotlight(){
  $('spotlight').classList.add('hidden');
  spotlightOpen=false;
  spIdx=-1;
}
// 1.1.9 item 1: Ctrl+P prints only from the sales page — the old
// handler's guard, extracted so the dispatcher can call it by
// name. Returns true when it printed.
function printSalesPage(){
  const activeNi=document.querySelector('.ni.active');
  if(activeNi?.dataset.p==='sales'){ window.print(); return true; }
  return false;
}
$('spotlight').addEventListener('click',e=>{if(e.target.id==='spotlight')closeSpotlight();});

// 1.1.8 item 14: Arabic-insensitive matching for Spotlight —
// diacritics and tatweel are dropped, hamza forms collapse to bare
// alef, alef maksura to yeh, teh marbuta to heh (search-only: the
// teh/heh merge can false-positive, e.g. "مدرسه" also finds
// "مدرسة", which is accepted for search).
function normalizeArabic(s){
  return String(s||'').toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g,'')
    .replace(/[\u0623\u0625\u0622\u0671]/g,'\u0627')
    .replace(/\u0624/g,'\u0648')
    .replace(/\u0626/g,'\u064A')
    .replace(/\u0649/g,'\u064A')
    .replace(/\u0629/g,'\u0647');
}
// Phone matching in one form: digits only, a leading 20 country
// code folded back to the local 01 form. Prefers the factory's
// normalizeEgyptianMobile when it is loaded.
function normalizePhone(s){
  var F=(typeof window!=='undefined'&&window.StoreFBFactory)?window.StoreFBFactory:null;
  if(F&&typeof F.normalizeEgyptianMobile==='function'){
    try{ return F.normalizeEgyptianMobile(s); }catch(e){}
  }
  var digits=String(s||'').replace(/\D/g,'');
  if(digits.length===12&&digits.indexOf('20')===0) return '0'+digits.slice(2);
  return digits;
}

function spSearch(q){
  spIdx=-1;
  const ql=normalizeArabic(q).trim();
  const qp=normalizePhone(q);
  const res=[];
  const hasQ=!!ql;

  // Page keywords: Arabic + English, one explicit string per page
  // (same pattern as the old five). Capped at 8, never unbounded.
  const pages=[
    {k:'dashboard لوحة التحكم الرئيسية',page:'dashboard',ico:'chart',ar:'لوحة التحكم',en:'Dashboard'},
    {k:'sales مبيعات فواتير بيع',page:'sales',ico:'cart',ar:'فواتير البيع',en:'Sales'},
    {k:'inventory مخزون منتجات موقع',page:'inventory',ico:'box',ar:'المنتجات',en:'Inventory'},
    {k:'orders طلبات توصيل',page:'orders',ico:'truck',ar:'الطلبات',en:'Orders'},
    {k:'incomplete ناقصة طلبات غير مكتملة مسودات',page:'incomplete',ico:'phone',ar:'طلبات ناقصة',en:'Incomplete orders'},
    {k:'customers عملاء',page:'customers',ico:'user',ar:'العملاء',en:'Customers'},
    {k:'suppliers موردون',page:'suppliers',ico:'truck',ar:'الموردون',en:'Suppliers'},
    {k:'returns مرتجعات',page:'returns',ico:'undo',ar:'المرتجعات',en:'Returns'},
    {k:'profits أرباح تقارير',page:'profits',ico:'money',ar:'الأرباح',en:'Profits'},
    {k:'debts ديون مستحقة',page:'debts',ico:'dot-r',ar:'الديون',en:'Debts'},
    {k:'expenses مصروفات',page:'expenses',ico:'wallet',ar:'المصروفات',en:'Expenses'},
    {k:'purchases مشتريات فواتير شراء',page:'purchases',ico:'box',ar:'فواتير الشراء',en:'Purchases'},
    {k:'templates قوالب المتجر',page:'templates',ico:'grid',ar:'قوالب المتجر',en:'Store templates'},
    {k:'feedback شكاوى اقتراحات رسائل',page:'feedback',ico:'chat',ar:'الشكاوى والاقتراحات',en:'Feedback'},
    {k:'website-categories فئات الموقع اقسام',page:'website-categories',ico:'grid',ar:'فئات الموقع',en:'Website categories'},
    {k:'website-homepage الرئيسية والتصميم',page:'website-homepage',ico:'grid',ar:'الرئيسية والتصميم',en:'Homepage & design'},
    {k:'website-preview معاينة الموقع',page:'website-preview',ico:'grid',ar:'معاينة الموقع',en:'Website preview'},
    {k:'settings إعدادات',page:'settings',ico:'grid',ar:'الإعدادات',en:'Settings'},
    {k:'updates تحديثات إصدار جديد',page:'updates',ico:'grid',ar:'التحديثات',en:'Updates'},
    {k:'team فريق صلاحيات أعضاء',page:'team',ico:'users',ar:'الفريق',en:'Team'},
    {k:'activitylog سجل النشاط',page:'activitylog',ico:'grid',ar:'سجل النشاط',en:'Activity log'},
    {k:'shortcuts اختصارات لوحة مفاتيح كيبورد',page:'shortcuts',ico:'keyboard',ar:'الاختصارات',en:'Shortcuts'},
  ];
  pages.forEach(function(p){
    if(!hasQ||normalizeArabic(p.k).includes(ql)) res.push({type:'nav',ico:p.ico,name:isArabic?p.ar:p.en,sub:'',page:p.page});
  });
  const navRes=res.splice(0,8);
  res.length=0;
  res.push.apply(res,navRes);

  // Store orders: id, customer name, phone, status. Name and phone
  // only in the subtitle — never the full address. The customer is
  // read through storeCust() (js/customers.js): live orders carry
  // FLAT customerName/customerPhone (manual PC, Flutter, website) —
  // a nested o.customer block exists only on old orders, so reading
  // it alone finds no real order by name/phone (B1). Status matches
  // on the English status and on the Arabic status label.
  if(hasQ) (typeof storeOrders!=='undefined'?storeOrders:[]).filter(function(o){
    var c=(typeof storeCust==='function')?storeCust(o):(o.customer||{});
    var stLbl=(typeof STORE_STATUS_LABEL!=='undefined'&&STORE_STATUS_LABEL)?(STORE_STATUS_LABEL[o.status||'new']||''):'';
    return String(o.id||'').toLowerCase().includes(ql)
      || normalizeArabic(c.name||'').includes(ql)
      || (qp&&normalizePhone(c.phone||'').includes(qp))
      || normalizeArabic(stLbl).includes(ql)
      || String(o.status||'').toLowerCase().includes(ql);
  }).slice(0,5).forEach(function(o){
    var c=(typeof storeCust==='function')?storeCust(o):(o.customer||{});
    res.push({type:'storeOrder',ico:'truck',name:'#'+String(o.id||'').slice(-6)+' — '+(c.name||'—'),sub:((o.status||'new')+' · '+curr(o.amountDue!=null?o.amountDue:(o.total||0))),page:'orders'});
  });

  // Incomplete drafts: name / phone.
  if(hasQ) (typeof storeDrafts!=='undefined'?storeDrafts:[]).filter(function(d){
    return normalizeArabic(d.name||'').includes(ql)
      || (qp&&normalizePhone(d.phone||'').includes(qp));
  }).slice(0,5).forEach(function(d){
    res.push({type:'draft',ico:'phone',name:d.name||'—',sub:(d.phone||'')+((d.cart||[]).length?' · '+(d.cart||[]).length+' صنف':''),page:'incomplete'});
  });

  // customers
  if(hasQ) customers.filter(c=>normalizeArabic(c.name||'').includes(ql)||(qp&&normalizePhone(c.phone||'').includes(qp))).slice(0,4)
    .forEach(c=>res.push({type:'customer',ico:'user',name:c.name,sub:c.phone||c.email||'',page:'customers'}));

  // products: local + store products, by name or code — deduped by
  // id (a matched product shows once, with the local subtitle, like
  // the merged list). Still per-product results, capped 4 + 4
  // before the dedupe.
  if(hasQ){
    const seenProdIds = new Set();
    products.filter(p=>normalizeArabic(p.name||'').includes(ql)||String(p.code||'').toLowerCase().includes(ql)).slice(0,4)
      .forEach(p=>{ seenProdIds.add(String(p.id)); res.push({type:'product',ico:'tag',name:p.name,sub:`${p.stock||0} ${p.unit||'قطعة'} — ${curr(p.price)}`,page:'inventory'}); });
    (typeof storeProducts!=='undefined'?storeProducts:[]).filter(p=>normalizeArabic(p.name||'').includes(ql)||String(p.code||p.sku||'').toLowerCase().includes(ql)).slice(0,4)
      .forEach(p=>{ if(!seenProdIds.has(String(p.id))) res.push({type:'product',ico:'tag',name:p.name,sub:`${p.stock||0} — ${curr(p.price||0)}`,page:'inventory'}); });
  }

  // sales invoices
  if(hasQ) sales.filter(s=>String(s.id||'').includes(q)||normalizeArabic(s.customerName||'').includes(ql)).slice(0,3)
    .forEach(s=>res.push({type:'invoice',ico:'receipt',name:`فاتورة #${String(s.id||'').slice(-6)}`,sub:`${s.customerName||'نقدي'} — ${curr(s.total)}`,page:'sales'}));

  // suppliers
  if(hasQ) suppliers.filter(s=>normalizeArabic(s.name||'').includes(ql)||(qp&&normalizePhone(s.phone||'').includes(qp))).slice(0,4)
    .forEach(s=>res.push({type:'supplier',ico:'truck',name:s.name,sub:s.phone||'',page:'suppliers'}));

  const typeLabel={nav:isArabic?'صفحات':'Pages',storeOrder:isArabic?'طلبات متجر':'Store orders',draft:isArabic?'طلبات ناقصة':'Incomplete',customer:isArabic?'عملاء':'Customers',product:isArabic?'منتجات':'Products',invoice:isArabic?'فواتير':'Invoices',supplier:isArabic?'موردين':'Suppliers'};
  const groups={};
  res.forEach(r=>{(groups[r.type]=groups[r.type]||[]).push(r);});

  let html='';
  if(!res.length){html=`<div class="sp-empty">${isArabic?'لا توجد نتائج لـ"'+q+'"':'No results for "'+q+'"'}</div>`;}
  else{
    Object.entries(groups).forEach(([type,items])=>{
      html+=`<div class="sp-section">${typeLabel[type]||type}</div>`;
      items.forEach((item,i)=>{
        html+=`<div class="sp-item" data-page="${item.page}" data-eh-click="spGo" data-a0="${item.page}">
          <div class="sp-ico">${ic(item.ico)}</div>
          <div class="sp-info"><div class="sp-name">${item.name}</div>${item.sub?`<div class="sp-sub">${item.sub}</div>`:''}</div>
          <span class="sp-tag">${typeLabel[item.type]||''}</span>
        </div>`;
      });
    });
  }
  $('spResults').innerHTML=html;
}

function spKey(e){
  const items=[...$('spResults').querySelectorAll('.sp-item')];
  if(!items.length) return;
  if(e.key==='ArrowDown'){e.preventDefault();spIdx=Math.min(spIdx+1,items.length-1);}
  else if(e.key==='ArrowUp'){e.preventDefault();spIdx=Math.max(spIdx-1,0);}
  else if(e.key==='Enter'){e.preventDefault();if(spIdx>=0)items[spIdx].click();else if(items.length)items[0].click();return;}
  items.forEach((el,i)=>el.classList.toggle('sp-sel',i===spIdx));
  if(spIdx>=0)items[spIdx].scrollIntoView({block:'nearest'});
}

function spGo(page){
  closeSpotlight();
  nav(page);
}

// ════════════════════════════════════════
// STAT CARD MOUSE TRACKING
// ════════════════════════════════════════
document.addEventListener('mousemove',e=>{
  const card=e.target.closest('.sc');
  if(!card) return;
  const rect=card.getBoundingClientRect();
  const x=((e.clientX-rect.left)/rect.width*100).toFixed(1)+'%';
  const y=((e.clientY-rect.top)/rect.height*100).toFixed(1)+'%';
  card.style.setProperty('--mx',x);
  card.style.setProperty('--my',y);
});

// ════════════════════════════════════════
// DRAG & DROP — DASHBOARD CARDS
// ════════════════════════════════════════
let _dragSrc=null;
function initDragDrop(){
  const grid=$('dStats'); if(!grid) return;
  const cards=[...grid.querySelectorAll('.sc')];
  cards.forEach(card=>{
    card.setAttribute('draggable','true');
    // add drag handle
    if(!card.querySelector('.drag-handle')){
      const h=document.createElement('div');
      h.className='drag-handle'; h.textContent='⠿'; h.title='اسحب لإعادة الترتيب';
      card.appendChild(h);
    }
    card.addEventListener('dragstart',e=>{
      _dragSrc=card;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed='move';
    });
    card.addEventListener('dragend',()=>{
      card.classList.remove('dragging');
      grid.querySelectorAll('.sc').forEach(c=>c.classList.remove('drag-over'));
      _dragSrc=null;
    });
    card.addEventListener('dragover',e=>{
      e.preventDefault();
      if(card!==_dragSrc) card.classList.add('drag-over');
    });
    card.addEventListener('dragleave',()=>card.classList.remove('drag-over'));
    card.addEventListener('drop',e=>{
      e.preventDefault();
      card.classList.remove('drag-over');
      if(!_dragSrc||_dragSrc===card) return;
      // swap positions
      const cards=[...grid.querySelectorAll('.sc')];
      const si=cards.indexOf(_dragSrc), di=cards.indexOf(card);
      if(si<di) grid.insertBefore(_dragSrc,card.nextSibling);
      else grid.insertBefore(_dragSrc,card);
    });
  });
}

// ════════════════════════════════════════
// SPARKLINES IN STAT CARDS
// ════════════════════════════════════════
function addSparklines(){
  const grid=$('dStats'); if(!grid) return;
  const cards=[...grid.querySelectorAll('.sc')];
  // generate 7-day sparkline data per card based on real sales data
  const today=new Date();
  const weekSales=Array.from({length:7},(_,i)=>{
    const d=new Date(today); d.setDate(d.getDate()-(6-i));
    const k=d.toISOString().split('T')[0];
    return sales.filter(s=>s.date?.startsWith(k)).reduce((a,s)=>a+(s.total||0),0);
  });
  const cardData=[
    weekSales,
    weekSales.map((v,i)=>weekSales.slice(0,i+1).reduce((a,b)=>a+b,0)), // cumulative
    weekSales.map(v=>v*0.3+Math.random()*v*0.1),
    Array.from({length:7},(_,i)=>products.length+i*0.5),
    weekSales.map(v=>v>0?1:0),
    Array.from({length:7},(_,i)=>customers.length+i*0.3),
  ];
  const colors=['#007AFF','#30D158','#FFD60A','#5E5CE6','#FF453A','#64D2FF'];

  cards.forEach((card,ci)=>{
    const existing=card.querySelector('.sc-spark');
    if(existing) existing.remove();
    const data=cardData[ci%cardData.length]||weekSales;
    const mx=Math.max(...data,1);
    const W=200,H=40,pad=2;
    const pts=data.map((v,i)=>[
      pad+(i/(data.length-1||1))*(W-pad*2),
      H-pad-(v/mx)*(H-pad*2)
    ]);
    let path='M '+pts[0][0]+' '+pts[0][1];
    for(let i=1;i<pts.length;i++){
      const cx=(pts[i-1][0]+pts[i][0])/2;
      path+=` C ${cx} ${pts[i-1][1]},${cx} ${pts[i][1]},${pts[i][0]} ${pts[i][1]}`;
    }
    const fill=path+` L ${pts[pts.length-1][0]} ${H} L ${pts[0][0]} ${H} Z`;
    const c=colors[ci%colors.length];
    const spark=document.createElement('div');
    spark.className='sc-spark';
    spark.innerHTML=`<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none">
      <defs><linearGradient id="sg${ci}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${c}" stop-opacity=".5"/>
        <stop offset="100%" stop-color="${c}" stop-opacity="0"/>
      </linearGradient></defs>
      <path d="${fill}" fill="url(#sg${ci})"/>
      <path d="${path}" fill="none" stroke="${c}" stroke-width="1.5"/>
    </svg>`;
    card.appendChild(spark);
  });
}

// ════════════════════════════════════════
// QUICK EDIT — DOUBLE CLICK TABLE CELLS
// ════════════════════════════════════════
function enableQuickEdit(tbodyId, fields, saveCallback){
  const tbody=$(tbodyId); if(!tbody) return;
  // 1.1.9 item 5: one listener per tbody, ever — initQuickEdits runs
  // on every render, and the tbody itself survives renders (only its
  // rows are rebuilt), so the guard lives on the tbody.
  try{
    if(tbody.dataset&&tbody.dataset.qeBound) return;
    if(tbody.dataset) tbody.dataset.qeBound='1';
  }catch(e){}
  tbody.addEventListener('dblclick',e=>{
    // 1.1.9 item 5: the field lives on the element itself — a span
    // inside a shared merged cell, or the td itself for customers.
    // Selecting td[data-field] would read the whole shared cell
    // (both halves) and the commit would wipe the sibling span.
    // data-field must NOT be on a merged <td> at all.
    const t=e.target;
    const el=t&&t.closest?t.closest('[data-field]'):null;
    if(!el) return;
    const field=el.dataset&&el.dataset.field;
    const rowId=el.closest('tr')?.dataset.id;
    if(!field||!rowId) return;
    // fields is the allowlist of editable fields.
    if(Array.isArray(fields)&&fields.length&&fields.indexOf(field)===-1) return;
    const original=el.textContent.trim();
    const inp=document.createElement('input');
    inp.className='qe-input';
    inp.value=original;
    inp.style.width=Math.max(el.offsetWidth-12,60)+'px';
    // The input occupies the element's own box, not the cell's: a
    // span is replaced in place (its sibling half stays untouched),
    // while a td IS the cell, so the input goes inside it as before
    // (customers keep the old behaviour exactly).
    const isCell=el.tagName==='TD'||el.tagName==='TH';
    let parent=null, next=null;
    if(isCell){
      el.textContent='';
      el.appendChild(inp);
    }else{
      parent=el.parentNode;
      next=el.nextSibling;
      if(!parent) return;
      parent.insertBefore(inp,el);
      parent.removeChild(el);
    }
    inp.focus(); inp.select();
    let done=false;
    const restore=()=>{
      if(done) return; done=true;
      const val=inp.value.trim();
      el.textContent=val||original;
      if(isCell){
        if(inp.parentNode) inp.parentNode.removeChild(inp);
      }else if(inp.parentNode){
        inp.parentNode.insertBefore(el,next);
        inp.parentNode.removeChild(inp);
      }else if(parent){
        parent.appendChild(el);
      }
      if(val&&val!==original) saveCallback(rowId,field,val);
    };
    inp.addEventListener('blur',restore);
    inp.addEventListener('keydown',e2=>{
      if(e2.key==='Enter'){e2.preventDefault();inp.blur();}
      // 1.1.8 item 14: Esc cancels the edit only — it must not
      // bubble up to closeTopLayer() and close the modal as well.
      if(e2.key==='Escape'){e2.stopPropagation();inp.value=original;inp.blur();}
    });
  });
}

function initQuickEdits(){
  // Products quick edit
  enableQuickEdit('pList',['name','price','stock'],(id,field,val)=>{
    const p=products.find(x=>x.id===id); if(!p) return;
    // 1.1.8 item 17: the old value is read BEFORE the assignment —
    // quick edit never goes through saveProd, so this is the only
    // place a price change here can be recorded.
    const oldVal=(field==='price')?p.price:undefined;
    if(field==='price'||field==='stock') p[field]=parseFloat(val)||0;
    else p[field]=val;
    saveAll(); toast(`${icOrDot('check')} تم تحديث ${field==='name'?'الاسم':field==='price'?'السعر':'المخزون'}`);
    logActivity('تعديل سريع',`منتج @${id}`);
    if(field==='price'&&typeof recordPriceChange==='function'){
      try { recordPriceChange({ productId: id, productName: p.name, field: 'price', from: oldVal, to: p.price, source: 'quick-edit' }); } catch (e) {}
    }
  });
  // Customers quick edit
  enableQuickEdit('cList',['name','phone','email'],(id,field,val)=>{
    const c=customers.find(x=>x.id===id); if(!c) return;
    c[field]=val;
    saveAll(); SFX.success();toast('تم تحديث بيانات العميل');
    logActivity('تعديل سريع',`عميل @${id}`);
  });
}

// ════════════════════════════════════════
// KEYBOARD SHORTCUTS
// ════════════════════════════════════════
// 1.1.9 item 1: run a registry row's action. 'arm' arms the G
// sequence for 1s; {call} names a global function; {nav} navigates
// (and disarms). An unknown call name fails loudly — diagnostics
// plus a throw — never a silent no-op. Esc/Enter rows (action
// null) are never dispatched; their branches live in the first
// handler. ev is the key event when one is available: Ctrl+K
// always prevents the browser default, Ctrl+P only when it
// actually printed (1.1.8 behaviour outside the sales page was
// the browser's own print dialog).
function dispatchShortcut(row, ev){
  if(!row||!row.action) throw new Error('shortcut has no dispatchable action: '+((row&&row.desc)||'?'));
  if(row.action==='arm'){
    _gPressed=true;
    clearTimeout(_gTimer);
    _gTimer=setTimeout(()=>{ _gPressed=false; },1000);
    return;
  }
  if(row.action.call){
    var fn=null;
    try{ fn=globalThis[row.action.call]; }catch(e){ fn=null; }
    if(typeof fn!=='function'){
      logShortcutDiagnostics((row.keys||[]).join('+')||row.action.call,'unknown-action');
      throw new Error('unknown shortcut action: '+row.action.call);
    }
    if(row.action.call==='openSpotlight'&&ev&&typeof ev.preventDefault==='function') ev.preventDefault();
    var out=fn();
    if(row.action.call==='printSalesPage'&&out&&ev&&typeof ev.preventDefault==='function') ev.preventDefault();
    return out;
  }
  if(row.action.nav){
    nav(row.action.nav);
    _gPressed=false; clearTimeout(_gTimer);
    return;
  }
  throw new Error('unknown shortcut action shape: '+JSON.stringify(row.action));
}

let _gPressed=false, _gTimer=null;
document.addEventListener('keydown',e=>{
  // 1.1.9 item 1: the lookup runs first and the armed-state check
  // runs BEFORE the overlay guard (B-R9-1) — Ctrl+K opens the
  // Spotlight in the first handler and sets spotlightOpen
  // synchronously, so a guard-first order would never reach the
  // disarm and G would stay armed until the timer. A single 'h2'
  // row matched while armed (N / Shift+P / Shift+C / ؟) runs and
  // leaves the arming in place (1.1.8 behaviour, preserved); a
  // codes row navigates and disarms (in dispatchShortcut); anything
  // else — including 'h1' rows like Ctrl+K — disarms.
  var row=(typeof matchShortcut==='function')?matchShortcut(e,{_gPressed:_gPressed}):null;
  if(_gPressed&&(!row||row.scope!=='h2')){ _gPressed=false; clearTimeout(_gTimer); }
  if(row&&row.scope!=='h2') row=null;
  // 1.1.10 item 8: a blocked ARMED SEQUENCE is logged once, with
  // its own reason. Single letters — even armed — never log, or
  // ordinary typing would spam the log; a null row logs nothing.
  // (row.match.codes is what makes it a sequence; the label format
  // 'G+T' comes from the unknown-action site above.)
  function logBlocked(result){
    if(row&&row.match&&row.match.codes) logShortcutDiagnostics((row.keys||[]).join('+'),result);
  }
  // skip if typing in input/textarea/select
  const tag=document.activeElement?.tagName;
  if(['INPUT','TEXTAREA','SELECT'].includes(tag)){ logBlocked('blocked-input'); return; }
  // skip if modal open
  if(document.querySelector('.mo:not(.hidden)')){ logBlocked('blocked-modal'); return; }
  // 1.1.9 item 1 (D6): the kbOverlay and the Spotlight are not .mo
  // elements, so the modal guard above misses them — an action must
  // not fire underneath an open overlay. Flag reads only, never a
  // class check (stub-DOM worlds fabricate elements). When the
  // dispatch is blocked this way the arming stays until the timer.
  if(typeof spotlightOpen!=='undefined'&&spotlightOpen){ logBlocked('blocked-spotlight'); return; }
  if(typeof isKbOverlayOpen==='function'&&isKbOverlayOpen()){ logBlocked('blocked-kboverlay'); return; }
  if(!row) return;
  dispatchShortcut(row,e);
});

// 1.1.8 item 14: the kbOverlay Esc listener lived on the overlay
// itself, which has no focusable children, so it almost never fired.
// Esc for the overlay is step 7 of closeTopLayer() now — no separate
// listener here.

// ════════════════════════════════════════
// START — Splash → Store login → App
// ════════════════════════════════════════
try{ loadLocal(); applyBrand(); }catch(e){}
startSplash();

// ---- App namespace (1.1.6 Step 0b): named interface for other modules ----
App.core = {
  getCfg: function(){ return cfg; },
  setCfg: function(v){ cfg = v; },
  getProducts: function(){ return products; },
  setProducts: function(v){ products = v; },
  getSales: function(){ return sales; },
  setSales: function(v){ sales = v; },
  getPurchases: function(){ return purchases; },
  setPurchases: function(v){ purchases = v; },
  getCustomers: function(){ return customers; },
  setCustomers: function(v){ customers = v; },
  getSuppliers: function(){ return suppliers; },
  setSuppliers: function(v){ suppliers = v; },
  getReturns: function(){ return returns; },
  setReturns: function(v){ returns = v; },
  getExpenses: function(){ return expenses; },
  setExpenses: function(v){ expenses = v; },
  getOrders: function(){ return orders; },
  setOrders: function(v){ orders = v; },
  saveAll,
  loadLocal,
  showAutoSave,
  fmt,
  curr,
  td,
  fdt,
  uid,
  nextInvNum,
  getInvDisplay,
  escHtml,
  ic,
  icOrDot,
  statusLabel,
  statusClass,
  nav,
  showPage,
  staggerRows,
  toggleFab,
  closeFab,
  closeM,
  closeTopLayer,
  normalizeArabic,
  normalizePhone,
  openSpotlight,
  closeSpotlight,
  printSalesPage,
  dispatchShortcut,
  spSearch,
  spKey,
  spGo,
  initDragDrop,
  addSparklines,
  enableQuickEdit,
  initQuickEdits,
};
