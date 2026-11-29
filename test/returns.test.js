// 1.1.8 items 5, 7, 12 — returns: pure return-window logic.
// No Firebase, no DOM: js/returns.js loads in a stub-DOM vm world,
// once with js/customers.js (the shared fbDate path) and once alone
// (the local parser fallback).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

function makeWorld() {
  const ctx = { console, setTimeout, clearTimeout, Date };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  return ctx;
}

function loadReturns(withCustomers) {
  const ctx = makeWorld();
  if (withCustomers) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'customers.js'), 'utf8'), ctx, { filename: 'js/customers.js' });
  }
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'returns.js'), 'utf8'), ctx, { filename: 'js/returns.js' });
  return ctx;
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-11-29T12:00:00Z');
function delivered(daysAgo, extraMs) {
  return { deliveredAt: new Date(NOW.getTime() - daysAgo * DAY - (extraMs || 0)).toISOString() };
}

test('js/returns.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'returns.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/returns.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.returns exists with its named functions after load', () => {
  const ctx = loadReturns(true);
  const r = vm.runInContext('App.returns', ctx);
  assert.equal(typeof r, 'object', 'App.returns must exist');
  for (const fn of ['returnWindow', 'isReturnLate', 'returnBadgeHtml', 'canOverrideReturn', 'parseReturnDate']) {
    assert.equal(typeof r[fn], 'function', 'App.returns.' + fn + ' must be a function');
  }
  assert.equal(r.RETURN_WINDOW_DAYS, 14, 'the window is 14 days, exactly one constant');
});

test('index.html loads js/returns.js right after js/customers.js', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const cust = html.indexOf('<script src="js/customers.js"></script>');
  const ret = html.indexOf('<script src="js/returns.js"></script>');
  assert.ok(cust !== -1, 'customers.js script tag must exist');
  assert.ok(ret !== -1, 'returns.js script tag must exist — without it the badge and the gate are undefined');
  assert.ok(ret > cust, 'returns.js must load after customers.js (fbDate)');
  assert.ok(fs.existsSync(path.join(ROOT, 'js', 'returns.js')), 'the tagged file must exist');
});

test('returnWindow: fresh delivery has 14 days left, 5 days in has 9', () => {
  const ctx = loadReturns(true);
  const r = vm.runInContext('App.returns', ctx);
  assert.deepEqual(
    vm.runInContext(`returnWindow({deliveredAt: '${NOW.toISOString()}'}, new Date('${NOW.toISOString()}'))`, ctx).state, 'within');
  let w = vm.runInContext(`returnWindow({deliveredAt: '${NOW.toISOString()}'}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.equal(w.daysLeft, 14);
  w = vm.runInContext(`returnWindow(${JSON.stringify(delivered(5))}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.equal(w.state, 'within');
  assert.equal(w.daysLeft, 9);
});

test('returnWindow: last day, exact expiry, and past expiry', () => {
  const ctx = loadReturns(true);
  // 13 days 20 hours in: under 24h left — still within, 1 day left.
  let w = vm.runInContext(`returnWindow(${JSON.stringify(delivered(13, 20 * 60 * 60 * 1000))}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.equal(w.state, 'within');
  assert.equal(w.daysLeft, 1);
  // Exactly 14 days out: expired (the boundary is inclusive).
  w = vm.runInContext(`returnWindow(${JSON.stringify(delivered(14))}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.equal(w.state, 'expired');
  assert.equal(w.daysLeft, 0);
  // 20 days out: expired.
  w = vm.runInContext(`returnWindow(${JSON.stringify(delivered(20))}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.equal(w.state, 'expired');
});

test('returnWindow: unknown deliveredAt is never guessed', () => {
  const ctx = loadReturns(true);
  for (const o of [{ deliveredAt: null }, { deliveredAt: undefined }, {}, { deliveredAt: 'not-a-date' }, { deliveredAt: '2026-11-01T00:00:00Z', createdAt: '2026-11-01T00:00:00Z' }]) {
    const w = vm.runInContext(`returnWindow(${JSON.stringify(o)}, new Date('${NOW.toISOString()}'))`, ctx);
    assert.equal(w.state, o.deliveredAt === '2026-11-01T00:00:00Z' ? 'expired' : 'unknown', JSON.stringify(o));
  }
  // A deliveredAt that is present but old is expired, not unknown.
  const w = vm.runInContext(`returnWindow(${JSON.stringify(delivered(20))}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.equal(w.state, 'expired');
});

test('returnWindow: Timestamp / {seconds} / Date / number all parse', () => {
  const ctx = loadReturns(true);
  const fiveDaysAgo = NOW.getTime() - 5 * DAY;
  const cases = [
    `returnWindow({deliveredAt: {seconds: ${Math.floor(fiveDaysAgo / 1000)}}}, new Date('${NOW.toISOString()}'))`,
    `returnWindow({deliveredAt: new Date(${fiveDaysAgo})}, new Date('${NOW.toISOString()}'))`,
    `returnWindow({deliveredAt: ${fiveDaysAgo}}, new Date('${NOW.toISOString()}'))`,
    `returnWindow({deliveredAt: {toDate: function(){ return new Date(${fiveDaysAgo}); }}}, new Date('${NOW.toISOString()}'))`,
  ];
  for (const expr of cases) {
    const w = vm.runInContext(expr, ctx);
    assert.equal(w.state, 'within', expr);
    assert.equal(w.daysLeft, 9, expr);
  }
});

test('returnWindow: a future deliveredAt caps at 14 days', () => {
  const ctx = loadReturns(true);
  const w = vm.runInContext(`returnWindow({deliveredAt: new Date('${new Date(NOW.getTime() + DAY).toISOString()}')}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.equal(w.state, 'within');
  assert.equal(w.daysLeft, 14, 'never shows more than the window');
});

test('returnWindow works with the local parser when fbDate is absent', () => {
  const ctx = loadReturns(false);
  assert.equal(vm.runInContext('typeof fbDate', ctx), 'undefined', 'no shared fbDate in this world');
  const w = vm.runInContext(`returnWindow(${JSON.stringify(delivered(5))}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.equal(w.state, 'within');
  assert.equal(w.daysLeft, 9);
  const u = vm.runInContext(`returnWindow({deliveredAt: null}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.equal(u.state, 'unknown');
});

test('returnBadgeHtml: within / last day / expired / unknown', () => {
  const ctx = loadReturns(true);
  const b5 = vm.runInContext(`returnBadgeHtml(${JSON.stringify(delivered(5))}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.ok(b5.includes('قابل للاسترجاع — باقي 9 أيام'), b5);
  const b1 = vm.runInContext(`returnBadgeHtml(${JSON.stringify(delivered(13, 20 * 60 * 60 * 1000))}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.ok(b1.includes('آخر يوم للاسترجاع'), b1);
  const bExp = vm.runInContext(`returnBadgeHtml(${JSON.stringify(delivered(20))}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.ok(bExp.includes('انتهت المهلة'), bExp);
  const bUnk = vm.runInContext(`returnBadgeHtml({deliveredAt: null}, new Date('${NOW.toISOString()}'))`, ctx);
  assert.ok(bUnk.includes('تاريخ الاستلام غير مسجّل'), bUnk);
});

test('isReturnLate: within is false, expired and unknown are true', () => {
  const ctx = loadReturns(true);
  assert.equal(vm.runInContext(`isReturnLate(${JSON.stringify(delivered(5))}, new Date('${NOW.toISOString()}'))`, ctx), false);
  assert.equal(vm.runInContext(`isReturnLate(${JSON.stringify(delivered(20))}, new Date('${NOW.toISOString()}'))`, ctx), true);
  assert.equal(vm.runInContext(`isReturnLate({deliveredAt: null}, new Date('${NOW.toISOString()}'))`, ctx), true);
});

test('canOverrideReturn: fail-closed without a team module or role', () => {
  const ctx = loadReturns(true);
  assert.equal(vm.runInContext('canOverrideReturn()', ctx), false, 'no App.team at all');
  vm.runInContext('App.team = {};', ctx);
  assert.equal(vm.runInContext('canOverrideReturn()', ctx), false, 'team without role functions');
  vm.runInContext('App.team = { isOwner: function(){ return false; }, isAdmin: function(){ return false; } };', ctx);
  assert.equal(vm.runInContext('canOverrideReturn()', ctx), false, 'sales-manager is not an override');
  vm.runInContext('App.team = { isOwner: function(){ return true; }, isAdmin: function(){ return false; } };', ctx);
  assert.equal(vm.runInContext('canOverrideReturn()', ctx), true, 'owner overrides');
  vm.runInContext('App.team = { isOwner: function(){ return false; }, isAdmin: function(){ return true; } };', ctx);
  assert.equal(vm.runInContext('canOverrideReturn()', ctx), true, 'admin overrides');
  vm.runInContext('App.team = { isOwner: function(){ throw new Error("boom"); }, isAdmin: function(){ return true; } };', ctx);
  assert.equal(vm.runInContext('canOverrideReturn()', ctx), false, 'a throwing role check fails closed');
});

test('the factory window constant matches js/returns.js (14 days)', () => {
  const StoreFB = require(path.join(ROOT, 'firebase-store.js'));
  const r = vm.runInContext('App.returns', loadReturns(true));
  assert.equal(StoreFB.RETURN_WINDOW_MS, r.RETURN_WINDOW_MS, 'factory and UI must share one window');
  assert.equal(StoreFB.RETURN_WINDOW_MS, 14 * 24 * 60 * 60 * 1000);
});
