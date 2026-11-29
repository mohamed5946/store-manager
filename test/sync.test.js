// Cache + manual sync + outbox.
// The sync module owns the offline snapshot (schema v1, file-backed
// through window.api), the manual sync press (push outbox -> paged
// pull -> rebuild projection -> lastSyncAt), and the outbox (order
// status / payment / role edits ONLY — D2: manual sales are refused).
// No Firebase, no real DOM: the modules load in a stub-DOM vm world;
// a fake window.api (in-memory snapshot file) and a fake window.StoreFB
// (call-logging fetch/push) stand in for Electron + Firestore.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth'];

function makeWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const makeEl = () => ({
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, textContent: '', innerHTML: '', value: '', checked: false,
    setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
    offsetWidth: 0, clientWidth: 0, clientHeight: 0,
    remove() {}, click() {}, focus() {}, closest() { return null; },
  });
  const document = {
    getElementById: () => null,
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
    // uid() lives in core.js (not loaded here); logActivity needs it
    // to write diagnostics entries.
    uid: () => 'test-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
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

// In-memory stand-in for the Electron snapshot file (userData/cache/snapshot.json).
// It keeps the last written TEXT, like the real file: cacheWrite stores
// the JSON string, cacheRead parses it back.
function makeFakeApi(ctx) {
  let stored = null;
  let storedText = null;
  let failWrites = false;
  const empty = () => vm.runInContext('App.sync.emptySnapshot()', ctx);
  return {
    _get: () => stored,
    _set: (s) => { storedText = JSON.stringify(s); stored = s ? JSON.parse(storedText) : null; },
    _getText: () => storedText,
    _setFailWrites: (v) => { failWrites = v; },
    cacheRead: async () => (stored ? JSON.parse(JSON.stringify(stored)) : null),
    cacheWrite: async (s) => {
      if (failWrites) throw new Error('disk full');
      storedText = JSON.stringify(s);
      stored = JSON.parse(storedText);
      return true;
    },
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
    // Signed-in state, so logActivity can write diagnostics entries.
    state: { connected: true, user: { email: 'owner@test', uid: 'uid-owner' } },
    fetchOrdersPage: async (q) => {
      calls.push({ fn: 'fetchOrdersPage', opts: JSON.parse(JSON.stringify(q || {}, (k, v) => (k === 'startAfter' && v ? { id: v.id } : v))) });
      if (o.failPull) throw new Error('pull failed');
      let docs = (o.orders || []).slice();
      if (q.windowStart) docs = docs.filter((d) => new Date(d.createdAt) >= new Date(q.windowStart));
      if (q.updatedAfter) docs = docs.filter((d) => new Date(d.updatedAt || d.createdAt) > new Date(q.updatedAfter));
      if (q.resumeAfter) docs = docs.filter((d) => new Date(d.createdAt) <= new Date(q.resumeAfter.createdAt));
      docs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      if (q.startAfter) {
        const idx = docs.findIndex((d) => d.id === q.startAfter.id);
        docs = idx >= 0 ? docs.slice(idx + 1) : [];
      }
      const pageSize = q.pageSize || 500;
      const page = docs.slice(0, pageSize);
      const lastDoc = page.length === pageSize ? { id: page[page.length - 1].id, createdAt: page[page.length - 1].createdAt } : null;
      return { docs: JSON.parse(JSON.stringify(page)), lastDoc };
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
    updateOrderStatus: async (order, to, opts) => {
      calls.push({ fn: 'updateOrderStatus', id: order.id, to, opts });
      if (o.failPush) throw new Error('push failed');
      return true;
    },
    updateOrderPaymentStatus: async (order, to) => {
      calls.push({ fn: 'updateOrderPaymentStatus', id: order.id, to });
      if (o.failPush) throw new Error('push failed');
      return true;
    },
    runLazySweep: async () => { calls.push({ fn: 'runLazySweep' }); return { swept: 0 }; },
    // Counted reads for today (the wrapper counters in production):
    // the guardrail reads this, not the pull size.
    getUsageCounters: () => ({
      day: new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }),
      reads: { total: o.readsToday || 0, byCollection: {} },
      writes: { total: 0, byCollection: {} },
    }),
    // Test hooks: mutate the fake's data without breaking its closures.
    _setOrders: (list) => { o.orders = list; },
    _setFail: (k, v) => { o[k] = v; },
  };
  return fb;
}

function setFakes(ctx, api, fb) {
  // ctx.window IS the vm global object, so a direct assignment lands
  // in the module world (no runInContext indirection needed).
  ctx.window.api = api;
  ctx.window.StoreFB = fb;
}

function orderDoc(id, daysAgo, extra) {
  const d = new Date(Date.now() - daysAgo * 24 * 3600 * 1000);
  return Object.assign({
    id, clientOrderId: 'ORD-' + id, status: 'delivered', paymentStatus: 'cod_paid',
    total: 230, amountDue: 230, deliveryFee: 30,
    createdAt: d.toISOString(), updatedAt: d.toISOString(),
    items: [{ productId: 'p1', name: 'لمبة', qty: 2, price: 100, unitCost: 60, subtotal: 200 }],
    customer: { name: 'عميل ' + id, phone: '01557887719' },
  }, extra || {});
}

const NO_SLEEP = () => Promise.resolve();

test('sync.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'sync.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/sync.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.sync exists with the cache/sync interface after load', () => {
  const ctx = loadModules();
  const sync = vm.runInContext('App.sync', ctx);
  assert.equal(typeof sync, 'object', 'App.sync must exist');
  for (const fn of ['initStoreFirebase', 'onStoreStateChange', 'startLiveListeners', 'stopLiveListeners', 'updateFbBadge', 'renderStoreConnection', 'openStoreSite', 'runStoreSweep', 'checkOrphanOrders', 'repairOrphanOrderRow', 'emptySnapshot', 'isValidSnapshot', 'isSnapshotStale', 'evictSnapshot', 'sanitizeSnapshotForSave', 'reviveSnapshotFromLoad', 'saveSnapshot', 'loadCacheIntoState', 'manualSync', 'runSync', 'retryOutbox', 'enqueueOutbox', 'pushOutbox', 'pullAll', 'applyPulledOrders', 'applyPulledById', 'updateCachedOrder', 'getSyncStatus', 'getOutboxBacklog', 'syncBadgeHtml', 'renderSyncBadge', 'renderSyncButton', 'guardrailHit', 'readsToday', 'syncTimesText']) {
    assert.equal(typeof sync[fn], 'function', 'App.sync.' + fn + ' must be a function');
  }
});

test('emptySnapshot has the v1 shape', () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.sync.emptySnapshot()', ctx);
  assert.equal(s.schemaVersion, 1);
  assert.equal(Object.keys(s.collections).sort().join(','), 'admins,inventory,orders,productCosts,products,settings');
  assert.equal(s.outbox.length, 0);
  assert.equal(s.lastSyncAt, null);
  assert.equal(typeof s.counters, 'object');
});

test('isValidSnapshot rejects a version mismatch and a malformed snapshot', () => {
  const ctx = loadModules();
  const sync = vm.runInContext('App.sync', ctx);
  assert.equal(sync.isValidSnapshot(null), false);
  assert.equal(sync.isValidSnapshot({}), false);
  const good = sync.emptySnapshot();
  assert.equal(sync.isValidSnapshot(good), true);
  assert.equal(sync.isValidSnapshot(Object.assign({}, good, { schemaVersion: 2 })), false, 'a v2 snapshot is discarded, not trusted');
  assert.equal(sync.isValidSnapshot(Object.assign({}, good, { collections: null })), false);
  assert.equal(sync.isValidSnapshot(Object.assign({}, good, { outbox: {} })), false);
});

test('sync round-trip: pull pages, rebuild, lastSyncAt updates', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({
    orders: [orderDoc('o1', 1), orderDoc('o2', 2), orderDoc('o3', 3)],
    collections: { products: [{ id: 'p1', name: 'لمبة' }] },
    settings: { governorates: { cairo: true } },
  });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  const res = await sync.runSync({ pageSize: 2, sleep: NO_SLEEP });
  assert.equal(res.ok, true, 'sync must succeed: ' + JSON.stringify(res));
  assert.equal(vm.runInContext('storeOrders.length', ctx), 3, 'all three orders pulled across pages');
  assert.equal(vm.runInContext('storeProducts.length', ctx), 1);
  const snap = api._get();
  assert.equal(snap.collections.orders.length, 3);
  assert.ok(snap.lastSyncAt, 'lastSyncAt advances on a good sync');
  assert.equal(sync.getSyncStatus().partial, false);
  assert.ok(sync.getSyncStatus().readsUsed > 0);
  const feed = vm.runInContext('App.projection.buildUnifiedFeed()', ctx);
  assert.equal(feed.projected.length, 3, 'the projection rebuilds from the pulled orders');
  const orderCalls = fb.calls.filter((c) => c.fn === 'fetchOrdersPage');
  assert.equal(orderCalls.length, 2, 'pageSize 2 forces two pages for three orders');
  assert.ok(orderCalls[0].opts.windowStart, 'the first page carries the 90-day window start');
});

test('paged pull: 1200 orders arrive in 500/500/200 pages within the 90-day window', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const orders = [];
  for (let i = 0; i < 1200; i++) orders.push(orderDoc('o' + i, (i % 80) + 1));
  const fb = makeFakeFb({ orders });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, true);
  assert.equal(vm.runInContext('storeOrders.length', ctx), 1200);
  const orderCalls = fb.calls.filter((c) => c.fn === 'fetchOrdersPage');
  assert.equal(orderCalls.length, 3, '1200 orders at page 500 = 3 pages');
  const winStart = new Date(orderCalls[0].opts.windowStart).getTime();
  const ninetyDaysAgo = Date.now() - 90 * 24 * 3600 * 1000;
  assert.ok(Math.abs(winStart - ninetyDaysAgo) < 24 * 3600 * 1000, 'window start is ~90 days ago');
  assert.ok(!orderCalls[0].opts.startAfter, 'the first page has no cursor');
  assert.ok(orderCalls[1].opts.startAfter, 'the second page carries a startAfter cursor');
});

test('watermark delta: a second sync pulls only changed docs', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 5), orderDoc('o2', 6)] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const first = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(first.ok, true);
  const mark = sync.getSyncStatus().lastSyncAt;
  assert.ok(mark);
  // One new order + one changed order since the watermark (updatedAt
  // safely after the watermark, not the same millisecond).
  fb.calls.length = 0;
  const nowIso = new Date(Date.now() + 60000).toISOString();
  const changed = orderDoc('o2', 6, { status: 'ready', updatedAt: nowIso });
  const added = orderDoc('o3', 0, { updatedAt: nowIso });
  fb._setOrders([orderDoc('o1', 5), changed, added]);
  const second = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(second.ok, true);
  const orderCalls = fb.calls.filter((c) => c.fn === 'fetchOrdersPage');
  assert.equal(orderCalls.length, 1, 'a delta sync is one page when little changed');
  assert.equal(orderCalls[0].opts.updatedAfter, mark, 'the delta carries the watermark, not a full-window pull');
  assert.equal(vm.runInContext('storeOrders.length', ctx), 3, 'the new order joins, the old ones stay');
  const o2 = vm.runInContext('storeOrders.find(function(o){return o.id==="o2";}).status', ctx);
  assert.equal(o2, 'ready', 'the changed doc overwrites its cached copy');
});

test('per-sync 5,000-read cap degrades to cache with partial state, then resumes', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const orders = [];
  for (let i = 0; i < 6000; i++) orders.push(orderDoc('o' + i, (i % 80) + 1));
  const fb = makeFakeFb({ orders });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const first = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(first.ok, true, 'a capped sync still succeeds — it degrades, it does not fail');
  assert.equal(sync.getSyncStatus().partial, true, 'the cap marks the sync partial');
  assert.equal(sync.getSyncStatus().lastSyncAt, null, 'lastSyncAt does NOT advance on a partial sync');
  assert.ok(sync.getSyncStatus().readsUsed <= 5000, 'reads stay within the per-sync budget, got ' + sync.getSyncStatus().readsUsed);
  const cachedFirst = vm.runInContext('storeOrders.length', ctx);
  assert.ok(cachedFirst > 0 && cachedFirst < 6000, 'a prefix of the orders is cached: ' + cachedFirst);
  // The next press resumes from the stored cursor and finishes.
  const second = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(second.ok, true);
  assert.equal(sync.getSyncStatus().partial, false);
  assert.ok(sync.getSyncStatus().lastSyncAt, 'lastSyncAt advances once the pull completes');
  assert.equal(vm.runInContext('storeOrders.length', ctx), 6000);
});

test('stale badge: empty cache, old lastSyncAt, failed sync', () => {
  const ctx = loadModules();
  const sync = vm.runInContext('App.sync', ctx);
  assert.equal(sync.isSnapshotStale(sync.emptySnapshot(), Date.now()), true, 'no lastSyncAt is stale');
  const old = sync.emptySnapshot();
  old.lastSyncAt = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
  assert.equal(sync.isSnapshotStale(old, Date.now()), true, 'older than 24h is stale');
  const fresh = sync.emptySnapshot();
  fresh.lastSyncAt = new Date(Date.now() - 3600 * 1000).toISOString();
  assert.equal(sync.isSnapshotStale(fresh, Date.now()), false, 'an hour ago is fresh');
  const failed = sync.emptySnapshot();
  failed.lastSyncAt = new Date(Date.now() - 3600 * 1000).toISOString();
  failed.lastSyncError = 'pull failed';
  assert.equal(sync.isSnapshotStale(failed, Date.now()), true, 'a failed sync is stale even when recent');
  assert.ok(sync.syncBadgeHtml({ stale: true, partial: false, backlog: 0 }).includes('قديمة'), 'stale badge names the staleness');
  assert.ok(sync.syncBadgeHtml({ stale: false, partial: true, backlog: 0 }).includes('جزئية'), 'partial badge names the partial state');
  assert.ok(sync.syncBadgeHtml({ stale: false, partial: false, backlog: 3 }).includes('3'), 'backlog badge shows the count');
  assert.equal(sync.syncBadgeHtml({ stale: false, partial: false, backlog: 0 }), '', 'fresh + empty outbox shows no badge');
});

// ---- 1.1.6 fix round, M1: the 40,000/day read guardrail (Android
// has it in sync_cache.dart — guardrailHit past 40,000, serve cache).
// Past the guardrail a sync press issues NO fresh reads, serves the
// cache with a stale badge, and leaves lastSyncAt where it was;
// exactly 40,000 still syncs.
test('guardrailHit: 39,999 and 40,000 pass, 40,001 trips', () => {
  const ctx = loadModules();
  const sync = vm.runInContext('App.sync', ctx);
  assert.equal(sync.guardrailHit(39999), false);
  assert.equal(sync.guardrailHit(40000), false, 'exactly 40,000 is still allowed (Android: reads > 40000)');
  assert.equal(sync.guardrailHit(40001), true);
  assert.equal(sync.guardrailHit(0), false);
});

test('guardrail: past 40,000 reads the sync press reads nothing and serves cache', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)], readsToday: 40001 });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  // A good sync first, so lastSyncAt has a value to protect.
  fb._setFail('readsToday', 0);
  const first = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(first.ok, true);
  const mark = sync.getSyncStatus().lastSyncAt;
  assert.ok(mark, 'the good sync advances lastSyncAt');
  // Now the day's counted reads pass the guardrail.
  fb._setFail('readsToday', 40001);
  fb.calls.length = 0;
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, false);
  assert.equal(res.guardrailHit, true);
  assert.equal(fb.calls.length, 0, 'no fetch and no push past the guardrail, got: ' + JSON.stringify(fb.calls));
  assert.equal(sync.getSyncStatus().lastSyncAt, mark, 'lastSyncAt must NOT advance past the guardrail');
  assert.ok(sync.getSyncStatus().lastError, 'the guardrail is recorded as the last error');
  assert.equal(sync.getSyncStatus().guardrailHit, true);
  assert.equal(sync.isSnapshotStale(api._get(), Date.now()), true, 'the stale badge shows');
  assert.ok(sync.syncBadgeHtml({ stale: true, partial: false, backlog: 0, guardrailHit: true }).includes('40,000'), 'the badge names the 40,000 limit');
});

test('guardrail: exactly 40,000 reads still syncs', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)], readsToday: 40000 });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, true, '40,000 reads must not trip the guardrail: ' + JSON.stringify(res));
  assert.equal(vm.runInContext('storeOrders.length', ctx), 1);
});

test('guardrail fallback: no wrapper counters -> the snapshot counters for the current Cairo day', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)] });
  delete fb.getUsageCounters; // an older factory without the counters
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const cairoToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const snap = sync.emptySnapshot();
  snap.counters = { day: cairoToday, reads: 40001, writes: 0 };
  api._set(snap);
  await sync.loadCacheIntoState();
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.guardrailHit, true, 'the snapshot counters trip the guardrail too');
  assert.equal(fb.calls.length, 0, 'no fresh reads');
  // Yesterday's counters — however high — do not trip it: the count
  // resets at midnight Africa/Cairo.
  const yest = new Date(Date.now() - 24 * 3600 * 1000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const snap2 = sync.emptySnapshot();
  snap2.counters = { day: yest, reads: 99999, writes: 0 };
  api._set(snap2);
  await sync.loadCacheIntoState();
  const res2 = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res2.ok, true, 'a new Cairo day clears the guardrail: ' + JSON.stringify(res2));
  assert.equal(vm.runInContext('storeOrders.length', ctx), 1);
});

test('outbox: order-status and payment pushes succeed and leave the queue', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  const r1 = await sync.enqueueOutbox({ kind: 'order-status', orderId: 'o1', to: 'ready', from: 'new' });
  assert.equal(r1.ok, true);
  const r2 = await sync.enqueueOutbox({ kind: 'order-payment', orderId: 'o1', to: 'cod_paid', from: 'cod_pending' });
  assert.equal(r2.ok, true);
  assert.equal(sync.getOutboxBacklog().pending, 2);
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, true);
  assert.equal(fb.calls.filter((c) => c.fn === 'updateOrderStatus').length, 1);
  assert.equal(fb.calls.filter((c) => c.fn === 'updateOrderPaymentStatus').length, 1);
  const backlog = sync.getOutboxBacklog();
  assert.equal(backlog.pending, 0);
  assert.equal(backlog.retrying, 0);
  assert.equal(backlog.failed, 0);
  assert.equal(backlog.total, 0);
  assert.equal(api._get().outbox.length, 0, 'pushed entries leave the persisted outbox');
});

test('outbox retry: 3 attempts then failed, kept with reason, manual retry only', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [], failPush: true });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.enqueueOutbox({ kind: 'order-status', orderId: 'o1', to: 'ready', from: 'new' });
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, false, 'a failed push fails the sync for watermark purposes');
  assert.equal(fb.calls.filter((c) => c.fn === 'updateOrderStatus').length, 3, 'three attempts with backoff, then it stops');
  const kept = api._get().outbox;
  assert.equal(kept.length, 1, 'a failed entry is never silently dropped');
  assert.equal(kept[0].state, 'failed');
  assert.equal(kept[0].attempts, 3);
  assert.ok(kept[0].reason, 'the failure reason is kept');
  assert.equal(sync.getOutboxBacklog().failed, 1, 'the dashboard backlog counts it');
  // The next sync press does NOT auto-retry a failed entry.
  fb.calls.length = 0;
  await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(fb.calls.filter((c) => c.fn === 'updateOrderStatus').length, 0, 'failed entries wait for a manual retry');
  // Manual retry with a working connection pushes it.
  fb._setFail('failPush', false);
  const retried = await sync.retryOutbox({ sleep: NO_SLEEP });
  assert.equal(retried.pushed, 1);
  assert.equal(api._get().outbox.length, 0);
});

test('partial sync failure: pull fails -> lastSyncAt does not advance', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const first = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(first.ok, true);
  const mark = sync.getSyncStatus().lastSyncAt;
  // The pull now fails; the push side is empty and fine.
  fb._setFail('failPull', true);
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, false);
  assert.equal(sync.getSyncStatus().lastSyncAt, mark, 'lastSyncAt must NOT advance when the pull fails');
  assert.ok(sync.getSyncStatus().lastError, 'the failure is recorded');
  assert.equal(sync.isSnapshotStale(api._get(), Date.now()), true, 'and the stale badge shows');
});

test('empty-cache first launch serves empty state with stale badge, no crash', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  assert.equal(vm.runInContext('storeOrders.length', ctx), 0);
  assert.equal(vm.runInContext('storeProducts.length', ctx), 0);
  assert.equal(fb.calls.length, 0, 'a cache load issues no Firestore reads');
  assert.equal(sync.getSyncStatus().lastSyncAt, null);
  assert.ok(sync.syncBadgeHtml({ stale: true, partial: false, backlog: 0 }).includes('قديمة'));
});

test('no reads outside sync: boot is silent, the press reads', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  assert.equal(fb.calls.length, 0, 'boot + cache load must not read Firestore');
  const res = await sync.manualSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, true);
  assert.ok(fb.calls.length > 0, 'the sync press reads');
  // A second press while one runs is refused, not doubled.
  const p1 = sync.manualSync({ sleep: NO_SLEEP });
  const p2 = await sync.manualSync({ sleep: NO_SLEEP });
  assert.equal(p2.ok, false);
  assert.equal(p2.step, 'in-progress');
  await p1;
});

test('conflict: last write wins by updatedAt, the loser is reported', () => {
  const ctx = loadModules();
  const sync = vm.runInContext('App.sync', ctx);
  const newer = orderDoc('o1', 1, { status: 'ready', updatedAt: new Date(Date.now() - 3600 * 1000).toISOString() });
  const older = orderDoc('o1', 1, { status: 'new', updatedAt: new Date(Date.now() - 7200 * 1000).toISOString() });
  const res = sync.applyPulledOrders([newer], [older]);
  assert.equal(res.orders.length, 1);
  assert.equal(res.orders[0].status, 'ready', 'the locally newer write wins');
  assert.equal(res.conflicts.length, 1, 'the losing server version is reported for the activity log');
  assert.equal(res.conflicts[0].id, 'o1');
  const res2 = sync.applyPulledOrders([older], [newer]);
  assert.equal(res2.orders[0].status, 'ready', 'a newer server version wins the other way');
  assert.equal(res2.conflicts.length, 0, 'no conflict when the server is newer');
});

test('D2: manual-sale outbox entries are refused', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const r = await sync.enqueueOutbox({ kind: 'manual-sale', saleId: 's1' });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'not-allowed', 'manual sales stay local-only in 1.1.6 — no inventory-decrement push');
  assert.equal(sync.getOutboxBacklog().total, 0);
  const r2 = await sync.enqueueOutbox({ kind: 'role-edit', uid: 'u1', role: 'admin' });
  assert.equal(r2.ok, true, 'role edits are an allowed outbox kind');
});

test('eviction: 90-day window + size cap, oldest first', () => {
  const ctx = loadModules();
  const sync = vm.runInContext('App.sync', ctx);
  const snap = sync.emptySnapshot();
  snap.collections.orders = [orderDoc('old', 100), orderDoc('mid', 50), orderDoc('new', 1)];
  const ev = sync.evictSnapshot(snap, Date.now());
  assert.equal(ev.evicted, 1, 'the 100-day-old order leaves the window');
  const ids = ev.snapshot.collections.orders.map((o) => o.id);
  assert.equal(ids.length, 2);
  assert.equal(ids[0], 'mid');
  assert.equal(ids[1], 'new');
  // Size cap: a snapshot over the cap loses its oldest orders first.
  const big = sync.emptySnapshot();
  big.collections.orders = [orderDoc('a', 10, { pad: 'x'.repeat(900) }), orderDoc('b', 5, { pad: 'x'.repeat(900) }), orderDoc('c', 1, { pad: 'x'.repeat(900) })];
  const ev2 = sync.evictSnapshot(big, Date.now(), 1500);
  assert.ok(ev2.evicted >= 1, 'oldest orders go first under the cap');
  assert.equal(ev2.snapshot.collections.orders[ev2.snapshot.collections.orders.length - 1].id, 'c', 'the newest order survives');
});

test('role-edit entries enqueue and fail cleanly without a pusher yet', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.enqueueOutbox({ kind: 'role-edit', uid: 'u1', role: 'sales-manager' });
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, false, 'an un-pushable entry fails the sync for watermark purposes');
  const kept = api._get().outbox;
  assert.equal(kept.length, 1);
  assert.equal(kept[0].state, 'failed');
  assert.ok(kept[0].reason.includes('role-edit'), 'the reason names the kind with no pusher');
});

// ---- Snapshot serialization (coordinator steer follow-up) ----
// A Firestore Timestamp does not survive JSON: the file must hold a
// tagged form, and the load must revive Timestamp-like values.
test('snapshot serialization: Firestore-shaped docs round-trip save -> load identically', () => {
  const ctx = loadModules();
  const res = vm.runInContext(`(() => {
    const s = App.sync;
    const ts = { seconds: 1795000000, nanoseconds: 123000000,
      toDate() { return new Date(1795000000 * 1000 + 123); },
      toMillis() { return 1795000000 * 1000 + 123; } };
    const snap = s.emptySnapshot();
    snap.collections.orders = [{
      id: 'o1', createdAt: ts, updatedAt: ts,
      customer: { name: 'أحمد', phone: '01557887719', meta: { vip: true, tags: ['a', 'b'] } },
      items: [{ productId: 'p1', qty: 2, unitCost: 60 }],
    }];
    snap.collections.settings = { lastSeen: new Date(1795000000 * 1000), plain: { seconds: 5, nanoseconds: 3 } };
    const circ = { id: 'c1' }; circ.self = circ;
    snap.collections.orders.push(circ);
    const clean = s.sanitizeSnapshotForSave(snap);
    const text = JSON.stringify(clean.snapshot);
    const back = s.reviveSnapshotFromLoad(JSON.parse(text));
    const o = back.collections.orders[0];
    return {
      dropped: clean.dropped,
      hasTsTag: text.includes('__ts'),
      hasToDate: text.includes('toDate'),
      createdSeconds: o.createdAt.seconds,
      createdNanos: o.createdAt.nanoseconds,
      createdIso: o.createdAt.toDate().toISOString(),
      createdMillis: o.createdAt.toMillis(),
      customerName: o.customer.name,
      tags: o.customer.meta.tags.join(','),
      itemCost: o.items[0].unitCost,
      lastSeenIso: back.collections.settings.lastSeen.toDate().toISOString(),
      plainSeconds: back.collections.settings.plain.seconds,
      plainHasToDate: typeof back.collections.settings.plain.toDate,
      circMarker: back.collections.orders[1].self.__dropped,
    };
  })()`, ctx);
  assert.equal(res.hasTsTag, true, 'Timestamps become tagged __ts values in the file');
  assert.equal(res.hasToDate, false, 'no functions survive into the file text');
  assert.ok(res.dropped.some((d) => d.includes('self') && d.includes('circular')), 'the circular value is reported, got: ' + res.dropped.join('; '));
  assert.equal(res.createdSeconds, 1795000000);
  assert.equal(res.createdNanos, 123000000);
  assert.equal(res.createdIso, new Date(1795000000123).toISOString(), 'revived Timestamp toDate() returns the right instant');
  assert.equal(res.createdMillis, 1795000000123);
  assert.equal(res.customerName, 'أحمد', 'nested maps survive');
  assert.equal(res.tags, 'a,b', 'nested lists survive');
  assert.equal(res.itemCost, 60);
  assert.equal(res.lastSeenIso, new Date(1795000000000).toISOString(), 'Date values revive as Timestamp-likes');
  assert.equal(res.plainSeconds, 5, 'an already-plain {seconds, nanoseconds} map passes through as data');
  assert.equal(res.plainHasToDate, 'undefined');
  assert.equal(res.circMarker, 'circular');
});

test('snapshot save/load through the file api: Timestamps revive, the file holds __ts tags', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  // Seed the file with a SANITIZED snapshot holding a Timestamp doc.
  const seed = vm.runInContext(`(() => {
    const s = App.sync;
    const snap = s.emptySnapshot();
    snap.collections.orders = [{
      id: 'o1', status: 'delivered', paymentStatus: 'cod_paid', total: 230, amountDue: 230,
      createdAt: { seconds: 1795000000, nanoseconds: 0, toDate() { return new Date(1795000000 * 1000); } },
      updatedAt: { seconds: 1795000000, nanoseconds: 0, toDate() { return new Date(1795000000 * 1000); } },
      items: [{ productId: 'p1', qty: 2, price: 100, unitCost: 60, subtotal: 200 }],
      customer: { name: 'أحمد', phone: '01557887719' },
    }];
    return s.sanitizeSnapshotForSave(snap).snapshot;
  })()`, ctx);
  api._set(seed);
  await sync.loadCacheIntoState();
  assert.equal(vm.runInContext('storeOrders.length', ctx), 1);
  assert.equal(
    vm.runInContext('storeOrders[0].createdAt.toDate().toISOString()', ctx),
    new Date(1795000000000).toISOString(),
    'the loaded order carries a revived Timestamp');
  // Save again: revive -> sanitize must be stable, and the file text
  // holds tags, never functions.
  const ok = await sync.saveSnapshot();
  assert.equal(ok, true);
  assert.ok(api._getText().includes('__ts'), 'the written file holds __ts tags');
  assert.ok(!api._getText().includes('toDate'), 'the written file holds no functions');
  assert.equal(vm.runInContext('storeOrders[0].createdAt.seconds', ctx), 1795000000);
});

test('failed snapshot save is a diagnostics entry, never silent', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  api._setFailWrites(true);
  const ok = await sync.saveSnapshot();
  assert.equal(ok, false, 'a failed save reports false');
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  const entry = log.find((e) => e.action === 'cache-save-failed');
  assert.ok(entry, 'the failure is a diagnostics entry, got: ' + JSON.stringify(log.map((e) => e.action)));
  assert.ok(entry.detail.includes('disk full'), 'the entry names the reason');
});

test('circular values are dropped with a diagnostics entry, the save still succeeds', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  vm.runInContext(`(() => {
    const circ = { id: 'c1' }; circ.self = circ;
    storeCache.collections.orders.push(circ);
  })()`, ctx);
  const ok = await sync.saveSnapshot();
  assert.equal(ok, true, 'one bad value must not lose the whole snapshot');
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  const entry = log.find((e) => e.action === 'cache-save-dropped');
  assert.ok(entry, 'the drop is a diagnostics entry');
  assert.ok(entry.detail.includes('circular'), 'the entry names the dropped value');
  const stored = api._get();
  assert.equal(stored.collections.orders.length, 1);
  assert.equal(stored.collections.orders[0].self.__dropped, 'circular');
});

test('role-edit push writes the whole member record (name/email/role/picks) in one call', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [] });
  const pushed = [];
  fb.updateAdminRole = async (uid, role, pages, actions, profile) => {
    pushed.push({ uid, role, pages, actions, profile });
    return true;
  };
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  await sync.enqueueOutbox({ kind: 'role-edit', uid: 'u1', role: 'sales-manager', pages: ['orders'], actions: ['orders.view'], name: 'أحمد', email: 'ahmed@store.test' });
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, true, 'the sync succeeds with a working pusher: ' + JSON.stringify(res));
  assert.equal(pushed.length, 1, 'exactly one push carries the member record');
  assert.equal(pushed[0].uid, 'u1');
  assert.equal(pushed[0].role, 'sales-manager');
  assert.equal(pushed[0].profile.name, 'أحمد', 'name rides in the same write');
  assert.equal(pushed[0].profile.email, 'ahmed@store.test', 'email rides in the same write');
  assert.equal(sync.getOutboxBacklog().total, 0, 'the entry leaves the queue');
});

// ---- 1.1.6 fix round, M9: a cost edit that stamps productCosts AND
// inventory.costPrice together must come back from the next sync
// with no cost-mismatch log — the merge lets inventory win on
// disagreement, so a stamped cost that inventory does not share is
// reverted and logged.
test('cost-mismatch: agreeing productCosts + inventory.costPrice log nothing; a disagreement logs once', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({
    orders: [],
    collections: {
      products: [],
      inventory: [{ id: 'wp1', stock: 10, reserved: 0, costPrice: 80 }],
      productCosts: [{ id: 'wp1', productId: 'wp1', costPrice: 80 }],
      admins: [],
    },
  });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, true, 'the sync succeeds: ' + JSON.stringify(res));
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  assert.equal(log.filter((e) => e.action === 'cost-mismatch').length, 0, 'agreeing costs log no mismatch, got: ' + JSON.stringify(log.map((e) => e.action)));
  assert.equal(vm.runInContext('storeProductCosts.wp1', ctx), 80, 'the cached cost is the stamped 80');
  // Control: the same sync with a stale productCosts DOES log — the
  // harness really detects a disagreement, the test above is not vacuous.
  const ctx2 = loadModules();
  const api2 = makeFakeApi(ctx2);
  const fb2 = makeFakeFb({
    orders: [],
    collections: {
      products: [],
      inventory: [{ id: 'wp1', stock: 10, reserved: 0, costPrice: 80 }],
      productCosts: [{ id: 'wp1', productId: 'wp1', costPrice: 60 }],
      admins: [],
    },
  });
  setFakes(ctx2, api2, fb2);
  const sync2 = vm.runInContext('App.sync', ctx2);
  const res2 = await sync2.runSync({ sleep: NO_SLEEP });
  assert.equal(res2.ok, true);
  const log2 = vm.runInContext('App.diagnostics.getLog()', ctx2);
  assert.equal(log2.filter((e) => e.action === 'cost-mismatch').length, 1, 'a stale productCosts logs exactly one mismatch');
  assert.equal(vm.runInContext('storeProductCosts.wp1', ctx2), 80, 'inventory wins the disagreement');
});

// ---- 1.1.6 fix round, M5: per-collection last-sync times.
// Orders, products, inventory, productCosts, admins and settings
// each show their last successful sync time (design Technical Plan
// B6). A collection that stops at the per-sync budget keeps its
// previous stamp; the stamps persist in the snapshot.
test('syncTimesText: each collection shows its last sync time, never-synced shows —', () => {
  const ctx = loadModules();
  const sync = vm.runInContext('App.sync', ctx);
  // Local-time dates, so the HH:MM below is timezone-independent.
  const at = (y, mo, d, h, mi) => new Date(y, mo, d, h, mi).toISOString();
  const now = new Date();
  const todayAt = at(now.getFullYear(), now.getMonth(), now.getDate(), 14, 32);
  const txt = sync.syncTimesText({ orders: { lastSyncAt: todayAt }, products: { lastSyncAt: todayAt } });
  assert.ok(txt.includes('الطلبات 14:32'), 'orders time renders, got: ' + txt);
  assert.ok(txt.includes('المنتجات 14:32'), 'products time renders');
  assert.ok(txt.includes('المخزون —'), 'never-synced inventory shows —');
  assert.ok(txt.includes('التكلفة —'), 'never-synced productCosts shows —');
  assert.ok(txt.includes('الفريق —'), 'never-synced admins shows —');
  assert.ok(txt.includes('الإعدادات —'), 'never-synced settings shows —');
  const yest = new Date(now.getTime() - 24 * 3600 * 1000);
  const yestAt = at(yest.getFullYear(), yest.getMonth(), yest.getDate(), 9, 5);
  const txt2 = sync.syncTimesText({ orders: { lastSyncAt: yestAt } });
  assert.ok(txt2.includes('09:05'), 'an older sync still shows its time, got: ' + txt2);
  assert.ok(!txt2.includes('الطلبات 09:05'), 'an older sync carries its date too, got: ' + txt2);
  assert.equal(sync.syncTimesText({}), 'الطلبات — · المنتجات — · المخزون — · التكلفة — · الفريق — · الإعدادات —');
});

test('per-collection sync times: a full sync stamps all six collections', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({
    orders: [orderDoc('o1', 1)],
    collections: { products: [{ id: 'p1' }], inventory: [{ id: 'p1' }], productCosts: [{ id: 'p1', productId: 'p1' }], admins: [{ id: 'u1' }] },
  });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, true);
  const pc = sync.getSyncStatus().perCollection;
  for (const coll of ['orders', 'products', 'inventory', 'productCosts', 'admins', 'settings']) {
    assert.ok(pc[coll] && pc[coll].lastSyncAt, coll + ' must carry a lastSyncAt, got: ' + JSON.stringify(pc[coll]));
  }
  // The stamps persist in the snapshot, so a restart still shows them.
  const snap = api._get();
  assert.ok(snap.sync.perCollection.orders.lastSyncAt, 'the orders stamp is persisted');
  assert.equal(snap.sync.perCollection.orders.lastSyncAt, pc.orders.lastSyncAt);
});

test('per-collection sync times: a budget-capped collection keeps its previous stamp', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const orders = [];
  for (let i = 0; i < 6000; i++) orders.push(orderDoc('o' + i, (i % 80) + 1));
  const fb = makeFakeFb({ orders });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  // Seed a previous successful orders stamp.
  const seed = sync.emptySnapshot();
  seed.sync.perCollection = { orders: { count: 6000, complete: true, lastSyncAt: '2026-11-28T10:00:00.000Z' } };
  api._set(seed);
  await sync.loadCacheIntoState();
  const first = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(first.ok, true);
  assert.equal(sync.getSyncStatus().partial, true, 'the 6,000-order pull stops at the budget');
  const pc = sync.getSyncStatus().perCollection;
  assert.equal(pc.orders.lastSyncAt, '2026-11-28T10:00:00.000Z', 'capped orders keep the old stamp');
  assert.ok(pc.products.lastSyncAt && pc.products.lastSyncAt !== '2026-11-28T10:00:00.000Z', 'completed collections stamp the new sync');
  // The resume press finishes orders and stamps it.
  const second = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(second.ok, true);
  assert.equal(sync.getSyncStatus().partial, false);
  assert.ok(sync.getSyncStatus().perCollection.orders.lastSyncAt !== '2026-11-28T10:00:00.000Z', 'orders stamp once the pull completes');
});

test('per-collection sync times: loadCacheIntoState restores the persisted stamps', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const seed = sync.emptySnapshot();
  seed.sync.perCollection = {
    orders: { count: 3, complete: true, lastSyncAt: '2026-11-28T10:00:00.000Z' },
    products: { count: 1, complete: true, lastSyncAt: '2026-11-28T10:05:00.000Z' },
  };
  api._set(seed);
  await sync.loadCacheIntoState();
  const pc = sync.getSyncStatus().perCollection;
  assert.equal(pc.orders.lastSyncAt, '2026-11-28T10:00:00.000Z');
  assert.equal(pc.products.lastSyncAt, '2026-11-28T10:05:00.000Z');
});

test('per-collection sync times: renderSyncBadge shows the times line in the dashboard header', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)] });
  setFakes(ctx, api, fb);
  // A stub dashboard header that records appended children, with an
  // id registry so getElementById finds the badge/detail afterwards.
  const registry = {};
  const host = { children: [], appendChild(el) { this.children.push(el); } };
  const makeEl = () => {
    const el = { className: '', textContent: '', style: {}, setAttribute() {}, addEventListener() {}, remove() {} };
    Object.defineProperty(el, 'id', {
      get() { return el._id; },
      set(v) { el._id = v; if (v) registry[v] = el; },
    });
    return el;
  };
  ctx.document.querySelector = (sel) => (sel === '#pg-dashboard .pg-hd' ? host : null);
  ctx.document.getElementById = (id) => registry[id] || null;
  ctx.document.createElement = () => makeEl();
  ctx.$ = () => null;
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  await sync.runSync({ sleep: NO_SLEEP });
  const det = registry.syncDetail;
  assert.ok(det, 'a syncDetail element is rendered in the dashboard header');
  assert.ok(det.textContent.includes('الطلبات'), 'the times line names the collections, got: ' + det.textContent);
  assert.ok(/\d{2}:\d{2}/.test(det.textContent), 'the times line shows HH:MM times, got: ' + det.textContent);
});

// ---- 1.1.7 (c): sync failures in the activity log + the badge ----
// A failed pull / push / early return is a 'sync-failed' entry with
// the step and the full message (not a bare "تعذرت المزامنة"), deduped
// once per run; the badge shows the last error; a failure while
// signed out is queued and flushed on sign-in.

test('sync-failed: a failed pull logs the full error in the activity log, once per run', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)], failPull: true });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, false);
  assert.ok(sync.getSyncStatus().lastError, 'the failure is recorded as the last error');
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  const entries = log.filter((e) => e.action === 'sync-failed' && e.detail.includes('pull'));
  assert.equal(entries.length, 1, 'exactly one pull-failure entry per run, got: ' + JSON.stringify(log.map((e) => e.action + ':' + e.detail)));
  assert.ok(entries[0].detail.includes('pull failed'), 'the entry carries the full error message');
  // A second failing run logs once more — the dedup is per-run, not forever.
  await sync.runSync({ sleep: NO_SLEEP });
  const log2 = vm.runInContext('App.diagnostics.getLog()', ctx);
  assert.equal(log2.filter((e) => e.action === 'sync-failed' && e.detail.includes('pull')).length, 2);
});

test('sync-failed: a failed push logs the reason at run level; the entry stays failed with its reason', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)], failPush: true });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.enqueueOutbox({ kind: 'order-status', orderId: 'o1', to: 'ready', from: 'new' });
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, false);
  const kept = api._get().outbox;
  assert.equal(kept.length, 1);
  assert.equal(kept[0].state, 'failed');
  assert.ok(kept[0].reason.includes('push failed'));
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  const pushEntries = log.filter((e) => e.action === 'sync-failed' && e.detail.includes('push'));
  assert.equal(pushEntries.length, 1, 'one run-level push entry, got: ' + JSON.stringify(log.map((e) => e.action + ':' + e.detail)));
  assert.ok(pushEntries[0].detail.includes('push failed'), 'the entry carries the failed reason');
  assert.ok(log.some((e) => e.action === 'outbox-failed'), 'the per-entry outbox-failed record is still written');
});

test('no-connection: the return value is unchanged and the entry is queued while signed out', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  setFakes(ctx, api, undefined); // no StoreFB at all: signed out
  const sync = vm.runInContext('App.sync', ctx);
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, false);
  assert.equal(res.step, 'no-connection');
  assert.equal(vm.runInContext('App.diagnostics.getLog().length', ctx), 0, 'nothing lands in the log while signed out');
  const pending = sync.getPendingSyncLogs();
  assert.equal(pending.length, 1, 'the failure is queued, not lost');
  assert.equal(pending[0].action, 'sync-failed');
  assert.ok(pending[0].detail.includes('no-connection'));
});

test('no-fetch: a connected store without fetch methods logs the reason and keeps its return value', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = { state: { connected: true, user: { email: 'owner@test', uid: 'uid-owner' } } };
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, false);
  assert.equal(res.step, 'no-fetch');
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  const entries = log.filter((e) => e.action === 'sync-failed' && e.detail.includes('no-fetch'));
  assert.equal(entries.length, 1, 'the no-fetch reason is logged once, got: ' + JSON.stringify(log.map((e) => e.action + ':' + e.detail)));
});

test('guardrail-hit is still logged (regression lock)', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)], readsToday: 40001 });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.guardrailHit, true);
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  assert.ok(log.some((e) => e.action === 'guardrail-hit'), 'the guardrail trip is in the log, got: ' + JSON.stringify(log.map((e) => e.action)));
});

test('in-progress is not logged as a sync failure', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  const p1 = sync.manualSync({ sleep: NO_SLEEP });
  const p2 = await sync.manualSync({ sleep: NO_SLEEP });
  assert.equal(p2.step, 'in-progress');
  await p1;
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  assert.equal(log.filter((e) => e.action === 'sync-failed').length, 0, 'in-progress must never read as a failure');
});

test('syncBadgeHtml: the last error shows escaped, truncated to 120 chars, on its own line under the stale line', () => {
  const ctx = loadModules();
  const sync = vm.runInContext('App.sync', ctx);
  const html = sync.syncBadgeHtml({ stale: true, partial: false, backlog: 0, lastError: 'pull failed' });
  assert.ok(html.includes('آخر خطأ'), 'the error line renders');
  assert.ok(html.includes('pull failed'), 'the error text renders');
  assert.ok(html.indexOf('قديمة') < html.indexOf('آخر خطأ'), 'the stale line sits above the error line');
  // HTML in the message is escaped, never executed; a long message is cut at 120 chars.
  const nasty = '<script>alert(1)</script>' + 'x'.repeat(200);
  const html2 = sync.syncBadgeHtml({ stale: false, partial: false, backlog: 0, lastError: nasty });
  assert.ok(!html2.includes('<script>'), 'no live markup from the error text');
  assert.ok(html2.includes('&lt;script&gt;'), 'the message is escaped');
  assert.ok(html2.includes('…'), 'the long message is truncated with an ellipsis');
  assert.ok(!html2.includes('x'.repeat(150)), 'the tail of the long message is cut');
  assert.ok(html2.includes('x'.repeat(90)), 'the head of the message survives the cut');
  // Fresh + no error still shows no badge.
  assert.equal(sync.syncBadgeHtml({ stale: false, partial: false, backlog: 0, lastError: null }), '');
});

test('signed-out fallback: a queued sync failure lands in the log after sign-in', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  setFakes(ctx, api, undefined); // signed out
  const sync = vm.runInContext('App.sync', ctx);
  await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(sync.getPendingSyncLogs().length, 1, 'the failure is queued, not lost');
  assert.equal(vm.runInContext('App.diagnostics.getLog().length', ctx), 0, 'nothing in the log yet');
  // Sign in: the connected state change flushes the queue.
  const fb = makeFakeFb({ orders: [] });
  const sub = () => () => {};
  Object.assign(fb, {
    subscribeTemplates: sub, subscribeFeedback: sub, subscribeTeam: sub,
    subscribeDrafts: sub, subscribeGovernorates: sub, subscribeDeletionConfig: sub,
    subscribeQuota: sub, subscribeAttempts: sub, subscribeShippingCompanies: sub,
    subscribeCategories: sub, subscribeWebsiteSettings: sub,
    subscribeActiveTemplate: sub, subscribeActiveTemplatePointer: sub,
  });
  setFakes(ctx, api, fb);
  ctx.$ = () => null;
  vm.runInContext(`enterProgram = function(){}; startLiveListeners = function(){}; rStoreOrders = function(){}; rStoreTemplates = function(){}; rStoreFeedback = function(){}; rIncompleteOrders = function(){}; renderDraftFunnel = function(){}; runDraftDeletion = function(){};`, ctx);
  vm.runInContext('App.sync.onStoreStateChange({ connected: true })', ctx);
  assert.equal(sync.getPendingSyncLogs().length, 0, 'the queue drains on sign-in');
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  assert.ok(log.some((e) => e.action === 'sync-failed' && e.detail.includes('no-connection')), 'the queued failure is in the activity log after sign-in, got: ' + JSON.stringify(log.map((e) => e.action + ':' + e.detail)));
});

test('role-edit rejected by the server (permission-denied) fails the entry and logs outbox-failed', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [] });
  fb.updateAdminRole = async () => { throw new Error('permission-denied'); };
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  await sync.enqueueOutbox({ kind: 'role-edit', uid: 'u1', role: 'sales-manager', pages: ['orders'], actions: ['orders.view'], name: 'أحمد', email: 'ahmed@store.test' });
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, false);
  const kept = api._get().outbox;
  assert.equal(kept.length, 1);
  assert.equal(kept[0].state, 'failed');
  assert.ok(kept[0].reason.includes('permission-denied'), 'the reason names the denial, got: ' + kept[0].reason);
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  assert.ok(log.some((e) => e.action === 'outbox-failed'), 'the rejection is in the activity log');
});

// ---- 1.1.8 items 5, 7: the outbox carries the return fields to the factory ----
test('outbox: a return entry pushes returnOverride + returnReason to updateOrderStatus', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  const r = await sync.enqueueOutbox({ kind: 'order-status', orderId: 'o1', to: 'returned', from: 'delivered', returnOverride: true, returnReason: 'عيب مصنع' });
  assert.equal(r.ok, true);
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, true);
  const calls = fb.calls.filter((c) => c.fn === 'updateOrderStatus');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].to, 'returned');
  assert.equal(calls[0].opts.returnOverride, true, 'the override must reach the factory at push time');
  assert.equal(calls[0].opts.returnReason, 'عيب مصنع');
});

test('outbox: an old order-status entry without return fields still pushes (backwards compatible)', async () => {
  const ctx = loadModules();
  const api = makeFakeApi(ctx);
  const fb = makeFakeFb({ orders: [orderDoc('o1', 1)] });
  setFakes(ctx, api, fb);
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  await sync.enqueueOutbox({ kind: 'order-status', orderId: 'o1', to: 'ready', from: 'new' });
  const res = await sync.runSync({ sleep: NO_SLEEP });
  assert.equal(res.ok, true);
  const calls = fb.calls.filter((c) => c.fn === 'updateOrderStatus');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].opts.returnOverride, undefined);
  assert.equal(calls[0].opts.returnReason, undefined);
});

// N4: a sign-out ends the drafts knowledge with the session —
// after sign-out + sign-in the first listener delivery must flip
// draftsKnown again instead of trusting the previous account's
// list (and its stale count) before any delivery arrives.
test('resetDraftsKnown (N4): zeroes the flag and empties the stale drafts list', () => {
  const ctx = loadModules();
  const sync = vm.runInContext('App.sync', ctx);
  assert.equal(sync.isDraftsKnown(), false, 'starts unknown');
  vm.runInContext('draftsKnown = true; storeDrafts = [{ id: "d1" }];', ctx);
  assert.equal(sync.isDraftsKnown(), true);
  sync.resetDraftsKnown();
  assert.equal(sync.isDraftsKnown(), false, 'the flag is zeroed');
  assert.equal(vm.runInContext('storeDrafts.length', ctx), 0, 'the stale list is emptied');
});
