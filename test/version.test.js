// 1.1.8 Phase 4: the version bump — package.json says 1.1.8 and the
// in-app updater (main.js) treats a 1.1.8 manifest entry as newer
// than an installed 1.1.7. Loads main.js the same way
// test/main-updater.test.js does (stubbed 'electron', no window).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Module = require('node:module');

const ROOT = path.join(__dirname, '..');

function loadMain(version) {
  const handlers = {};
  const fakeElectron = {
    app: {
      getVersion: () => version,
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
    return { main, handlers };
  } finally {
    Module._load = origLoad;
  }
}

test('package.json version is 1.1.8', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '1.1.8');
});

test('compareVersions in main.js treats 1.1.7 as newer than 1.1.6', () => {
  const { main } = loadMain('1.1.6');
  assert.equal(main.compareVersions('1.1.7', '1.1.6'), 1);
  assert.equal(main.compareVersions('1.1.6', '1.1.7'), -1);
  assert.equal(main.compareVersions('1.1.7', '1.1.7'), 0);
});

test('check-update: a 1.1.7 manifest entry is an update for 1.1.6, not for 1.1.7', async () => {
  const manifest = { exe: { version: '1.1.7', url: 'https://example.invalid/Setup.1.1.7.exe', size: 123, sha256: 'abc' } };
  const origFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => manifest });
  try {
    const { handlers } = loadMain('1.1.6');
    const res = await handlers['check-update']();
    assert.equal(res.updateAvailable, true, '1.1.6 must see 1.1.7 as an update');
    assert.equal(res.latestVersion, '1.1.7');
    assert.equal(res.currentVersion, '1.1.6');
    const { handlers: handlers2 } = loadMain('1.1.7');
    const res2 = await handlers2['check-update']();
    assert.equal(res2.updateAvailable, false, '1.1.7 must not see 1.1.7 as an update');
  } finally {
    global.fetch = origFetch;
  }
});

test('check-update: returns exeNotes as notes and the changelog (item 22)', async () => {
  const manifest = {
    exe: { version: '1.1.8', url: 'https://example.invalid/Setup.1.1.8.exe', size: 123, sha256: 'abc' },
    exeNotes: ['حالة مرتجع جديدة', 'حذف الطلب من جوه البرنامج'],
    changelog: '1.1.8 — إصلاحات عامة',
  };
  const origFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => manifest });
  try {
    const { handlers } = loadMain('1.1.7');
    const res = await handlers['check-update']();
    assert.equal(res.updateAvailable, true);
    assert.deepEqual(res.notes, ['حالة مرتجع جديدة', 'حذف الطلب من جوه البرنامج']);
    assert.equal(res.changelog, '1.1.8 — إصلاحات عامة');
  } finally {
    global.fetch = origFetch;
  }
});

test('check-update: missing exeNotes returns [] and missing changelog returns empty string', async () => {
  const manifest = { exe: { version: '1.1.8', url: 'https://example.invalid/Setup.1.1.8.exe', size: 123, sha256: 'abc' } };
  const origFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => manifest });
  try {
    const { handlers } = loadMain('1.1.7');
    const res = await handlers['check-update']();
    assert.deepEqual(res.notes, [], 'no exeNotes → empty notes, the page falls back to the changelog');
    assert.equal(res.changelog, '');
  } finally {
    global.fetch = origFetch;
  }
});

test('check-update: malformed exeNotes falls back to [] but the changelog still arrives', async () => {
  const manifest = {
    exe: { version: '1.1.8', url: 'https://example.invalid/Setup.1.1.8.exe', size: 123, sha256: 'abc' },
    exeNotes: 'not an array',
    changelog: '1.1.8 — إصلاحات عامة',
  };
  const origFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => manifest });
  try {
    const { handlers } = loadMain('1.1.7');
    const res = await handlers['check-update']();
    assert.deepEqual(res.notes, []);
    assert.equal(res.changelog, '1.1.8 — إصلاحات عامة', 'the fallback still works on a bad exeNotes shape');
  } finally {
    global.fetch = origFetch;
  }
});

test('sanitizeExeNotes: caps at 30 lines of 200 chars, rejects non-string items', () => {
  const { main } = loadMain('1.1.7');
  assert.deepEqual(main.sanitizeExeNotes('nope'), []);
  assert.deepEqual(main.sanitizeExeNotes({ a: 1 }), []);
  assert.deepEqual(main.sanitizeExeNotes(['ok', 5]), [], 'one non-string item rejects the whole list');
  assert.deepEqual(main.sanitizeExeNotes(['a', 'b']), ['a', 'b']);
  const many = Array.from({ length: 35 }, (_, i) => 'line ' + i);
  assert.equal(main.sanitizeExeNotes(many).length, 30, 'capped at 30 lines');
  assert.equal(main.sanitizeExeNotes(['x'.repeat(250)])[0].length, 200, 'long lines are cut to 200 chars');
});
