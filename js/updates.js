// Store Manager 1.1.8 — updates page (item 22).
// One source of truth for the in-app update UI: the check, the
// download + install, the live progress bar, and the "what's new"
// list. The mechanism itself (manifest fetch, streaming download,
// size + SHA-256 check, downgrade guard) lives in main.js /
// update-download.js and is unchanged — this module is UI only.
// Moved here from js/settings.js (checkForUpdate /
// downloadAndInstallUpdate) so the settings card is a shortcut only.
globalThis.App = globalThis.App || {};

// Module state: a download runs in the main process, so re-entering
// the page mid-download must NOT restart the check or the download.
let _updInfo = null;
let _updProgSubscribed = false; // progress listener is attached once, not per click
let isDownloading = false;
let lastPct = 0;
let lastIndeterminate = false; // N5: the last progress event had an unknown total
let lastReceivedMb = ''; // ...and how much it had received, so re-entry restores the same line

function updToast(msg, kind) {
  try { if (typeof toast === 'function') toast(msg, kind); } catch (e) {}
}
function updLog(details) {
  try { if (typeof logActivity === 'function') logActivity('تحديث', details); } catch (e) {}
}
function updEsc(s) {
  if (typeof escHtml === 'function') return escHtml(s);
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function updMb(b) { return ((b || 0) / 1048576).toFixed(1); }

function updShowBar(show) {
  const wrap = $('updBarWrap');
  if (wrap) wrap.style.display = show ? '' : 'none';
}
function updSetBarPct(pct) {
  const fill = $('updBarFill'), txt = $('updBarText');
  if (fill) { fill.classList.remove('indeterminate'); fill.style.width = pct + '%'; }
  if (txt) txt.textContent = 'جاري التحديث... ' + pct + '%';
}

function updRenderVersion(version, size) {
  const big = $('updBigVer');
  if (big) big.textContent = 'إدارة المتجر ' + version;
  const sz = $('updSize');
  if (sz) sz.textContent = size ? 'الحجم ' + updMb(size) + ' MB' : '';
}

// The "what's new" list: manifest exeNotes lines when present, else
// the old changelog as one paragraph, else one generic line. Never
// invents items. Rendered as table rows so the shared tbody stagger
// plays like every other list.
function updRenderNotes(notes, changelog, isCurrent) {
  const title = $('updNotesTitle'), list = $('updNotes');
  if (title) title.textContent = (notes && notes.length) ? (isCurrent ? 'الجديد في النسخة الحالية' : 'الجديد في التحديث ده') : 'عن التحديث';
  if (!list) return;
  if (notes && notes.length) {
    list.innerHTML = '<table><tbody>' + notes.map(function (n) {
      return '<tr><td>' + updEsc(n) + '</td></tr>';
    }).join('') + '</tbody></table>';
  } else if (changelog) {
    list.innerHTML = '<p>' + updEsc(changelog) + '</p>';
  } else {
    list.innerHTML = '<p>نسخة جديدة من إدارة المتجر.</p>';
  }
  try {
    if (typeof staggerRows === 'function') {
      const pg = typeof $ === 'function' ? $('pg-updates') : null;
      if (pg) staggerRows(pg);
    }
  } catch (e) {}
}

async function checkForUpdate() {
  if (isDownloading) return; // a download is running — show its progress, never re-check
  const st = $('updStatus'), btn = $('updCheckBtn'), dl = $('updDlBtn'), lbl = $('updDlLbl');
  if (!window.api || !window.api.checkUpdate) {
    if (st) st.textContent = 'فحص التحديثات غير متوفر في النسخة دي.';
    return;
  }
  if (st) st.textContent = 'جارٍ الفحص…';
  if (btn) btn.disabled = true;
  updShowBar(false);
  try {
    const res = await window.api.checkUpdate();
    _updInfo = res;
    if (res.error) {
      if (st) st.textContent = 'تعذر الفحص:' + res.error;
      updLog('تعذر الفحص: ' + res.error);
      if (dl) dl.disabled = true;
      // N6: a failed check must not leave a stale "حدّث الآن" label
      // from an earlier successful check on a disabled button.
      if (lbl) lbl.textContent = 'مفيش تحديث';
    } else if (res.updateAvailable) {
      if (st) st.textContent = 'فيه إصدار جديد: ' + res.latestVersion + ' (الحالي ' + res.currentVersion + ')';
      updRenderVersion(res.latestVersion, res.size);
      updRenderNotes(res.notes || [], res.changelog || '', false);
      if (dl) { dl.disabled = false; dl.style.display = ''; }
      if (lbl) lbl.textContent = 'حدّث الآن';
    } else {
      if (st) st.textContent = 'البرنامج محدّث — الإصدار ' + res.currentVersion + ' هو الأحدث.';
      updRenderVersion(res.currentVersion, res.size);
      updRenderNotes(res.notes || [], res.changelog || '', true);
      if (dl) dl.disabled = true;
      if (lbl) lbl.textContent = 'محدّث';
    }
  } catch (e) {
    if (st) st.textContent = 'تعذر الفحص:' + (e.message || e);
    updLog('تعذر الفحص: ' + (e.message || e));
    if (dl) dl.disabled = true;
    // N6: same stale-label guard as the res.error branch above.
    if (lbl) lbl.textContent = 'مفيش تحديث';
  } finally {
    if (btn) btn.disabled = false;
  }
}

// Live progress from the main process. Re-queries the DOM on every
// event: the page may have been re-rendered since the last one, so a
// closed-over element would be dead.
function updOnProgress(p) {
  const fill = $('updBarFill'), txt = $('updBarText'), prog = $('updProgress');
  if (p && p.total > 0) {
    const pct = Math.round((p.received / p.total) * 100);
    lastPct = pct;
    lastIndeterminate = false;
    updSetBarPct(pct);
    if (prog) prog.textContent = 'جارٍ التنزيل… ' + pct + '٪ (' + updMb(p.received) + ' MB من ' + updMb(p.total) + ' MB)';
  } else if (p) {
    // N5: an unknown total still records the indeterminate state,
    // so re-entering the page restores it instead of flashing 0%.
    lastIndeterminate = true;
    lastReceivedMb = updMb(p.received);
    if (fill) { fill.classList.add('indeterminate'); fill.style.width = ''; }
    if (txt) txt.textContent = 'جاري التحديث... ' + lastReceivedMb + ' MB';
    if (prog) prog.textContent = 'جارٍ التنزيل… ' + lastReceivedMb + ' MB';
  }
}

function updShowBrowserBtn() {
  const b = $('updBrowserBtn');
  if (b && _updInfo && _updInfo.url) b.style.display = '';
}
function downloadFromBrowser() {
  if (_updInfo && _updInfo.url && window.api && window.api.openExternal) window.api.openExternal(_updInfo.url);
}

async function downloadAndInstallUpdate() {
  const prog = $('updProgress'), dl = $('updDlBtn'), lbl = $('updDlLbl');
  if (isDownloading) { updToast('التنزيل شغال بالفعل'); return; }
  if (!_updInfo || !_updInfo.updateAvailable) { updToast('مفيش تحديث متاح', 'err'); return; }
  if (!window.api || !window.api.downloadUpdate) { updToast('التنزيل غير متوفر في النسخة دي', 'err'); return; }
  isDownloading = true;
  lastPct = 0;
  lastIndeterminate = false;
  lastReceivedMb = '';
  const browserBtn = $('updBrowserBtn');
  if (browserBtn) browserBtn.style.display = 'none';
  if (prog) prog.textContent = 'جارٍ التنزيل…';
  if (dl) dl.disabled = true;
  updShowBar(true);
  updOnProgress({ received: 0, total: (_updInfo && _updInfo.size) || 0 });
  if (window.api.onUpdateDownloadProgress && !_updProgSubscribed) {
    _updProgSubscribed = true;
    window.api.onUpdateDownloadProgress(updOnProgress);
  }
  try {
    const res = await window.api.downloadUpdate();
    if (!res.ok) {
      const err = res.error || '';
      if (prog) prog.textContent = 'تعذر التنزيل:' + err;
      const st = $('updStatus');
      if (st) st.textContent = 'تعذر التنزيل: ' + err;
      updLog('تعذر التنزيل: ' + err);
      updShowBrowserBtn();
      if (lbl) lbl.textContent = 'حاول تاني';
      return;
    }
    if (prog) prog.textContent = 'تم التنزيل والتحقق — جارٍ تشغيل المثبّت…';
    updSetBarPct(100);
    updLog('تم التنزيل — جارٍ تشغيل المثبّت');
    // The downgrade guard in main.js needs the migration marker
    // state (it lives in this renderer's localStorage). The restore
    // record is read if a restore flow has written one
    // ({restoredFrom}); no in-app restore writes it yet, so until
    // one exists a migrated install refuses every downgrade — the
    // safe direction.
    var marker = (typeof getMigrationMarker === 'function') ? getMigrationMarker() : null;
    var restoreRec = null;
    try { restoreRec = JSON.parse(localStorage.getItem('sb_migration_restore') || 'null'); } catch (e) { restoreRec = null; }
    const r2 = await window.api.installUpdate({
      migrationMigrated: !!(marker && marker.migrated),
      backupPath: marker ? marker.backupPath : null,
      restoredFrom: restoreRec ? restoreRec.restoredFrom : null,
    });
    if (!r2.ok) {
      if (prog) prog.textContent = 'تعذر تشغيل المثبّت:' + (r2.error || '');
      updLog('تعذر تشغيل المثبّت: ' + (r2.error || ''));
      if (lbl) lbl.textContent = 'حاول تاني';
    }
  } catch (e) {
    const msg = (e && e.message) || e;
    if (prog) prog.textContent = 'تعذر التنزيل:' + msg;
    const st = $('updStatus');
    if (st) st.textContent = 'تعذر التنزيل: ' + msg;
    updLog('تعذر التنزيل: ' + msg);
    updShowBrowserBtn();
    if (lbl) lbl.textContent = 'حاول تاني';
  } finally {
    isDownloading = false;
    if (dl) dl.disabled = false;
  }
}

// Page entry (called from showPage): auto-check, unless a download
// is already running — then show its live state instead.
function renderUpdatesPage() {
  if (isDownloading) {
    const st = $('updStatus'), dl = $('updDlBtn');
    if (lastIndeterminate) {
      // N5: restore the indeterminate bar exactly as the last
      // progress event left it — never strip it back to 0%.
      const fill = $('updBarFill'), txt = $('updBarText');
      if (st) st.textContent = 'جاري التحديث... ' + lastReceivedMb + ' MB';
      updShowBar(true);
      if (fill) { fill.classList.add('indeterminate'); fill.style.width = ''; }
      if (txt) txt.textContent = 'جاري التحديث... ' + lastReceivedMb + ' MB';
    } else {
      if (st) st.textContent = 'جاري التحديث... ' + lastPct + '%';
      updShowBar(true);
      updSetBarPct(lastPct);
    }
    if (dl) dl.disabled = true;
    return;
  }
  checkForUpdate();
}

App.updates = {
  checkForUpdate,
  downloadAndInstallUpdate,
  downloadFromBrowser,
  renderUpdatesPage,
  renderNotes: updRenderNotes,
  onProgress: updOnProgress,
  isDownloading: function () { return isDownloading; },
  lastPct: function () { return lastPct; },
  getInfo: function () { return _updInfo; },
};
