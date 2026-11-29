// Store Manager 1.1.8 — money (items 9, 11, 21).
// The single source of truth for every money figure in the app
// (D2): collected revenue, credit/debt, prepaid, COGS, the debts
// grouping and the day-close report. Pure: no DOM, no Firestore,
// no network — every screen calls these functions instead of
// reducing its own arrays. Any screen that sums totals on its own
// is a bug by design (the lesson of the "incomplete orders" badge).
//
// Definitions (D1 — the canonical ones, from firebase-store.js:219
// and js/projection.js classifyOrder):
//   collected = local paid (full total) / local partial (partialAmt
//     only) / store delivered AND cod_paid (amountDue ?? total).
//   debt      = local unpaid (full total) / local partial (the
//     remainder) / store delivered with paymentStatus in
//     cod_pending / cod_refused / cod_failed (amountDue minus any
//     partial COD payment recorded locally).
//   prepaid   = store cod_paid but NOT delivered yet: neither
//     revenue nor debt, its own line.
// A projected store sale carries payStatus 'paid' for ANY cod_paid
// order, so money.js never trusts payStatus alone for store sales:
// it checks realised (delivered AND cod_paid) with it.
globalThis.App = globalThis.App || {};

var COD_DEBT_PAYMENTS = ['cod_pending', 'cod_refused', 'cod_failed'];

function moneyIsStoreSale(s) { return !!(s && s.source === 'store'); }

// True when the store order's cash is actually collected.
function moneySaleRealised(s) {
  if (!s) return false;
  if (s.realised === true) return true;
  if (moneyIsStoreSale(s)) return s.status === 'delivered' && s.paymentStatus === 'cod_paid';
  return false;
}

// Local sales default to 'paid' when the field is absent — the same
// default rSales uses (payStatus || 'paid').
function moneySalePayStatus(s) { return (s && s.payStatus) || 'paid'; }

// The amount a store sale is worth: amountDue (products + delivery
// fee), falling back to total for legacy rows.
function moneySaleAmount(s) {
  if (!s) return 0;
  return (s.amountDue != null) ? s.amountDue : (s.total || 0);
}

// The collected part of one sale (0 when unpaid / pending / prepaid).
function saleCollectedAmount(s) {
  if (!s) return 0;
  if (moneyIsStoreSale(s)) return moneySaleRealised(s) ? moneySaleAmount(s) : 0;
  var ps = moneySalePayStatus(s);
  if (ps === 'paid') return s.total || 0;
  if (ps === 'partial') return s.partialAmt || 0;
  return 0;
}

// The still-open debt on one sale. codRow is the local COD row
// (sb_coddebts_v1) for a store order — a reconciliation input, not
// a second source: it only subtracts a locally recorded partial
// payment, and a written-off / voided row removes the debt.
function saleDebtAmount(s, codRow) {
  if (!s) return 0;
  if (codRow && (codRow.state === 'written-off' || codRow.state === 'voided')) return 0;
  if (moneyIsStoreSale(s)) {
    if (s.status === 'delivered' && COD_DEBT_PAYMENTS.indexOf(s.paymentStatus || '') !== -1) {
      return Math.max(0, moneySaleAmount(s) - (codRow ? (codRow.paid || 0) : 0));
    }
    return 0;
  }
  var ps = moneySalePayStatus(s);
  if (ps === 'unpaid') return s.total || 0;
  if (ps === 'partial') return Math.max(0, (s.total || 0) - (s.partialAmt || 0));
  return 0;
}

// Paid in advance (cod_paid, not delivered yet): its own line,
// neither revenue nor debt.
function salePrepaidAmount(s) {
  if (!s || !moneyIsStoreSale(s)) return 0;
  if (s.paymentStatus === 'cod_paid' && s.status !== 'delivered') return moneySaleAmount(s);
  return 0;
}

// ---- Dates ----
// 'YYYY-MM-DD' (Cairo day) for an ISO string / Date / Firestore
// timestamp-like {seconds} / null. '' when unparseable.
function moneyDayOf(v) {
  if (!v) return '';
  var d = null;
  if (v instanceof Date) d = v;
  else if (typeof v === 'object' && typeof v.seconds === 'number') d = new Date(v.seconds * 1000);
  else if (typeof v === 'object' && typeof v.toDate === 'function') { try { d = v.toDate(); } catch (e) { d = null; } }
  else d = new Date(v);
  if (!d || isNaN(d.getTime())) return '';
  return d.toISOString().split('T')[0];
}

function moneyInRange(day, from, to) {
  if (!day) return false;
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

// Period-revenue attribution: s.date stays createdAt — a
// store order counts in the period of its creation, not of its
// delivery. The delivery date is used only for the day-close
// "collected today" and for overdue days.
function moneySaleDate(s) { return moneyDayOf(s && s.date); }

// Collection day: store -> deliveredAt ?? createdAt; local -> date.
function moneyCollectionDay(s) {
  if (!s) return '';
  if (moneyIsStoreSale(s)) return moneyDayOf(s.deliveredAt) || moneySaleDate(s);
  return moneySaleDate(s);
}

// Credit day: local -> invoice date; store -> delivery day
// (deliveredAt ?? createdAt) — new credit appears the day the
// order is delivered unpaid.
function moneyCreditDay(s) {
  if (!s) return '';
  if (moneyIsStoreSale(s)) return moneyCollectionDay(s);
  return moneySaleDate(s);
}

// Overdue base: dueDate when the order carries one, else the
// invoice / delivery day.
function moneyEffectiveDay(s) {
  if (!s) return '';
  return moneyDayOf(s.dueDate) || moneyCollectionDay(s);
}

function moneyDaysBetween(fromDay, toDay) {
  if (!fromDay || !toDay) return 0;
  var a = new Date(fromDay + 'T00:00:00Z').getTime();
  var b = new Date(toDay + 'T00:00:00Z').getTime();
  if (isNaN(a) || isNaN(b)) return 0;
  return Math.floor((b - a) / 86400000);
}

// ---- Aggregates over a sale list ----
// range: {from, to} as 'YYYY-MM-DD' (inclusive); omitted = all.
// All three date their sales by s.date (createdAt) — see M1 above —
// EXCEPT when opts.byCollectionDay is set: then the sale is dated
// by its collection day (deliveredAt for store, date for local), so
// the dashboard "collected today" card and the day-close report
// count the same day (C3).
function collectedRevenue(salesList, range, opts) {
  var r = range || {};
  var byCollection = !!(opts && opts.byCollectionDay);
  var out = { amount: 0, count: 0, local: 0, store: 0 };
  (salesList || []).forEach(function (s) {
    var day = byCollection ? moneyCollectionDay(s) : moneySaleDate(s);
    if (!moneyInRange(day, r.from, r.to)) return;
    var a = saleCollectedAmount(s);
    if (!a) return;
    out.amount += a;
    out.count += 1;
    if (moneyIsStoreSale(s)) out.store += a; else out.local += a;
  });
  return out;
}

function newCredit(salesList, range) {
  var r = range || {};
  var out = { amount: 0, count: 0, local: 0, store: 0 };
  (salesList || []).forEach(function (s) {
    if (!moneyInRange(moneyCreditDay(s), r.from, r.to)) return;
    var a = saleDebtAmount(s, null);
    if (!a) return;
    out.amount += a;
    out.count += 1;
    if (moneyIsStoreSale(s)) out.store += a; else out.local += a;
  });
  return out;
}

function prepaidAmount(salesList, range) {
  var r = range || {};
  var out = { amount: 0, count: 0 };
  (salesList || []).forEach(function (s) {
    if (!moneyInRange(moneySaleDate(s), r.from, r.to)) return;
    var a = salePrepaidAmount(s);
    if (!a) return;
    out.amount += a;
    out.count += 1;
  });
  return out;
}

// ---- COGS ----
// One sale's cost: the stamped unitCost only; a store line without
// a stamp contributes 0 — the local costPrice is never substituted
// for a store order (js/sales.js:23, js/projection.js:196-199).
function saleCogs(s, products) {
  if (!s || !s.items) return 0;
  var total = 0;
  s.items.forEach(function (item) {
    var uc = (item.unitCost > 0) ? item.unitCost : 0;
    if (!uc && !moneyIsStoreSale(s)) {
      var p = null;
      (products || []).forEach(function (x) { if (x && x.id === item.productId) p = x; });
      uc = (p && p.costPrice) || 0;
    }
    total += uc * (item.qty || 0);
  });
  return total;
}

function cogsFor(salesList, products) {
  var total = 0;
  (salesList || []).forEach(function (s) { total += saleCogs(s, products); });
  return total;
}

// Per-product profit table (COLLECTED revenue, D1/C2 — the
// uncollected part of a sale never shows as revenue: a delivered
// but unpaid store order contributes 0, a local partial contributes
// only its collected share, pro-rata over its lines). Cost comes
// from the stamped unitCost only; a line without one flags the row
// approximate. Qty stays the full sold qty — only rev is scaled.
function productProfitBreakdown(salesList, products) {
  var bp = {};
  (salesList || []).forEach(function (s) {
    var gross = moneyIsStoreSale(s) ? moneySaleAmount(s) : (s.total || 0);
    var collected = saleCollectedAmount(s);
    var frac = gross > 0 ? Math.max(0, Math.min(1, collected / gross)) : (collected > 0 ? 1 : 0);
    (s.items || []).forEach(function (item) {
      if (!item.productId) return;
      if (!bp[item.productId]) bp[item.productId] = { qty: 0, rev: 0, cost: 0, missingCost: false };
      var row = bp[item.productId];
      row.qty += item.qty || 0;
      row.rev += (item.subtotal || 0) * frac;
      var uc = (item.unitCost > 0) ? item.unitCost : 0;
      if (!uc && !moneyIsStoreSale(s)) {
        var p = null;
        (products || []).forEach(function (x) { if (x && x.id === item.productId) p = x; });
        uc = (p && p.costPrice) || 0;
      }
      if (uc > 0) row.cost += uc * (item.qty || 0);
      else row.missingCost = true;
    });
  });
  return bp;
}

// ---- Debt grouping key ----
// The legal key is storeCustKey({phone, name}) (js/customers.js:76):
// normalised Egyptian phone ('ph:<phone>'), else the
// lowercase name ('nm:<name>'). Delegates to the app's implementation
// when it is loaded, so there is exactly one key rule; the shared
// normalizePhone (js/projection.js) is the only fallback —
// money.js keeps no second copy of the phone rule (N3).
function debtGroupKey(input) {
  if (typeof storeCustKey === 'function') {
    try { var k = storeCustKey(input); if (k) return k; } catch (e) { /* fall through to the shared normalizer */ }
  }
  var ph = '', nm = '';
  if (typeof input === 'string') ph = (typeof normalizePhone === 'function') ? normalizePhone(input) : String(input).replace(/\D/g, '');
  else if (input) {
    ph = (typeof normalizePhone === 'function') ? normalizePhone(input.phone || '') : String(input.phone || '').replace(/\D/g, '');
    nm = String(input.name || '').trim().toLowerCase();
  }
  if (ph) return 'ph:' + ph;
  return nm ? 'nm:' + nm : '';
}

function debtGraceDaysOf(cfgObj) {
  var g = cfgObj ? Number(cfgObj.debtGraceDays) : NaN;
  if (!isFinite(g) || g < 0) return 0;
  return Math.floor(g);
}

// ---- Debts (item 11) ----
// buildDebtGroups(feedSales, codDebts, opts) — the one debt
// function, shared by the profits summary (calcDebt) and the debts
// page. The feed is the source of the totals; codDebts rows are a
// reconciliation input (partial payment + written-off / voided
// state), never a second total.
// opts: { today: 'YYYY-MM-DD' (default: today), graceDays: 0,
//   customerFor: (localSale) => ({phone, name}) | null }.
// A local sale with no phone and no name lands in the 'cash' group.
// A written-off / voided store order leaves the open total and is
// listed under group.writtenOff instead (Q13: write-off stays
// local in v1).
function buildDebtGroups(feedSales, codDebts, opts) {
  var o = opts || {};
  var today = o.today || new Date().toISOString().split('T')[0];
  var graceDays = (o.graceDays != null) ? o.graceDays : 0;
  var codById = {};
  (codDebts || []).forEach(function (d) { if (d && d.orderId) codById[d.orderId] = d; });
  var groupsByKey = {};
  var order = [];

  function groupFor(key, name, phone) {
    if (!groupsByKey[key]) {
      groupsByKey[key] = {
        key: key, name: name || '', phone: phone || '',
        total: 0, paid: 0, count: 0, overdueDays: 0,
        invoices: [], writtenOff: [],
        localCustomerId: '', storeOrderId: '',
      };
      order.push(key);
    }
    return groupsByKey[key];
  }

  (feedSales || []).forEach(function (s) {
    if (!s) return;
    var isStore = moneyIsStoreSale(s);
    var codRow = isStore ? (codById[s.orderId] || null) : null;
    var remaining = saleDebtAmount(s, codRow);
    var paid = 0;
    if (isStore) paid = codRow ? (codRow.paid || 0) : 0;
    else {
      var ps = moneySalePayStatus(s);
      paid = (ps === 'partial') ? (s.partialAmt || 0) : 0;
    }
    // Written-off / voided store orders: out of the open total,
    // into the group's written-off section.
    if (isStore && codRow && (codRow.state === 'written-off' || codRow.state === 'voided') && remaining === 0) {
      var wk = storeDebtKey(s);
      var wg = groupFor(wk, s.customerName || '', s.phone || '');
      var wInv = debtInvoice(s, moneySaleAmount(s), paid, 0, codRow.state, null);
      wInv.writtenOffAmount = Math.max(0, (wInv.total || 0) - (wInv.paid || 0));
      wg.writtenOff.push(wInv);
      if (!wg.storeOrderId) wg.storeOrderId = s.sourceOrderId || '';
      return;
    }
    if (remaining <= 0) return;
    var key, name, phone;
    if (isStore) {
      key = storeDebtKey(s);
      name = s.customerName || '';
      phone = s.phone || '';
    } else {
      var cust = null;
      try { cust = (typeof o.customerFor === 'function') ? o.customerFor(s) : null; } catch (e) { cust = null; }
      var cPhone = (cust && cust.phone) || '';
      var cName = (cust && cust.name) || s.customerName || '';
      key = debtGroupKey({ phone: cPhone, name: cName }) || 'cash';
      name = cName || 'نقدي';
      phone = cPhone;
    }
    var g = groupFor(key, name, phone);
    if (!g.name && name) g.name = name;
    if (!g.phone && phone) g.phone = phone;
    if (!isStore && !g.localCustomerId && s.customerId) g.localCustomerId = s.customerId;
    if (isStore && !g.storeOrderId && s.sourceOrderId) g.storeOrderId = s.sourceOrderId;
    var effDay = moneyEffectiveDay(s);
    var overdue = Math.max(0, moneyDaysBetween(effDay, today) - graceDays);
    var inv = debtInvoice(s, moneySaleAmount(s), paid, overdue, 'open', codRow);
    inv.effectiveDate = effDay;
    g.invoices.push(inv);
    g.total += remaining;
    g.paid += paid;
    g.count += 1;
    if (overdue > g.overdueDays) g.overdueDays = overdue;
  });

  function storeDebtKey(s) {
    // Projected sales carry customerId 'store:<key>' — strip the
    // prefix and compare on the raw key.
    if (s.customerId && String(s.customerId).indexOf('store:') === 0) {
      return String(s.customerId).slice('store:'.length) || 'cash';
    }
    return debtGroupKey({ phone: s.phone || '', name: s.customerName || '' }) || 'cash';
  }

  function debtInvoice(s, total, paid, overdueDays, state, codRow) {
    return {
      id: s.id || s.orderId || '',
      orderId: s.orderId || '',
      sourceOrderId: s.sourceOrderId || '',
      source: s.source || 'local',
      customerId: s.customerId || '',
      name: s.customerName || '',
      phone: s.phone || '',
      date: moneySaleDate(s),
      effectiveDate: '',
      total: total,
      paid: paid,
      remaining: Math.max(0, total - paid),
      overdueDays: overdueDays,
      state: state,
      paymentStatus: s.paymentStatus || '',
      status: s.status || '',
    };
  }

  var groups = order.map(function (k) { return groupsByKey[k]; });
  // Open groups first: longest overdue, then largest debt. Groups
  // with only written-off rows sort last (total 0).
  groups.sort(function (a, b) {
    if (b.overdueDays !== a.overdueDays) return b.overdueDays - a.overdueDays;
    return b.total - a.total;
  });
  var total = 0, count = 0, writtenOffTotal = 0, writtenOffCount = 0;
  groups.forEach(function (g) {
    total += g.total;
    count += g.count;
    g.writtenOff.forEach(function (w) { writtenOffTotal += w.writtenOffAmount || 0; writtenOffCount += 1; });
  });
  return { groups: groups, total: total, count: count, writtenOffTotal: writtenOffTotal, writtenOffCount: writtenOffCount };
}

// ---- Payment events + day close (item 21) ----
// One source for "cash that entered today" (D11): COD history
// entries (type paid/partial, stamped `at`) + local sales stamped
// paidAt by markSalePaid (with paidAtAmount = the amount of that
// closing payment). Per order, history amounts are capped at
// amountDue — buildCodDebts can push a full-amount 'paid' entry on
// top of earlier partials, and that must never double-count.
// Each event carries the collection day of its sale, so
// buildDailyClose can dedup: an event counts only when its sale is
// NOT already counted in realised-today (membership by orderId,
// C9 — never by date: a pending sale whose collection day is today
// must not swallow its own partial payment).
function buildPaymentEvents(feedSales, codDebts) {
  var events = [];
  var saleByOrderId = {};
  (feedSales || []).forEach(function (s) { if (s && s.orderId) saleByOrderId[s.orderId] = s; });
  (codDebts || []).forEach(function (d) {
    if (!d || !d.orderId) return;
    var capped = 0;
    var cap = d.amountDue || 0;
    (d.history || []).forEach(function (h) {
      if (!h || (h.type !== 'paid' && h.type !== 'partial')) return;
      var amt = h.amount || 0;
      if (cap > 0) amt = Math.max(0, Math.min(amt, cap - capped));
      if (amt <= 0) return;
      capped += amt;
      var sale = saleByOrderId[d.orderId];
      events.push({
        kind: 'cod', orderId: d.orderId,
        amount: amt, date: moneyDayOf(h.at),
        collectionDay: sale ? moneyCollectionDay(sale) : '',
      });
    });
  });
  (feedSales || []).forEach(function (s) {
    if (!s || moneyIsStoreSale(s)) return;
    if (!s.paidAt) return;
    var amt = (s.paidAtAmount != null) ? s.paidAtAmount
      : (moneySalePayStatus(s) === 'partial' ? (s.partialAmt || 0) : (s.total || 0));
    if (!(amt > 0)) return;
    events.push({
      kind: 'local', orderId: s.id || '',
      amount: amt, date: moneyDayOf(s.paidAt),
      collectionDay: moneyCollectionDay(s),
    });
  });
  return events;
}

// The day-close report (Q7): cash net = collected − sale returns −
// expenses; profit (collected − COGS − expenses) is a second,
// cost.view-gated line. Collected-today = realised sales whose
// collection day is the date + payment events of the date whose
// sale is NOT already in realised-today (dedup by orderId, C9).
// feed: the unified feed (sales + missingCostCount +
// backfilledCostCount); returns/expenses: the local arrays;
// paymentEvents: from buildPaymentEvents.
// opts: { products, partialSync, codDebts } — codDebts (the COD
// ledger rows) lets the credit line subtract a locally recorded
// partial payment instead of showing the full amountDue as debt.
function buildDailyClose(feed, returns, expenses, dateStr, paymentEvents, opts) {
  var o = opts || {};
  var f = feed || {};
  var salesList = f.sales || [];
  var realisedToday = [];
  var realisedIds = {};
  var realised = 0;
  salesList.forEach(function (s) {
    if (moneyCollectionDay(s) !== dateStr) return;
    var a = saleCollectedAmount(s);
    if (!a) return;
    realisedToday.push(s);
    if (s.orderId || s.id) realisedIds[s.orderId || s.id] = true;
    realised += a;
  });
  var extraEvents = 0, eventCount = 0, codLocalOnly = false;
  (paymentEvents || []).forEach(function (ev) {
    if (!ev || ev.date !== dateStr) return;
    if (ev.orderId && realisedIds[ev.orderId]) return; // dedup: its sale is already in realised-today
    extraEvents += ev.amount || 0;
    eventCount += 1;
    if (ev.kind === 'cod') codLocalOnly = true;
  });
  var collected = realised + extraEvents;
  var codById = {};
  (o.codDebts || []).forEach(function (d) { if (d && d.orderId) codById[d.orderId] = d; });
  var credit = 0, creditCount = 0, prepaid = 0, prepaidCount = 0;
  salesList.forEach(function (s) {
    if (moneyCreditDay(s) === dateStr) {
      var d = saleDebtAmount(s, codById[s.orderId] || null);
      if (d > 0) { credit += d; creditCount += 1; }
    }
    if (moneySaleDate(s) === dateStr) {
      var p = salePrepaidAmount(s);
      if (p > 0) { prepaid += p; prepaidCount += 1; }
    }
  });
  var retSale = 0, retCount = 0;
  (returns || []).forEach(function (r) {
    if (r && r.returnType === 'sale' && moneyDayOf(r.date) === dateStr) {
      retSale += r.total || 0;
      retCount += 1;
    }
  });
  var exp = 0, expCount = 0;
  (expenses || []).forEach(function (e) {
    if (e && moneyDayOf(e.date) === dateStr) {
      exp += parseFloat(e.amount) || 0;
      expCount += 1;
    }
  });
  var cogsToday = cogsFor(realisedToday, o.products || []);
  var approximate = false;
  realisedToday.forEach(function (s) {
    if ((s.missingCostCount || 0) > 0 || (s.backfilledCostCount || 0) > 0) approximate = true;
  });
  return {
    date: dateStr,
    realised: realised, realisedCount: realisedToday.length,
    collected: collected, paymentEvents: extraEvents, paymentEventCount: eventCount,
    codLocalOnly: codLocalOnly,
    credit: credit, creditCount: creditCount,
    prepaid: prepaid, prepaidCount: prepaidCount,
    returnsSale: retSale, returnCount: retCount,
    expenses: exp, expenseCount: expCount,
    net: collected - retSale - exp,
    profit: realised - cogsToday - exp,
    cogs: cogsToday, approximate: approximate,
    partialSync: !!o.partialSync,
  };
}

App.money = {
  COD_DEBT_PAYMENTS: COD_DEBT_PAYMENTS,
  saleCollectedAmount: saleCollectedAmount,
  saleDebtAmount: saleDebtAmount,
  salePrepaidAmount: salePrepaidAmount,
  moneySaleRealised: moneySaleRealised,
  moneyDayOf: moneyDayOf,
  moneySaleDate: moneySaleDate,
  moneyCollectionDay: moneyCollectionDay,
  moneyCreditDay: moneyCreditDay,
  moneyEffectiveDay: moneyEffectiveDay,
  collectedRevenue: collectedRevenue,
  newCredit: newCredit,
  prepaidAmount: prepaidAmount,
  saleCogs: saleCogs,
  cogsFor: cogsFor,
  productProfitBreakdown: productProfitBreakdown,
  debtGroupKey: debtGroupKey,
  debtGraceDaysOf: debtGraceDaysOf,
  buildDebtGroups: buildDebtGroups,
  buildPaymentEvents: buildPaymentEvents,
  buildDailyClose: buildDailyClose,
};

if (typeof module !== 'undefined' && module.exports) module.exports = App.money;
