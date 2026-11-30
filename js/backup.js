// Store Manager 1.1.8 — manual backup / restore (item 13).
// One JSON file (schema v1) holding: local ERP data + snapshot +
// activity log + price history + the two localStorage stores. The
// live-only Firestore collections are NOT included — the server
// stays their source of truth, and the card says so.
// Restore is a replace, never a merge, and never writes to
// Firestore. It runs only for owner/admin, only when no sync is
// running, and only after an automatic safety backup (one v1 file
// in data/restore-safety/, last 3 kept) that restores with the same
// button. A pending outbox blocks the restore unless the member
// ticks a separate checkbox after seeing the pending entries.
// While a backup/restore runs, saveAll keeps writing localStorage
// but defers the disk snapshot write (see js/core.js) so the file
// is built from one frozen state, not a half-written one.
globalThis.App = globalThis.App || {};

let _backupLock = false;
let _restoreFilePath = null;
let _restoreSummary = null;

function isBackupLocked() { return _backupLock; }
function setBackupLock(v) {
  _backupLock = !!v;
  try { globalThis.__backupLock = _backupLock; } catch (e) {}
  if (!_backupLock) {
    // Flush the deferred disk snapshot write, if any.
    try {
      if (globalThis.__backupSnapshotPending && window.api && typeof window.api.writeLocalSnapshot === 'function') {
        globalThis.__backupSnapshotPending = false;
        var d = { products: products, sales: sales, purchases: purchases, customers: customers, suppliers: suppliers, returns: returns, expenses: expenses, orders: orders };
        window.api.writeLocalSnapshot(d).catch(function (e) { backupDiagLog('flush-local-snapshot-failed', (e && e.message) || String(e)); });
      }
    } catch (e) { backupDiagLog('flush-local-snapshot-failed', (e && e.message) || String(e)); }
  }
  return _backupLock;
}
function backupDiagLog(action, detail) {
  try { if (typeof logActivity === 'function') logActivity(action, detail || ''); } catch (e) {}
  try { if (typeof syncLog === 'function') syncLog(action, detail || ''); } catch (e) {}
}
function canBackupRestore() {
  try {
    if (typeof App !== 'undefined' && App.team && typeof App.team.getMyPermissions === 'function') {
      var perms = App.team.getMyPermissions();
      if (perms && perms.role) return perms.role === 'owner' || perms.role === 'admin';
    }
  } catch (e) {}
  // N2: fail CLOSED — an unloaded team module or an unknown role
  // means no backup/restore, never the old fail-open.
  return false;
}
function backupCreatedBy() {
  try {
    var idn = (typeof storeIdentity === 'function') ? storeIdentity() : null;
    if (idn) return { email: idn.user || '', role: idn.role || '' };
  } catch (e) {}
  return null;
}
async function fetchAllPriceHistory() {
  var rows = [];
  try {
    if (window.api && typeof window.api.getPriceHistoryPage === 'function') {
      var page = 0;
      for (;;) {
        var res = await window.api.getPriceHistoryPage({ page: page, pageSize: 200 });
        if (!res || res.error) break;
        rows = rows.concat(res.rows || []);
        if (!res.total || rows.length >= res.total || !(res.rows || []).length) break;
        page++;
      }
    }
  } catch (e) { backupDiagLog('backup-price-history-read-failed', (e && e.message) || String(e)); }
  return rows;
}
function buildBackupPayload() {
  var local = {};
  try {
    local = {
      config: (typeof cfg !== 'undefined') ? cfg : {},
      products: (typeof products !== 'undefined') ? products : [],
      sales: (typeof sales !== 'undefined') ? sales : [],
      purchases: (typeof purchases !== 'undefined') ? purchases : [],
      customers: (typeof customers !== 'undefined') ? customers : [],
      suppliers: (typeof suppliers !== 'undefined') ? suppliers : [],
      returns: (typeof returns !== 'undefined') ? returns : [],
      expenses: (typeof expenses !== 'undefined') ? expenses : [],
      orders: (typeof orders !== 'undefined') ? orders : [],
    };
  } catch (e) { local = { config: {}, products: [], sales: [], purchases: [], customers: [], suppliers: [], returns: [], expenses: [], orders: [] }; }
  var activityLog = [];
  try { if (typeof getLog === 'function') activityLog = getLog(); } catch (e) {}
  var ls = {};
  try {
    ls = {
      smartbulse_v1: localStorage.getItem('smartbulse_v1'),
      sb_data_v1: localStorage.getItem('sb_data_v1'),
    };
  } catch (e) {}
  return { local: local, activityLog: activityLog, localStorageData: ls };
}
async function collectBackupPayload() {
  var payload = buildBackupPayload();
  payload.priceHistory = await fetchAllPriceHistory();
  payload.createdBy = backupCreatedBy();
  return payload;
}
function syncInProgressNow() {
  try {
    if (typeof getSyncStatus === 'function') {
      var st = getSyncStatus();
      if (st && st.inProgress) return true;
    }
  } catch (e) {}
  return false;
}
function currentOutboxEntries() {
  try {
    if (typeof getSyncStatus === 'function') {
      var st = getSyncStatus();
      if (st && Array.isArray(st.outboxEntries)) return st.outboxEntries;
    }
  } catch (e) {}
  return [];
}
async function createBackup() {
  if (!canBackupRestore()) { toast('النسخة الاحتياطية للمالك والأدمن بس', 'err'); return; }
  if (syncInProgressNow()) { toast('مزامنة شغالة دلوقتي — استنى لحد ما تخلص وحاول تاني', 'err'); return; }
  if (isBackupLocked()) { toast('في عملية نسخ شغالة دلوقتي', 'warn'); return; }
  if (!window.api || typeof window.api.backupCreate !== 'function') { toast('النسخ الاحتياطي مش متاح في الوضع ده', 'err'); return; }
  setBackupLock(true);
  try {
    var payload = await collectBackupPayload();
    var res = await window.api.backupCreate(payload);
    if (!res || res.canceled) { toast('اتلغت النسخة الاحتياطية', 'warn'); return; }
    if (!res.ok) {
      toast(res.error || 'تعذر إنشاء النسخة الاحتياطية', 'err');
      backupDiagLog('backup-create-failed', res.error || 'unknown');
      return;
    }
    toast('تمت النسخة الاحتياطية — ' + (res.fileName || res.path || ''));
    backupDiagLog('backup-created', (res.path || '') + ' — ' + JSON.stringify(res.counts || {}));
    try { if (typeof logActivity === 'function') logActivity('نسخة احتياطية', res.path || '', { entityId: '', fields: res.counts || {} }); } catch (e) {}
    renderLastBackupLine();
  } catch (e) {
    toast((e && e.message) || 'تعذر إنشاء النسخة الاحتياطية', 'err');
    backupDiagLog('backup-create-failed', (e && e.message) || String(e));
  } finally {
    setBackupLock(false);
  }
}
async function openRestorePicker() {
  if (!canBackupRestore()) { toast('الاستعادة للمالك والأدمن بس', 'err'); return; }
  if (syncInProgressNow()) { toast('مزامنة شغالة دلوقتي — استنى لحد ما تخلص وحاول تاني', 'err'); return; }
  if (isBackupLocked()) { toast('في عملية نسخ شغالة دلوقتي', 'warn'); return; }
  if (!window.api || typeof window.api.backupPickFile !== 'function') { toast('الاستعادة مش متاحة في الوضع ده', 'err'); return; }
  try {
    var picked = await window.api.backupPickFile();
    if (!picked || picked.canceled || !picked.filePath) return;
    var check = await window.api.backupValidate(picked.filePath);
    if (!check || !check.ok) {
      var msg = (check && check.errors && check.errors.join('؛ ')) || 'ملف النسخة مش صالح';
      toast(msg, 'err');
      backupDiagLog('backup-validate-failed', picked.filePath + ' — ' + msg);
      return;
    }
    _restoreFilePath = picked.filePath;
    _restoreSummary = check;
    showRestoreConfirm(check);
  } catch (e) {
    toast((e && e.message) || 'تعذرت قراءة ملف النسخة', 'err');
    backupDiagLog('backup-validate-failed', (e && e.message) || String(e));
  }
}
function restoreSummaryHtml(check) {
  var counts = check.counts || {};
  var names = { products: 'منتجات', sales: 'فواتير بيع', purchases: 'فواتير شراء', customers: 'عملاء', suppliers: 'موردين', returns: 'مرتجعات', expenses: 'مصروفات', orders: 'طلبات', activityLog: 'سجل نشاط', priceHistory: 'سجل أسعار' };
  var rows = Object.keys(names).map(function (k) {
    return '<tr><td>' + names[k] + '</td><td class="mn-t">' + (counts[k] != null ? counts[k] : '—') + '</td></tr>';
  }).join('');
  var by = '';
  try {
    if (check.createdBy && (check.createdBy.email || check.createdBy.role)) by = ' — بواسطة ' + (check.createdBy.email || '') + (check.createdBy.role ? ' (' + check.createdBy.role + ')' : '');
  } catch (e) {}
  var when = '';
  try { if (check.createdAt) when = new Date(check.createdAt).toLocaleString('ar-EG'); } catch (e) { when = check.createdAt || ''; }
  return '<div style="font-size:13px;color:var(--t2);margin-bottom:10px">ملف: <b>' + escHtml(check.fileName || '') + '</b><br>اتعمل: ' + escHtml(when) + by + '<br>إصدار البرنامج وقتها: ' + escHtml(check.appVersion || '—') + '</div>'
    + '<table><thead><tr><th>القسم</th><th>عدد السجلات</th></tr></thead><tbody>' + rows + '</tbody></table>';
}
function showRestoreConfirm(check) {
  var modal = $('mRestore');
  if (!modal) { toast('نافذة الاستعادة مش موجودة', 'err'); return; }
  var sumEl = $('restoreSummary');
  if (sumEl) sumEl.innerHTML = restoreSummaryHtml(check);
  var outbox = currentOutboxEntries();
  var outEl = $('restoreOutboxList');
  var chkWrap = $('restoreDiscardWrap');
  var chk = $('restoreDiscardChk');
  if (chk) chk.checked = false;
  if (outbox.length) {
    if (outEl) {
      outEl.innerHTML = '<div style="font-size:13px;font-weight:700;color:var(--red);margin:10px 0 6px">في ' + outbox.length + ' إدخال معلّق لسه متدفعش للسيرفر — الاستعادة هتلغيهم:</div>'
        + outbox.map(function (e) {
          return '<div style="font-size:12px;color:var(--t2);padding:3px 0">• ' + escHtml(e.type || 'تعديل') + ' — ' + escHtml(e.orderId || e.id || '') + ' (' + escHtml(e.state || '') + ')</div>';
        }).join('');
    }
    if (chkWrap) chkWrap.classList.remove('hidden');
  } else {
    if (outEl) outEl.innerHTML = '<div style="font-size:12px;color:var(--t3);margin-top:10px">مفيش إدخالات معلّقة.</div>';
    if (chkWrap) chkWrap.classList.add('hidden');
  }
  modal.classList.remove('hidden');
}
async function confirmRestore() {
  if (!canBackupRestore()) { toast('الاستعادة للمالك والأدمن بس', 'err'); return; }
  var outbox = currentOutboxEntries();
  var chk = $('restoreDiscardChk');
  if (outbox.length && !(chk && chk.checked)) {
    toast('علّم «تجاهل الإدخالات المعلّقة» الأول — أو ألغِ الاستعادة', 'err');
    return;
  }
  if (!_restoreFilePath) { toast('اختار ملف النسخة الأول', 'err'); return; }
  var ok = await confirmAction('الاستعادة هتستبدل كل البيانات الحالية بالنسخة دي. نسخة أمان من الحالة الحالية هتتعمل تلقائيًا قبل الاستبدال. متأكد؟', { ico: 'alert', ok: 'استعادة', danger: true });
  if (!ok) return;
  closeM('mRestore');
  if (syncInProgressNow()) { toast('مزامنة شغالة دلوقتي — استنى لحد ما تخلص وحاول تاني', 'err'); return; }
  setBackupLock(true);
  try {
    if (typeof setRestoreLock === 'function') setRestoreLock(true);
    var payload = await collectBackupPayload();
    var res = await window.api.backupRestore({
      filePath: _restoreFilePath,
      discardOutbox: !!(chk && chk.checked),
      current: payload,
    });
    if (!res || !res.ok) {
      var msg = (res && res.error === 'outbox-pending')
        ? 'في ' + (res.count || '') + ' إدخال معلّق — علّم «تجاهل الإدخالات المعلّقة» الأول'
        : ((res && res.error) || 'تعذرت الاستعادة');
      toast(msg, 'err');
      backupDiagLog('backup-restore-failed', msg);
      return;
    }
    // Apply the restored state to memory + localStorage + cfg.
    // The main process already wrote the snapshot and the disk
    // files; this step must finish before any saveAll runs, or
    // saveAll would rewrite the disk with the old in-memory data.
    await applyRestoredState(_restoreFilePath);
    toast('تمت الاستعادة — ' + Object.keys(res.counts || {}).length + ' أقسام');
    backupDiagLog('backup-restored', _restoreFilePath + ' — safety: ' + (res.safetyPath || ''));
    try { if (typeof logActivity === 'function') logActivity('استعادة نسخة احتياطية', _restoreFilePath, { fields: res.counts || {} }); } catch (e) {}
    try { if (typeof recordRestoreMarker === 'function') await recordRestoreMarker(res.counts); } catch (e) {}
    renderLastBackupLine();
    if (typeof rDash === 'function') { try { rDash(); } catch (e) {} }
  } catch (e) {
    toast((e && e.message) || 'تعذرت الاستعادة', 'err');
    backupDiagLog('backup-restore-failed', (e && e.message) || String(e));
  } finally {
    try { if (typeof setRestoreLock === 'function') setRestoreLock(false); } catch (e) {}
    setBackupLock(false);
    _restoreFilePath = null;
    _restoreSummary = null;
  }
}
async function applyRestoredState(filePath) {
  var check = await window.api.backupValidate(filePath);
  if (!check || !check.ok) throw new Error('تعذرت إعادة قراءة ملف النسخة بعد الاستعادة');
  // Re-read the validated file through the main process is not
  // exposed, so the renderer rebuilds state from the disk files it
  // just wrote: memory follows the disk getters, then localStorage
  // is rewritten from the same fresh values.
  var getters = [
    ['products', 'getProducts'], ['sales', 'getSales'], ['purchases', 'getPurchases'],
    ['customers', 'getCustomers'], ['suppliers', 'getSuppliers'], ['returns', 'getReturns'],
    ['expenses', 'getExpenses'], ['orders', 'getOrders'],
  ];
  var fresh = {};
  for (var i = 0; i < getters.length; i++) {
    var name = getters[i][0], fn = getters[i][1];
    try {
      if (window.api && typeof window.api[fn] === 'function') fresh[name] = await window.api[fn]();
    } catch (e) { backupDiagLog('restore-reload-failed', name + ' — ' + ((e && e.message) || e)); }
  }
  var cfgFresh = null;
  try { if (window.api && typeof window.api.getConfig === 'function') cfgFresh = await window.api.getConfig(); } catch (e) {}
  // Memory first, then localStorage from the same fresh values, so
  // loadLocal() below re-reads exactly what was just written.
  if (cfgFresh) { try { cfg = cfgFresh; } catch (e) {} }
  Object.keys(fresh).forEach(function (name) {
    if (!Array.isArray(fresh[name])) return;
    try {
      if (name === 'products') products = fresh[name];
      else if (name === 'sales') sales = fresh[name];
      else if (name === 'purchases') purchases = fresh[name];
      else if (name === 'customers') customers = fresh[name];
      else if (name === 'suppliers') suppliers = fresh[name];
      else if (name === 'returns') returns = fresh[name];
      else if (name === 'expenses') expenses = fresh[name];
      else if (name === 'orders') orders = fresh[name];
    } catch (e) {}
  });
  try {
    var d = { cfg: cfg, products: products, sales: sales, purchases: purchases, customers: customers, suppliers: suppliers, returns: returns, expenses: expenses, orders: orders };
    localStorage.setItem('smartbulse_v1', JSON.stringify(d));
    localStorage.setItem('sb_data_v1', JSON.stringify(d));
  } catch (e) { backupDiagLog('restore-localstorage-failed', (e && e.message) || String(e)); }
  // (2) localStorage keys from the backup file itself: the two
  // data stores verbatim when present, and the activity log rows
  // re-filed under their day keys.
  try {
    if (window.api && typeof window.api.backupSections === 'function') {
      var sec = await window.api.backupSections(filePath);
      if (sec && sec.ok && sec.sections) {
        var ls = sec.sections.localStorage || {};
        if (ls.smartbulse_v1) localStorage.setItem('smartbulse_v1', ls.smartbulse_v1);
        if (ls.sb_data_v1) localStorage.setItem('sb_data_v1', ls.sb_data_v1);
        if (Array.isArray(sec.sections.activityLog) && typeof saveLog === 'function') saveLog(sec.sections.activityLog);
      }
    }
  } catch (e) { backupDiagLog('restore-activity-log-failed', (e && e.message) || String(e)); }
  // Final verification: re-read from localStorage + the snapshot
  // cache and compare the counts with the backup file.
  try { if (typeof loadLocal === 'function') loadLocal(); } catch (e) {}
  var counts = check.counts || {};
  var mismatches = [];
  [['products', products], ['sales', sales], ['purchases', purchases], ['customers', customers], ['suppliers', suppliers], ['returns', returns], ['expenses', expenses], ['orders', orders]].forEach(function (pair) {
    if (counts[pair[0]] != null && (pair[1] || []).length !== counts[pair[0]]) mismatches.push(pair[0]);
  });
  if (mismatches.length) {
    backupDiagLog('restore-verify-mismatch', mismatches.join(', '));
    throw new Error('التحقق بعد الاستعادة فشل في أقسام: ' + mismatches.join('، '));
  }
  try {
    if (window.api && typeof window.api.cacheRead === 'function') {
      var snap = await window.api.cacheRead();
      if (snap && snap.lastSyncAt !== null) backupDiagLog('restore-verify-note', 'lastSyncAt لم يُصفَّر بعد الاستعادة');
    }
  } catch (e) {}
}
async function renderLastBackupLine() {
  var el = $('lastBackupLine');
  if (!el) return;
  try {
    if (!window.api || typeof window.api.backupLast !== 'function') { el.textContent = 'آخر نسخة: —'; return; }
    var res = await window.api.backupLast();
    if (!res || !res.record) { el.textContent = 'آخر نسخة: لسه مفيش نسخة احتياطية'; return; }
    var when = '';
    try { when = new Date(res.record.at).toLocaleString('ar-EG'); } catch (e) { when = res.record.at || ''; }
    el.textContent = 'آخر نسخة: ' + when + (res.fresh ? ' (حديثة — أقل من 24 ساعة)' : ' (أقدم من 24 ساعة)') + ' — ' + (res.record.fileName || '');
  } catch (e) {
    el.textContent = 'آخر نسخة: تعذر القراءة';
    backupDiagLog('backup-last-read-failed', (e && e.message) || String(e));
  }
}
function renderBackupSettings() {
  var page = (typeof document !== 'undefined') ? document.getElementById('pg-settings') : null;
  if (!page) return;
  var host = document.getElementById('backupHost');
  if (!host) {
    host = document.createElement('div');
    host.id = 'backupHost';
    page.appendChild(host);
  }
  if (!canBackupRestore()) {
    host.innerHTML = '<div class="cd" style="margin-top:16px"><div style="padding:16px 22px;font-size:12px;color:var(--t3)">النسخة الاحتياطية والاستعادة متاحة لمالك البرنامج والأدمن بس.</div></div>';
    return;
  }
  host.innerHTML = '<div class="cd" style="margin-top:16px">'
    + '<div class="cd-hd"><div class="cd-t"><div class="cd-ti" style="background:var(--accg)">'
    + '<svg class="ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>'
    + '</div><span>النسخة الاحتياطية والاستعادة</span></div></div>'
    + '<div style="padding:22px">'
    + '<div style="font-size:12px;color:var(--t3);margin-bottom:12px">النسخة بتشمل البيانات المحلية + السنابشوت + سجل النشاط + سجل الأسعار. قوالب الموقع والمسودات والشكاوى مش مشمولة — مصدرها السيرفر.</div>'
    + '<div style="font-size:12px;color:var(--red);margin-bottom:12px">تحذير: ملف النسخة فيه بيانات عملاء (تليفونات وعناوين) — احفظه في مكان آمن ومتشاركوش مع حد.</div>'
    + '<div id="lastBackupLine" style="font-size:13px;margin-bottom:12px">آخر نسخة: —</div>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-p btn-3d" data-eh-click="createBackup">نسخة احتياطية الآن</button><button class="btn btn-g btn-3d" data-eh-click="openRestorePicker">استعادة من ملف</button></div>'
    + '</div></div>';
  renderLastBackupLine();
}

App.backup = {
  isBackupLocked,
  setBackupLock,
  canBackupRestore,
  buildBackupPayload,
  collectBackupPayload,
  createBackup,
  openRestorePicker,
  confirmRestore,
  applyRestoredState,
  renderLastBackupLine,
  renderBackupSettings,
};
