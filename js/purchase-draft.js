// Store Manager 1.1.8 — "order from supplier" (item 18).
// The local product has no supplier field: the supplier is derived
// from purchase invoices — latest invoice holding the product, else
// the supplier appearing in the most invoices holding it (invoice
// count, ties broken by latest), else none. The derivation basis is
// shown on the invoice so a derived supplier is never accepted
// blindly. A store product with no local counterpart always derives
// no supplier (purchase invoices only reference local product ids).
// The draft lives in the purchase modal only until the member
// presses save — nothing is saved automatically.
globalThis.App = globalThis.App || {};

function purchasesHolding(purchases, productId) {
  return (purchases || []).filter(function (p) {
    return p && Array.isArray(p.items) && p.items.some(function (it) { return it && it.productId === productId; });
  }).sort(function (a, b) { return new Date(b.date || 0) - new Date(a.date || 0); });
}
function lastUnitCostForProduct(productId, purchases) {
  var holding = purchasesHolding(purchases, productId);
  for (var i = 0; i < holding.length; i++) {
    var item = (holding[i].items || []).find(function (it) { return it.productId === productId; });
    if (item && item.unitCost != null) return item.unitCost;
  }
  return null;
}
function deriveSupplier(productId, purchases, suppliers, localProducts) {
  var local = (localProducts || []).find(function (p) { return p && p.id === productId; });
  if (!local) {
    return { supplierId: null, supplierName: null, basis: 'no-local', basisDetail: '', warning: 'منتج متجر بلا نظير محلي — اختر المورد يدويًا' };
  }
  var holding = purchasesHolding(purchases, productId);
  if (!holding.length) {
    return { supplierId: null, supplierName: null, basis: 'none', basisDetail: '', warning: 'مفيش فواتير شراء سابقة للمنتج ده — اختر المورد' };
  }
  function lookup(id) { return (suppliers || []).find(function (s) { return s && s.id === id; }) || null; }
  var latest = holding[0];
  var latestSup = latest.supplierId ? lookup(latest.supplierId) : null;
  if (latestSup) {
    return {
      supplierId: latestSup.id, supplierName: latestSup.name, basis: 'latest',
      basisDetail: 'آخر شراء: ' + (latest.date ? String(latest.date).slice(0, 10) : '—') + ' — فاتورة ' + (latest.invNum || ('#' + String(latest.id || '').slice(-6))),
      warning: '',
    };
  }
  if (latest.supplierId && !latestSup) {
    // D18-1 (C6): the latest invoice's supplier is gone — return
    // null + a warning, never silently fall back to the most
    // frequent one (the last purchase may have been a one-off, and
    // the frequent supplier may not carry this product at all).
    return { supplierId: null, supplierName: null, basis: 'deleted', basisDetail: '', warning: 'المورد من آخر شراء محذوف — اختر موردًا' };
  }
  // No supplier id on the latest invoice: most frequent wins.
  var counts = {};
  holding.forEach(function (p) {
    if (!p.supplierId) return;
    counts[p.supplierId] = (counts[p.supplierId] || 0) + 1;
  });
  var ranked2 = Object.keys(counts).map(function (id) {
    var newest = holding.find(function (p) { return p.supplierId === id; });
    return { id: id, count: counts[id], date: newest ? newest.date : '' };
  }).sort(function (a, b) { return (b.count - a.count) || (new Date(b.date || 0) - new Date(a.date || 0)); });
  for (var j = 0; j < ranked2.length; j++) {
    var sup2 = lookup(ranked2[j].id);
    if (sup2) {
      return {
        supplierId: sup2.id, supplierName: sup2.name, basis: 'frequent',
        basisDetail: 'الأكثر تكرارًا: ' + ranked2[j].count + ' فواتير',
        warning: '',
      };
    }
  }
  return { supplierId: null, supplierName: null, basis: 'none', basisDetail: '', warning: 'مفيش مورد سابق للمنتج ده — اختر المورد' };
}
function suggestedQty(source, opts) {
  var o = opts || {};
  if (source === 'store') return Math.max(1, (o.minStock || 0) - (o.available || 0));
  return Math.max(1, (o.lowStockLimit || 0) - (o.stock || 0));
}
function suggestedUnitCost(productId, purchases, localProducts) {
  var last = lastUnitCostForProduct(productId, purchases);
  if (last != null) return last;
  var local = (localProducts || []).find(function (p) { return p && p.id === productId; });
  return (local && local.costPrice != null) ? local.costPrice : 0;
}
function buildPurchaseDraft(productId, source, ctx) {
  var c = ctx || {};
  var purchases = c.purchases || [];
  var suppliers = c.suppliers || [];
  var localProducts = c.products || [];
  var product = localProducts.find(function (p) { return p && p.id === productId; });
  var storeProduct = null;
  if (!product && Array.isArray(c.storeProducts)) {
    storeProduct = c.storeProducts.find(function (p) { return p && p.id === productId; }) || null;
  }
  var name = (product && product.name) || (storeProduct && storeProduct.name) || productId;
  var sup = deriveSupplier(productId, purchases, suppliers, localProducts);
  var qty;
  if (source === 'store') {
    var inv = (c.storeInventoryMap && c.storeInventoryMap[productId]) || {};
    var minStock = (storeProduct && storeProduct.minStock != null) ? storeProduct.minStock : ((product && product.minStock != null) ? product.minStock : 5);
    var available = Math.max(0, (inv.stock || 0) - (inv.reserved || 0));
    qty = suggestedQty('store', { minStock: minStock, available: available });
  } else {
    qty = suggestedQty('local', { lowStockLimit: (c.cfg && c.cfg.lowStockLimit != null) ? c.cfg.lowStockLimit : 5, stock: (product && product.stock) || 0 });
  }
  var unitCost = suggestedUnitCost(productId, purchases, localProducts);
  var noteParts = [];
  if (sup.basisDetail) noteParts.push(sup.basisDetail);
  if (sup.warning) noteParts.push(sup.warning);
  return {
    productId: productId, productName: name, source: source,
    supplierId: sup.supplierId, supplierName: sup.supplierName,
    basis: sup.basis, basisDetail: sup.basisDetail, warning: sup.warning,
    items: [{ productId: productId, qty: qty, unitCost: unitCost }],
    note: noteParts.join(' — '),
  };
}
function openPurchaseDraft(productId, source) {
  var ctx = {
    purchases: (typeof purchases !== 'undefined') ? purchases : [],
    suppliers: (typeof suppliers !== 'undefined') ? suppliers : [],
    products: (typeof products !== 'undefined') ? products : [],
    cfg: (typeof cfg !== 'undefined') ? cfg : {},
    storeProducts: (typeof storeProducts !== 'undefined') ? storeProducts : [],
    storeInventoryMap: (typeof storeInventoryMap !== 'undefined') ? storeInventoryMap : {},
  };
  var draft = buildPurchaseDraft(productId, source, ctx);
  if (typeof openPurchM === 'function') openPurchM(draft);
  if (!draft.supplierId) toast(draft.warning || 'اختر المورد', 'warn');
  return draft;
}
// Button handler used by both low-stock lists.
function orderFromSupplier(productId, source) { return openPurchaseDraft(productId, source); }

App.purchaseDraft = {
  purchasesHolding,
  lastUnitCostForProduct,
  deriveSupplier,
  suggestedQty,
  suggestedUnitCost,
  buildPurchaseDraft,
  openPurchaseDraft,
  orderFromSupplier,
};
