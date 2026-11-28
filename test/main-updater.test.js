// Tests for the in-app updater downgrade guard (1.1.6 Task 4b).
// Loads main.js in node with a stubbed 'electron' (Module._load
// intercept) — no Electron, no window, no installer is ever run.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const Module = require('node:module');

const ROOT = path.join(__dirname, '..');

function loadMain() {
  const handlers = {};
  const fakeElectron = {
    app: {
      getVersion: () => '1.1.6',
      getPath: (name) => path.join(os.tmpdir(), 'sm-test-' + name),
      quit: () => {},
      whenReady: () => ({ then: () => {} }),
      on: () => {},
    },
    BrowserWindow: function () {},
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; }, on: () => {} },
    shell: { openExternal: async () => true },
  };
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') return fakeElectron;
    return origLoad.apply(this, arguments);
  };
  try {
    delete require.cache[require.resolve(path.join(ROOT, 'main.js'))];
    const main = require(path.join(ROOT, 'main.js'));
    return { main, handlers, fakeElectron };
  } finally {
    Module._load = origLoad;
  }
}

test('get-app-version handler returns the build version (package.json via app.getVersion)', async () => {
  const { handlers } = loadMain();
  assert.equal(typeof handlers['get-app-version'], 'function', 'the bridge channel exists');
  assert.equal(await handlers['get-app-version'](), '1.1.6');
});

test('installerTargetVersion parses the downloaded installer filename', () => {
  const { main } = loadMain();
  assert.equal(typeof main.installerTargetVersion, 'function');
  assert.equal(main.installerTargetVersion('/tmp/Store.Manager.Setup.1.1.5.exe'), '1.1.5');
  assert.equal(main.installerTargetVersion('/tmp/Store.Manager.Setup.1.2.0.exe'), '1.2.0');
  assert.equal(main.installerTargetVersion('/tmp/something-else.exe'), '');
  assert.equal(main.installerTargetVersion(null), '');
});

test('checkInstallDowngrade: upgrade and same-version installs are always allowed', () => {
  const { main } = loadMain();
  assert.equal(main.checkInstallDowngrade({ currentVersion: '1.1.6', targetVersion: '1.1.7' }).allowed, true);
  assert.equal(main.checkInstallDowngrade({ currentVersion: '1.1.6', targetVersion: '1.1.6' }).allowed, true);
  assert.equal(main.checkInstallDowngrade({ currentVersion: '1.1.6', targetVersion: '' }).allowed, true, 'an unparseable target cannot be proven a downgrade');
});

test('checkInstallDowngrade: a downgrade with no migration is allowed', () => {
  const { main } = loadMain();
  const r = main.checkInstallDowngrade({ currentVersion: '1.1.6', targetVersion: '1.1.5', migrationMigrated: false });
  assert.equal(r.allowed, true);
  assert.equal(r.reason, 'no-migration');
});

test('checkInstallDowngrade: a downgrade while migrated is refused until a restore runs', () => {
  const { main } = loadMain();
  const blocked = main.checkInstallDowngrade({
    currentVersion: '1.1.6', targetVersion: '1.1.5',
    migrationMigrated: true, backupPath: 'backups/2026-11-28/local-stores.json', restoredFrom: null,
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'migration-marker');
  assert.ok(blocked.error.includes('الرجوع لإصدار أقدم'), 'the refusal names the downgrade in Arabic, got: ' + blocked.error);
  // A restore from a DIFFERENT backup does not unblock it.
  const wrong = main.checkInstallDowngrade({
    currentVersion: '1.1.6', targetVersion: '1.1.5',
    migrationMigrated: true, backupPath: 'backups/2026-11-28/local-stores.json', restoredFrom: 'backups/2026-11-01/local-stores.json',
  });
  assert.equal(wrong.allowed, false);
  // A restore from the pre-migration backup unblocks it.
  const restored = main.checkInstallDowngrade({
    currentVersion: '1.1.6', targetVersion: '1.1.5',
    migrationMigrated: true, backupPath: 'backups/2026-11-28/local-stores.json', restoredFrom: 'backups/2026-11-28/local-stores.json',
  });
  assert.equal(restored.allowed, true);
  assert.equal(restored.reason, 'restored');
});

test('checkInstallDowngrade: a downgrade with unknown migration state is refused (fail closed)', () => {
  const { main } = loadMain();
  const r = main.checkInstallDowngrade({ currentVersion: '1.1.6', targetVersion: '1.1.5' });
  assert.equal(r.allowed, false, 'no marker info at all must not silently allow a downgrade');
  assert.equal(r.reason, 'migration-unknown');
});

test('install-update handler refuses when nothing was downloaded', async () => {
  const { handlers } = loadMain();
  const res = await handlers['install-update']();
  assert.equal(res.ok, false);
  assert.ok(res.error.includes('مفيش ملف منزّل'), 'got: ' + res.error);
});

test('preload bridge passes install options through (installUpdate accepts opts)', () => {
  const fs = require('node:fs');
  const preload = fs.readFileSync(path.join(ROOT, 'preload.js'), 'utf8');
  assert.ok(preload.includes("installUpdate: (opts) => ipcRenderer.invoke('install-update', opts)"),
    'installUpdate must forward the downgrade-guard inputs');
  assert.ok(preload.includes("getAppVersion: () => ipcRenderer.invoke('get-app-version')"),
    'the version bridge must exist');
});
