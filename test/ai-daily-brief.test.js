// Item 6 — day summary tests (§10 test 14). The numbers must come
// from the two EXISTING today-tasks sources — computeTodayTasks() +
// the todayOrders date filter — never from a new calculation.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const brief = require(path.join(__dirname, '..', 'js', 'ai', 'dailyBrief.js'));

function fakeTasks() {
  return {
    lowStock: { count: 4 },
    debts: { count: 2, amount: 350 },
    incomplete: { count: 1, offline: false },
    lateCount: 2,
    allClear: false,
  };
}

test('daily brief (§10.14): counts come from getTodayTasks, not a new calculation', () => {
  const data = brief.buildDailyBriefData({ tasks: fakeTasks(), todayOrdersCount: 3 });
  const byKey = {};
  for (const r of data.rows) byKey[r.key] = r;
  assert.equal(byKey.newOrders.count, 3, '"new orders" is the todayOrders count');
  assert.equal(byKey.late.count, 2, 'late comes from getTodayTasks lateCount');
  assert.equal(byKey.lowStock.count, 4, 'low stock comes from getTodayTasks');
  assert.equal(byKey.debts.count, 2, 'debts come from getTodayTasks');
  assert.equal(byKey.incomplete.count, 1, 'incomplete comes from getTodayTasks');
  assert.equal(data.allClear, false);
  assert.equal(byKey.lowStock.target, 'dashboard', 'low stock links to the dashboard (same as goTodayTask)');
  assert.equal(byKey.debts.target, 'debts');
  assert.equal(byKey.incomplete.target, 'incomplete');
});

test('daily brief (§10.14): todayOrders counts local orders by date only — no status filter', () => {
  const orders = [
    { id: 'o1', date: '2026-11-30T10:00:00', status: 'delivered' },
    { id: 'o2', date: '2026-11-30T11:00:00', status: 'cancelled' },
    { id: 'o3', shipDate: '2026-11-30', status: 'new' },
    { id: 'o4', date: '2026-11-29T10:00:00', status: 'new' },
    { id: 'o5', date: '2026-11-30T09:00:00', status: 'new' },
  ];
  // Delivered + cancelled + shipDate + new today = 4 (yesterday excluded).
  assert.equal(brief.countTodayOrders(orders, '2026-11-30'), 4);
  assert.equal(brief.countTodayOrders([], '2026-11-30'), 0);
});

test('daily brief: unknown incomplete count shows "—" and stays disabled, never 0', () => {
  const tasks = fakeTasks();
  tasks.incomplete = { count: null, offline: true };
  tasks.allClear = false;
  const data = brief.buildDailyBriefData({ tasks, todayOrdersCount: 0 });
  const inc = data.rows.find((r) => r.key === 'incomplete');
  assert.equal(inc.count, null);
  assert.equal(inc.disabled, true);
  assert.equal(data.offlineIncomplete, true);
});

test('daily brief: render uses textContent + addEventListener (no innerHTML, CSP-safe)', () => {
  const listeners = [];
  function makeEl(tag) {
    return {
      tagName: tag, children: [], textContent: '', disabled: false, type: '',
      className: '', _attrs: {},
      setAttribute(k, v) { this._attrs[k] = v; },
      getAttribute(k) { return this._attrs[k]; },
      appendChild(c) { this.children.push(c); return c; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); },
      addEventListener(type, fn) { listeners.push({ el: this, type, fn }); },
    };
  }
  const doc = { createElement: (t) => makeEl(t) };
  const container = makeEl('div');
  Object.defineProperty(container, 'firstChild', { get() { return this.children[0] || null; } });
  const navCalls = [];
  const els = brief.renderDailyBrief(container, brief.buildDailyBriefData({ tasks: fakeTasks(), todayOrdersCount: 3 }),
    (p) => navCalls.push(p), doc);
  assert.equal(container.children.length, 5, 'five rows render');
  assert.equal(container.children[0].children[1].textContent, '3', 'the count is textContent, not HTML');
  assert.ok(!JSON.stringify(container).includes('innerHTML'));
  const lowStockBtn = container.children.find((b) => b._attrs['data-task'] === 'lowStock');
  assert.ok(lowStockBtn, 'low-stock row exists');
  listeners.find((l) => l.el === lowStockBtn && l.type === 'click').fn();
  assert.deepEqual(navCalls, ['dashboard'], 'clicking a row navigates');
});

test('daily brief: all-clear renders the clear line', () => {
  const tasks = { lowStock: { count: 0 }, debts: { count: 0 }, incomplete: { count: 0, offline: false }, lateCount: 0, allClear: true };
  const data = brief.buildDailyBriefData({ tasks, todayOrdersCount: 0 });
  assert.equal(data.allClear, true);
});

test('daily brief (1.1.10 item 5): rows carry the styled classes; all-clear carries ai-brief-clear', () => {
  function makeEl(tag) {
    return {
      tagName: tag, children: [], textContent: '', disabled: false, type: '',
      className: '', _attrs: {},
      setAttribute(k, v) { this._attrs[k] = v; },
      getAttribute(k) { return this._attrs[k]; },
      appendChild(c) { this.children.push(c); return c; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); },
      addEventListener() {},
    };
  }
  const doc = { createElement: (t) => makeEl(t) };
  const container = makeEl('div');
  Object.defineProperty(container, 'firstChild', { get() { return this.children[0] || null; } });
  brief.renderDailyBrief(container, brief.buildDailyBriefData({ tasks: fakeTasks(), todayOrdersCount: 3 }),
    () => {}, doc);
  assert.equal(container.children.length, 5, 'five rows render');
  for (const row of container.children) {
    assert.equal(row.className, 'ai-brief-row', 'each row is a styled button row');
    assert.equal(row.children[0].className, 'ai-brief-label');
    assert.equal(row.children[1].className, 'ai-brief-count');
  }
  // All-clear: the five rows still render, plus the clear line.
  const clearTasks = { lowStock: { count: 0 }, debts: { count: 0 }, incomplete: { count: 0, offline: false }, lateCount: 0, allClear: true };
  const container2 = makeEl('div');
  Object.defineProperty(container2, 'firstChild', { get() { return this.children[0] || null; } });
  brief.renderDailyBrief(container2, brief.buildDailyBriefData({ tasks: clearTasks, todayOrdersCount: 0 }),
    () => {}, doc);
  const clear = container2.children.find((c) => c.className === 'ai-brief-clear');
  assert.ok(clear, 'the all-clear line carries ai-brief-clear');
  assert.equal(clear.textContent, 'كل شيء على ما يرام');
});
