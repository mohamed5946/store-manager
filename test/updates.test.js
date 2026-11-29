// 1.1.8 item 22: the updates page (js/updates.js) — check, "what's
// new" list, progress bar, download failure, and re-entry while a
// download is running. No Firebase, no DOM: the modules load in a
// stub-DOM vm world in the real browser load order.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'updates'];

function makeWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const els = {};
  const makeEl = () => {
    const cls = new Set();
    return {
      classList: {
        add(c) { cls.add(c); }, remove(c) { cls.delete(c); },
        toggle(c) { if (cls.has(c)) cls.delete(c); else cls.add(c); },
        contains(c) { return cls.has(c); },
      },
      style: {}, textContent: '', innerHTML: '', value: '', checked: false,
      disabled: false,
      setAttribute() {}, getAttribute() { return null; },
      appendChild() {}, querySelector() { return null; },
      querySelectorAll() { return []; },
      addEventListener() {}, removeEventListener() {},
      getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
      offsetWidth: 0, clientWidth: 0, clientHeight: 0,
      remove() {}, click() {}, focus() {}, closest() { return null; },
    };
  };
  const document = {
    getElementById: (id) => els[id] || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: () => makeEl(),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl(),
  };
  const ctx = {
    console, setTimeout, clearTimeout, localStorage, document,
    window: null, navigator: {}, location: { href: '' },
    $: (id) => document.getElementById(id),
    _els: els,
    _makeEl: makeEl,
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  vm.createContext(ctx);
  return ctx;
}

function loadModules() {
  const ctx = makeWorld();
  for (const m of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  return ctx;
}

function seedUpdateEls(ctx) {
  for (const id of ['updBigVer', 'updSize', 'updStatus', 'updNotesTitle', 'updNotes', 'updDlBtn', 'updDlLbl', 'updCheckBtn', 'updBarWrap', 'updBarFill', 'updBarText', 'updProgress', 'updBrowserBtn']) {
    ctx._els[id] = ctx._makeEl();
  }
  ctx._els.updBrowserBtn.style.display = 'none';
  ctx._els.updBarWrap.style.display = 'none';
  return ctx._els;
}

const tick = () => new Promise((r) => setImmediate(r));

test('updates.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'updates.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/updates.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.updates exists with its named functions after load', () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  assert.equal(typeof updates, 'object', 'App.updates must exist');
  for (const fn of ['checkForUpdate', 'downloadAndInstallUpdate', 'downloadFromBrowser', 'renderUpdatesPage', 'renderNotes', 'onProgress']) {
    assert.equal(typeof updates[fn], 'function', 'App.updates.' + fn + ' must be a function');
  }
});

test('checkForUpdate with an update: big version + size + notes list, update button enabled', async () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  const els = seedUpdateEls(ctx);
  ctx.window.api = {
    checkUpdate: async () => ({
      updateAvailable: true, currentVersion: '1.1.7', latestVersion: '1.1.8',
      url: 'https://example.test/Setup.1.1.8.exe', size: 132036468, sha256: 'abc',
      notes: ['حالة مرتجع جديدة', 'حذف الطلب من جوه البرنامج'], changelog: 'old changelog',
    }),
  };
  await updates.checkForUpdate();
  assert.ok(els.updBigVer.textContent.includes('1.1.8'), 'big version shows 1.1.8, got: ' + els.updBigVer.textContent);
  assert.ok(els.updSize.textContent.includes('MB'), 'size shows MB, got: ' + els.updSize.textContent);
  assert.ok(els.updNotes.innerHTML.includes('حالة مرتجع جديدة'), 'first note renders');
  assert.ok(els.updNotes.innerHTML.includes('حذف الطلب من جوه البرنامج'), 'second note renders');
  assert.ok(els.updNotes.innerHTML.includes('<tr>'), 'notes render as staggered table rows');
  assert.equal(els.updDlBtn.disabled, false, 'update button is enabled');
  assert.equal(els.updDlLbl.textContent, 'حدّث الآن');
});

test('checkForUpdate with no update: "محدّث", update button disabled', async () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  const els = seedUpdateEls(ctx);
  ctx.window.api = {
    checkUpdate: async () => ({
      updateAvailable: false, currentVersion: '1.1.8', latestVersion: '1.1.8',
      url: 'https://example.test/Setup.1.1.8.exe', size: 132036468, sha256: 'abc',
      notes: ['حالة مرتجع جديدة'], changelog: '',
    }),
  };
  await updates.checkForUpdate();
  assert.ok(els.updStatus.textContent.includes('محدّث'), 'status says up to date, got: ' + els.updStatus.textContent);
  assert.equal(els.updDlBtn.disabled, true, 'update button is disabled when up to date');
  assert.equal(els.updDlLbl.textContent, 'محدّث');
  assert.equal(els.updNotesTitle.textContent, 'الجديد في النسخة الحالية');
  assert.ok(els.updNotes.innerHTML.includes('حالة مرتجع جديدة'), 'current-version notes still show');
});

test('renderNotes with no notes + changelog: one paragraph fallback, no invented items', async () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  const els = seedUpdateEls(ctx);
  ctx.window.api = {
    checkUpdate: async () => ({
      updateAvailable: true, currentVersion: '1.1.7', latestVersion: '1.1.8',
      url: 'https://example.test/Setup.1.1.8.exe', size: 100, sha256: 'abc',
      notes: [], changelog: '1.1.8 — إصلاحات عامة',
    }),
  };
  await updates.checkForUpdate();
  assert.ok(els.updNotes.innerHTML.includes('1.1.8 — إصلاحات عامة'), 'changelog shows as one paragraph');
  assert.ok(!els.updNotes.innerHTML.includes('<tr>'), 'no list items are invented from the changelog string');
  assert.equal(els.updNotesTitle.textContent, 'عن التحديث');
});

test('renderNotes with no notes and no changelog: generic line', async () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  const els = seedUpdateEls(ctx);
  ctx.window.api = {
    checkUpdate: async () => ({
      updateAvailable: true, currentVersion: '1.1.7', latestVersion: '1.1.8',
      url: 'https://example.test/Setup.1.1.8.exe', size: 100, sha256: 'abc',
      notes: [], changelog: '',
    }),
  };
  await updates.checkForUpdate();
  assert.ok(els.updNotes.innerHTML.includes('نسخة جديدة من إدارة المتجر.'), 'generic line, got: ' + els.updNotes.innerHTML);
});

test('onProgress: 45% fills the bar; unknown total shows MB only, indeterminate', () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  const els = seedUpdateEls(ctx);
  updates.onProgress({ received: 45, total: 100 });
  assert.equal(els.updBarFill.style.width, '45%');
  assert.ok(els.updBarText.textContent.includes('45%'), 'percent is inside the bar, got: ' + els.updBarText.textContent);
  assert.equal(els.updBarFill.classList.contains('indeterminate'), false);
  updates.onProgress({ received: 5 * 1048576, total: 0 });
  assert.ok(els.updBarText.textContent.includes('5.0 MB'), 'MB only, no invented percent, got: ' + els.updBarText.textContent);
  assert.ok(!els.updBarText.textContent.includes('%'), 'no percent when the total is unknown');
  assert.equal(els.updBarFill.classList.contains('indeterminate'), true);
});

test('downloadAndInstallUpdate on download failure: message + log + retry + browser button, no auto-open', async () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  const els = seedUpdateEls(ctx);
  const logs = [];
  ctx.logActivity = (a, d) => { logs.push([a, d]); };
  const opened = [];
  ctx.window.api = {
    downloadUpdate: async () => ({ ok: false, error: 'بصمة الملف مش مطابقة — الملف تالف' }),
    installUpdate: async () => { throw new Error('install must not run after a failed download'); },
    onUpdateDownloadProgress: () => {},
    openExternal: (url) => { opened.push(url); },
  };
  vm.runInContext(`_updInfo = { updateAvailable: true, url: 'https://example.test/x.exe', size: 100 };`, ctx);
  await updates.downloadAndInstallUpdate();
  assert.ok(els.updProgress.textContent.includes('بصمة الملف مش مطابقة'), 'failure reason shows, got: ' + els.updProgress.textContent);
  assert.ok(logs.some((l) => String(l[1]).includes('بصمة الملف مش مطابقة')), 'failure is logged with the reason');
  assert.equal(els.updDlBtn.disabled, false, 'button is enabled again for retry');
  assert.equal(els.updDlLbl.textContent, 'حاول تاني');
  assert.equal(els.updBrowserBtn.style.display, '', 'browser-download button appears');
  assert.equal(opened.length, 0, 'the browser link is NOT opened automatically');
  // The explicit button opens it.
  await updates.downloadFromBrowser();
  assert.deepEqual(opened, ['https://example.test/x.exe']);
});

test('downloadAndInstallUpdate: passes the migration marker state to installUpdate', async () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  const els = seedUpdateEls(ctx);
  const installs = [];
  ctx.window.api = {
    downloadUpdate: async () => ({ ok: true, path: '/tmp/x.exe' }),
    installUpdate: async (opts) => { installs.push(opts); return { ok: true }; },
    onUpdateDownloadProgress: () => {},
    openExternal: () => {},
  };
  vm.runInContext(`_updInfo = { updateAvailable: true, url: 'https://example.test/x.exe' };`, ctx);
  await updates.downloadAndInstallUpdate();
  assert.equal(installs.length, 1, 'the install runs after a good download');
  assert.equal(installs[0].migrationMigrated, false, 'no marker → not migrated');
  installs.length = 0;
  ctx.localStorage.setItem('sb_migration_v1', JSON.stringify({ migrated: true, backupPath: 'backups/2026-11-28/local-stores.json' }));
  await updates.downloadAndInstallUpdate();
  assert.equal(installs.length, 1);
  assert.equal(installs[0].migrationMigrated, true, 'the migrated marker travels with the install call');
  assert.equal(installs[0].backupPath, 'backups/2026-11-28/local-stores.json');
  assert.equal(installs[0].restoredFrom, null, 'no restore record exists yet');
});

test('re-entry mid-download: no re-check, live percent kept, second download refused, progress follows the live element', async () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  const els = seedUpdateEls(ctx);
  let checks = 0;
  let downloads = 0;
  let releaseDownload;
  const pending = new Promise((r) => { releaseDownload = r; });
  const toasts = [];
  ctx.toast = (m) => { toasts.push(m); };
  ctx.window.api = {
    checkUpdate: async () => { checks++; return { updateAvailable: true, currentVersion: '1.1.7', latestVersion: '1.1.8', url: 'https://example.test/x.exe', size: 100, sha256: 'abc', notes: [], changelog: '' }; },
    downloadUpdate: async () => { downloads++; return pending; },
    installUpdate: async () => ({ ok: true }),
    onUpdateDownloadProgress: () => {},
    openExternal: () => {},
  };
  vm.runInContext(`_updInfo = { updateAvailable: true, url: 'https://example.test/x.exe', size: 100 };`, ctx);
  const first = updates.downloadAndInstallUpdate();
  await tick();
  assert.equal(updates.isDownloading(), true, 'download is running');
  // Re-enter the page: the auto-check is skipped, the live state shows.
  updates.renderUpdatesPage();
  await tick();
  assert.equal(checks, 0, 'no check runs while a download is in flight');
  assert.ok(els.updStatus.textContent.includes('0%'), 'last known percent shows, got: ' + els.updStatus.textContent);
  assert.equal(els.updBarWrap.style.display, '', 'the bar is visible on re-entry');
  assert.equal(els.updDlBtn.disabled, true, 'update button stays disabled');
  // Progress moves; re-entry again shows the new percent.
  updates.onProgress({ received: 50, total: 100 });
  updates.renderUpdatesPage();
  assert.ok(els.updStatus.textContent.includes('50%'), 're-entry shows the new percent');
  // A second download press is refused with a toast, no second IPC.
  await updates.downloadAndInstallUpdate();
  assert.ok(toasts.some((t) => t.includes('التنزيل شغال بالفعل')), 'second press is refused with a toast');
  assert.equal(downloads, 1, 'no second download IPC was sent');
  // The progress handler follows a re-created DOM element, not a dead one.
  ctx._els.updBarFill = ctx._makeEl();
  ctx._els.updBarText = ctx._makeEl();
  updates.onProgress({ received: 75, total: 100 });
  assert.equal(ctx._els.updBarFill.style.width, '75%', 'the live element gets the new width');
  assert.ok(ctx._els.updBarText.textContent.includes('75%'), 'the live element gets the new text');
  releaseDownload({ ok: true, path: '/tmp/x.exe' });
  await first;
  assert.equal(updates.isDownloading(), false, 'download flag clears when done');
});

test('renderUpdatesPage auto-checks on entry when nothing is downloading', async () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  seedUpdateEls(ctx);
  let checks = 0;
  ctx.window.api = {
    checkUpdate: async () => {
      checks++;
      return { updateAvailable: false, currentVersion: '1.1.8', latestVersion: '1.1.8', url: '', size: 0, sha256: '', notes: [], changelog: '' };
    },
  };
  updates.renderUpdatesPage();
  await tick();
  await tick();
  assert.equal(checks, 1, 'entering the page triggers one automatic check');
});

// N5: with an unknown total the bar is indeterminate; re-entering
// the page mid-download must restore that bar (with its MB figure),
// not strip the class and show an invented 0%.
test('re-entry mid-download with unknown total (N5): the indeterminate bar survives re-entry', async () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  const els = seedUpdateEls(ctx);
  let releaseDownload;
  const pending = new Promise((r) => { releaseDownload = r; });
  ctx.window.api = {
    downloadUpdate: async () => pending,
    installUpdate: async () => ({ ok: true }),
    onUpdateDownloadProgress: () => {},
    openExternal: () => {},
  };
  vm.runInContext(`_updInfo = { updateAvailable: true, url: 'https://example.test/x.exe', size: 100 };`, ctx);
  const first = updates.downloadAndInstallUpdate();
  await tick();
  assert.equal(updates.isDownloading(), true, 'download is running');
  updates.onProgress({ received: 5 * 1048576, total: 0 });
  assert.equal(els.updBarFill.classList.contains('indeterminate'), true, 'unknown total → indeterminate');
  updates.renderUpdatesPage();
  assert.equal(els.updBarFill.classList.contains('indeterminate'), true, 're-entry keeps the indeterminate bar');
  assert.ok(els.updBarText.textContent.includes('5.0 MB'), 'the MB figure survives re-entry, got: ' + els.updBarText.textContent);
  assert.ok(!els.updBarText.textContent.includes('0%'), 'no invented 0% on re-entry');
  releaseDownload({ ok: true, path: '/tmp/x.exe' });
  await first;
  assert.equal(updates.isDownloading(), false, 'download flag clears when done');
});

// N6: a failed check must not leave a stale "حدّث الآن" label from
// an earlier successful check on a disabled button.
test('checkForUpdate failure (N6): the label says مفيش تحديث, not a stale حدّث الآن', async () => {
  const ctx = loadModules();
  const updates = vm.runInContext('App.updates', ctx);
  const els = seedUpdateEls(ctx);
  els.updDlLbl.textContent = 'حدّث الآن';
  els.updDlBtn.disabled = false;
  ctx.window.api = { checkUpdate: async () => ({ error: 'offline' }) };
  await updates.checkForUpdate();
  assert.equal(els.updDlBtn.disabled, true, 'the button is disabled on a failed check');
  assert.equal(els.updDlLbl.textContent, 'مفيش تحديث', 'the res.error branch resets the label');
  els.updDlLbl.textContent = 'حدّث الآن';
  els.updDlBtn.disabled = false;
  ctx.window.api = { checkUpdate: async () => { throw new Error('offline'); } };
  await updates.checkForUpdate();
  assert.equal(els.updDlBtn.disabled, true);
  assert.equal(els.updDlLbl.textContent, 'مفيش تحديث', 'the thrown-error branch resets the label too');
});
