// Store Manager 1.1.9 — Item 6 (Gemini assistant): day summary.
// A THIN renderer over the existing today-tasks data — NOT a new
// calculation (draft M1: a second computation would be a second
// source of truth, the same mistake as the "(1)" badge).
//   Source 1: computeTodayTasks() (js/auth.js) -> getTodayTasks()
//             { lowStock, debts, incomplete, lateCount, allClear }.
//   Source 2: the todayOrders block (js/auth.js:600-604) — local
//             `orders` filtered by date ONLY, no status filter.
// The panel hosts the summary; this module only builds + renders it.
// Rows are real buttons (addEventListener, never inline handlers —
// CSP §7.0) and navigate to the filtered page. Counts come from the
// same lists the summary shows (one source of truth).
// UMD: loaded as a classic script in the renderer (window.AiDailyBrief).
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.AiDailyBrief = api;
  if (typeof root !== 'undefined' && root !== null && typeof window === 'undefined') root.AiDailyBrief = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The todayOrders predicate, verbatim from js/auth.js:602:
  // local orders filtered by date only — no status filter, so a
  // cancelled or delivered order made today still counts.
  function countTodayOrders(orders, todayStr) {
    var list = orders || [];
    var count = 0;
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (!o) continue;
      var d = o.date || '';
      if ((typeof d === 'string' && d.indexOf(todayStr) === 0) || o.shipDate === todayStr) count++;
    }
    return count;
  }

  // Build the row descriptors from the two existing sources.
  // deps: { tasks (computeTodayTasks().tasks), todayOrdersCount }.
  // A row count of null means "unknown" (offline drafts) — shown as
  // "—" and disabled, never 0 (same rule as showDailySummary).
  function buildDailyBriefData(deps) {
    var d = deps || {};
    var tasks = d.tasks || {};
    var lowStock = tasks.lowStock || { count: 0 };
    var debts = tasks.debts || { count: 0 };
    var incomplete = tasks.incomplete || { count: null, offline: false };
    var rows = [
      { key: 'newOrders', label: 'طلبات جديدة النهاردة', count: d.todayOrdersCount || 0, target: 'orders', disabled: false },
      { key: 'late', label: 'طلبات متأخرة', count: tasks.lateCount || 0, target: 'orders', disabled: false },
      { key: 'lowStock', label: 'مخزون منخفض', count: lowStock.count || 0, target: 'dashboard', disabled: false },
      { key: 'debts', label: 'ديون مستحقة', count: debts.count || 0, target: 'debts', disabled: false },
      { key: 'incomplete', label: 'طلبات ناقصة', count: incomplete.count, target: 'incomplete', disabled: incomplete.count == null },
    ];
    return { rows: rows, allClear: !!tasks.allClear, offlineIncomplete: incomplete.count == null };
  }

  // Render the rows into `container` (a DOM element). Values go in
  // via textContent only (D9); navigation via addEventListener.
  // `navigate` is nav(page) from core.js. Returns the row elements.
  function renderDailyBrief(container, data, navigate, doc) {
    var documentRef = doc || (typeof document !== 'undefined' ? document : null);
    if (!container || !documentRef) return [];
    while (container.firstChild) container.removeChild(container.firstChild);
    var els = [];
    (data.rows || []).forEach(function (row) {
      var btn = documentRef.createElement('button');
      btn.type = 'button';
      btn.className = 'ai-brief-row';
      btn.setAttribute('data-task', row.key);
      if (row.disabled) btn.disabled = true;
      var label = documentRef.createElement('span');
      label.className = 'ai-brief-label';
      label.textContent = row.label;
      var count = documentRef.createElement('span');
      count.className = 'ai-brief-count';
      count.textContent = (row.count == null ? '—' : String(row.count));
      btn.appendChild(label);
      btn.appendChild(count);
      if (!row.disabled && typeof navigate === 'function') {
        (function (target) {
          btn.addEventListener('click', function () { navigate(target); });
        })(row.target);
      }
      container.appendChild(btn);
      els.push(btn);
    });
    if (data.allClear) {
      var ok = documentRef.createElement('div');
      ok.className = 'ai-brief-clear';
      ok.textContent = 'كل شيء على ما يرام';
      container.appendChild(ok);
      els.push(ok);
    }
    return els;
  }

  return {
    countTodayOrders: countTodayOrders,
    buildDailyBriefData: buildDailyBriefData,
    renderDailyBrief: renderDailyBrief,
  };
});
