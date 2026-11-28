// Store Manager 1.1.6 — settings (Step 0 split from index.html; no behavior change).
// Settings: theme/language/brand, governorates, quota, deletion, updater.
globalThis.App = globalThis.App || {};

// ════════════════════════════════════════
// THEME
// ════════════════════════════════════════
let dark=localStorage.getItem('theme')!=='light';
const applyTheme=()=>document.documentElement.setAttribute('data-theme',dark?'dark':'light');
function toggleTheme(){dark=!dark;localStorage.setItem('theme',dark?'dark':'light');applyTheme();}
applyTheme();

// ════════════════════════════════════════
// LANGUAGE / i18n SYSTEM
// ════════════════════════════════════════
const TRANSLATIONS={
  ar:{
    subtitle:'Store Manager',
    nav_main:'الرئيسية',nav_dashboard:'لوحة التحكم',
    nav_sales_grp:'المبيعات',nav_sales:'فواتير البيع',nav_customers:'العملاء',
    nav_orders_grp:'الطلبات والشحن',nav_orders:'الطلبات والتوصيل',
    nav_purchases_grp:'المشتريات',nav_purchases:'فواتير الشراء',nav_suppliers:'الموردون',
    nav_warehouse_grp:'المستودع',nav_inventory:'المنتجات',nav_returns:'المرتجعات',
    nav_finance_grp:'المالية',nav_profits:'الأرباح والتقارير',nav_expenses:'المصروفات',
    nav_admin_grp:'الإدارة',nav_settings:'الإعدادات',
    pg_dashboard:'لوحة التحكم',dash_sales7:'مبيعات آخر 7 أيام',dash_lowstock:'مخزون منخفض',
    dash_delivery_today:'حالة التوصيل اليوم',dash_delivery_rate:'نسبة التسليم الإجمالية',dash_recent_sales:'آخر المبيعات',
    pg_inventory:'إدارة المنتجات',pg_inventory_sub:'المستودع وإدارة المخزون',
    pg_sales:'فواتير البيع',pg_sales_sub:'إدارة مبيعاتك اليومية',
    pg_purchases:'فواتير الشراء',pg_purchases_sub:'تتبع مشترياتك من الموردين',
    pg_customers:'إدارة العملاء',pg_suppliers:'إدارة الموردين',
    pg_orders:'الطلبات والتوصيل',pg_orders_sub:'متابعة الشحن والاستلام ومواعيد التسليم',
    pg_returns:'المرتجعات',pg_profits:'الأرباح والتقارير',
    pg_expenses:'المصروفات',pg_settings:'الإعدادات',
    th_invoice:'رقم الفاتورة',th_customer:'العميل',th_date:'التاريخ',th_total:'الإجمالي',th_status:'الحالة',
    th_product:'المنتج',th_code:'الكود',th_category:'الفئة',th_buy_price:'سعر الشراء',th_sell_price:'سعر البيع',
    th_stock:'المخزون',th_unit:'الوحدة',th_items:'الأصناف',th_notes:'ملاحظات',th_supplier:'المورد',
    th_name:'الاسم',th_phone:'الهاتف',th_email:'البريد',th_address:'العنوان',
    th_order_num:'رقم الطلب',th_ship_date:'تاريخ الشحن',th_due_date:'موعد التسليم',th_recv_date:'تاريخ الاستلام',
    th_value:'القيمة',th_reason:'السبب',th_delayed_to:'مؤجل إلى',th_num:'رقم',th_type:'النوع',th_party:'الجهة',
    th_qty:'الكمية',th_revenue:'الإيراد',th_cost:'التكلفة',th_profit:'الربح',th_desc:'الوصف',th_amount:'المبلغ',
    lbl_from:'من',lbl_to:'إلى',lbl_status:'الحالة',
    btn_filter:'فلتر',btn_calc:'احسب',btn_save_settings:'حفظ الإعدادات',
    opt_all:'الكل',opt_pending:'قيد التحضير',opt_shipped:'تم الشحن',opt_delivered:'تم الاستلام',opt_late:'متأخر',opt_delayed:'مؤجل',
    undelivered_title:'الطلبات غير المستلمة',
    profit_by_product:'ربح حسب المنتج',expense_summary:'ملخص المصروفات',
    settings_company:'بيانات الشركة',lbl_company_name:'اسم الشركة',lbl_currency:'العملة',
    lbl_low_stock:'حد تنبيه المخزون',lbl_address:'العنوان',lbl_phone:'الهاتف',lbl_email:'البريد',
    cur_egp:'جنيه مصري (ج.م)',cur_sar:'ريال سعودي (ر.س)',cur_aed:'درهم إماراتي (د.إ)',
    search_ph:'ابحث...',ph_address:'عنوان الشركة',
    stat_today_sales:'مبيعات اليوم',stat_total_rev:'إجمالي الإيرادات',stat_net_profit:'صافي الأرباح',
    stat_products:'عدد المنتجات',stat_delivery:'حالة التوصيل',stat_customers:'العملاء',
    stat_late:'متأخر',stat_updated:'محدث',
    unit_piece:'قطعة',stock_ok:'كل المنتجات بمخزون كافٍ',
    no_deliveries_today:'لا توجد تسليمات مقررة اليوم',
    delivery_rate_lbl:'نسبة التسليم',delivered_lbl:'مستلم',total_lbl:'إجمالي',
    cash:'نقدي',completed:'مكتمل',no_sales_yet:'لا توجد مبيعات بعد',
    orders_del:'تم الاستلام',orders_late:'متأخرة',orders_pend:'قيد التحضير',orders_rate:'نسبة التسليم',
    status_pending:'قيد التحضير',status_shipped:'تم الشحن',status_delivered:'تم الاستلام',status_late:'متأخر',status_delayed:'مؤجل',
    no_orders_pending:'لا توجد طلبات معلقة',no_orders:'لا توجد طلبات توصيل',
  },
  en:{
    subtitle:'Store Manager',
    nav_main:'Main',nav_dashboard:'Dashboard',
    nav_sales_grp:'Sales',nav_sales:'Sales Invoices',nav_customers:'Customers',
    nav_orders_grp:'Orders & Shipping',nav_orders:'Orders & Delivery',
    nav_purchases_grp:'Purchases',nav_purchases:'Purchase Invoices',nav_suppliers:'Suppliers',
    nav_warehouse_grp:'Warehouse',nav_inventory:'Products',nav_returns:'Returns',
    nav_finance_grp:'Finance',nav_profits:'Profits & Reports',nav_expenses:'Expenses',
    nav_admin_grp:'Administration',nav_settings:'Settings',
    pg_dashboard:'Dashboard ',dash_sales7:'Sales – Last 7 Days',dash_lowstock:'Low Stock',
    dash_delivery_today:"Today's Deliveries",dash_delivery_rate:'Overall Delivery Rate',dash_recent_sales:'Recent Sales',
    pg_inventory:' Product Management',pg_inventory_sub:'Warehouse & inventory control',
    pg_sales:' Sales Invoices',pg_sales_sub:'Manage your daily sales',
    pg_purchases:' Purchase Invoices',pg_purchases_sub:'Track purchases from suppliers',
    pg_customers:' Customer Management',pg_suppliers:' Supplier Management',
    pg_orders:' Orders & Delivery',pg_orders_sub:'Track shipping, receiving & delivery dates',
    pg_returns:' Returns',pg_profits:' Profits & Reports',
    pg_expenses:' Expenses',pg_settings:' Settings',
    th_invoice:'Invoice #',th_customer:'Customer',th_date:'Date',th_total:'Total',th_status:'Status',
    th_product:'Product',th_code:'Code',th_category:'Category',th_buy_price:'Buy Price',th_sell_price:'Sell Price',
    th_stock:'Stock',th_unit:'Unit',th_items:'Items',th_notes:'Notes',th_supplier:'Supplier',
    th_name:'Name',th_phone:'Phone',th_email:'Email',th_address:'Address',
    th_order_num:'Order #',th_ship_date:'Ship Date',th_due_date:'Due Date',th_recv_date:'Received Date',
    th_value:'Value',th_reason:'Reason',th_delayed_to:'Delayed To',th_num:'#',th_type:'Type',th_party:'Party',
    th_qty:'Qty',th_revenue:'Revenue',th_cost:'Cost',th_profit:'Profit',th_desc:'Description',th_amount:'Amount',
    lbl_from:' From',lbl_to:'To',lbl_status:'Status',
    btn_filter:'Filter',btn_calc:' Calculate',btn_save_settings:' Save Settings',
    opt_all:'All',opt_pending:'Preparing',opt_shipped:'Shipped',opt_delivered:'Delivered ',opt_late:'Late ',opt_delayed:'Delayed',
    undelivered_title:'Undelivered Orders',
    profit_by_product:'Profit by Product',expense_summary:'Expense Summary',
    settings_company:'Company Info',lbl_company_name:' Company Name',lbl_currency:' Currency',
    lbl_low_stock:' Low Stock Limit',lbl_address:' Address',lbl_phone:' Phone',lbl_email:' Email',
    cur_egp:'Egyptian Pound (EGP)',cur_sar:'Saudi Riyal (SAR)',cur_aed:'UAE Dirham (AED)',
    search_ph:'Search...',ph_address:'Company address',
    stat_today_sales:"Today's Sales",stat_total_rev:'Total Revenue',stat_net_profit:'Net Profit',
    stat_products:'Products',stat_delivery:'Delivery Status',stat_customers:'Customers',
    stat_late:'Late',stat_updated:'Up to Date',
    unit_piece:'pcs',stock_ok:'All products are well-stocked',
    no_deliveries_today:'No deliveries scheduled today',
    delivery_rate_lbl:'Delivery Rate',delivered_lbl:'Delivered',total_lbl:'Total',
    cash:'Cash',completed:'Completed',no_sales_yet:'No sales yet',
    orders_del:'Delivered',orders_late:'Late',orders_pend:'Preparing',orders_rate:'Delivery Rate',
    status_pending:'Preparing',status_shipped:'Shipped',status_delivered:'Delivered',status_late:'Late ',status_delayed:'Delayed',
    no_orders_pending:'No pending orders ',no_orders:'No delivery orders',
  }
};

let isArabic=localStorage.getItem('lang')!=='en';

function t(key){return(isArabic?TRANSLATIONS.ar:TRANSLATIONS.en)[key]||key;}

function applyLang(){
  const html=document.documentElement;
  const btn=document.getElementById('langBtn');
  const lang=isArabic?'ar':'en';
  html.setAttribute('lang',lang);
  html.setAttribute('dir',isArabic?'rtl':'ltr');
  if(btn){btn.textContent=isArabic?' EN':' AR';}
  // translate all elements with data-i18n
  document.querySelectorAll('[data-i18n]').forEach(el=>{
    const key=el.getAttribute('data-i18n');
    const txt=t(key);if(txt)el.textContent=txt;
  });
  // translate placeholders
  document.querySelectorAll('[data-i18n-ph]').forEach(el=>{
    const key=el.getAttribute('data-i18n-ph');
    const txt=t(key);if(txt)el.placeholder=txt;
  });
}

function toggleLang(){
  isArabic=!isArabic;
  localStorage.setItem('lang',isArabic?'ar':'en');
  applyLang();
  // re-render current page to translate dynamic content
  const active=document.querySelector('.ni.active');
  if(active)nav(active.dataset.p);
}
applyLang();

// Brand = the company-name setting, everywhere, immediately.
// The splash, login title, top bar and sidebar all render
// cfg.companyName (default 'Store Manager' when unset); the logo
// initials are the first letters of the first two words. The window
// title stays 'Store Manager' and is not touched here.
function brandInitials(name){
  const words=String(name||'').trim().split(/\s+/).filter(Boolean);
  if(!words.length) return 'SM';
  return (words[0][0]+(words[1]?words[1][0]:'')).toUpperCase();
}
function applyBrand(){
  const name=(cfg.companyName||'').trim()||'Store Manager';
  const first=name.split(/\s+/)[0], rest=name.slice(first.length).trim();
  const html='<span style="color:var(--acctx)">'+escHtml(first)+'</span>'+(rest?' '+escHtml(rest):'');
  ['splashBrand','loginBrand','tbBrand','sbBrand'].forEach(function(id){const el=$(id); if(el) el.innerHTML=html;});
  const ini=brandInitials(name);
  document.querySelectorAll('.brand-av').forEach(function(el){ el.textContent=ini; });
}
function loadLogo(inp){
  const file=inp.files[0]; if(!file) return;
  const reader=new FileReader();
  reader.onload=function(e){
    const data=e.target.result;
    localStorage.setItem('sb_logo',data);
    $('logoPreview').innerHTML=`<img src="${data}" style="width:100%;height:100%;object-fit:contain;border-radius:12px">`;
    toast('تم حفظ اللوجو');SFX.success();
  };
  reader.readAsDataURL(file);
}
function removeLogo(){
  localStorage.removeItem('sb_logo');
  $('logoPreview').innerHTML=ic('building');
  toast('تم إزالة اللوجو');
}

// ---- Draft settings (governorates / deletion / quota) ----
function renderGovernoratesSettings(){
  const el=$('govList'); if(!el) return;
  const F=window.StoreFBFactory;
  let entries=(storeGovernorates&&storeGovernorates.entries)||[];
  if(!entries.length&&F&&F.GOVERNORATES_27) entries=F.GOVERNORATES_27.map(function(g){return {id:g.id,name:g.name,active:true};});
  const st=$('govStatus');
  const active=entries.filter(function(g){return g.active!==false;}).length;
  if(st) st.textContent=active+' مفعّلة من '+entries.length;
  el.innerHTML=entries.map(function(g){
    return `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-gov="${g.id}"${g.active!==false?' checked':''}><span>${escHtml(g.name)}</span></label>`;
  }).join('')||'<div style="font-size:12px;color:var(--t3)">لسه مفيش قايمة محافظات — احفظ مرة عشان تتسجّل.</div>';
}
async function saveGovernoratesSettings(){
  const fb=window.StoreFB; if(!fb) return;
  const F=window.StoreFBFactory;
  let base=(storeGovernorates&&storeGovernorates.entries)||[];
  if(!base.length&&F&&F.GOVERNORATES_27) base=F.GOVERNORATES_27.map(function(g){return {id:g.id,name:g.name,active:true};});
  const entries=base.map(function(g){
    const cb=document.querySelector('input[data-gov="'+g.id+'"]');
    return {id:g.id,name:g.name,active:cb?cb.checked:(g.active!==false)};
  });
  try{
    await fb.saveGovernorates(entries);
    // 1.1.6 Task 5: the toggle writes an activity-log entry per
    // CHANGED governorate (governorate, before → after, timestamp) —
    // category write-through, entity = the governorate id. Unchanged
    // governorates log nothing; a failed save logs nothing either.
    entries.forEach(function(g){
      const prev=base.find(function(b){return b.id===g.id;});
      const before=prev?prev.active!==false:true;
      if(before!==g.active && typeof logActivity==='function'){
        logActivity('تغيير محافظة', g.name+': '+(before?'مفعّلة':'موقوفة')+' → '+(g.active?'مفعّلة':'موقوفة'),
          {category:'write-through', entityId:g.id, fields:{before:before, after:g.active}});
      }
    });
    toast('تم حفظ المحافظات');
  }catch(e){ toast(e.message||'تعذر الحفظ','err'); }
}

function renderDeletionSettings(){
  const el=$('delDays'); if(!el) return;
  el.value=(storeDeletion&&storeDeletion.autoDeleteDays!=null)?storeDeletion.autoDeleteDays:0;
  const lr=$('delLastRun');
  if(lr){
    const last=storeDeletion&&storeDeletion.lastRun;
    lr.textContent=last?('آخر حذف تلقائي: '+(last.at?fbDateStr(last.at):'—')+' — اتحذف '+((last.deleted!=null)?last.deleted:0)+' واتفضل '+((last.kept!=null)?last.kept:0)):'لسه مفيش حذف تلقائي اتنفذ.';
  }
}
async function saveDeletionSettings(){
  const fb=window.StoreFB; if(!fb) return;
  const days=parseInt(($('delDays')?.value||'0'),10);
  if(isNaN(days)||days<0||days>365){ toast('عدد الأيام لازم يكون بين 0 و 365','err'); return; }
  try{
    await fb.saveDeletionConfig(days);
    toast('تم حفظ إعداد الحذف');
  }catch(e){ toast(e.message||'تعذر الحفظ','err'); }
}

// ── Owner quota view (1.1.6 Task 4) ──
// Spark limits: 50,000 reads/day, 20,000 writes/day, 1 GiB storage.
// Reads/writes are this device's client-observed counts (the
// counting wrapper in firebase-store.js); storage is an estimate
// from the cached snapshot's JSON bytes. Owner only.
const QUOTA_READS_LIMIT = 50000;
const QUOTA_WRITES_LIMIT = 20000;
const QUOTA_STORAGE_LIMIT = 1073741824; // 1 GiB
function formatBytes(n) {
  n = Math.max(0, Math.round(n || 0));
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
  return (n / 1073741824).toFixed(1) + ' GB';
}
function quotaBarHtml(used, total) {
  var pct = total > 0 ? Math.min(100, Math.max(0, Math.round((used / total) * 100))) : 0;
  return '<div style="height:8px;border-radius:4px;background:var(--bg2);overflow:hidden;margin-top:4px"><div style="height:100%;width:' + pct + '%;background:var(--acc);border-radius:4px"></div></div>';
}
function snapshotBytes() {
  try {
    if (typeof storeCache !== 'undefined' && storeCache) return JSON.stringify(storeCache).length;
  } catch (e) { /* no snapshot in this world */ }
  return 0;
}
function isOwnerViewer() {
  try {
    return !!(App.team && typeof App.team.isOwner === 'function' && App.team.isOwner());
  } catch (e) { return false; }
}
// The owner-only block inside the quota card: today's counted reads
// vs 50,000, writes vs 20,000, storage estimate vs 1 GiB, each with
// a fill bar. Returns the HTML (renderQuotaSettings appends it above
// the writes estimate); '' for non-owners.
function renderOwnerQuotaView(est) {
  if (!isOwnerViewer()) return '';
  var fb = window.StoreFB;
  var counters = null;
  try { if (fb && typeof fb.getUsageCounters === 'function') counters = fb.getUsageCounters(); } catch (e) { counters = null; }
  var reads = counters ? counters.reads.total : null;
  var writes = (est && typeof est.estimatedWrites === 'number') ? est.estimatedWrites : (counters ? counters.writes.total : 0);
  var bytes = snapshotBytes();
  var storagePct = Math.round((bytes / QUOTA_STORAGE_LIMIT) * 100);
  var readsRow = reads === null
    ? '<div>قراءات النهارده: <b>غير مرصودة في هذا الإصدار</b> من 50,000</div>'
    : '<div>قراءات النهارده: <b>' + reads + '</b> من 50,000 — <b>' + Math.round((reads / QUOTA_READS_LIMIT) * 100) + '٪</b></div>' + quotaBarHtml(reads, QUOTA_READS_LIMIT);
  return '<div style="display:flex;flex-direction:column;gap:12px;margin-bottom:12px">'
    + readsRow
    + '<div>كتابات النهارده: <b>' + writes + '</b> من 20,000 — <b>' + Math.round((writes / QUOTA_WRITES_LIMIT) * 100) + '٪</b></div>' + quotaBarHtml(writes, QUOTA_WRITES_LIMIT)
    + '<div>التخزين (تقدير من النسخة المحفوظة): <b>' + formatBytes(bytes) + '</b> من 1 GiB — <b>' + storagePct + '٪</b></div>' + quotaBarHtml(bytes, QUOTA_STORAGE_LIMIT)
    + '<div style="font-size:12px;color:var(--t3)">القراءات والكتابات دي عدادات هذا الجهاز (مرصودة من العميل) — مش إجمالي المشروع. التخزين تقدير من حجم النسخة المحفوظة على الجهاز؛ الإجمالي الدقيق في Firebase Console.</div>'
    + '</div>';
}

function renderQuotaSettings(){
  const el=$('quotaInfo'); if(!el) return;
  const fb=window.StoreFB;
  const st=$('quotaStatus');
  const cutoff=(storeQuota&&storeQuota.cutoffLevel)||'none';
  const sel=$('quotaCutoff'); if(sel) sel.value=cutoff;
  if(st) st.textContent=cutoff==='none'?'بدون إيقاف':(cutoff==='journeys'?'الزيارات متوقفة':'الزيارات + الناقصة متوقفين');
  if(!fb||!fb.dailyWriteEstimate){ el.textContent='—'; return; }
  fb.dailyWriteEstimate().then(function(est){
    const writes=est?est.estimatedWrites:0;
    const pct=Math.round((writes/20000)*100);
    el.innerHTML=renderOwnerQuotaView(est)+`<div>كتابات النهارده (طلبات ناقصة + زيارات): <b>${writes}</b> من 20,000 — <b>${pct}٪</b></div><div style="font-size:12px;color:var(--t3)">الحصّة دي للكتابة بس، والطلبات الحقيقية مش بتتأثر. الإيقاف هنا يدوي — لو الحصّة قربت تخلص، اختار مستوى الإيقاف من القايمة تحت.</div>`;
  }).catch(function(){ el.textContent='تعذر حساب الكتابات.'; });
}
async function saveQuotaSettings(){
  const fb=window.StoreFB; if(!fb) return;
  const cutoff=$('quotaCutoff')?.value||'none';
  try{
    await fb.setQuotaCutoff(cutoff);
    toast('تم حفظ إعداد الحصّة');
  }catch(e){ toast(e.message||'تعذر الحفظ','err'); }
}

// Scheduled deletion runs once per program start (from
// onStoreStateChange when connected) and is idempotent — the config
// doc records lastRunAt, so a second start the same day skips it.
async function runDraftDeletion(){
  const fb=window.StoreFB;
  if(!fb||!fb.state.connected||!fb.runDraftDeletion) return;
  try{
    const res=await fb.runDraftDeletion();
    if(res&&!res.skipped&&res.deleted>0){
      toast('تم حذف '+res.deleted+' طلب ناقص قديم تلقائياً');
      logActivity('draft-deletion','deleted '+res.deleted+', kept '+res.kept);
    }
  }catch(e){ console.warn('draft deletion failed', e); }
}

function renderDraftFunnel(){
  const el=$('draftFunnelBody'); if(!el) return;
  const fb=window.StoreFB;
  if(!fb||!fb.state.connected){
    el.innerHTML='<span>سجّل دخول المتجر من شاشة الدخول عشان تشوف الطلبات الناقصة.</span>';
    return;
  }
  const today=td();
  const withPhone=(storeDrafts||[]).filter(function(d){
    const dt=fbDate(d.lastSyncAt||d.createdAt);
    return dt&&dt.toISOString().split('T')[0]===today&&(d.phone||'').trim();
  }).length;
  const ordersToday=(storeOrders||[]).filter(function(o){
    const dt=fbDate(o.createdAt);
    return dt&&dt.toISOString().split('T')[0]===today&&o.status!=='cancelled';
  }).length;
  const newDrafts=(storeDrafts||[]).filter(function(d){return (d.status||'new')==='new';}).length;
  el.innerHTML=`<span>طلبات ناقصة جديدة: <b>${newDrafts}</b></span><span>ببيانات تواصل النهارده: <b>${withPhone}</b></span><span>طلبات حقيقية النهارده: <b>${ordersToday}</b></span><span style="color:var(--t3)">عدد زيارات الموقع بيظهر من Google Analytics بس — لازم محمد ينشئ خاصية GA4 ويلصق الـ ID في إعدادات الموقع الأول.</span><button class="btn btn-g btn-sm" onclick="openExternalOrCopy('https://analytics.google.com','رابط GA4')">افتح Google Analytics</button>`;
}
async function saveWhatsAppSettings(){
  const fb=window.StoreFB; if(!fb||!fb.state.connected){ toast('سجّل دخول المتجر الأول','err'); return; }
  const num=($('waNumber').value||'').trim().replace(/\D/g,'');
  if(!num||num.length<10){ toast('اكتب رقم واتساب صحيح بالكود الدولي','err'); return; }
  try{
    await fb.auditedWrite({
      writes: { 'storeSettings/settings': { whatsappOrderEnabled: $('waEnabled').checked, whatsappNumber: num } },
      sensitive: {},
      operation: 'settings_whatsapp'
    });
    toast('تم حفظ إعدادات واتساب');
  }catch(e){
    toast(e.message||'تعذر الحفظ','err');
  }
}
// Delivery fee + free-delivery threshold (pricing, Technical Plan
// §2/§9 + decision D3) on storeSettings/settings. Fee is integer
// EGP ≥ 0 (0 = free delivery); threshold is optional integer ≥ 0,
// empty clears the field (FieldValue.delete() — stored absent, not
// null). The fee is recorded in the sensitive map (1.1.2 lesson).
async function saveDeliveryFeeSettings(){
  const fb=window.StoreFB; if(!fb||!fb.state.connected){ toast('سجّل دخول المتجر الأول','err'); return; }
  const feeRaw=($('feeAmount').value||'').trim();
  const fee=parseInt(feeRaw,10);
  if(feeRaw===''||isNaN(fee)||fee<0){ toast('رسوم التوصيل لازم تكون رقم صحيح صفر أو أكتر','err'); return; }
  const thrRaw=($('feeThreshold').value||'').trim();
  let threshold=null;
  if(thrRaw!==''){
    threshold=parseInt(thrRaw,10);
    if(isNaN(threshold)||threshold<0){ toast('حد التوصيل المجاني لازم يكون رقم صحيح صفر أو أكتر','err'); return; }
  }
  try{
    const writes={ deliveryFee: fee };
    if(threshold==null) writes.freeDeliveryThreshold=window.firebase.firestore.FieldValue.delete();
    else writes.freeDeliveryThreshold=threshold;
    await fb.auditedWrite({
      writes: { 'storeSettings/settings': writes },
      sensitive: { 'storeSettings/settings': { deliveryFee: fee, freeDeliveryThreshold: threshold } },
      operation: 'settings_delivery_fee',
      topNewValues: { deliveryFee: fee, freeDeliveryThreshold: threshold }
    });
    toast('تم حفظ رسوم التوصيل');
  }catch(e){
    toast(e.message||'تعذر الحفظ','err');
  }
}

// ---- In-app update (Hosting manifest, /updates/) ----
let _updInfo=null;
let _updProgSubscribed=false; // progress listener is attached once, not per click
async function checkForUpdate(){
  const st=$('updStatus'), btn=$('updCheckBtn'), dl=$('updDlBtn');
  if(!window.api||!window.api.checkUpdate){
    if(st) st.textContent='فحص التحديثات غير متوفر في النسخة دي.';
    return;
  }
  if(st) st.textContent='جارٍ الفحص…';
  if(btn) btn.disabled=true;
  try{
    const res=await window.api.checkUpdate();
    _updInfo=res;
    if(res.error){ if(st) st.textContent='تعذر الفحص:'+res.error; }
    else if(res.updateAvailable){
      if(st) st.innerHTML='فيه إصدار جديد: <b>'+res.latestVersion+'</b> (الحالي'+res.currentVersion+') — الحجم'+((res.size||0)/1048576).toFixed(1)+' MB';
      if(dl) dl.style.display='';
    }else{
      if(st) st.textContent='البرنامج محدّث — الإصدار'+res.currentVersion+'هو الأحدث.';
      if(dl) dl.style.display='none';
    }
  }catch(e){
    if(st) st.textContent='تعذر الفحص:'+(e.message||e);
  }finally{
    if(btn) btn.disabled=false;
  }
}

async function downloadAndInstallUpdate(){
  const prog=$('updProgress'), dl=$('updDlBtn');
  if(!_updInfo||!_updInfo.updateAvailable){ toast('مفيش تحديث متاح','err'); return; }
  if(!window.api||!window.api.downloadUpdate){ toast('التنزيل غير متوفر في النسخة دي','err'); return; }
  if(prog) prog.textContent='جارٍ التنزيل…';
  if(dl) dl.disabled=true;
  // Live progress from the main process (subscribed once): 'جارٍ التنزيل… 42٪ (55 MB من 130 MB)'.
  // When the server gives no total, show the received MB only.
  if(window.api.onUpdateDownloadProgress&&!_updProgSubscribed){
    _updProgSubscribed=true;
    window.api.onUpdateDownloadProgress(function(p){
      if(!prog) return;
      const mb=function(b){ return (b/1048576).toFixed(1); };
      if(p&&p.total>0){
        const pct=Math.round((p.received/p.total)*100);
        prog.textContent='جارٍ التنزيل… '+pct+'٪ ('+mb(p.received)+' MB من '+mb(p.total)+' MB)';
      }else if(p){
        prog.textContent='جارٍ التنزيل… '+mb(p.received)+' MB';
      }
    });
  }
  try{
    const res=await window.api.downloadUpdate();
    if(!res.ok){
      if(prog) prog.textContent='تعذر التنزيل:'+(res.error||'')+'— حمّل المثبّت من الرابط:'+(_updInfo.url||'');
      if(_updInfo.url&&window.api.openExternal) window.api.openExternal(_updInfo.url);
      return;
    }
    if(prog) prog.textContent='تم التنزيل والتحقق  — جارٍ تشغيل المثبّت…';
    const r2=await window.api.installUpdate();
    if(!r2.ok&&prog) prog.textContent='تعذر تشغيل المثبّت:'+(r2.error||'');
  }catch(e){
    if(prog) prog.textContent='تعذر التنزيل:'+(e.message||e);
  }finally{
    if(dl) dl.disabled=false;
  }
}

// ════════════════════════════════════════
// SETTINGS
// ════════════════════════════════════════
async function saveCfg(){cfg.companyName=$('cfgCo').value.trim()||'Store Manager';cfg.currency=$('cfgCur').value;cfg.lowStockLimit=parseInt($('cfgLs').value)||5;cfg.address=$('cfgAd').value;cfg.phone=$('cfgPh').value;cfg.email=$('cfgEm').value;cfg.payTerms=$('cfgPayTerms')?.value||'';cfg.invNote=$('cfgInvNote')?.value||'';if(window.api)await window.api.saveConfig(cfg);applyBrand();saveAll();SFX.success();toast('تم حفظ الإعدادات');}
// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.settings = {
  toggleTheme,
  translate: t,
  applyLanguage: applyLang,
  toggleLanguage: toggleLang,
  brandInitials,
  applyBrand,
  loadLogo,
  removeLogo,
  renderGovernoratesSettings,
  saveGovernoratesSettings,
  renderDeletionSettings,
  saveDeletionSettings,
  renderQuotaSettings,
  saveQuotaSettings,
  renderOwnerQuotaView,
  quotaBarHtml,
  formatBytes,
  runDraftDeletion,
  renderDraftFunnel,
  saveWhatsAppSettings,
  saveDeliveryFeeSettings,
  checkForUpdate,
  downloadAndInstallUpdate,
  saveConfig: saveCfg,
  applyTheme,
};
