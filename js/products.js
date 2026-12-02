// Store Manager 1.1.6 — products (Step 0 split from index.html; no behavior change).
// Products: local inventory + website products/categories + templates + homepage/preview.
globalThis.App = globalThis.App || {};

// ════════════════════════════════════════
// PRODUCTS
// ════════════════════════════════════════
// ════════════════════════════════════════
// MERGED PRODUCTS (1.1.9 item 5) — one page, one list.
// UI merge only, by id: the same id in both sources is one row
// ({local, site}, source 'both'); a different id is a separate row
// even with the same name. No name matching, no data migration.
// The halves stay separate — unlike unifiedProducts, which
// overwrites local fields with site values.
// ════════════════════════════════════════

// One source of truth for which columns show: the header, the body
// and the empty-state colspan all read this. opts:
// {costView, permissions:{inventory, website}, width} — anything
// omitted resolves from the team module / window.innerWidth.
var MERGED_COLUMNS = ['idx', 'name', 'code', 'unit', 'category', 'buy', 'sell', 'stock', 'avail', 'featured', 'actions'];
function mergedPerms() {
  var inv = true, web = true;
  try {
    if (typeof App !== 'undefined' && App.team && typeof App.team.canSee === 'function') {
      inv = App.team.canSee('inventory');
      web = App.team.canSee('website-products');
    }
  } catch (e) {}
  return { inventory: inv, website: web };
}
function mergedVisibleColumns(opts) {
  opts = opts || {};
  var costView = true;
  try {
    if (opts.costView !== undefined) costView = !!opts.costView;
    else if (typeof App !== 'undefined' && App.team && typeof App.team.can === 'function') costView = App.team.can('cost.view');
  } catch (e) {}
  var perms = opts.permissions || mergedPerms();
  var width = Infinity;
  try {
    if (opts.width !== undefined) width = opts.width;
    else if (typeof window !== 'undefined' && typeof window.innerWidth === 'number') width = window.innerWidth;
  } catch (e) {}
  var narrow = width < 900;
  return MERGED_COLUMNS.filter(function (c) {
    // Permission owns the column: a permission-hidden column stays
    // hidden at any width.
    if (c === 'code' || c === 'unit' || c === 'buy' || c === 'stock') {
      if (!perms.inventory) return false;
    }
    if (c === 'avail' || c === 'featured') {
      if (!perms.website) return false;
    }
    if (c === 'buy' && !costView) return false;
    // Narrow screen: the whole low-priority set hides at once
    // (one 900px breakpoint, not progressive). Name, sell price,
    // stock/avail and actions never hide for narrowness.
    if (narrow && (c === 'code' || c === 'category' || c === 'unit' || c === 'idx' || c === 'featured' || c === 'buy')) return false;
    return true;
  });
}

function mergedSortName(e) {
  return (e.local && e.local.name) || (e.site && e.site.name) || '';
}
// Union of local + site products by id, alphabetical by the local
// name first (the local half is primary), else the site name.
function mergeProducts() {
  var byId = {};
  var order = [];
  function entry(id) {
    if (!byId[id]) { byId[id] = { id: id, local: null, site: null, source: 'local' }; order.push(byId[id]); }
    return byId[id];
  }
  var locals = [];
  try { locals = (typeof products !== 'undefined' && products) ? products : []; } catch (e) {}
  var sites = [];
  try { sites = (typeof storeProducts !== 'undefined' && storeProducts) ? storeProducts : []; } catch (e) {}
  locals.forEach(function (p) { if (p && p.id != null) entry(String(p.id)).local = p; });
  sites.forEach(function (p) { if (p && p.id != null) entry(String(p.id)).site = p; });
  order.forEach(function (e) { e.source = (e.local && e.site) ? 'both' : (e.local ? 'local' : 'site'); });
  order.sort(function (a, b) {
    var na = mergedSortName(a), nb = mergedSortName(b);
    return na < nb ? -1 : (na > nb ? 1 : 0);
  });
  return order;
}

// Unified cost for a website-only product, in oldCost order
// (js/products.js:822-824): inventory.costPrice, then
// storeProductCosts[id] (a bare number or a {costPrice} object),
// then the product doc's own costPrice. 0 = no cost in every
// source, so 0 is skipped to the next source; null when all are 0/absent.
function mergedSiteCost(sp) {
  if (!sp) return null;
  var inv = null;
  try { inv = (typeof storeInventoryMap !== 'undefined' && storeInventoryMap) ? storeInventoryMap[sp.id] : null; } catch (e) {}
  var rec;
  try { rec = (typeof storeProductCosts !== 'undefined' && storeProductCosts) ? storeProductCosts[sp.id] : undefined; } catch (e) { rec = undefined; }
  var cands = [
    inv && inv.costPrice,
    (typeof rec === 'number') ? rec : (rec && rec.costPrice),
    sp.costPrice
  ];
  for (var i = 0; i < cands.length; i++) {
    var v = cands[i];
    if (typeof v === 'number' && v > 0) return v;
    if (typeof v === 'string' && parseFloat(v) > 0) return parseFloat(v);
  }
  return null;
}

function mergedAvail(sp) {
  if (!sp) return null;
  try {
    if (typeof storeInvAvail === 'function') return storeInvAvail(sp.id);
  } catch (e) {}
  return null;
}

function mergedNorm(s) {
  try {
    if (typeof normalizeArabic === 'function') return normalizeArabic(s);
  } catch (e) {}
  return String(s || '').toLowerCase();
}

// Real connectivity via js/net-status.js — window.isOnline().
// True when the signal file is absent (fail-open: the modal guards
// only add a toast, they must never block a save on their own).
function netIsOnline() {
  try { if (typeof isOnline === 'function') return isOnline(); } catch (e) {}
  try { if (typeof window !== 'undefined' && typeof window.isOnline === 'function') return window.isOnline(); } catch (e) {}
  return true;
}

function mergedFmtSyncTime(v) {
  if (v == null) return '—';
  try {
    var d = null;
    if (typeof v === 'number') d = new Date(v);
    else if (typeof v === 'string') d = new Date(v);
    else if (v && typeof v.toDate === 'function') d = v.toDate();
    else if (v && v.seconds != null) d = new Date(v.seconds * 1000);
    if (d && !isNaN(d.getTime())) return d.toLocaleString('ar-EG');
  } catch (e) {}
  return String(v);
}

// The offline/stale banners above the merged list. Two independent
// triggers: (1) stale data from App.sync.getSyncStatus()
// (stale === true || lastError != null); (2) offline from the real
// isOnline() signal. An empty cache (lastSyncAt === null) shows
// only the "no saved site data yet" banner — the stale banner is
// suppressed there, since isSnapshotStale(null) is true.
function renderProdBanners() {
  var box = null;
  try { box = $('prodBanners'); } catch (e) {}
  if (!box) return;
  var online = netIsOnline();
  var st = null;
  try { st = (typeof App !== 'undefined' && App.sync && typeof App.sync.getSyncStatus === 'function') ? App.sync.getSyncStatus() : null; } catch (e) {}
  var html = '';
  if (st && st.lastSyncAt == null) {
    html += '<div class="bx" style="margin-bottom:10px">مفيش بيانات موقع محفوظة بعد — زامن أول مرة</div>';
  } else {
    if (st && (st.stale === true || st.lastError != null)) {
      html += '<div class="bx" style="margin-bottom:10px">بيانات قديمة — آخر مزامنة: ' + escHtml(mergedFmtSyncTime(st.lastSyncAt)) + '</div>';
    }
    if (!online) {
      html += '<div class="bx" style="margin-bottom:10px">مش متصل — البيانات من آخر مزامنة</div>';
    }
  }
  box.innerHTML = html;
}

function mergedNameCell(e, perms, stale) {
  var showLocal = perms.inventory && e.local;
  var showSite = perms.website && e.site;
  var parts = [];
  if (showSite) {
    var img = productImageUrl(e.site);
    if (img) parts.push('<img src="' + escHtml(img) + '" style="width:44px;height:44px;object-fit:cover;border-radius:8px;vertical-align:middle;margin-left:6px">');
  }
  if (showLocal) {
    // M7 applies only when both halves show: the local name is
    // primary, the site name (when different) in parens below it.
    // With one half visible, that half's name is the primary name
    // with no parens.
    parts.push('<span data-field="name" class="qe-cell" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden" title="' + escHtml(e.local.name || '') + '">' + escHtml(e.local.name || '') + '</span>');
    if (showSite && e.site.name && e.local.name !== e.site.name) {
      parts.push('<br><span style="font-weight:400;font-size:11px;color:var(--t3)">(' + escHtml(e.site.name) + ') — اسم مختلف على الموقع</span>');
    }
  } else if (showSite) {
    parts.push('<span style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden" title="' + escHtml(e.site.name || '') + '">' + escHtml(e.site.name || e.site.id || '') + '</span>');
  }
  // The description is site data — hidden from inventory-only members.
  if (showSite && e.site.description) {
    parts.push('<br><span style="font-weight:400;font-size:11px;color:var(--t3)">' + escHtml(e.site.description) + '</span>');
  }
  if (e.source === 'local') parts.push('<br><span class="bx" style="font-size:11px">مش على الموقع</span>');
  if (e.source === 'site') parts.push('<br><span class="bx" style="font-size:11px">مش في المخزون المحلي</span>');
  if (stale && showSite) parts.push('<br><span class="bx" style="font-size:11px">بيانات قديمة</span>');
  return '<td style="font-weight:700">' + parts.join('') + '</td>';
}

function mergedSellCell(e, perms, narrow) {
  var parts = [];
  if (perms.inventory && e.local) {
    parts.push('<span data-field="price" class="qe-cell mn-t mo2" title="دبل كليك للتعديل">' + (e.local.price || 0) + '</span>');
  }
  if (perms.website && e.site) {
    var sp = e.site;
    var price = sp.price || 0;
    var base = (sp.basePrice != null && Number(sp.basePrice) > price) ? Number(sp.basePrice) : null;
    var localPrice = (e.local && perms.inventory) ? (e.local.price || 0) : null;
    // Same price and no discount: one value, not the same number twice.
    var showSiteBlock = !(base == null && localPrice != null && localPrice === price);
    if (showSiteBlock) {
      if (parts.length) parts.push('<br>');
      if (base == null) {
        parts.push('<span class="mn-t mo2">' + curr(price) + '</span>');
      } else {
        var saving = base - price;
        var pct = pcSalePercent(price, base);
        var age = pcDiscountAgeDays(sp.discountSetAt);
        var s = '<span class="mn-t mo2">';
        if (!narrow) s += '<span style="text-decoration:line-through;color:var(--t3);font-size:11px">' + curr(base) + '</span> ';
        s += curr(price);
        // The discount detail (base price / age) hides under 900px —
        // it is part of the sell-price cell, not a column of its own.
        if (!narrow) {
          s += '<br><span class="bx bx-g" style="font-size:11px">وفّر ' + curr(saving) + '</span>';
          if (pct != null) s += ' <span class="bx bx-p" style="font-size:11px">خصم ' + pct + '٪</span>';
          if (age != null) s += '<br><span style="font-size:11px;color:var(--t3)">خصم نشط منذ ' + age + ' يوم</span>';
        }
        s += '</span>';
        parts.push(s);
      }
    }
  }
  return '<td>' + parts.join('') + '</td>';
}

function mergedCatCell(e, perms) {
  var vals = [];
  if (perms.inventory && e.local && e.local.category) vals.push(e.local.category);
  if (perms.website && e.site) {
    var wc = webCatName(e.site.categoryId || e.site.category);
    if (wc && wc !== '—' && vals.indexOf(wc) === -1) vals.push(wc);
  }
  return '<td>' + (vals.length ? vals.map(function (v) { return '<span class="bx bx-p">' + escHtml(v) + '</span>'; }).join(' ') : '-') + '</td>';
}

function rProductsMerged() {
  // The cost column is gated by cost.view — a member
  // without it sees no cost cell, no cost value, and no header.
  // Fail-open when the team module is not loaded (pre-sign-in the
  // team resolver itself is fail-open; see js/team.js can()).
  var showCost = true;
  try { if (typeof App !== 'undefined' && App.team && typeof App.team.can === 'function') showCost = App.team.can('cost.view'); } catch (e) {}
  var perms = mergedPerms();
  var cols = mergedVisibleColumns({ costView: showCost, permissions: perms });
  var narrow = false;
  try { narrow = (typeof window !== 'undefined' && typeof window.innerWidth === 'number') ? window.innerWidth < 900 : false; } catch (e) {}
  var has = function (c) { return cols.indexOf(c) !== -1; };
  try {
    var pListEl = $('pList');
    var tbl = pListEl && pListEl.closest ? pListEl.closest('table') : null;
    if (tbl) {
      var setTh = function (sel, show) {
        var th = tbl.querySelector ? tbl.querySelector(sel) : null;
        if (th) th.style.display = show ? '' : 'none';
      };
      setTh('th[data-i18n="th_code"]', has('code'));
      setTh('th[data-i18n="th_unit"]', has('unit'));
      setTh('th[data-i18n="th_category"]', has('category'));
      setTh('th[data-i18n="th_buy_price"]', has('buy'));
      setTh('th[data-i18n="th_stock"]', has('stock'));
      setTh('th[data-i18n="th_avail"]', has('avail'));
      setTh('th[data-i18n="th_featured"]', has('featured'));
      var ths = tbl.querySelectorAll ? tbl.querySelectorAll('th') : null;
      if (ths && ths.length) {
        if (ths[0] && ths[0].style) ths[0].style.display = has('idx') ? '' : 'none';
        var last = ths[ths.length - 1];
        if (last && last.style) last.style.display = has('actions') ? '' : 'none';
      }
    }
  } catch (e) {}
  var q = '';
  try { q = ($('pSearch') ? $('pSearch').value || '' : ''); } catch (e) {}
  var nq = mergedNorm(q).trim();
  var rawQ = String(q || '').toLowerCase();
  var lowOnly = false;
  try { var loEl = $('pLowOnly'); lowOnly = !!(loEl && loEl.checked); } catch (e) {}
  var lowLimit = 5;
  try { lowLimit = (typeof cfg !== 'undefined' && cfg && cfg.lowStockLimit) || 5; } catch (e) {}
  var st = null;
  try { st = (typeof App !== 'undefined' && App.sync && typeof App.sync.getSyncStatus === 'function') ? App.sync.getSyncStatus() : null; } catch (e) {}
  var stale = !!(st && (st.stale === true || st.lastError != null));
  var rows = mergeProducts().filter(function (e) {
    // Single-permission members never see the other source's
    // unmatched rows — an all-hidden row is excluded, not empty.
    if (!perms.inventory && e.source === 'local') return false;
    if (!perms.website && e.source === 'site') return false;
    if (nq) {
      var ok = false;
      if (perms.inventory && e.local) {
        if (mergedNorm(e.local.name).indexOf(nq) !== -1) ok = true;
        if (e.local.code && String(e.local.code).toLowerCase().indexOf(rawQ) !== -1) ok = true;
      }
      if (perms.website && e.site) {
        if (mergedNorm(e.site.name).indexOf(nq) !== -1) ok = true;
        var sc = e.site.code || e.site.sku;
        if (sc && String(sc).toLowerCase().indexOf(rawQ) !== -1) ok = true;
      }
      if (!ok) return false;
    }
    if (lowOnly) {
      var anyLow = false;
      if (perms.inventory && e.local && (e.local.stock || 0) <= lowLimit) anyLow = true;
      if (perms.website && e.site) {
        var av = mergedAvail(e.site);
        var min = (e.site.minStock == null) ? 5 : e.site.minStock;
        if (av != null && av <= min) anyLow = true;
      }
      if (!anyLow) return false;
    }
    return true;
  });
  var listEl = null;
  try { listEl = $('pList'); } catch (e) {}
  if (!listEl) return;
  listEl.innerHTML = rows.length ? rows.map(function (e, i) {
    var id = e.id;
    var cells = '';
    if (has('idx')) cells += '<td class="ci">' + (i + 1) + '</td>';
    if (has('name')) cells += mergedNameCell(e, perms, stale);
    if (has('code')) cells += '<td><span class="bx bx-b">' + escHtml((e.local && e.local.code) || '-') + '</span></td>';
    if (has('unit')) cells += '<td>' + escHtml((e.local && e.local.unit) || (e.local ? 'قطعة' : '—')) + '</td>';
    if (has('category')) cells += mergedCatCell(e, perms);
    if (has('buy')) {
      // Matched rows show the local cost first; site-only rows use
      // the unified site cost chain (mergedSiteCost). 0 = no cost.
      var cost = null;
      if (e.local && typeof e.local.costPrice === 'number' && e.local.costPrice > 0) cost = e.local.costPrice;
      else if (e.local && typeof e.local.costPrice === 'string' && parseFloat(e.local.costPrice) > 0) cost = parseFloat(e.local.costPrice);
      else if (e.site) cost = mergedSiteCost(e.site);
      cells += '<td class="mn-t mr">' + (cost == null ? '—' : curr(cost)) + '</td>';
    }
    if (has('sell')) cells += mergedSellCell(e, perms, narrow);
    if (has('stock')) {
      if (!e.local) {
        cells += '<td>—</td>';
      } else {
        var low = (e.local.stock || 0) <= lowLimit;
        cells += '<td><span class="bx ' + (low ? 'bx-r' : 'bx-g') + '"><span data-field="stock" class="qe-cell" title="دبل كليك للتعديل">' + (e.local.stock || 0) + '</span> <span class="unit">' + escHtml(e.local.unit || '') + '</span></span>' + (low ? '<button class="ra" data-eh-click="orderFromSupplier" data-a0="' + id + '" data-a1="local" title="اطلب من المورد">' + icOrDot('truck') + '</button>' : '') + '</td>';
      }
    }
    if (has('avail')) {
      if (!e.site) {
        cells += '<td>—</td>';
      } else {
        var avail = mergedAvail(e.site);
        var sMin = (e.site.minStock == null) ? 5 : e.site.minStock;
        var sLow = avail != null && avail <= sMin;
        cells += '<td>' + (avail == null ? '<span style="color:var(--t3)">—</span>' : '<span class="bx ' + (sLow ? 'bx-r' : 'bx-g') + '">' + avail + '</span>') + (sLow ? '<button class="ra" data-eh-click="orderFromSupplier" data-a0="' + id + '" data-a1="store" title="اطلب من المورد">' + icOrDot('truck') + '</button>' : '') + '</td>';
      }
    }
    if (has('featured')) {
      if (!e.site) {
        cells += '<td>—</td>';
      } else {
        cells += '<td><button class="btn btn-sm ' + (e.site.featured ? 'btn-p' : 'btn-g') + '" data-eh-click="toggleFeatured" data-a0="' + id + '" data-a1="' + (e.site.featured ? 1 : 0) + '" data-t1="num" title="تبديل المميز">' + (e.site.featured ? 'مميز' : 'عادي') + '</button></td>';
      }
    }
    if (has('actions')) {
      var acts = '';
      if (perms.inventory && e.local) {
        acts += '<button class="btn btn-g btn-sm" data-eh-click="editProd" data-a0="' + id + '" title="تعديل محلي">تعديل محلي</button>';
        acts += '<button class="btn btn-g btn-sm" data-eh-click="delProd" data-a0="' + id + '" title="احذف من المخزون المحلي">احذف من المخزون المحلي</button>';
      }
      if (perms.website && e.site) {
        acts += '<button class="btn btn-g btn-sm" data-eh-click="editWebProduct" data-a0="' + id + '" title="تعديل موقع">تعديل موقع</button>';
        acts += '<button class="btn btn-g btn-sm" data-eh-click="delWebProduct" data-a0="' + id + '" title="احذف من الموقع">احذف من الموقع</button>';
      }
      cells += '<td><div class="row-acts">' + acts + '</div></td>';
    }
    return '<tr data-id="' + escHtml(id) + '">' + cells + '</tr>';
  }).join('') : '<tr><td colspan="' + cols.length + '">' + es(icOrDot('box'), (nq || lowOnly) ? 'لا توجد منتجات مطابقة' : 'لا توجد منتجات بعد') + '</td></tr>';
  renderProdBanners();
  bindMergedResize();
  requestAnimationFrame(initQuickEdits);
}

// Re-render on window resize (debounced) so the colspan and the
// narrow-screen column set follow the width — a full render per
// resize event would churn.
var _mergedResizeBound = false, _mergedResizeT = null;
function bindMergedResize() {
  if (_mergedResizeBound) return;
  try {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    _mergedResizeBound = true;
    window.addEventListener('resize', function () {
      if (_mergedResizeT) clearTimeout(_mergedResizeT);
      _mergedResizeT = setTimeout(function () {
        try {
          var pg = null;
          try { pg = $('pg-inventory'); } catch (e) {}
          if (pg && pg.classList && typeof pg.classList.contains === 'function' && pg.classList.contains('hidden')) return;
          rProductsMerged();
        } catch (e) {}
      }, 150);
    });
  } catch (e) {}
}

// "＋ منتج جديد" on the merged page — one shared chooser for the
// page button and Shift+P. Options are filtered by page visibility
// AND the products.edit action (canSee is page visibility, not a
// create permission — a member can see the page without
// products.edit). One visible option opens its modal directly; zero
// opens nothing and toasts.
var newProductChooserOpen = false;
var _newProdChooserEl = null;
var _newProdChooserBtn = null;
var _newProdChooserDocClick = null;
var _newProdChooserDocKey = null;
function newProductChooserOptions() {
  var canSeeInv = true, canSeeWeb = true, canEdit = true;
  try {
    if (typeof App !== 'undefined' && App.team) {
      if (typeof App.team.canSee === 'function') {
        canSeeInv = App.team.canSee('inventory');
        canSeeWeb = App.team.canSee('website-products');
      }
      if (typeof App.team.can === 'function') canEdit = App.team.can('products.edit');
    }
  } catch (e) {}
  var opts = [];
  if (canSeeInv && canEdit) opts.push({ key: 'local', label: 'منتج محلي', open: function () { openProdM(); } });
  if (canSeeWeb && canEdit) opts.push({ key: 'site', label: 'منتج موقع', open: function () { openWebProductM(); } });
  return opts;
}
function openNewProductChooser(invokingBtn) {
  var opts = newProductChooserOptions();
  if (!opts.length) {
    try { if (typeof toast === 'function') toast('مفيش صلاحية إنشاء منتج', 'err'); } catch (e) {}
    return;
  }
  if (opts.length === 1) { opts[0].open(); return; }
  var btn = invokingBtn || null;
  try {
    if (!btn && typeof document !== 'undefined' && document.activeElement && document.activeElement.tagName === 'BUTTON') btn = document.activeElement;
  } catch (e) {}
  closeNewProductChooser(false);
  var host = null;
  try { host = document.createElement('div'); } catch (e) { return; }
  if (!host) return;
  host.id = 'newProdChooser';
  try { host.setAttribute('role', 'menu'); } catch (e) {}
  host.style.cssText = 'position:fixed;z-index:1200;min-width:180px;background:var(--surf,#fff);border:1px solid var(--bdr,#ddd);border-radius:10px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,.18)';
  var btns = [];
  opts.forEach(function (o) {
    var b = document.createElement('button');
    b.type = 'button';
    try { b.setAttribute('role', 'menuitem'); b.setAttribute('data-opt', o.key); } catch (e) {}
    b.textContent = o.label;
    b.style.cssText = 'display:block;width:100%;text-align:right;padding:9px 10px;border:0;background:transparent;cursor:pointer;font-family:inherit;font-size:13px;border-radius:8px';
    b.addEventListener('click', function () { closeNewProductChooser(false); o.open(); });
    host.appendChild(b);
    btns.push(b);
  });
  host.addEventListener('keydown', function (ev) {
    var idx = -1;
    try { idx = btns.indexOf(document.activeElement); } catch (e) {}
    if (ev.key === 'ArrowDown') { ev.preventDefault(); btns[idx < 0 ? 0 : (idx + 1) % btns.length].focus(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); btns[idx < 0 ? btns.length - 1 : (idx - 1 + btns.length) % btns.length].focus(); }
    else if (ev.key === 'Home') { ev.preventDefault(); btns[0].focus(); }
    else if (ev.key === 'End') { ev.preventDefault(); btns[btns.length - 1].focus(); }
    else if (ev.key === 'Tab') {
      ev.preventDefault();
      if (ev.shiftKey) btns[idx <= 0 ? btns.length - 1 : idx - 1].focus();
      else btns[idx < 0 ? 0 : (idx + 1) % btns.length].focus();
    }
    else if (ev.key === 'Escape') { ev.preventDefault(); closeNewProductChooser(true); }
  });
  try { document.body.appendChild(host); } catch (e) { return; }
  // Position under the button; flip up near the bottom edge, and
  // flip left near the right edge in RTL.
  try {
    var r = (btn && btn.getBoundingClientRect) ? btn.getBoundingClientRect() : null;
    var vw = (typeof window !== 'undefined' && window.innerWidth) || 1024;
    var vh = (typeof window !== 'undefined' && window.innerHeight) || 768;
    var h = host.offsetHeight || 96, w = host.offsetWidth || 190;
    var top = 8, left = 8;
    if (r) top = (r.bottom + h + 8 <= vh) ? (r.bottom + 4) : Math.max(8, r.top - h - 4);
    var rtl = false;
    try { rtl = !!(document.documentElement && document.documentElement.getAttribute && document.documentElement.getAttribute('dir') === 'rtl'); } catch (e) {}
    if (r) {
      if (rtl) left = Math.max(8, r.right - w);
      else left = Math.min(Math.max(8, r.left), Math.max(8, vw - w - 8));
    }
    host.style.top = top + 'px';
    host.style.left = left + 'px';
  } catch (e) {}
  _newProdChooserEl = host;
  _newProdChooserBtn = btn;
  newProductChooserOpen = true;
  _newProdChooserDocClick = function (ev) {
    try {
      var t = ev && ev.target;
      if (host.contains && host.contains(t)) return;
      if (btn && btn.contains && btn.contains(t)) return;
      closeNewProductChooser(true);
    } catch (e) {}
  };
  _newProdChooserDocKey = function (ev) {
    if (ev && ev.key === 'Escape') { try { ev.preventDefault(); } catch (e) {} closeNewProductChooser(true); }
  };
  try { document.addEventListener('click', _newProdChooserDocClick); } catch (e) {}
  try { document.addEventListener('keydown', _newProdChooserDocKey); } catch (e) {}
  try { if (btns[0] && btns[0].focus) btns[0].focus(); } catch (e) {}
}
function closeNewProductChooser(returnFocus) {
  if (_newProdChooserEl) {
    try {
      if (_newProdChooserEl.remove) _newProdChooserEl.remove();
      else if (_newProdChooserEl.parentNode) _newProdChooserEl.parentNode.removeChild(_newProdChooserEl);
    } catch (e) {}
    _newProdChooserEl = null;
  }
  if (_newProdChooserDocClick) { try { document.removeEventListener('click', _newProdChooserDocClick); } catch (e) {} _newProdChooserDocClick = null; }
  if (_newProdChooserDocKey) { try { document.removeEventListener('keydown', _newProdChooserDocKey); } catch (e) {} _newProdChooserDocKey = null; }
  newProductChooserOpen = false;
  if (returnFocus && _newProdChooserBtn) { try { _newProdChooserBtn.focus(); } catch (e) {} }
  _newProdChooserBtn = null;
}
function isNewProductChooserOpen() { return newProductChooserOpen; }

function openProdM(){['pId','pNm','pCd','pCat','pCst','pPr','pSt','pDs'].forEach(id=>$(id).value='');$('pMs').value='5';$('pUn').value='قطعة';$('mProdT').textContent='إضافة منتج جديد';$('mProd').classList.remove('hidden');}
function editProd(id){const p=products.find(x=>x.id===id);if(!p)return;
  // 1.1.9 Item 6: the assistant's row context follows the open product.
  try{ if(typeof setAiSelectedRow==='function') setAiSelectedRow('product', id); }catch(e){}
  $('pId').value=p.id;$('pNm').value=p.name||'';$('pCd').value=p.code||'';$('pCat').value=p.category||'';$('pCst').value=p.costPrice||'';$('pPr').value=p.price||'';$('pSt').value=p.stock||'';$('pDs').value=p.description||'';$('pMs').value=p.minStock||5;$('pUn').value=p.unit||'قطعة';$('mProdT').textContent='تعديل المنتج';$('mProd').classList.remove('hidden');}
async function saveProd(){const nm=$('pNm').value.trim();if(!nm){toast('اسم المنتج مطلوب','err');return;}const p={id:$('pId').value||null,name:nm,code:$('pCd').value,category:$('pCat').value,costPrice:parseFloat($('pCst').value)||0,price:parseFloat($('pPr').value)||0,stock:parseInt($('pSt').value)||0,unit:$('pUn').value,minStock:parseInt($('pMs').value)||5,description:$('pDs').value};
// 1.1.8 item 17: capture the old price/cost BEFORE the save so a
// real change is recorded in the price history afterwards.
const oldProd=p.id?products.find(x=>x.id===p.id):null;
const oldPrice=oldProd?oldProd.price:undefined, oldCost=oldProd?oldProd.costPrice:undefined;
let sv=window.api?await window.api.saveProduct(p):{...p,id:p.id||uid()};const i=products.findIndex(x=>x.id===sv.id);if(i!==-1)products[i]=sv;else products.push(sv);closeM('mProd');rProductsMerged();saveAll();SFX.success();toast('تم حفظ المنتج');
if(oldProd&&typeof recordPriceChange==='function'){
  try{
    await recordPriceChange({productId:sv.id,productName:sv.name,field:'price',from:oldPrice,to:sv.price,source:'local-product'});
    await recordPriceChange({productId:sv.id,productName:sv.name,field:'costPrice',from:oldCost,to:sv.costPrice,source:'local-product'});
  }catch(e){}
}}
async function delProd(id){const ok=await confirmAction('هل تريد حذف هذا المنتج نهائياً؟',{ico:'trash',ok:'حذف',danger:true});if(!ok)return;if(window.api)await window.api.deleteProduct(id);products=products.filter(p=>p.id!==id);rProductsMerged();saveAll();toast('تم الحذف');}
function updStockBadge(sel){
  const opt=sel.options[sel.selectedIndex];
  const stock=parseInt(opt?.dataset.stock||0);
  const unit=opt?.dataset.unit||'';
  const badge=sel.closest('.iv-row').querySelector('.stock-badge');
  if(!badge) return;
  badge.textContent='متاح:'+stock+' '+unit;
  badge.style.background=stock<=0?'var(--redg)':stock<=5?'var(--orng)':'var(--grng)';
  badge.style.color=stock<=0?'var(--red)':stock<=5?'var(--acctx)':'var(--grn)';
}
function chkStock(qtyInput){
  const row=qtyInput.closest('.iv-row');
  const sel=row.querySelector('.sp');
  const opt=sel.options[sel.selectedIndex];
  const stock=parseInt(opt?.dataset.stock||0);
  const qty=parseFloat(qtyInput.value)||0;
  if(qty>stock && stock>0){qtyInput.style.borderColor='var(--red)';toast('الكمية أكبر من المخزون ('+stock+')','warn');}
  else qtyInput.style.borderColor='';
}
function fSP(s){s.closest('.iv-row').querySelector('.spr').value=s.options[s.selectedIndex].dataset.pr||0;updStockBadge(s);updST();}
function updST(){
  let sub=0;
  document.querySelectorAll('#sItems .iv-row').forEach(r=>{const q=parseFloat(r.querySelector('.sq').value)||0,p=parseFloat(r.querySelector('.spr').value)||0,s=q*p;r.querySelector('.st').textContent=fmt(s);sub+=s;});
  if($('sSubTtl')) $('sSubTtl').textContent=fmt(sub);
  const discVal=parseFloat($('sDisc')?.value)||0;
  const discType=$('sDiscType')?.value||'flat';
  const discAmt=discType==='pct'?sub*(discVal/100):discVal;
  const total=Math.max(0,sub-discAmt);
  $('sTtl').textContent=fmt(total);
}

// ---- Store templates (entries 16–17) ----
// Phase 2 card UI (same content as Flutter entry 12) + the Phase 1
// minimal pointer action kept above as the admin-only advanced action
// (D7 — same approval-hash check, same history as the card UI).
// A bundle doc (the registry carries the manifest copy) shows the
// bundle card; a v1 doc (classic today) keeps the old grid editor.
const TPL_STATUS_LABEL={draft:'مسودة',preview:'معاينة',approved:'معتمد',active:'مفعّل',retired:'متقاعد',archived:'مؤرشف'};
function tplShortHash(h){ return h?String(h).slice(0,12)+'…':'—'; }
function tplDisplayName(t){
  const F=window.StoreFBFactory;
  const ident=F&&F.TEMPLATE_IDENTITY?F.TEMPLATE_IDENTITY[t.id]:null;
  return {ar:t.nameAr||t.name||(ident?ident.nameAr:t.id),en:t.nameEn||(ident?ident.nameEn:''),identity:(ident?ident.identity:'')||t.description||''};
}
function tplIsBundle(t){
  const F=window.StoreFBFactory;
  return F?F.isBundleDoc(t):(t.bundleHash!=null||t.shellMinVersion!=null);
}
function tplCardReport(t){
  const F=window.StoreFBFactory;
  if(!F) return {passed:true,failedChecks:[]};
  if(F.isBundleDoc(t)){
    // Registry docs are six-field copies — the full-manifest validator
    // (motion/dark/sections) NEVER runs on registry data, it always
    // fails there; the card uses the six-field registry check instead.
    // (2026-11-27: the old call kept every bundle card's activate
    // button disabled and showed a permanent "القالب مش صالح" line.)
    return F.validateRegistryManifest(t,t.id);
  }
  return F.validateTemplateDoc(t);
}
function tplHistoryHtml(id){
  const h=(typeof storePointer!=='undefined'&&Array.isArray(storePointer.history))?storePointer.history.filter(function(e){return e&&e.templateId===id;}):[];
  if(!h.length) return '<div style="font-size:11px;color:var(--t3)">لا يوجد سجل تفعيل بعد.</div>';
  return '<div style="font-size:11px;color:var(--t3);line-height:1.9">'+h.slice(-3).reverse().map(function(e){
    return escHtml(e.at?fbDateStr(e.at):'—')+' — '+escHtml(e.by||'')+(e.note?' — '+escHtml(e.note):'');
  }).join('<br>')+'</div>';
}
function tplSorted(list){
  return (list||[]).slice().sort(function(a,b){
    const na=tplDisplayName(a).ar, nb=tplDisplayName(b).ar;
    return na<nb?-1:(na>nb?1:0);
  });
}
function renderTplPointerBox(){
  const box=$('tplPointerBox'); if(!box) return;
  const p=(typeof storePointer!=='undefined')?storePointer:{};
  const live=p.templateId||window._storeLiveTemplateId||'classic';
  const ident=tplDisplayName({id:live});
  box.innerHTML='القالب الحالي: <b>'+escHtml(ident.ar)+'</b> ('+escHtml(live)+')'
    +'<br>الإصدار: '+escHtml(p.bundleVersion||'—')
    +' · الهاش: <span title="'+escHtml(p.bundleHash||'')+'" style="direction:ltr">'+escHtml(tplShortHash(p.bundleHash))+'</span>'
    +'<br>القالب السابق: '+escHtml(p.previousTemplateId||'—');
  const sel=$('tplActivateSelect');
  if(sel){
    const opts=tplSorted(storeTemplates).filter(function(t){
      if(tplIsBundle(t)) return t.status==='draft'||t.status==='preview'||t.status==='approved'||t.status==='active';
      return t.status==='active';
    });
    sel.innerHTML=opts.map(function(t){
      const n=tplDisplayName(t);
      return '<option value="'+escHtml(t.id)+'"'+(t.id===live?' selected':'')+'>'+escHtml(n.ar)+' ('+escHtml(t.id)+')</option>';
    }).join('')||'<option value="">— لا توجد قوالب —</option>';
  }
  fillTplPreviewSelect();
}
function fillTplPreviewSelect(){
  const sel=$('tplPreviewSelect'); if(!sel) return;
  const opts=tplSorted(storeTemplates).filter(function(t){ return tplIsBundle(t)&&(t.status==='draft'||t.status==='preview'||t.status==='approved'); });
  const cur=sel.value;
  sel.innerHTML=opts.map(function(t){
    const n=tplDisplayName(t);
    return '<option value="'+escHtml(t.id)+'">'+escHtml(n.ar)+' ('+escHtml(t.id)+') — '+escHtml(TPL_STATUS_LABEL[t.status]||t.status)+'</option>';
  }).join('')||'<option value="">— لا توجد مسودات —</option>';
  if(cur&&opts.some(function(t){return t.id===cur;})) sel.value=cur;
}
function rStoreTemplates(){
  const el=$('tplList'); if(!el) return;
  const st=$('storeTplStatus');
  if(!window.StoreFB||!window.StoreFB.state.connected){
    if(st) st.textContent='غير متصل — سجّل دخول المتجر من شاشة الدخول عشان تشوف القوالب.';
    el.innerHTML='';
    renderTplPointerBox();
    return;
  }
  if(st) st.textContent=storeTemplates.length?storeTemplates.length+'قالب': 'لا توجد قوالب بعد — أول تفعيل بيضيف قالب التصميم الحالي.';
  renderTplPointerBox();
  el.innerHTML=storeTemplates.length?tplSorted(storeTemplates).map(function(t){
    const rep=tplCardReport(t);
    const live=window._storeLiveTemplateId===t.id;
    const bundle=tplIsBundle(t);
    const nm=tplDisplayName(t);
    const thumb=t.previewImageUrl||t.thumbnailUrl||'';
    const status=t.status||'';
    const approval=t.approval||null;
    const hashOk=bundle&&approval?approval.bundleHash===t.bundleHash:null;
    const grid=t.grid||{};
    const cols=grid.columns?grid.columns+'في الصف':'تلقائي';
    const rows=grid.rows?grid.rows+'صفوف':'كل المنتجات';
    const tokens=t.tokens||{};
    let actions='';
    if(bundle){
      if(status==='draft') actions='<button class="btn btn-p btn-sm" '+(live||!rep.passed?'disabled':'')+' data-eh-click="activateStoreTemplate" data-a0="\'+t.id+\'">'+icOrDot('check')+' تفعيل على الموقع</button><button class="btn btn-p btn-sm" data-eh-click="moveTemplateToPreview" data-a0="\'+t.id+\'">'+icOrDot('check')+' تحقق وانقل للمعاينة</button><button class="btn btn-g btn-sm" data-eh-click="openTemplatePreview" data-a0="\'+t.id+\'">معاينة</button>';
      else if(status==='preview') actions='<button class="btn btn-p btn-sm" '+(live||!rep.passed?'disabled':'')+' data-eh-click="activateStoreTemplate" data-a0="\'+t.id+\'">'+icOrDot('check')+' تفعيل على الموقع</button><button class="btn btn-g btn-sm" data-eh-click="openTemplatePreview" data-a0="\'+t.id+\'">معاينة</button><button class="btn btn-p btn-sm" data-eh-click="approveStoreTemplate" data-a0="\'+t.id+\'">'+icOrDot('check')+' اعتماد</button><button class="btn btn-g btn-sm" data-eh-click="draftStoreTemplate" data-a0="\'+t.id+\'">رجوع لمسودة</button>';
      else if(status==='approved') actions='<button class="btn btn-p btn-sm" '+(live||!rep.passed?'disabled':'')+' data-eh-click="activateStoreTemplate" data-a0="\'+t.id+\'">'+icOrDot('check')+' تفعيل على الموقع</button><button class="btn btn-g btn-sm" data-eh-click="openTemplatePreview" data-a0="\'+t.id+\'">معاينة</button>';
      else if(status==='active') actions=live
        ?'<button class="btn btn-g btn-sm" data-eh-click="rollbackStoreTemplate">رجوع للقالب السابق</button>'
        :'<button class="btn btn-p btn-sm" '+(rep.passed?'':'disabled')+' data-eh-click="activateStoreTemplate" data-a0="\'+t.id+\'">'+icOrDot('check')+' تفعيل على الموقع</button><button class="btn btn-g btn-sm" data-eh-click="openTemplatePreview" data-a0="\'+t.id+\'">معاينة</button>';
      else if(status==='retired') actions='<span style="font-size:12px;color:var(--t3)">متقاعد — مش بيتفعّل تاني</span>';
      if(status!=='retired'&&t.id!=='classic') actions+=' <button class="btn btn-g btn-sm" data-eh-click="retireStoreTemplate" data-a0="\'+t.id+\'">تقاعد</button>';
      actions+=' <button class="btn btn-g btn-sm" data-eh-click="validateStoreTemplate" data-a0="\'+t.id+\'">تحقق</button>';
    }else{
      actions='<button class="btn btn-p btn-sm" '+(live||!rep.passed?'disabled':'')+' data-eh-click="activateStoreTemplate" data-a0="\'+t.id+\'">'+icOrDot('check')+' تفعيل على الموقع</button>'
        +'<button class="btn btn-g btn-sm" data-eh-click="toggleTplGridEdit" data-a0="\'+t.id+\'">تعديل الشبكة</button>';
    }
    return`<div class="cd" style="padding:16px;${live?'border:2px solid var(--grn)':''}">
      ${thumb?'<img src="'+escHtml(thumb)+'" style="width:100%;height:180px;object-fit:cover;border-radius:10px;margin-bottom:10px" alt="معاينة '+escHtml(nm.ar)+'">':''}
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
        <div><div style="font-size:15px;font-weight:800">${escHtml(nm.ar)}</div><div style="font-size:12px;color:var(--t3)" dir="ltr">${escHtml(nm.en)}</div></div>
        ${live?'<span class="bx bx-g">● مباشر</span>':''}
      </div>
      <div style="font-size:12px;color:var(--t3);margin:6px 0">${escHtml(nm.identity)}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">
        <span class="bx">${escHtml(TPL_STATUS_LABEL[status]||status)}</span>
        <span class="bx">الإصدار ${escHtml(String(t.version!=null?t.version:1))}</span>
        ${bundle?'<span class="bx" title="'+escHtml(t.bundleHash||'')+'">الهاش <span style="direction:ltr">'+escHtml(tplShortHash(t.bundleHash))+'</span></span>':''}
        ${bundle?'':'<span class="bx">الشبكة: '+cols+' · '+rows+'</span>'}
      </div>
      ${bundle&&t.shellMinVersion?'<div style="font-size:11px;color:var(--t3)">يتطلب شل '+escHtml(t.shellMinVersion)+' · التخطيط: '+escHtml(t.cartLayout||'drawer')+' / '+escHtml(t.modalLayout||'default')+'</div>':''}
      ${bundle&&approval?'<div style="font-size:11px;color:var(--t3);margin-top:4px">اعتُمد بواسطة '+escHtml(approval.approver||'')+' — '+escHtml(approval.at?fbDateStr(approval.at):'')+(hashOk===false?' <span style="color:var(--red)">القالب اتغير بعد الاعتماد — لازم اعتماد جديد</span>':'')+'</div>':''}
      ${bundle&&t.validation?'<div style="font-size:11px;color:var(--t3);margin-top:4px">آخر تحقق: '+(t.validation.passed?'ناجح':'فاشل')+' — '+escHtml(t.validation.at?fbDateStr(t.validation.at):'')+(t.validation.passed?'':' ('+escHtml((t.validation.checks||[]).join('، '))+')')+'</div>':''}
      <div style="font-size:11px;color:var(--t3);margin-top:6px">الاسم والشعار والواتساب ورسالة الدفع عند الاستلام ثابتة — القالب مبيغيّرهاش.</div>
      <div style="margin-top:8px"><div style="font-size:11px;font-weight:700;color:var(--t2);margin-bottom:4px">سجل التفعيل</div>${tplHistoryHtml(t.id)}</div>
      ${rep.passed?'':`<div style="font-size:12px;color:var(--red);margin-top:8px">${icOrDot('alert')} القالب مش صالح: ${rep.failedChecks.join('، ')}</div>`}
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">${actions}</div>
      <div id="tplVal-${t.id}" style="font-size:12px;margin-top:8px"></div>
      ${bundle?'':`<div id="tplGrid-${t.id}" style="display:none;margin-top:10px;padding:12px;background:var(--hov);border-radius:10px">
        <div style="display:flex;gap:14px;flex-wrap:wrap">
          <label style="font-size:12px;color:var(--t2)">الأعمدة — منتجات في الصف<br><input id="tplCols-${t.id}" type="number" min="1" max="12" placeholder="تلقائي" value="${grid.columns!=null?grid.columns:''}" data-eh-input="updTplCap" data-a0="${t.id}" style="width:90px;padding:6px 8px;margin-top:4px"></label>
          <label style="font-size:12px;color:var(--t2)">الصفوف قبل «عرض المزيد»<br><input id="tplRows-${t.id}" type="number" min="1" max="20" placeholder="كل المنتجات" value="${grid.rows!=null?grid.rows:''}" data-eh-input="updTplCap" data-a0="${t.id}" style="width:90px;padding:6px 8px;margin-top:4px"></label>
        </div>
        <div id="tplCap-${t.id}" style="font-size:11px;color:var(--t3);margin-top:8px">${tplCapText(grid)}</div>
        <div style="display:flex;gap:8px;margin-top:10px">
          <button class="btn btn-p btn-sm" data-eh-click="saveTemplateGrid" data-a0="${t.id}">حفظ الشبكة</button>
          <button class="btn btn-g btn-sm" data-eh-click="toggleTplGridEdit" data-a0="${t.id}">إلغاء</button>
        </div>
        <div id="tplGridMsg-${t.id}" style="font-size:12px;color:var(--red);margin-top:6px"></div>
      </div>`}
    </div>`;
  }).join(''):es(icOrDot('palette'),'لا توجد قوالب');
}

async function activateStoreTemplate(id){
  const fb=window.StoreFB; if(!fb) return;
  const ok=await confirmAction('تفعيل القالب ده على الموقع؟',{ico:'palette',ok:'تفعيل'});
  if(!ok) return;
  try{
    const res=await fb.activateTemplate(id);
    window._storeLiveTemplateId=id;
    logActivity('template-switch', id);
    toast('تم تفعيل القالب على الموقع');
    rStoreTemplates();
  }catch(e){
    toast(e.message||'تعذر التفعيل','err');
  }
}

async function activateStoreTemplateSelected(){
  const fb=window.StoreFB; if(!fb) return;
  const sel=$('tplActivateSelect');
  const id=sel?sel.value:'';
  const msgEl=$('tplPointerMsg'); if(msgEl) msgEl.textContent='';
  if(!id){ if(msgEl) msgEl.textContent='اختار قالب الأول.'; return; }
  const ok=await confirmAction('تفعيل القالب ده على الموقع؟',{ico:'palette',ok:'تفعيل'});
  if(!ok) return;
  try{
    await fb.activateTemplate(id);
    window._storeLiveTemplateId=id;
    logActivity('template-switch', id);
    toast('تم تفعيل القالب على الموقع');
    rStoreTemplates();
  }catch(e){
    if(msgEl) msgEl.textContent=e.message||'تعذر التفعيل';
    toast(e.message||'تعذر التفعيل','err');
  }
}

async function rollbackStoreTemplate(){
  const fb=window.StoreFB; if(!fb) return;
  const ok=await confirmAction('رجوع الموقع للقالب اللي كان شغال قبل الحالي؟',{ico:'alert',ok:'رجوع'});
  if(!ok) return;
  const msgEl=$('tplPointerMsg'); if(msgEl) msgEl.textContent='';
  try{
    const res=await fb.rollbackTemplate();
    window._storeLiveTemplateId=res.templateId;
    logActivity('template-switch', res.templateId);
    toast(res.fellBack?'الرجوع للقالب السابق مرفوض — رجعنا للكلاسيكي':'تم الرجوع للقالب السابق');
    rStoreTemplates();
  }catch(e){
    if(msgEl) msgEl.textContent=e.message||'تعذر الرجوع';
    toast(e.message||'تعذر الرجوع','err');
  }
}

function tplValShow(id,rep){
  const el=$('tplVal-'+id); if(!el) return;
  if(rep.passed){
    el.style.color='var(--grn)';
    el.textContent='التحقق ناجح — القالب صالح.'+(rep.warnings&&rep.warnings.length?' تحذيرات: '+rep.warnings.join('، '):'');
  }else{
    el.style.color='var(--red)';
    el.textContent='القالب مش صالح: '+(rep.failedChecks||[]).join('، ');
  }
}

async function validateStoreTemplate(id){
  const fb=window.StoreFB; if(!fb) return;
  const el=$('tplVal-'+id); if(el){ el.style.color='var(--t3)'; el.textContent='جارٍ التحقق…'; }
  try{
    const rep=await fb.validateBundleFromHosting(id);
    try{ await fb.saveTemplateValidation(id,rep); }catch(e){}
    tplValShow(id,rep);
    // No rStoreTemplates() here: the saved report re-renders through
    // the subscription, and re-rendering now would wipe the message.
  }catch(e){
    if(el){ el.style.color='var(--red)'; el.textContent=e.message||'تعذر التحقق'; }
  }
}

async function moveTemplateToPreview(id){
  const fb=window.StoreFB; if(!fb) return;
  const el=$('tplVal-'+id); if(el){ el.style.color='var(--t3)'; el.textContent='جارٍ التحقق من ملفات القالب…'; }
  try{
    await fb.markTemplatePreview(id);
    toast('القالب بقى في المعاينة — ابعت رابط المعاينة لمحمد');
    rStoreTemplates();
  }catch(e){
    if(el){ el.style.color='var(--red)'; el.textContent=e.message||'تعذر النقل للمعاينة'; }
    toast(e.message||'تعذر النقل للمعاينة','err');
  }
}

// D1 checklist — Mohamed judges; the admin records the approval here.
const TPL_D1_CHECKLIST='قائمة الاعتماد (لازم كلها تعدّي):\n1) مختلف عن الكلاسيكي وعن باقي القوالب\n2) الطلب زي ما هو — طلب واحد، نفس الأسعار، نفس خطوتي الدفع عند الاستلام\n3) مفيش ادعاء مخترع — مفيش عد تنازلي من غير موعد حقيقي، ولا سعر قديم من غير سعر حقيقي، ولا تقييم من غير تقييمات حقيقية\n4) سريع على التليفون — بيحمّل وبيسكرول من غير تهنيج\n5) السلة والمودال والشكاوى وزر الواتساب كلهم بيفتحوا ويشتغلوا';
async function approveStoreTemplate(id){
  const fb=window.StoreFB; if(!fb) return;
  const ok=await confirmAction(TPL_D1_CHECKLIST+'\n\nاعتمد القالب ده؟',{ico:'check',ok:'اعتماد',title:'اعتماد القالب'});
  if(!ok) return;
  try{
    await fb.approveTemplate(id);
    toast('تم اعتماد القالب — جاهز للتفعيل');
    rStoreTemplates();
  }catch(e){
    toast(e.message||'تعذر الاعتماد','err');
  }
}

async function draftStoreTemplate(id){
  const fb=window.StoreFB; if(!fb) return;
  const ok=await confirmAction('رجوع القالب ده لمسودة؟ (ده بيتحسب جولة رفض من جولتين الاعتماد)',{ico:'alert',ok:'رجوع لمسودة'});
  if(!ok) return;
  try{
    await fb.setTemplateStatus(id,'draft');
    toast('القالب رجع مسودة');
    rStoreTemplates();
  }catch(e){
    toast(e.message||'تعذر الرجوع لمسودة','err');
  }
}

async function retireStoreTemplate(id){
  const fb=window.StoreFB; if(!fb) return;
  const ok=await confirmAction('تقاعد القالب ده؟ مش هيتفعّل تاني، والرجوع ليه بعد كده هيرجع للكلاسيكي.',{ico:'alert',ok:'تقاعد',danger:true});
  if(!ok) return;
  try{
    await fb.setTemplateStatus(id,'retired');
    toast('تم تقاعد القالب');
    rStoreTemplates();
  }catch(e){
    toast(e.message||'تعذر التقاعد','err');
  }
}

function openPreviewUrl(slug){
  const url=STORE_SITE_URL+'?preview='+encodeURIComponent(slug);
  if(window.api&&window.api.openExternal) window.api.openExternal(url);
  else window.open(url,'_blank');
}

async function openTemplatePreview(id){
  const fb=window.StoreFB; if(!fb) return;
  try{
    toast('جارٍ تجهيز رابط المعاينة…');
    const slug=await fb.getOrIssuePreviewSlug(id);
    openPreviewUrl(slug);
  }catch(e){
    toast(e.message||'تعذر فتح المعاينة','err');
  }
}

async function openSelectedTemplatePreview(){
  const sel=$('tplPreviewSelect');
  const id=sel?sel.value:'';
  if(!id){ toast('اختار مسودة الأول','err'); return; }
  await openTemplatePreview(id);
}

// ---- Template grid editing (B9) ----
// columns = products per row (empty = auto-fill), rows = rows shown
// before "show more" (empty = show all). The cap is rows × columns,
// or rows × 4 when auto-fill. Values are validated here and again in
// StoreFB.updateTemplateGrid, then saved as one audited write.
function tplCapText(grid){
  const cap=(window.StoreFBFactory&&grid&&grid.rows!=null)?window.StoreFBFactory.gridCap(grid):null;
  if(cap==null) return 'تعرض كل المنتجات — لا يوجد حد قبل «عرض المزيد».';
  return 'تعرض حتى'+cap+'منتج قبل «عرض المزيد» ('+grid.rows+'صفوف ×'+(grid.columns||4)+'في الصف).';
}
function toggleTplGridEdit(id){
  const el=$('tplGrid-'+id);
  if(el) el.style.display=el.style.display==='none'?'':'none';
}
function updTplCap(id){
  const capEl=$('tplCap-'+id);
  if(!capEl) return;
  const colsEl=$('tplCols-'+id), rowsEl=$('tplRows-'+id);
  const cols=colsEl&&colsEl.value.trim()!==''?parseInt(colsEl.value,10):null;
  const rows=rowsEl&&rowsEl.value.trim()!==''?parseInt(rowsEl.value,10):null;
  capEl.textContent=tplCapText({columns:cols,rows:rows});
}
async function saveTemplateGrid(id){
  const fb=window.StoreFB; if(!fb) return;
  const colsEl=$('tplCols-'+id), rowsEl=$('tplRows-'+id), msgEl=$('tplGridMsg-'+id);
  const colsRaw=colsEl?colsEl.value.trim():'';
  const rowsRaw=rowsEl?rowsEl.value.trim():'';
  const cols=colsRaw===''?null:parseInt(colsRaw,10);
  const rows=rowsRaw===''?null:parseInt(rowsRaw,10);
  if(msgEl) msgEl.textContent='';
  if(cols!==null&&(isNaN(cols)||cols<1||cols>12)){ if(msgEl) msgEl.textContent='الأعمدة من 1 إلى 12 — أو اتركها فارغة للتلقائي.'; return; }
  if(rows!==null&&(isNaN(rows)||rows<1||rows>20)){ if(msgEl) msgEl.textContent='الصفوف من 1 إلى 20 — أو اتركها فارغة لعرض الكل.'; return; }
  try{
    await fb.updateTemplateGrid(id,{columns:cols,rows:rows});
    toast('تم حفظ الشبكة');
    rStoreTemplates();
  }catch(e){
    if(msgEl) msgEl.textContent=e.message||'تعذر الحفظ';
  }
}

// ════════════════════════════════════════
// STORE LOW STOCK — contract §8 (stock - reserved <= minStock)
// ════════════════════════════════════════
function rStoreLowStock(){
  const body=$('storeLowStockBody'), countEl=$('storeLowStockCount');
  if(!body) return;
  if(!window.StoreFB||!window.StoreFB.state.connected){
    if(countEl) countEl.textContent='غير متصل';
    body.innerHTML='<div style="color:var(--t3)">سجّل دخول المتجر من شاشة الدخول عشان يظهر مخزون المتجر هنا.</div>';
    return;
  }
  const low=(window.StoreFBFactory&&window.StoreFBFactory.lowStockProducts)
    ? window.StoreFBFactory.lowStockProducts(storeProducts, storeInventoryMap, 5)
    : [];
  if(countEl) countEl.textContent=low.length?low.length+' منتج':'تمام';
  body.innerHTML=low.length
    ? low.map(function(x){
        return `<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px solid var(--bdr);align-items:center">
          <span style="font-weight:600">${escHtml(x.name)}</span>
          <span style="display:flex;gap:10px;align-items:center"><span style="color:var(--red);font-size:12px">المتاح ${x.available} — الحد ${x.minStock} (مخزون ${x.stock}، محجوز ${x.reserved})</span><button class="btn btn-g btn-sm" data-eh-click="orderFromSupplier" data-a0="${x.id}" data-a1="store">اطلب من المورد</button></span>
        </div>`;
      }).join('')
    : '<div style="color:var(--t3)">كل منتجات الموقع فوق حد التنبيه.</div>';
}

// ════════════════════════════════════════
// WEBSITE CONTROLS — contract §8 (all writes via auditedWrite)
// ════════════════════════════════════════
const CLOUDINARY_CLOUD='v1lolxom';
const CLOUDINARY_PRESET='store-products'; // unsigned preset, by design
async function uploadToCloudinary(file){
  if(!file) return null;
  if(!file.type||file.type.indexOf('image/')!==0){ toast('اختار ملف صورة','err'); return null; }
  if(file.size>10*1024*1024){ toast('الصورة أكبر من 10 MB','err'); return null; }
  const fd=new FormData();
  fd.append('file',file);
  fd.append('upload_preset',CLOUDINARY_PRESET);
  fd.append('folder','store-products');
  let res;
  try{
    res=await fetch('https://api.cloudinary.com/v1_1/'+CLOUDINARY_CLOUD+'/image/upload',{method:'POST',body:fd});
  }catch(e){
    throw new Error('تعذر الاتصال بخدمة رفع الصور — اتأكد من النت');
  }
  const j=await res.json().catch(function(){ return {}; });
  if(!res.ok||!j.secure_url) throw new Error((j.error&&j.error.message)||'تعذر رفع الصورة');
  return j.secure_url;
}
function webCatName(id){
  const c=storeCategories.find(function(x){return x.id===id;});
  return c?(c.name||id):(id||'—');
}
function fillWebProductSelects(forceHero){
  const catSel=$('wpCat');
  if(catSel){
    const cur=catSel.value;
    catSel.innerHTML='<option value="">— بدون فئة —</option>'+storeCategories.map(function(c){
      return `<option value="${c.id}">${escHtml(c.name||c.id)}</option>`;
    }).join('');
    if(cur) catSel.value=cur;
  }
  const featSel=$('hpFeatured');
  if(featSel){
    const cur=featSel.value;
    featSel.innerHTML='<option value="">— بدون —</option>'+storeProducts.map(function(p){
      return `<option value="${p.id}">${escHtml(p.name||p.id)}</option>`;
    }).join('');
    if(cur) featSel.value=cur;
  }
}

// ---- Website products ----
// ---- Pricing display helpers (Technical Plan §8) — the % math
// lives once in the factory (StoreFBFactory.salePercent) and is
// reused here so the PC list shows exactly what the storefront
// shows: the % badge is suppressed when rounded % × base ≠ the
// exact saving (base 199 → 149 shows only "وفّر 50").
function pcSalePercent(price, basePrice){
  try { return window.StoreFBFactory.salePercent({ price: price, basePrice: basePrice }); }
  catch(e){ return null; }
}
function pcTsToDate(v){
  if(!v) return null;
  if(typeof v.toDate==='function'){ try{ return v.toDate(); }catch(e){ return null; } }
  if(v instanceof Date) return v;
  if(typeof v==='number') return new Date(v);
  if(typeof v==='string'){ const d=new Date(v); return isNaN(d)?null:d; }
  if(v.seconds!=null) return new Date(v.seconds*1000);
  return null;
}
function pcDiscountAgeDays(ts){
  const d=pcTsToDate(ts); if(!d) return null;
  return Math.max(0, Math.floor((Date.now()-d.getTime())/86400000));
}
// 1.1.8 item 9d — one image-URL extractor for website products.
// The app itself always writes imageUrl/images as strings, but a
// product written from outside the program can carry images[0] as
// an object. The real key in Firestore is UNVERIFIED (Q9), so every
// plausible key is tried in order: url, src, downloadURL, imageUrl.
// Returns '' when there is no usable URL (renders as "—").
function extractImageUrlFromObject(o){
  if(!o||typeof o!=='object') return '';
  var keys=['url','src','downloadURL','imageUrl'];
  for(var i=0;i<keys.length;i++){
    var v=o[keys[i]];
    if(typeof v==='string'&&v.trim()) return v.trim();
  }
  return '';
}
function productImageUrl(p){
  if(!p) return '';
  var v=p.imageUrl;
  if(typeof v==='string'&&v.trim()) return v.trim();
  if(v&&typeof v==='object'){ var u=extractImageUrlFromObject(v); if(u) return u; }
  var imgs=p.images;
  if(Array.isArray(imgs)&&imgs.length){
    var first=imgs[0];
    if(typeof first==='string'&&first.trim()) return first.trim();
    if(first&&typeof first==='object'){ var u2=extractImageUrlFromObject(first); if(u2) return u2; }
  }
  return '';
}
// Save guard (D9): empty is allowed (no image); anything else must
// be an http(s)/data URL. '[object Object]' and other junk fail.
function isValidProductImageUrl(v){
  if(v==null||v==='') return true;
  if(typeof v!=='string') return false;
  var s=v.trim();
  if(!s||s==='[object Object]') return false;
  return s.indexOf('http://')===0||s.indexOf('https://')===0||s.indexOf('data:')===0;
}
function openWebProductM(){
  // Signed-out vs offline are two different toasts: no user means
  // "sign in first"; a signed-in member with no connection means
  // "needs a connection" (isOnline() from js/net-status.js — the
  // old state.connected check could not tell them apart).
  if(!window.StoreFB||!window.StoreFB.state||!window.StoreFB.state.user){ toast('سجّل دخول المتجر الأول','err'); return; }
  if(!netIsOnline()){ toast('محتاج اتصال','err'); return; }
  $('wpId').value='';$('wpName').value='';$('wpPrice').value='';$('wpBasePrice').value='';$('wpCost').value='';
  $('wpStock').value='';$('wpMinStock').value='5';$('wpDesc').value='';$('wpImg').value='';
  $('wpImgPreview').innerHTML='';$('wpFeatured').checked=false;
  fillWebProductSelects();
  $('wpCat').value='';
  $('mWebProductT').textContent='منتج جديد';
  // The cost field is hidden without cost.view.
  setWpCostVisible(canSeeCost());
  $('mWebProduct').classList.remove('hidden');
}
// The website-product cost field is gated by
// cost.view — the same check for the products-page cost
// column. Fail-open when the team module is not loaded (see
// rProductsMerged).
function canSeeCost(){
  var showCost = true;
  try { if (typeof App !== 'undefined' && App.team && typeof App.team.can === 'function') showCost = App.team.can('cost.view'); } catch (e) {}
  return showCost;
}
// The productCosts write is allowed by the
// rules only for owner/admin (isAdmin) — including it in a
// sales-manager's batch would deny the WHOLE batch and break their
// product save. Gate it on the cost.edit action AND the owner/admin
// role; a member who cannot write cost still saves the product
// itself. Fail-open while the team module is unresolved, like
// canSeeCost() (pre-sign-in the login screen is the gate, and a
// save cannot run before the member resolves).
function canWriteCost(){
  try {
    if (typeof App !== 'undefined' && App.team) {
      if (typeof App.team.can === 'function' && !App.team.can('cost.edit')) return false;
      if (typeof App.team.getMyPermissions === 'function') {
        var perms = App.team.getMyPermissions();
        if (perms) return perms.role === 'owner' || perms.role === 'admin';
      }
    }
  } catch (e) {}
  return true;
}
// Hide/show the cost field's row in the website-product modal (the
// row itself has no id in index.html, so it is reached from the
// input — no markup change needed).
function setWpCostVisible(show){
  try {
    var row = $('wpCost') && $('wpCost').closest ? $('wpCost').closest('.fgr') : null;
    if (row) row.style.display = show ? '' : 'none';
  } catch (e) {}
}
function editWebProduct(id){
  const p=storeProducts.find(function(x){return x.id===id;});
  if(!p) return;
  fillWebProductSelects();
  $('wpId').value=p.id;
  $('wpName').value=p.name||'';
  $('wpCat').value=p.categoryId||p.category||'';
  $('wpPrice').value=p.price||'';
  $('wpBasePrice').value=(p.basePrice!=null)?p.basePrice:'';
  // Without cost.view the field stays blank — the
  // recorded cost is never shown in the input.
  $('wpCost').value=canSeeCost()?(p.costPrice||''):'';
  const inv=storeInventoryMap[p.id]||{};
  $('wpStock').value=(inv.stock!=null)?inv.stock:'';
  $('wpMinStock').value=(p.minStock!=null)?p.minStock:5;
  $('wpDesc').value=p.description||'';
  // 1.1.8 item 9d: the image field shows a URL string (or a
  // preview), never "[object Object]" — productImageUrl extracts
  // the URL from a string or an {url/src/downloadURL/imageUrl}
  // object. The real images[0] shape in Firestore is UNVERIFIED
  // (Q9) — the extraction is defensive and covers every key the
  // storefront could have written.
  $('wpImg').value=productImageUrl(p);
  $('wpImgPreview').innerHTML=$('wpImg').value?`<img src="${escHtml($('wpImg').value)}" style="width:90px;height:90px;object-fit:cover;border-radius:10px">`:'';
  $('wpFeatured').checked=!!p.featured;
  $('mWebProductT').textContent='تعديل المنتج';
  setWpCostVisible(canSeeCost());
  $('mWebProduct').classList.remove('hidden');
}
async function uploadWebProductImage(input){
  const file=input.files&&input.files[0];
  if(!file) return;
  try{
    toast('جارٍ رفع الصورة…');
    const url=await uploadToCloudinary(file);
    if(url){
      $('wpImg').value=url;
      $('wpImgPreview').innerHTML=`<img src="${escHtml(url)}" style="width:90px;height:90px;object-fit:cover;border-radius:10px">`;
      toast('تم رفع الصورة');
    }
  }catch(e){
    toast(e.message||'تعذر رفع الصورة','err');
    logActivity('cloudinary-upload-failed',e.message||String(e));
  }finally{
    input.value='';
  }
}
async function saveWebProduct(){
  const fb=window.StoreFB; if(!fb||!fb.state||!fb.state.user){ toast('سجّل دخول المتجر الأول','err'); return; }
  if(!netIsOnline()){ toast('محتاج اتصال','err'); return; }
  const name=($('wpName').value||'').trim();
  if(!name){ toast('اسم المنتج مطلوب','err'); return; }
  const price=parseFloat($('wpPrice').value);
  if(!(price>0)){ toast('اكتب سعر صحيح أكبر من صفر','err'); return; }
  // Sale price (Technical Plan §9): integer EGP, optional.
  // basePrice == price means NO sale — the field is cleared, never
  // a 0% badge; a base below the price is rejected.
  const baseRaw=($('wpBasePrice').value||'').trim();
  let basePrice=null;
  if(baseRaw!==''){
    basePrice=parseInt(baseRaw,10);
    if(isNaN(basePrice)||basePrice<0){ toast('السعر قبل الخصم لازم يكون رقم صحيح ≥ صفر','err'); return; }
    if(basePrice<price){ toast('السعر قبل الخصم لازم يكون أكبر من السعر أو يساويه','err'); return; }
    if(basePrice===price) basePrice=null;
  }
  const id=$('wpId').value||fb.newUuid();
  // Without cost.view the cost field is hidden and
  // blank, so its value must NOT be saved — it would wipe the
  // recorded cost to 0. Keep the recorded cost on edit (product,
  // then inventory record), 0 on a new product. The below-cost
  // warning is skipped too: its message prints the cost figure.
  const showCost = canSeeCost();
  const existingProd = $('wpId').value ? storeProducts.find(function(x){return x.id===id;}) : null;
  const cost = showCost ? (parseFloat($('wpCost').value)||0)
    : ((existingProd && existingProd.costPrice) || (storeInventoryMap[id]||{}).costPrice || 0);
  // Below-cost warning (decision D4): the saved price is below the
  // recorded cost — explicit second confirmation, recorded in the
  // audit. No warning when no cost is recorded. The cost is the one
  // typed in this form, falling back to the inventory record.
  const costForCheck=cost>0?cost:((storeInventoryMap[id]||{}).costPrice||0);
  let belowCostConfirmed=false;
  if(showCost&&costForCheck>0&&price<costForCheck){
    const ok=await confirmAction('السعر '+curr(price)+' أقل من سعر التكلفة ('+curr(costForCheck)+') — متأكد إنك عايز تحفظه كده؟',{ico:'alert',ok:'تأكيد السعر أقل من التكلفة',danger:true});
    if(!ok) return;
    belowCostConfirmed=true;
  }
  const imgUrl=($('wpImg').value||'').trim();
  // 1.1.8 item 9d (D9): never save a corrupt image value. A pasted
  // "[object Object]" (or any non-URL) would overwrite a good image
  // in Firestore — refuse the save and keep the old value instead
  // of blanking it.
  if(!isValidProductImageUrl(imgUrl)){
    toast('رابط الصورة مش صالح — احفظ رابط يبدأ بـ https:// أو سيب الخانة فاضية','err');
    try{ if(typeof logActivity==='function') logActivity('product-image-blocked',($('wpId').value||'')+' bad image value'); }catch(e){}
    return;
  }
  const featured=$('wpFeatured').checked;
  const minStock=parseInt($('wpMinStock').value,10);
  const writes={};
  const sensitive={};
  writes['products/'+id]={
    name: name,
    price: price,
    basePrice: basePrice,
    costPrice: cost,
    description: ($('wpDesc').value||'').trim(),
    categoryId: $('wpCat').value||null,
    imageUrl: imgUrl||null,
    images: imgUrl?[imgUrl]:[],
    featured: featured,
    minStock: isNaN(minStock)?5:minStock
  };
  // discountSetAt (Technical Plan §2): stamped when a discount is
  // first saved, cleared when removed; re-saving a different
  // discounted price does NOT reset it. Same resolve as the Flutter
  // backend (Backend.resolveDiscountSetAt).
  const existing=existingProd;
  const oldBase=existing?existing.basePrice:null;
  const oldOnSale=oldBase!=null&&Number(oldBase)>price;
  const newOnSale=basePrice!=null;
  if(newOnSale&&!oldOnSale) writes['products/'+id].discountSetAt=window.firebase.firestore.FieldValue.serverTimestamp();
  else if(!newOnSale&&oldOnSale) writes['products/'+id].discountSetAt=null;
  // FIX 1.1.2 lesson: basePrice is a SENSITIVE field — its new value
  // must be recorded in the audit or the rules deny the write.
  sensitive['products/'+id]={ price: price, basePrice: basePrice, featured: featured };
  const stockRaw=($('wpStock').value||'').trim();
  if(stockRaw===''){
    // A brand-new product with no stock given starts out of stock;
    // editing an existing product without touching stock leaves its
    // availability exactly as it is.
    // FIX 1.1.2: inStock is a SENSITIVE field — the rules require its
    // new value to be recorded in the audit, or the create is denied.
    if(!$('wpId').value){ writes['products/'+id].inStock=false; sensitive['products/'+id].inStock=false; }
  }
  if(stockRaw!==''){
    const stock=parseInt(stockRaw,10);
    if(isNaN(stock)||stock<0){ toast('المخزون لازم يكون رقم صحيح ≥ صفر','err'); return; }
    const reserved=(storeInventoryMap[id]||{}).reserved||0;
    if(stock<reserved){ toast('المخزون ('+stock+') أقل من الكمية المحجوزة ('+reserved+') — قلّل الحجز الأول أو زوّد المخزون','err'); return; }
    // FIX 1.1.2: the inventory create rule requires `reserved` to be
    // an int (a stock-only write is denied) — always send both.
    writes['inventory/'+id]={ stock: stock, reserved: reserved };
    sensitive['inventory/'+id]={ stock: stock, reserved: reserved };
    writes['products/'+id].inStock=(stock-reserved)>0;
    sensitive['products/'+id].inStock=(stock-reserved)>0;
  }
  // Stamp productCosts in the SAME audited
  // write, and keep inventory.costPrice in step. The sync merge lets
  // inventory win on disagreement and logs a cost-mismatch, so
  // writing productCosts alone would be reverted on the next sync.
  // productCosts is the read source for the cost column; inventory
  // is the transactional source for order-time cost stamping, so a
  // cost edit must reach both. The inventory costPrice rides on the
  // stock write when there is one; when the stock field is untouched
  // but an inventory record already exists, it gets a cost-only
  // merge. A brand-new product with no stock gets no inventory doc
  // at all — its create rule requires stock + reserved ints, so a
  // cost-only inventory doc would be denied.
  if(canWriteCost()){
    writes['productCosts/'+id]={ costPrice: cost };
    sensitive['productCosts/'+id]={ costPrice: cost };
    if(writes['inventory/'+id]){
      writes['inventory/'+id].costPrice=cost;
      sensitive['inventory/'+id].costPrice=cost;
    }else if(storeInventoryMap[id]){
      writes['inventory/'+id]={ costPrice: cost };
      sensitive['inventory/'+id]={ costPrice: cost };
    }
  }
  try{
    const topNewValues={ productId: id, basePrice: basePrice };
    if(belowCostConfirmed) topNewValues.belowCostConfirmed=true;
    // 1.1.8 item 17: pass the old values so /audit records from→to.
    // costPrice is NOT added to sensitive['products/'+id] — the
    // products doc carries no costPrice field, so that would record
    // a change that was never written.
    const oldCostRec=(typeof storeProductCosts!=='undefined'&&storeProductCosts)?storeProductCosts[id]:undefined;
    const oldCost=(storeInventoryMap[id]&&storeInventoryMap[id].costPrice!=null)?storeInventoryMap[id].costPrice
      :((typeof oldCostRec==='number')?oldCostRec:(oldCostRec&&oldCostRec.costPrice!=null?oldCostRec.costPrice:(existingProd?existingProd.costPrice:undefined)));
    const oldValues={};
    if(existingProd) oldValues['products/'+id]={ price: existingProd.price, basePrice: existingProd.basePrice };
    if(writes['inventory/'+id]) oldValues['inventory/'+id]={ stock: (storeInventoryMap[id]||{}).stock, costPrice: oldCost };
    if(writes['productCosts/'+id]) oldValues['productCosts/'+id]={ costPrice: oldCost };
    // C10/B1: the real Firestore SDK rejects a whole batch.set when
    // any value is `undefined` — a new product has no old stock /
    // cost, and a product without basePrice has no old basePrice, so
    // drop the absent keys before the write instead of recording a
    // change that never existed.
    Object.keys(oldValues).forEach(function (k) {
      Object.keys(oldValues[k]).forEach(function (f) { if (oldValues[k][f] === undefined) delete oldValues[k][f]; });
      if (!Object.keys(oldValues[k]).length) delete oldValues[k];
    });
    await fb.auditedWrite({ writes: writes, sensitive: sensitive, oldValues: oldValues, operation: $('wpId').value?'product_update':'product_create', topNewValues: topNewValues });
    closeM('mWebProduct');
    toast('تم حفظ المنتج');
    if(existingProd&&typeof recordPriceChange==='function'){
      try{
        await recordPriceChange({productId:id,productName:name,field:'price',from:existingProd.price,to:price,source:'website-product'});
        await recordPriceChange({productId:id,productName:name,field:'basePrice',from:existingProd.basePrice,to:basePrice,source:'website-product'});
        await recordPriceChange({productId:id,productName:name,field:'costPrice',from:oldCost,to:cost,source:'website-product'});
      }catch(e){}
    }
  }catch(e){
    toast(e.message||'تعذر حفظ المنتج','err');
  }
}
// 1.1.9 Item 6 (D10): stock-only write for the AI assistant —
// never saveProd (which would touch price/costPrice). Same reserved
// guard as the store-product save (stock < reserved is refused),
// same audited-write path (inventory stock + reserved, products
// inStock). Returns {ok:true} / {ok:false, reason}.
async function updateStockOnly(id, qty){
  var stock=parseInt(qty,10);
  if(isNaN(stock)||stock<0) return {ok:false,reason:'invalid-qty'};
  var inv=(typeof storeInventoryMap!=='undefined'&&storeInventoryMap)?(storeInventoryMap[id]||{}):{};
  var reserved=inv.reserved||0;
  if(stock<reserved){
    try{ if(typeof toast==='function') toast('المخزون ('+stock+') أقل من الكمية المحجوزة ('+reserved+') — قلّل الحجز الأول أو زوّد المخزون','err'); }catch(e){}
    return {ok:false,reason:'below-reserved'};
  }
  var fb=window.StoreFB; if(!fb) return {ok:false,reason:'offline'};
  try{
    var oldValues={};
    if(inv.stock!==undefined) oldValues['inventory/'+id]={stock:inv.stock};
    await fb.auditedWrite({
      writes:{['inventory/'+id]:{stock:stock,reserved:reserved},['products/'+id]:{inStock:(stock-reserved)>0}},
      sensitive:{['inventory/'+id]:{stock:stock,reserved:reserved},['products/'+id]:{inStock:(stock-reserved)>0}},
      oldValues:oldValues,
      operation:'stock_update',
      topNewValues:{productId:id}
    });
    return {ok:true};
  }catch(e){
    return {ok:false,reason:'write-failed',error:e&&e.message};
  }
}
async function toggleFeatured(id, currentlyFeatured){
  const fb=window.StoreFB; if(!fb) return;
  try{
    await fb.auditedWrite({
      writes: { ['products/'+id]: { featured: !currentlyFeatured } },
      sensitive: { ['products/'+id]: { featured: !currentlyFeatured } },
      operation: 'product_featured',
      topNewValues: { productId: id, featured: !currentlyFeatured }
    });
    toast(!currentlyFeatured?'المنتج بقى مميز':'المنتج مبقاش مميز');
  }catch(e){
    toast(e.message||'تعذر التعديل','err');
  }
}
async function delWebProduct(id){
  const ok=await confirmAction('حذف المنتج ده من الموقع نهائياً؟',{ico:'trash',ok:'حذف',danger:true});
  if(!ok) return;
  const fb=window.StoreFB; if(!fb) return;
  try{
    await fb.deleteWebsiteProduct(id);
    toast('تم حذف المنتج');
  }catch(e){
    toast(e.message||'تعذر الحذف','err');
  }
}

// ---- Website categories ----
function rWebsiteCategories(){
  const el=$('webCatList'); if(!el) return;
  const st=$('webCatStatus');
  if(!window.StoreFB||!window.StoreFB.state.connected){
    if(st) st.textContent='غير متصل — سجّل دخول المتجر من شاشة الدخول عشان تشوف الفئات.';
    el.innerHTML='';
    return;
  }
  let l=[...storeCategories].sort(function(a,b){ return (a.order||0)-(b.order||0); });
  if(st) st.textContent=storeCategories.length?storeCategories.length+' فئة':'لا توجد فئات بعد.';
  el.innerHTML=l.length?l.map(function(c,i){
    const count=storeProducts.filter(function(p){ return (p.categoryId||p.category)===c.id; }).length;
    return`<tr>
      <td class="ci">${i+1}</td>
      <td style="font-weight:700">${escHtml(c.name||c.id)}</td>
      <td>${c.order||0}</td>
      <td>${count} منتج</td>
      <td><div class="row-acts">
        <button class="ra edit" data-eh-click="editWebCategory" data-a0="${c.id}" title="تعديل">${icOrDot('edit')}</button>
        <button class="ra del" data-eh-click="delWebCategory" data-a0="${c.id}" title="حذف">${icOrDot('trash')}</button>
      </div></td>
    </tr>`;
  }).join(''):'<tr><td colspan="5">'+es(icOrDot('box'),'لا توجد فئات')+'</td></tr>';
}
function openWebCategoryM(){
  if(!window.StoreFB||!window.StoreFB.state.connected){ toast('سجّل دخول المتجر الأول','err'); return; }
  $('wcId').value='';$('wcName').value='';$('wcOrder').value='0';
  $('mWebCategoryT').textContent='فئة جديدة';
  $('mWebCategory').classList.remove('hidden');
}
function editWebCategory(id){
  const c=storeCategories.find(function(x){return x.id===id;});
  if(!c) return;
  $('wcId').value=c.id;$('wcName').value=c.name||'';$('wcOrder').value=c.order||0;
  $('mWebCategoryT').textContent='تعديل الفئة';
  $('mWebCategory').classList.remove('hidden');
}
async function saveWebCategory(){
  const fb=window.StoreFB; if(!fb||!fb.state.connected){ toast('سجّل دخول المتجر الأول','err'); return; }
  const name=($('wcName').value||'').trim();
  if(!name){ toast('اسم الفئة مطلوب','err'); return; }
  const id=$('wcId').value||fb.newUuid();
  try{
    await fb.auditedWrite({
      writes: { ['categories/'+id]: { name: name, order: parseInt($('wcOrder').value,10)||0 } },
      sensitive: {},
      operation: $('wcId').value?'category_update':'category_create',
      topNewValues: { categoryId: id }
    });
    closeM('mWebCategory');
    toast('تم حفظ الفئة');
  }catch(e){
    toast(e.message||'تعذر حفظ الفئة','err');
  }
}
async function delWebCategory(id){
  const used=storeProducts.filter(function(p){ return (p.categoryId||p.category)===id; }).length;
  if(used>0){ toast('الفئة دي فيها '+used+' منتج — غيّر فئتهم الأول','err'); return; }
  const ok=await confirmAction('حذف الفئة دي؟',{ico:'trash',ok:'حذف',danger:true});
  if(!ok) return;
  const fb=window.StoreFB; if(!fb) return;
  try{
    await fb.deleteCategory(id);
    toast('تم حذف الفئة');
  }catch(e){
    toast(e.message||'تعذر الحذف','err');
  }
}

// ---- Homepage + design editor ----
// 1.1.12 group 2 (M42 fix): a gateway bundle hero wins over the
// homepage fields. The site's GATEWAY_TEMPLATE_IDS is the same list
// PLUS 'classic' — classic has no bundle hero, so it is NOT here.
var GATEWAY_BUNDLE_IDS = ['bazaar','gallery','scroll','speclab','boutique'];
function renderWebsiteSettings(forceHero){
  const docs=storeWebsiteSettings||{};
  const hp=docs.homepage||{};
  const ds=docs.design||{};
  const st=docs.settings||{};
  const wa=$('waStatus');
  if(wa) wa.textContent=(window.StoreFB&&window.StoreFB.state.connected)?'متصل':'غير متصل';
  // WhatsApp (skip the field the user is typing in right now).
  if(document.activeElement!==$('waEnabled')) $('waEnabled').checked=!!st.whatsappOrderEnabled;
  if(document.activeElement!==$('waNumber')) $('waNumber').value=st.whatsappNumber||'201557887719';
  // Delivery fee + free-delivery threshold (pricing, Technical
  // Plan §2/§9 + decision D3). Same skip-while-typing rule. An
  // unset fee = free delivery (decision 2026-11-27).
  const feeUnset=!(Number.isInteger(st.deliveryFee)&&st.deliveryFee>=0);
  const feeSt=$('feeStatus'); if(feeSt) feeSt.textContent=feeUnset?'مجاني':curr(st.deliveryFee);
  if(document.activeElement!==$('feeAmount')) $('feeAmount').value=feeUnset?'':st.deliveryFee;
  if(document.activeElement!==$('feeThreshold')) $('feeThreshold').value=(st.freeDeliveryThreshold!=null)?st.freeDeliveryThreshold:'';
  // Homepage fields.
  if(document.activeElement!==$('hpTitle')) $('hpTitle').value=hp.heroTitle||'';
  if(document.activeElement!==$('hpSubtitle')) $('hpSubtitle').value=hp.heroSubtitle||'';
  if(document.activeElement!==$('hpAccent')) $('hpAccent').value=hp.heroAccent||'';
  if(document.activeElement!==$('hpCta1')) $('hpCta1').value=hp.heroCta1||'';
  if(document.activeElement!==$('hpCta2')) $('hpCta2').value=hp.heroCta2||'';
  if(document.activeElement!==$('hpImageUrl')){
    $('hpImageUrl').value=hp.heroImageUrl||'';
    $('hpImagePreview').innerHTML=hp.heroImageUrl?`<img src="${escHtml(hp.heroImageUrl)}" style="width:120px;height:70px;object-fit:cover;border-radius:10px">`:'';
  }
  if(document.activeElement!==$('hpDelTitle')) $('hpDelTitle').value=(hp.deliveryBanner&&hp.deliveryBanner.title)||'';
  if(document.activeElement!==$('hpDelSubtitle')) $('hpDelSubtitle').value=(hp.deliveryBanner&&hp.deliveryBanner.subtitle)||'';
  if(document.activeElement!==$('hpDelImage')){
    $('hpDelImage').value=(hp.deliveryBanner&&hp.deliveryBanner.imageUrl)||'';
    $('hpDelImagePreview').innerHTML=(hp.deliveryBanner&&hp.deliveryBanner.imageUrl)?`<img src="${escHtml(hp.deliveryBanner.imageUrl)}" style="width:120px;height:70px;object-fit:cover;border-radius:10px">`:'';
  }
  if(document.activeElement!==$('hpPromos')) $('hpPromos').value=JSON.stringify(hp.promoBanners||[],null,1);
  if(document.activeElement!==$('hpPromos')) renderPromoEndDates();
  // 1.1.12 group 2 (M42 fix): only a gateway bundle hero disables
  // the fields — Souqna and Classic both read them. An unknown or
  // never-set pointer fails open (enabled).
  const bundleHeroLive=GATEWAY_BUNDLE_IDS.indexOf(window._storeLiveTemplateId||'')!==-1;
  ['hpTitle','hpSubtitle','hpAccent'].forEach(function(id){ const el=$(id); if(el) el.disabled=bundleHeroLive; });
  const hpNote=$('hpHeroNote');
  if(hpNote){
    hpNote.style.display=bundleHeroLive?'block':'none';
    if(bundleHeroLive){
      const liveId=window._storeLiveTemplateId||'';
      hpNote.textContent='القالب النشط'+(liveId?' ('+liveId+')':'')+' له واجهة خاصة به، فالحقول دي مش بتظهر على الموقع دلوقتي. ارجع لـ "سوقنا" أو "الكلاسيكي" من صفحة القوالب عشان تظهر.';
    }
  }
  // Contextual hints: the featured product does nothing under
  // Souqna or a gateway bundle (Classic fallback only); the hero
  // image is editable everywhere but only shows under Souqna/Classic.
  const hpFeatHint=$('hpFeaturedHint');
  if(hpFeatHint) hpFeatHint.style.display=(bundleHeroLive||window._storeLiveTemplateId==='souqna')?'block':'none';
  const hpImgHint=$('hpImageHint');
  if(hpImgHint) hpImgHint.style.display=bundleHeroLive?'block':'none';
  fillWebProductSelects(forceHero);
  if($('hpFeatured')) $('hpFeatured').value=hp.featuredProductId||'';
  // Design: announcement bar (object {text, enabled}) + section toggles.
  const annBar=ds.announcementBar;
  const annText=(annBar&&typeof annBar==='object')?annBar.text:(typeof annBar==='string'?annBar:'');
  const annEnabled=(annBar&&typeof annBar==='object')?!!annBar.enabled:(typeof annBar==='string');
  if(document.activeElement!==$('dsAnnBarText')) $('dsAnnBarText').value=annText||'';
  const dsAnnEn=$('dsAnnBarEnabled');
  if(dsAnnEn&&document.activeElement!==dsAnnEn) dsAnnEn.checked=annEnabled;
  const dsSecHeroHint=$('dsSecHeroHint');
  if(dsSecHeroHint) dsSecHeroHint.style.display=(window._storeLiveTemplateId==='souqna')?'block':'none';
  const secs=ds.sections||{};
  [['dsSecHero','hero'],['dsSecPromos','promos'],['dsSecFeatured','featured'],['dsSecDelivery','delivery'],['dsSecContact','contact']].forEach(function(pair){
    const el=$(pair[0]);
    if(el&&document.activeElement!==el) el.checked=secs[pair[1]]!==false;
  });
}
async function uploadHeroImage(input){
  const file=input.files&&input.files[0];
  if(!file) return;
  try{
    toast('جارٍ رفع الصورة…');
    const url=await uploadToCloudinary(file);
    if(url){
      $('hpImageUrl').value=url;
      $('hpImagePreview').innerHTML=`<img src="${escHtml(url)}" style="width:120px;height:70px;object-fit:cover;border-radius:10px">`;
      toast('تم رفع الصورة');
    }
  }catch(e){
    toast(e.message||'تعذر رفع الصورة','err');
    logActivity('cloudinary-upload-failed',e.message||String(e));
  }finally{
    input.value='';
  }
}
// 1.1.12 group 3: same shape as uploadHeroImage, for the delivery
// banner image (#hpDelImage + #hpDelImagePreview).
async function uploadDeliveryImage(input){
  const file=input.files&&input.files[0];
  if(!file) return;
  try{
    toast('جارٍ رفع الصورة…');
    const url=await uploadToCloudinary(file);
    if(url){
      $('hpDelImage').value=url;
      $('hpDelImagePreview').innerHTML=`<img src="${escHtml(url)}" style="width:120px;height:70px;object-fit:cover;border-radius:10px">`;
      toast('تم رفع الصورة');
    }
  }catch(e){
    toast(e.message||'تعذر رفع الصورة','err');
    logActivity('cloudinary-upload-failed',e.message||String(e));
  }finally{
    input.value='';
  }
}
// D2: one end-date field per promotion. Reads the JSON textarea (so
// manual JSON edits are respected), renders a datetime-local input
// per promo, and writes the Cairo-offset ISO value back into the JSON.
function renderPromoEndDates(){
  const box=$('hpPromoEndDates'); if(!box) return;
  if(box.contains(document.activeElement)) return;
  const F=window.StoreFBFactory;
  let promos=[];
  try{ promos=JSON.parse(($('hpPromos').value||'').trim()||'[]'); }catch(e){ box.innerHTML=''; return; }
  if(!Array.isArray(promos)||!promos.length){ box.innerHTML=''; return; }
  box.innerHTML=promos.map(function(p,i){
    const title=(p&&p.title)||('عرض '+(i+1));
    const val=(p&&p.endDate&&F)?F.isoToLocalInput(p.endDate):'';
    return '<div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">'
      +'<span style="font-size:12px;flex:1;min-width:120px">'+escHtml(title)+'</span>'
      +'<input type="datetime-local" id="hpPromoEnd-'+i+'" value="'+escHtml(val)+'" data-eh-change="setPromoEndDate" data-a0="+i+" data-a1="__THIS_VALUE__" style="padding:6px 8px;direction:ltr">'
      +'<button class="btn btn-g btn-sm" data-eh-click="setPromoEndDate" data-a0="+i+" data-a1="">مسح</button>'
      +'</div>';
  }).join('');
}
function setPromoEndDate(i,val){
  const F=window.StoreFBFactory;
  let promos=[];
  try{ promos=JSON.parse(($('hpPromos').value||'').trim()||'[]'); }catch(e){ return; }
  if(!Array.isArray(promos)||!promos[i]||typeof promos[i]!=='object') return;
  if(!val){ delete promos[i].endDate; }
  else{
    const iso=F?F.promoEndDateToISO(val):null;
    if(!iso){ toast('التاريخ ده مش صحيح','err'); return; }
    promos[i].endDate=iso;
  }
  $('hpPromos').value=JSON.stringify(promos,null,1);
  renderPromoEndDates();
}
async function saveWebsiteHomepage(){
  const fb=window.StoreFB; if(!fb||!fb.state.connected){ toast('سجّل دخول المتجر الأول','err'); return; }
  let promos=[];
  const promosRaw=($('hpPromos').value||'').trim();
  if(promosRaw){
    try{
      promos=JSON.parse(promosRaw);
      if(!Array.isArray(promos)) throw new Error('not an array');
    }catch(e){
      toast('بانرات الترويج لازم تكون JSON صحيح — مصفوفة','err');
      return;
    }
  }
  // D2: promoBanners[].endDate — ISO 8601 date-time, Africa/Cairo.
  // The rules validation for it is the rules child's work; the editor
  // refuses to save a malformed value.
  const F=window.StoreFBFactory;
  for(let i=0;i<promos.length;i++){
    const p=promos[i];
    const ed=p&&typeof p==='object'?p.endDate:null;
    if(ed!=null&&ed!==''&&(!F||!F.isValidISODateTime(ed))){ toast('تاريخ انتهاء العرض رقم '+(i+1)+' لازم يكون تاريخ ووقت صحيح (ISO 8601)','err'); return; }
  }
  // 1.1.12 group 2: heroAccent is a plain word now (§1A — the hex
  // check is gone with the colour picker); empty hero fields delete
  // (§2.5), so the banner hides exactly like the store-texts save.
  const heroTitle=($('hpTitle').value||'').trim();
  const heroSubtitle=($('hpSubtitle').value||'').trim();
  const accent=($('hpAccent').value||'').trim();
  const heroCta1=($('hpCta1').value||'').trim();
  const heroCta2=($('hpCta2').value||'').trim();
  const heroImg=($('hpImageUrl').value||'').trim();
  if(heroImg&&!/^https?:\/\//i.test(heroImg)){ toast('رابط صورة الواجهة لازم يبدأ بـ http:// أو https://','err'); return; }
  const annBarText=($('dsAnnBarText').value||'').trim();
  const annBarEnabled=!!$('dsAnnBarEnabled').checked;
  const del=storeTextDeleteSentinel();
  const annBar=(!annBarText&&!annBarEnabled)?del:{ text: annBarText, enabled: annBarEnabled };
  try{
    // Merge writes (never a bare set): fields the editor does not
    // know stay exactly as they are in the stored document.
    await fb.auditedWrite({
      writes: { 'storeSettings/homepage': {
        heroTitle: heroTitle||del,
        heroSubtitle: heroSubtitle||del,
        heroImageUrl: heroImg||del,
        heroAccent: accent||del,
        heroCta1: heroCta1||del,
        heroCta2: heroCta2||del,
        featuredProductId: $('hpFeatured').value||null,
        deliveryBanner: {
          title: ($('hpDelTitle').value||'').trim(),
          subtitle: ($('hpDelSubtitle').value||'').trim(),
          imageUrl: ($('hpDelImage').value||'').trim()||null
        },
        promoBanners: promos
      } },
      sensitive: {},
      operation: 'homepage_update'
    });
    await fb.auditedWrite({
      writes: { 'storeSettings/design': {
        announcementBar: annBar,
        sections: {
          hero: $('dsSecHero').checked,
          promos: $('dsSecPromos').checked,
          featured: $('dsSecFeatured').checked,
          delivery: $('dsSecDelivery').checked,
          contact: $('dsSecContact').checked
        }
      } },
      sensitive: {},
      operation: 'design_update'
    });
    toast('تم حفظ الرئيسية والتصميم');
    // 1.1.12 group 2: the store-texts card no longer edits any
    // homepage/design field — the refresh is kept so the card still
    // re-fills from the latest cache after the save.
    try { if (typeof renderStoreTexts === 'function') renderStoreTexts(); } catch (e) {}
  }catch(e){
    toast(e.message||'تعذر الحفظ','err');
  }
}

// ---- Storefront preview ----
function reloadWebsitePreview(){
  const fr=$('webPreviewFrame');
  if(fr) fr.src='https://store-3384c.web.app';
  fillTplPreviewSelect();
}
// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.products = {
  render: rProductsMerged,
  renderProductsMerged: rProductsMerged,
  mergeProducts,
  visibleColumns: mergedVisibleColumns,
  siteCost: mergedSiteCost,
  openNewProductChooser,
  closeNewProductChooser,
  isNewProductChooserOpen,
  newProductChooserOptions,
  openProduct: openProdM,
  editProduct: editProd,
  saveProduct: saveProd,
  deleteProduct: delProd,
  updateStockBadge: updStockBadge,
  checkStock: chkStock,
  fSP,
  updST,
  tplShortHash,
  tplDisplayName,
  tplIsBundle,
  tplCardReport,
  tplHistoryHtml,
  tplSorted,
  renderTplPointerBox,
  fillTplPreviewSelect,
  renderStoreTemplates: rStoreTemplates,
  activateStoreTemplate,
  activateStoreTemplateSelected,
  rollbackStoreTemplate,
  tplValShow,
  validateStoreTemplate,
  moveTemplateToPreview,
  approveStoreTemplate,
  draftStoreTemplate,
  retireStoreTemplate,
  openPreviewUrl,
  openTemplatePreview,
  openSelectedTemplatePreview,
  tplCapText,
  toggleTplGridEdit,
  updTplCap,
  saveTemplateGrid,
  renderStoreLowStock: rStoreLowStock,
  uploadToCloudinary,
  webCatName,
  fillWebProductSelects,
  pcSalePercent,
  pcTsToDate,
  pcDiscountAgeDays,
  openWebProduct: openWebProductM,
  editWebProduct,
  uploadWebProductImage,
  saveWebProduct,
  toggleFeatured,
  productImageUrl,
  isValidProductImageUrl,
  deleteWebProduct: delWebProduct,
  renderWebsiteCategories: rWebsiteCategories,
  openWebCategory: openWebCategoryM,
  editWebCategory,
  saveWebCategory,
  deleteWebCategory: delWebCategory,
  renderWebsiteSettings,
  uploadHeroImage,
  uploadDeliveryImage,
  renderPromoEndDates,
  setPromoEndDate,
  saveWebsiteHomepage,
  reloadWebsitePreview,
  // The unified products feed (local + Firestore +
  // inventory). The products page itself is merged by id in
  // rProductsMerged — same id key, halves kept separate, NOT this
  // feed's overwrite behaviour; this feed is what the dashboard
  // widgets read.
  unifiedProducts: function(){ return App.projection.unifiedProducts(); },
};
