// Store Manager 1.1.8 — today tasks (items 8/15).
// Pure counters for the daily-summary task rows. No DOM, no Firebase,
// no writes: the caller supplies the unified feed and the drafts, and
// the debt calculator is injected so this module never picks the debt
// truth itself — the dashboard card and the debts page share
// buildDebtGroups (js/money.js); the plain uSales filter below is the
// fallback when it is not available. syncCodDebts() is never called
// from this path: it writes (saveCodDebts) and its rows are a
// reconciliation input, not a second total.
globalThis.App = globalThis.App || {};

// Link targets for the three task rows. Low stock goes to the
// dashboard, where lsList shows exactly this count; debts goes to
// the debts page; incomplete drafts go to the incomplete page.
var TODAY_TASK_TARGETS = { lowStock: 'dashboard', debts: 'debts', incomplete: 'incomplete' };

// Callable-draft rule, same as the fallback in js/orders.js
// draftIsCallable: a name, a non-empty cart, and a full valid
// Egyptian mobile. The caller passes the real draftIsCallable when
// it exists; this is only the standalone fallback.
function isCallableDraft(d) {
  if (!d) return false;
  var digits = String(d.phone || '').replace(/\D/g, '');
  var local = (digits.length === 12 && digits.indexOf('20') === 0) ? '0' + digits.slice(2) : digits;
  return !!(d.name || '').trim() && (d.cart || []).length > 0 && /^01[0125][0-9]{8}$/.test(local);
}

// The badge count: callable new drafts only, no dedup by phone —
// the same number the sidebar badge shows.
function countIncompleteDrafts(drafts, isCallable) {
  var fn = (typeof isCallable === 'function') ? isCallable : isCallableDraft;
  return (drafts || []).filter(function (d) {
    return d && (d.status || 'new') === 'new' && fn(d);
  }).length;
}

// Fallback debt totals: filter the feed sales on unpaid/partial
// only. unpaid counts the full total, partial counts total minus
// the amount already paid. A delivered COD order appears once in
// the feed (payStatus 'unpaid'), so it is one debt, never two.
function plainDebtTotals(feedSales) {
  var count = 0, amount = 0;
  (feedSales || []).forEach(function (s) {
    if (!s) return;
    if (s.payStatus === 'unpaid') { count += 1; amount += (s.total || 0); }
    else if (s.payStatus === 'partial') { count += 1; amount += Math.max(0, (s.total || 0) - (s.partialAmt || 0)); }
  });
  return { count: count, amount: amount };
}

// getTodayTasks(feed, drafts, opts) ->
//   { lowStock:{count}, debts:{count,amount},
//     incomplete:{count|null, offline}, lateCount, allClear }
// feed: { products, sales } from buildUnifiedFeed().
// opts: { lowStockLimit (default 5), draftsKnown (default false),
//   isCallable, debtCalc(feedSales)->{count,amount},
//   lateCount (default 0) }.
// draftsKnown===false means the drafts were never received (offline
// boot: they only arrive through the live listener), so the
// incomplete count is null — "unknown", shown as "—", never 0 —
// and allClear is false: an unknown count must not read as "all
// clear". allClear needs all four inputs at zero/known.
function getTodayTasks(feed, drafts, opts) {
  var o = opts || {};
  var limit = (o.lowStockLimit != null) ? o.lowStockLimit : 5;
  var feedProducts = (feed && feed.products) || [];
  var feedSales = (feed && feed.sales) || [];
  var lowStockCount = feedProducts.filter(function (p) {
    return p && (p.stock || 0) <= limit;
  }).length;
  var debtCalc = (typeof o.debtCalc === 'function') ? o.debtCalc : plainDebtTotals;
  var debts = debtCalc(feedSales) || { count: 0, amount: 0 };
  var draftsKnown = !!o.draftsKnown;
  var incompleteCount = draftsKnown ? countIncompleteDrafts(drafts, o.isCallable) : null;
  var lateCount = o.lateCount || 0;
  var allClear = lowStockCount === 0 && (debts.count || 0) === 0 &&
    draftsKnown && incompleteCount === 0 && lateCount === 0;
  return {
    lowStock: { count: lowStockCount },
    debts: { count: debts.count || 0, amount: debts.amount || 0 },
    incomplete: { count: incompleteCount, offline: !draftsKnown },
    lateCount: lateCount,
    allClear: allClear,
  };
}

App.todayTasks = {
  getTodayTasks: getTodayTasks,
  countIncompleteDrafts: countIncompleteDrafts,
  plainDebtTotals: plainDebtTotals,
  isCallableDraft: isCallableDraft,
  TASK_TARGETS: TODAY_TASK_TARGETS,
};
