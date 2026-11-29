// 1.1.8 items 13 + 17: manual backup/restore + price history file.
// Loads main.js in node with a stubbed 'electron' (Module._load
// intercept) and a fresh tmp userData dir per load — no Electron, no
// window, no real dialogs are ever shown.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const Module = require('node:module');

const ROOT = path.join(__dirname, '..');

function loadMain() {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-backup-test-'));
  let savePath = path.join(userData, 'picked-backup.json');
  let openPath = savePath;
  const handlers = {};
  const fakeElectron = {
    app: {
      getVersion: () => '1.1.7',
      getPath: (name) => (name === 'userData' ? userData : path.join(os.tmpdir(), 'sm-test-' + name)),
      quit: () => {},
      whenReady: () => ({ then: () => {} }),
      on: () => {},
    },
    BrowserWindow: function () {},
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; }, on: () => {} },
    shell: { openExternal: async () => true },
    dialog: {
      showSaveDialog: async () => ({ canceled: false, filePath: savePath }),
      showOpenDialog: async () => ({ canceled: false, filePaths: [openPath] }),
    },
  };
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') return fakeElectron;
    return origLoad.apply(this, arguments);
  };
  try {
    delete require.cache[require.resolve(path.join(ROOT, 'main.js'))];
    const main = require(path.join(ROOT, 'main.js'));
    return { main, handlers, fakeElectron, userData, setSavePath: (p) => { savePath = p; }, setOpenPath: (p) => { openPath = p; } };
  } finally {
    Module._load = origLoad;
  }
}

function seedPayload() {
  return {
    local: {
      config: { companyName: 'Store Manager', currency: 'ج.م', lowStockLimit: 5 },
      products: [{ id: 'p1', name: 'لمبة', price: 100, costPrice: 60, stock: 10 }],
      sales: [{ id: 's1', total: 200 }],
      purchases: [], customers: [{ id: 'c1', name: 'أحمد', phone: '01512345678' }],
      suppliers: [], returns: [], expenses: [], orders: [],
    },
    activityLog: [{ id: 'a1', action: 'حفظ منتج', time: new Date().toISOString() }],
    priceHistory: [{ id: 'h1', productId: 'p1', field: 'price', from: 90, to: 100 }],
    localStorageData: { smartbulse_v1: '{"x":1}', sb_data_v1: '{"x":1}' },
    createdBy: { email: 'o@store.test', role: 'owner' },
  };
}
function validSnapshot() {
  return {
    schemaVersion: 1, lastSyncAt: new Date().toISOString(), lastSyncError: null,
    sync: { partial: false, cursors: {} },
    collections: { orders: [], products: [], inventory: [], productCosts: {}, admins: [], settings: {} },
    outbox: [], counters: { day: '', reads: 0, writes: 0 },
  };
}

test('canonicalChecksum: known vector — SHA-256 over sorted-key canonical JSON', () => {
  const { main } = loadMain();
  assert.equal(main.canonicalStringify({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}');
  assert.equal(main.canonicalChecksum({ a: 1 }), '015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862');
  assert.equal(main.canonicalChecksum({}), '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a');
});

test('buildBackupObject + validateBackupObject: a well-formed backup validates', () => {
  const { main } = loadMain();
  const obj = main.buildBackupObject(Object.assign(seedPayload(), { snapshot: validSnapshot(), appVersion: '1.1.7' }));
  assert.equal(obj.schemaVersion, 1);
  assert.equal(obj.sections.local.schemaVersion, 1);
  assert.equal(obj.sections.snapshot.schemaVersion, 1);
  assert.equal(obj.counts.products, 1);
  assert.equal(obj.counts.customers, 1);
  assert.equal(obj.counts.activityLog, 1);
  assert.equal(obj.counts.priceHistory, 1);
  assert.equal(obj.counts.sales, 1);
  assert.deepEqual(main.validateBackupObject(obj, '1.1.7'), { ok: true, errors: [] });
});

test('validateBackupObject rejects: bad checksum, bad schema, counts mismatch, duplicate id, newer app', () => {
  const { main } = loadMain();
  const base = main.buildBackupObject(Object.assign(seedPayload(), { snapshot: validSnapshot(), appVersion: '1.1.7' }));
  const tampered = JSON.parse(JSON.stringify(base));
  tampered.sections.local.products[0].price = 999;
  assert.equal(main.validateBackupObject(tampered, '1.1.7').ok, false, 'tampered price must fail the checksum');
  const badSchema = JSON.parse(JSON.stringify(base));
  badSchema.schemaVersion = 3;
  assert.ok(main.validateBackupObject(badSchema, '1.1.7').errors.join(' ').includes('3'), 'unknown schema version is named');
  const badSection = JSON.parse(JSON.stringify(base));
  badSection.sections.local.schemaVersion = 2;
  assert.equal(main.validateBackupObject(badSection, '1.1.7').ok, false, 'a section with a different schema version is rejected');
  const badCounts = JSON.parse(JSON.stringify(base));
  badCounts.counts.products = 99;
  assert.equal(main.validateBackupObject(badCounts, '1.1.7').ok, false, 'counts must match the real lengths');
  const dup = JSON.parse(JSON.stringify(base));
  dup.sections.local.products.push({ id: 'p1', name: 'نسخة' });
  dup.counts.products = 2;
  dup.checksum = main.canonicalChecksum(dup.sections);
  assert.equal(main.validateBackupObject(dup, '1.1.7').ok, false, 'a duplicate id is rejected even with a matching checksum');
  const newer = JSON.parse(JSON.stringify(base));
  newer.appVersion = '1.2.0';
  assert.equal(main.validateBackupObject(newer, '1.1.7').ok, false, 'a backup from a newer app version is refused');
  assert.equal(main.validateBackupObject(null, '1.1.7').ok, false);
  assert.equal(main.validateBackupObject({ schemaVersion: 1 }, '1.1.7').ok, false, 'missing sections is rejected');
});

test('isBackupFresh: under 24h is fresh, over 24h is not', () => {
  const { main } = loadMain();
  const now = Date.now();
  assert.equal(main.isBackupFresh({ schemaVersion: 1, at: new Date(now - 60 * 1000).toISOString() }, now), true);
  assert.equal(main.isBackupFresh({ schemaVersion: 1, at: new Date(now - 25 * 3600 * 1000).toISOString() }, now), false);
  assert.equal(main.isBackupFresh({ schemaVersion: 2, at: new Date(now).toISOString() }, now), false);
  assert.equal(main.isBackupFresh(null, now), false);
});

test('backup:create writes the file, verifies it, and records last-backup', async () => {
  const { handlers, userData } = loadMain();
  await handlers['cache:write'](null, validSnapshot());
  const res = await handlers['backup:create'](null, seedPayload());
  assert.equal(res.ok, true, 'create must succeed, got: ' + JSON.stringify(res));
  assert.ok(fs.existsSync(res.path), 'the backup file exists');
  const onDisk = JSON.parse(fs.readFileSync(res.path, 'utf8'));
  assert.equal(onDisk.sections.snapshot.data.collections.products.length, 0);
  assert.equal(onDisk.counts.products, 1);
  const last = JSON.parse(fs.readFileSync(path.join(userData, 'data', 'last-backup.json'), 'utf8'));
  assert.equal(last.path, res.path);
  assert.equal(last.schemaVersion, 1);
  const fresh = await handlers['backup:last']();
  assert.equal(fresh.fresh, true, 'a just-written backup is fresh');
  assert.equal(fresh.record.fileName, path.basename(res.path));
});

test('backup:create honours a cancelled save dialog (no file, no record)', async () => {
  const { handlers, fakeElectron, userData } = loadMain();
  fakeElectron.dialog.showSaveDialog = async () => ({ canceled: true });
  const res = await handlers['backup:create'](null, seedPayload());
  assert.equal(res.ok, false);
  assert.equal(res.canceled, true);
  assert.equal(fs.existsSync(path.join(userData, 'data', 'last-backup.json')), false);
});

test('backup:restore round-trip: data returns, snapshot lastSyncAt is nulled, safety file is a v1 backup', async () => {
  const { main, handlers, userData } = loadMain();
  await handlers['cache:write'](null, validSnapshot());
  const created = await handlers['backup:create'](null, seedPayload());
  assert.equal(created.ok, true);
  // Change the live data after the backup.
  await handlers['save-product'](null, { id: 'p1', name: 'لمبة', price: 500, costPrice: 60, stock: 1 });
  assert.equal((await handlers['get-products']())[0].price, 500);
  const payload = seedPayload();
  payload.current = seedPayload();
  payload.current.local.products = [{ id: 'p1', name: 'لمبة', price: 500, costPrice: 60, stock: 1 }];
  const restored = await handlers['backup:restore'](null, { filePath: created.path, discardOutbox: true, current: payload.current });
  assert.equal(restored.ok, true, 'restore must succeed, got: ' + JSON.stringify(restored));
  assert.equal((await handlers['get-products']())[0].price, 100, 'the price returns to the backed-up value');
  assert.equal((await handlers['get-products']())[0].stock, 10);
  const snap = await handlers['cache:read']();
  assert.equal(snap.lastSyncAt, null, 'restore zeroes lastSyncAt so the next sync is full');
  assert.deepEqual(snap.outbox, []);
  // The safety backup is one v1 file and validates with the same button's rules.
  assert.ok(restored.safetyPath && fs.existsSync(restored.safetyPath), 'a safety file was written');
  const safety = JSON.parse(fs.readFileSync(restored.safetyPath, 'utf8'));
  assert.equal(main.validateBackupObject(safety, '1.1.7').ok, true, 'the safety file is itself a valid v1 backup');
  assert.equal(safety.sections.local.products[0].price, 500, 'the safety file holds the pre-restore state');
  assert.equal(fs.readdirSync(path.join(userData, 'data', 'restore-safety')).length, 1);
});

test('backup:restore refuses a pending outbox without the discard flag, and proceeds with it', async () => {
  const { handlers } = loadMain();
  const snap = validSnapshot();
  snap.outbox = [{ id: 'ob1', type: 'order_status', state: 'pending', orderId: 'o1' }];
  await handlers['cache:write'](null, snap);
  const created = await handlers['backup:create'](null, seedPayload());
  assert.equal(created.ok, true);
  const blocked = await handlers['backup:restore'](null, { filePath: created.path, discardOutbox: false, current: seedPayload() });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, 'outbox-pending');
  assert.equal(blocked.count, 1);
  // Nothing was written: the live snapshot still has its outbox.
  assert.equal((await handlers['cache:read']()).outbox.length, 1);
  const allowed = await handlers['backup:restore'](null, { filePath: created.path, discardOutbox: true, current: seedPayload() });
  assert.equal(allowed.ok, true, 'with the explicit discard flag the restore proceeds');
  assert.deepEqual((await handlers['cache:read']()).outbox, []);
});

test('backup:restore refuses a tampered file before writing anything', async () => {
  const { handlers } = loadMain();
  await handlers['cache:write'](null, validSnapshot());
  const created = await handlers['backup:create'](null, seedPayload());
  const tamperedPath = path.join(path.dirname(created.path), 'tampered.json');
  const obj = JSON.parse(fs.readFileSync(created.path, 'utf8'));
  obj.sections.local.products[0].price = 777;
  fs.writeFileSync(tamperedPath, JSON.stringify(obj), 'utf8');
  const before = await handlers['get-products']();
  const res = await handlers['backup:restore'](null, { filePath: tamperedPath, discardOutbox: true, current: seedPayload() });
  assert.equal(res.ok, false);
  assert.deepEqual(await handlers['get-products'](), before, 'a refused restore writes nothing');
  const validated = await handlers['backup:validate'](null, tamperedPath);
  assert.equal(validated.ok, false);
  assert.ok(validated.errors.join(' ').includes('بصمة'), 'the refusal names the checksum');
});

test('backup:restore never replaces price-history.json — it only recreates it when missing', async () => {
  const { handlers, userData } = loadMain();
  await handlers['cache:write'](null, validSnapshot());
  // A live price row exists before the backup is taken.
  const live = await handlers['price-history:append'](null, { id: 'h-live', productId: 'p1', field: 'price', from: 80, to: 90, at: new Date().toISOString() });
  assert.equal(live.ok, true);
  const created = await handlers['backup:create'](null, seedPayload());
  // A newer price row lands after the backup.
  const appended = await handlers['price-history:append'](null, { id: 'h-new', productId: 'p1', field: 'price', from: 100, to: 120, at: new Date().toISOString() });
  assert.equal(appended.ok, true);
  const restored = await handlers['backup:restore'](null, { filePath: created.path, discardOutbox: true, current: seedPayload() });
  assert.equal(restored.ok, true);
  const rows = JSON.parse(fs.readFileSync(path.join(userData, 'data', 'price-history.json'), 'utf8'));
  assert.equal(rows.length, 2, 'the live rows survive — the file was not replaced by the backup copy');
  assert.ok(rows.some((r) => r.id === 'h-live'));
  assert.ok(rows.some((r) => r.id === 'h-new'));
  assert.ok(!rows.some((r) => r.id === 'h1'), 'the backup copy of the history did not overwrite the live file');
});

test('price-history:append + get-price-history-page: append-only, paged, filtered', async () => {
  const { main, handlers } = loadMain();
  for (let i = 0; i < 3; i++) {
    const r = await handlers['price-history:append'](null, { id: 'r' + i, productId: 'p1', productName: 'لمبة', field: i === 2 ? 'costPrice' : 'price', from: 100 + i, to: 110 + i, at: '2026-11-29T10:0' + i + ':00.000Z', source: 'local-product' });
    assert.equal(r.ok, true);
  }
  const page = await handlers['get-price-history-page'](null, { page: 0, pageSize: 2 });
  assert.equal(page.total, 3);
  assert.equal(page.rows.length, 2);
  assert.equal(page.rows[0].id, 'r2', 'newest first');
  const page2 = await handlers['get-price-history-page'](null, { page: 1, pageSize: 2 });
  assert.equal(page2.rows.length, 1);
  const costs = await handlers['get-price-history-page'](null, { field: 'costPrice' });
  assert.equal(costs.total, 1);
  assert.equal(costs.rows[0].field, 'costPrice');
  const q = await handlers['get-price-history-page'](null, { query: 'لمبة' });
  assert.equal(q.total, 3);
  const none = await handlers['get-price-history-page'](null, { query: 'no-such-product' });
  assert.equal(none.total, 0);
  // N1: the filtered total — a viewer without cost.view never counts
  // cost rows in the total or the pager.
  const noCost = await handlers['get-price-history-page'](null, { canSeeCost: false });
  assert.equal(noCost.total, 2, 'cost row excluded from the total');
  assert.ok(noCost.rows.every((r) => r.field !== 'costPrice'));
  // Pure filter mirrors the handler.
  assert.equal(main.filterPriceRows([{ field: 'price' }, { field: 'costPrice' }], { field: 'price' }).length, 1);
  assert.equal(main.filterPriceRows([{ field: 'price' }, { field: 'costPrice' }], { canSeeCost: false }).length, 1);
});

// N2: Main refuses backup/restore calls that do not carry an
// owner/admin caller — the renderer gate is not the only line, and
// Main has no session of its own, so the caller's role rides the
// payload and is checked here.
test('backup:create/restore (N2): a caller without an owner/admin role is refused in Main', async () => {
  const { main, handlers } = loadMain();
  assert.equal(main.isBackupCallerAllowed({ role: 'owner' }), true);
  assert.equal(main.isBackupCallerAllowed({ role: 'admin' }), true);
  assert.equal(main.isBackupCallerAllowed({ role: 'sales-manager' }), false);
  assert.equal(main.isBackupCallerAllowed({ role: 'customer-replies' }), false);
  assert.equal(main.isBackupCallerAllowed(null), false, 'an unknown caller is fail-closed');
  assert.equal(main.isBackupCallerAllowed({}), false);
  const noRole = seedPayload();
  delete noRole.createdBy;
  const refusedCreate = await handlers['backup:create'](null, noRole);
  assert.equal(refusedCreate.ok, false, 'create without a caller role must fail');
  assert.ok(refusedCreate.error.includes('للمالك'), 'the refusal names the role, got: ' + refusedCreate.error);
  const memberPayload = seedPayload();
  memberPayload.createdBy = { email: 'sm@store.test', role: 'sales-manager' };
  const refusedMember = await handlers['backup:create'](null, memberPayload);
  assert.equal(refusedMember.ok, false, 'a sales-manager may not create a backup');
  const created = await handlers['backup:create'](null, seedPayload());
  assert.equal(created.ok, true, 'the owner payload still creates');
  const refusedRestore = await handlers['backup:restore'](null, { filePath: created.path, discardOutbox: true, current: memberPayload });
  assert.equal(refusedRestore.ok, false, 'a sales-manager may not restore either');
});

test('price-history:append refuses a corrupt file instead of resetting it silently', async () => {
  const { handlers, userData } = loadMain();
  const file = path.join(userData, 'data', 'price-history.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{broken json', 'utf8');
  const res = await handlers['price-history:append'](null, { id: 'x', field: 'price' });
  assert.equal(res.ok, false);
  assert.ok(res.error.includes('تالف'), 'the failure names the corruption, got: ' + res.error);
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken json', 'the corrupt file is left untouched');
  const page = await handlers['get-price-history-page'](null, {});
  assert.equal(page.ok, false);
});

// N2 (renderer): canBackupRestore is fail-closed — with no team
// module and no known role it must return false, never the old
// fail-open true.
test('canBackupRestore (N2, renderer): fail-closed when the team module or the role is unknown', () => {
  const ctx = { console, setTimeout, clearTimeout, window: null, document: { getElementById: () => null } };
  ctx.window = ctx;
  ctx.App = {};
  vm.createContext(ctx);
  const code = fs.readFileSync(path.join(ROOT, 'js', 'backup.js'), 'utf8');
  vm.runInContext(code, ctx, { filename: 'js/backup.js' });
  const f = vm.runInContext('App.backup.canBackupRestore', ctx);
  assert.equal(f(), false, 'no team module at all → false');
  vm.runInContext(`App.team = { getMyPermissions: () => ({ role: 'sales-manager' }) }`, ctx);
  assert.equal(f(), false, 'a sales-manager may not back up');
  vm.runInContext(`App.team = { getMyPermissions: () => ({}) }`, ctx);
  assert.equal(f(), false, 'an unknown role → false');
  vm.runInContext(`App.team = { getMyPermissions: () => ({ role: 'owner' }) }`, ctx);
  assert.equal(f(), true, 'the owner may');
  vm.runInContext(`App.team = { getMyPermissions: () => ({ role: 'admin' }) }`, ctx);
  assert.equal(f(), true, 'an admin may');
});
