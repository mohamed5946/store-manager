// 1.1.8 item 17: price-history renderer module.
// No Firebase, no DOM: js/price-history.js loads in a stub-DOM vm
// world with a stubbed window.api.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function makeWorld(apiImpl) {
  const appended = [];
  const api = apiImpl || {
    appendPriceHistory: async (entry) => { appended.push(entry); return { ok: true, total: appended.length }; },
    getPriceHistoryPage: async () => ({ total: 0, rows: [] }),
  };
  const ctx = {
    console, setTimeout, clearTimeout,
    window: null, document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: {},
  };
  ctx.window = ctx;
  ctx.window.api = api;
  ctx.App = {};
  ctx.uid = () => 'u' + Math.random().toString(36).slice(2, 8);
  ctx.logActivity = () => null;
  ctx.storeIdentity = () => ({ user: 'o@store.test', username: 'o@store.test', role: 'owner' });
  vm.createContext(ctx);
  const code = fs.readFileSync(path.join(ROOT, 'js', 'price-history.js'), 'utf8');
  vm.runInContext(code, ctx, { filename: 'js/price-history.js' });
  ctx.__appended = appended;
  ctx.__api = api;
  return ctx;
}

test('shouldRecordPriceChange: only a real change, never a new product', () => {
  const ctx = makeWorld();
  const f = vm.runInContext('App.priceHistory.shouldRecordPriceChange', ctx);
  assert.equal(f(100, 120), true);
  assert.equal(f(100, 100), false, 'no row when the value did not change');
  assert.equal(f(undefined, 100), false, 'a new product has no "from" — no row');
  assert.equal(f(null, 100), false);
  assert.equal(f(60, 55), true);
});

test('recordPriceChange: records a real change with actor + source, skips no-change', async () => {
  const ctx = makeWorld();
  const r1 = await vm.runInContext(`App.priceHistory.recordPriceChange({ productId: 'p1', productName: 'لمبة', field: 'price', from: 100, to: 120, source: 'local-product' })`, ctx);
  assert.equal(r1.recorded, true);
  assert.equal(ctx.__appended.length, 1);
  const row = ctx.__appended[0];
  assert.equal(row.productId, 'p1');
  assert.equal(row.from, 100);
  assert.equal(row.to, 120);
  assert.equal(row.source, 'local-product');
  assert.equal(row.actor.username, 'o@store.test');
  assert.ok(row.at, 'the row carries a timestamp');
  const r2 = await vm.runInContext(`App.priceHistory.recordPriceChange({ productId: 'p1', productName: 'لمبة', field: 'price', from: 120, to: 120, source: 'local-product' })`, ctx);
  assert.equal(r2.recorded, false, 'an unchanged save records nothing');
  assert.equal(ctx.__appended.length, 1);
  const r3 = await vm.runInContext(`App.priceHistory.recordPriceChange({ productId: 'p2', productName: 'جديد', field: 'price', from: undefined, to: 50, source: 'local-product' })`, ctx);
  assert.equal(r3.recorded, false, 'a new product records nothing');
  assert.equal(ctx.__appended.length, 1);
});

test('recordPriceChange: a failed append is fail-open and loud, never throws', async () => {
  const ctx = makeWorld();
  let logged = [];
  ctx.logActivity = (action, detail, opts) => { logged.push({ action, detail, opts }); return null; };
  ctx.window.api.appendPriceHistory = async () => ({ ok: false, error: 'disk full' });
  const r = await vm.runInContext(`App.priceHistory.recordPriceChange({ productId: 'p1', productName: 'لمبة', field: 'costPrice', from: 50, to: 55, source: 'purchase-invoice' })`, ctx);
  assert.equal(r.recorded, false);
  assert.ok(logged.some((e) => e.action === 'price-log-failed'), 'the lost row is logged as price-log-failed, got: ' + JSON.stringify(logged));
  assert.ok(logged.some((e) => e.action === 'price-log-failed' && e.detail.includes('55')), 'the failure names the values');
  // And with no IPC channel at all it still does not throw.
  const ctx2 = makeWorld();
  ctx2.window.api = undefined;
  const r2 = await vm.runInContext(`App.priceHistory.recordPriceChange({ productId: 'p1', productName: 'لمبة', field: 'price', from: 1, to: 2, source: 'quick-edit' })`, ctx2);
  assert.equal(r2.recorded, false);
  assert.equal(r2.error, 'no-ipc');
});

test('recordPriceChange: the actor falls back to local when nobody is signed in', async () => {
  const ctx = makeWorld();
  ctx.storeIdentity = () => null;
  await vm.runInContext(`App.priceHistory.recordPriceChange({ productId: 'p1', productName: 'لمبة', field: 'price', from: 1, to: 2, source: 'quick-edit' })`, ctx);
  assert.equal(ctx.__appended[0].actor.user, 'local');
});

test('filterPriceRows: field / actor / date / text, newest first, cost hidden without cost.view', () => {
  const ctx = makeWorld();
  const f = vm.runInContext('App.priceHistory.filterPriceRows', ctx);
  const rows = [
    { productId: 'p1', productName: 'لمبة', field: 'price', from: 100, to: 120, at: '2026-11-29T10:00:00.000Z', source: 'local-product', actor: { username: 'o@store.test' } },
    { productId: 'p1', productName: 'لمبة', field: 'costPrice', from: 50, to: 55, at: '2026-11-29T11:00:00.000Z', source: 'purchase-invoice', actor: { username: 'sm@store.test' } },
    { productId: 'p2', productName: 'سكر', field: 'price', from: 30, to: 35, at: '2026-11-28T09:00:00.000Z', source: 'quick-edit', actor: { username: 'o@store.test' } },
  ];
  assert.equal(f(rows, {}).length, 3);
  assert.equal(f(rows, {})[0].field, 'costPrice', 'newest first');
  assert.equal(f(rows, { field: 'costPrice' }).length, 1);
  assert.equal(f(rows, { actor: 'sm@store.test' }).length, 1);
  assert.equal(f(rows, { query: 'سكر' }).length, 1);
  assert.equal(f(rows, { query: 'purchase-invoice' }).length, 1);
  assert.equal(f(rows, { from: '2026-11-29T00:00:00.000Z' }).length, 2);
  assert.equal(f(rows, { to: '2026-11-28T23:59:59.000Z' }).length, 1);
  assert.equal(f(rows, { canSeeCost: false }).length, 2, 'cost rows are hidden at view time, never at record time');
  assert.ok(f(rows, { canSeeCost: false }).every((r) => r.field !== 'costPrice'));
});

// N1: the renderer passes its cost gate to Main, so Main's total
// (and the pager built from it) counts only the rows this viewer
// can see — the old call fetched the unfiltered total while the
// rows were filtered client-side.
test('renderPriceHistoryPage (N1): passes canSeeCost to Main and uses the filtered total', async () => {
  const calls = [];
  const ctx = makeWorld({
    appendPriceHistory: async () => ({ ok: true, total: 0 }),
    getPriceHistoryPage: async (args) => {
      calls.push(args);
      return { total: 2, rows: [
        { productId: 'p1', productName: 'لمبة', field: 'price', from: 100, to: 120, at: '2026-11-29T10:00:00.000Z', source: 'local-product', actor: { username: 'o@store.test' } },
        { productId: 'p2', productName: 'سكر', field: 'price', from: 30, to: 35, at: '2026-11-28T09:00:00.000Z', source: 'quick-edit', actor: { username: 'o@store.test' } },
      ] };
    },
  });
  ctx.canSeeCost = () => false; // a member without cost.view
  const tbl = { innerHTML: '' };
  const pager = { innerHTML: '' };
  ctx.$ = (id) => (id === 'priceHistTable' ? tbl : id === 'priceHistPager' ? pager : { value: '' });
  ctx.es = (ico, text) => text;
  ctx.icOrDot = () => '';
  ctx.escHtml = (s) => String(s == null ? '' : s);
  await vm.runInContext('App.priceHistory.renderPriceHistoryPage()', ctx);
  assert.equal(calls.length, 1, 'one page fetch');
  assert.equal(calls[0].canSeeCost, false, 'the cost gate rides the request: ' + JSON.stringify(calls[0]));
  assert.ok(pager.innerHTML.includes('2 سطر'), 'the pager shows the filtered total 2, got: ' + pager.innerHTML);
});
