// 1.1.8 item 10: one automatic sync per entry — fire-and-forget
// after enterProgram()'s await init(), through manualSync() with
// source 'auto'. Quiet on success, one warning toast on failure,
// never blocking the UI, never twice per entry, off when the
// settings checkbox is off (cfg.autoSync, default on).
// No Firebase, no DOM: the modules load in a stub-DOM vm world;
// a fake window.api (in-memory snapshot file) and a fake
// window.StoreFB (call-logging fetch/push) stand in for Electron +
// Firestore. The toast binding is replaced after load so the toast
// matrix is observable directly.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
// core.js is loaded so cfg exists (autoSync lives on it); today-tasks
// and shortcuts are not needed on this path.
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'updates', 'core'];

function makeWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const els = {};
  const makeEl = () => ({
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, textContent: '', innerHTML: '', value: '', checked: false, disabled: false,
    setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
    offsetWidth: 0, clientWidth: 0, clientHeight: 0,
    remove() {}, click() {}, focus() {}, closest() { return null; },
  });
  const document = {
    getElementById: (id) => (els[id] || (els[id] = makeEl())),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: () => makeEl(),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl(),
  };
  const ctx = {
    // Timers are stubbed: core.js calls startSplash() at load, which
    // schedules a 2s timer — the boot must not run inside the test.
    console, setTimeout: () => 0, clearTimeout: () => {}, localStorage, document,
    requestAnimationFrame: () => 0,
    window: null, navigator: {}, location: { href: '' },
    SFX: { error() {}, notify() {}, success() {}, login() {}, lowStock() {}, purchase() {} },
    __toasts: [],
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  vm.createContext(ctx);
  for (const m of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  // Capture toasts instead of rendering them: the matrix (auto quiet
  // on success, one warn on failure) is the observable behaviour.
  vm.runInContext('toast = function(m, t){ __toasts.push({msg: m, type: t || "suc"}); }', ctx);
  return ctx;
}

function makeFakeApi(ctx) {
  let stored = null;
  let storedText = null;
  const empty = () => vm.runInContext('App.sync.emptySnapshot()', ctx);
  return {
    _get: () => stored,
    _set: (s) => { storedText = JSON.stringify(s); stored = s ? JSON.parse(storedText) : null; },
    cacheRead: async () => (stored ? JSON.parse(JSON.stringify(stored)) : null),
    cacheWrite: async (s) => { storedText = JSON.stringify(s); stored = JSON.parse(storedText); return true; },
    outboxPush: async (entry) => {
      if (!stored) stored = empty();
      stored.outbox.push(JSON.parse(JSON.stringify(entry)));
      return stored.outbox.length;
    },
  };
}

// Call-logging stand-in for window.StoreFB fetch/push methods.
function makeFakeFb(opts) {
  const o = opts || {};
  const calls = [];
  const fb = {
    calls,
    state: { connected: o.connected !== false, user: { email: 'owner@test', uid: 'uid-owner' } },
    fetchOrdersPage: async (q) => {
      calls.push({ fn: 'fetchOrdersPage' });
      if (o.failPull) throw new Error('pull failed');
      let docs = (o.orders || []).slice();
      docs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      if (q.startAfter) {
        const idx = docs.findIndex((d) => d.id === q.startAfter.id);
        docs = idx >= 0 ? docs.slice(idx + 1) : [];
      }
      const pageSize = q.pageSize || 500;
      const page = docs.slice(0, pageSize);
      return { docs: JSON.parse(JSON.stringify(page)), lastDoc: page.length === pageSize ? { id: page[page.length - 1].id, createdAt: page[page.length - 1].createdAt } : null };
    },
    fetchCollectionPage: async (coll, q) => {
      calls.push({ fn: 'fetchCollectionPage', coll });
      const all = ((o.collections || {})[coll] || []).slice();
      const pageSize = (q && q.pageSize) || 500;
      let docs = all;
      if (q && q.startAfter) {
        const idx = docs.findIndex((d) => d.id === q.startAfter.id);
        docs = idx >= 0 ? docs.slice(idx + 1) : [];
      }
      const page = docs.slice(0, pageSize);
      return { docs: JSON.parse(JSON.stringify(page)), lastDoc: page.length === pageSize ? { id: page[page.length - 1].id } : null };
    },
    fetchSettingsDoc: async (docId) => {
      calls.push({ fn: 'fetchSettingsDoc', docId });
      return JSON.parse(JSON.stringify(((o.settings || {})[docId]) || {}));
    },
    runLazySweep: async () => {
      calls.push({ fn: 'runLazySweep' });
      return { swept: (o.sweep && o.sweep.swept) || 0, checked: (o.sweep && o.sweep.checked) || 0 };
    },
    getUsageCounters: () => ({
      day: new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }),
      reads: { total: o.readsToday || 0, byCollection: {} },
      writes: { total: 0, byCollection: {} },
    }),
  };
  return fb;
}

function setFakes(ctx, api, fb) {
  ctx.window.api = api;
  ctx.window.StoreFB = fb;
}

function orderDoc(id, daysAgo) {
  const d = new Date(Date.now() - daysAgo * 24 * 3600 * 1000);
  return {
    id, clientOrderId: 'ORD-' + id, status: 'delivered', paymentStatus: 'cod_paid',
    total: 230, amountDue: 230, deliveryFee: 30,
    createdAt: d.toISOString(), updatedAt: d.toISOString(),
    items: [{ productId: 'p1', name: 'لمبة', qty: 2, price: 100, unitCost: 60, subtotal: 200 }],
    customer: { name: 'عميل ' + id, phone: '01557887719' },
  };
}

function loadWithFakes(fbOpts) {
  const ctx = makeWorld();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb(fbOpts || {
    orders: [orderDoc('o1', 1), orderDoc('o2', 2), orderDoc('o3', 3)],
    collections: { products: [{ id: 'p1', name: 'لمبة' }] },
    settings: { governorates: { cairo: true } },
  });
  setFakes(ctx, api, fb);
  return { ctx, api, fb, sync: vm.runInContext('App.sync', ctx) };
}

function fetchCount(fb, fn) { return fb.calls.filter((c) => c.fn === fn).length; }

test('sync.js + core.js pass node --check', () => {
  for (const f of ['sync.js', 'core.js']) {
    const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', f)], { encoding: 'utf8' });
    assert.strictEqual(result.status, 0, 'js/' + f + ' fails node --check:\n' + (result.stderr || result.stdout || ''));
  }
});

test('autoSyncOnce: runs once per entry — the second call is a no-op', async () => {
  const { ctx, fb, sync } = loadWithFakes();
  const r1 = await sync.autoSyncOnce();
  assert.equal(r1.ok, true, 'first auto-sync runs');
  assert.equal(fetchCount(fb, 'fetchOrdersPage'), 1, 'one pull on the first call');
  const r2 = await sync.autoSyncOnce();
  assert.equal(r2, false, 'second call in the same entry does nothing');
  assert.equal(fetchCount(fb, 'fetchOrdersPage'), 1, 'no second pull');
});

test('autoSyncOnce: does not run when the checkbox is off (cfg.autoSync === false)', async () => {
  const { ctx, fb, sync } = loadWithFakes();
  vm.runInContext('cfg.autoSync = false', ctx);
  const r = await sync.autoSyncOnce();
  assert.equal(r, false);
  assert.equal(fb.calls.length, 0, 'zero Firestore calls');
  assert.equal(ctx.__toasts.length, 0, 'no toast at all');
});

test('autoSyncOnce: runs when cfg.autoSync is absent — default is on', async () => {
  const { ctx, fb, sync } = loadWithFakes();
  vm.runInContext('delete cfg.autoSync', ctx);
  assert.equal(sync.isAutoSyncEnabled(), true, 'undefined means on');
  const r = await sync.autoSyncOnce();
  assert.equal(r.ok, true);
  assert.equal(fetchCount(fb, 'fetchOrdersPage'), 1);
});

test('autoSyncOnce: fire-and-forget — the sync is already running before the promise resolves', async () => {
  const { sync } = loadWithFakes();
  const p = sync.autoSyncOnce();
  assert.equal(sync.getSyncStatus().inProgress, true, 'the UI never waits on the network');
  const r = await p;
  assert.equal(r.ok, true);
  assert.equal(sync.getSyncStatus().inProgress, false);
});

test('toast matrix: auto success is silent, manual success toasts', async () => {
  const { ctx, sync } = loadWithFakes();
  await sync.autoSyncOnce();
  assert.equal(ctx.__toasts.length, 0, 'auto success: quiet — the badge says the state');
  await sync.manualSync();
  assert.equal(ctx.__toasts.length, 1, 'manual success: one toast');
  assert.equal(ctx.__toasts[0].type, 'suc');
});

test('toast matrix: auto failure is ONE warning toast, manual failure is a red error', async () => {
  const { ctx, sync } = loadWithFakes({ failPull: true });
  await sync.autoSyncOnce();
  assert.equal(ctx.__toasts.length, 1, 'exactly one toast on auto failure');
  assert.equal(ctx.__toasts[0].type, 'warn', 'warning, not a red error');
  await sync.manualSync();
  assert.equal(ctx.__toasts.length, 2, 'the manual press toasts too');
  assert.equal(ctx.__toasts[1].type, 'err', 'manual failure stays a red error');
});

test('toast matrix: in-progress is silent in both cases', async () => {
  const { ctx, sync } = loadWithFakes();
  const p = sync.autoSyncOnce();
  const before = ctx.__toasts.length;
  const second = await sync.manualSync();
  assert.equal(second.ok, false);
  assert.equal(second.step, 'in-progress');
  assert.equal(ctx.__toasts.length, before, 'a press during a running sync used to show a false "sync failed" error');
  await p;
});

test('auto-sync does not run offline: no-connection, zero reads, one warning', async () => {
  const { ctx, fb, sync } = loadWithFakes({ connected: false });
  const r = await sync.autoSyncOnce();
  assert.equal(r.ok, false);
  assert.equal(r.step, 'no-connection');
  assert.equal(fb.calls.length, 0, 'zero Firestore reads while offline');
  assert.equal(ctx.__toasts.length, 1);
  assert.equal(ctx.__toasts[0].type, 'warn');
});

test('guardrail stops the auto-sync before any read', async () => {
  // The guardrail trips past 40,000 reads/day (strictly greater —
  // same rule as Android's guardrailHit), so 40,001 stops it.
  const { ctx, fb, sync } = loadWithFakes({ readsToday: 40001 });
  const r = await sync.autoSyncOnce();
  assert.equal(r.ok, false);
  assert.equal(r.step, 'guardrail');
  assert.equal(fb.calls.length, 0, 'zero reads past the guardrail');
  assert.equal(ctx.__toasts.length, 1);
  assert.equal(ctx.__toasts[0].type, 'warn');
});

test('reset: a second entry after sign-out re-runs the auto-sync', async () => {
  const { fb, sync } = loadWithFakes();
  await sync.autoSyncOnce();
  assert.equal(fetchCount(fb, 'fetchOrdersPage'), 1);
  sync.resetAutoSyncFlag();
  const r = await sync.autoSyncOnce();
  assert.equal(r.ok, true, 'a fresh entry syncs again');
  assert.equal(fetchCount(fb, 'fetchOrdersPage'), 2);
});

test('lazy sweep runs with the auto-sync like manual: quantified and logged', async () => {
  const { ctx, api, fb, sync } = loadWithFakes({
    orders: [orderDoc('o1', 1)],
    collections: { products: [{ id: 'p1', name: 'لمبة' }] },
    settings: {},
    sweep: { checked: 7, swept: 3 },
  });
  const r = await sync.manualSync();
  assert.equal(r.ok, true);
  assert.equal(fetchCount(fb, 'runLazySweep'), 1, 'the sweep runs inside the sync');
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  const entry = log.find((e) => e.action === 'lazy-sweep');
  assert.ok(entry, 'every run is logged, not only the ones that expired something');
  assert.equal(entry.detail, 'checked 7, expired 3');
  assert.ok(sync.getSyncStatus().readsUsed >= 7, 'checked reads join the day counters');
  const snap = api._get();
  assert.equal(snap.counters.writes, 3, 'swept writes join the day counters');
  assert.ok(snap.counters.reads >= 7, 'checked reads are persisted in the snapshot');
});
