// 1.1.8 item 18: supplier derivation + suggested quantities.
// Pure functions only — js/purchase-draft.js loads alone in a vm
// world, no DOM, no Firebase.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

function load() {
  const ctx = { console, setTimeout, clearTimeout, window: {}, document: { getElementById: () => null } };
  ctx.window = ctx;
  ctx.App = {};
  ctx.toast = () => {};
  ctx.openPurchM = () => {};
  vm.createContext(ctx);
  const code = fs.readFileSync(path.join(ROOT, 'js', 'purchase-draft.js'), 'utf8');
  vm.runInContext(code, ctx, { filename: 'js/purchase-draft.js' });
  return ctx;
}

const PRODUCTS = [
  { id: 'p1', name: 'سكر 1ك', price: 50, costPrice: 40, stock: 2, minStock: 10 },
  { id: 'p2', name: 'زيت', price: 90, costPrice: 70, stock: 4, minStock: 5 },
];
const SUPPLIERS = [
  { id: 's1', name: 'النور' },
  { id: 's2', name: 'الفتح' },
];
const PURCHASES = [
  { id: 'pu1', supplierId: 's1', supplierName: 'النور', invNum: 'PUR-0001', date: '2026-11-20T12:00:00', items: [{ productId: 'p1', qty: 10, unitCost: 38 }] },
  { id: 'pu2', supplierId: 's2', supplierName: 'الفتح', invNum: 'PUR-0002', date: '2026-11-25T12:00:00', items: [{ productId: 'p1', qty: 5, unitCost: 40 }] },
  { id: 'pu3', supplierId: 's2', supplierName: 'الفتح', invNum: 'PUR-0003', date: '2026-11-26T12:00:00', items: [{ productId: 'p1', qty: 5, unitCost: 41 }] },
];

test('deriveSupplier: latest invoice wins over most frequent', () => {
  const ctx = load();
  const d = vm.runInContext(`App.purchaseDraft.deriveSupplier('p1', ${JSON.stringify(PURCHASES)}, ${JSON.stringify(SUPPLIERS)}, ${JSON.stringify(PRODUCTS)})`, ctx);
  assert.equal(d.supplierId, 's2', 'the latest invoice (PUR-0003) is from الفتح');
  assert.equal(d.basis, 'latest');
  assert.ok(d.basisDetail.includes('PUR-0003'), 'the basis names the invoice: ' + d.basisDetail);
});

test('deriveSupplier: most frequent by invoice count when the latest has no supplier', () => {
  const ctx = load();
  const purchases = [
    { id: 'a', supplierId: '', date: '2026-11-27T12:00:00', items: [{ productId: 'p1', qty: 1, unitCost: 40 }] },
    { id: 'b', supplierId: 's1', date: '2026-11-20T12:00:00', items: [{ productId: 'p1', qty: 1, unitCost: 38 }] },
    { id: 'c', supplierId: 's1', date: '2026-11-21T12:00:00', items: [{ productId: 'p1', qty: 1, unitCost: 39 }] },
    { id: 'd', supplierId: 's2', date: '2026-11-22T12:00:00', items: [{ productId: 'p1', qty: 1, unitCost: 40 }] },
  ];
  const d = vm.runInContext(`App.purchaseDraft.deriveSupplier('p1', ${JSON.stringify(purchases)}, ${JSON.stringify(SUPPLIERS)}, ${JSON.stringify(PRODUCTS)})`, ctx);
  assert.equal(d.supplierId, 's1', 'النور appears in 2 invoices vs 1 for الفتح');
  assert.equal(d.basis, 'frequent');
  assert.ok(d.basisDetail.includes('2'), 'the basis counts the invoices: ' + d.basisDetail);
});

test('deriveSupplier: a tie in invoice count breaks by latest', () => {
  const ctx = load();
  const purchases = [
    { id: 'a', supplierId: 's1', date: '2026-11-20T12:00:00', items: [{ productId: 'p1', qty: 1, unitCost: 38 }] },
    { id: 'b', supplierId: 's2', date: '2026-11-25T12:00:00', items: [{ productId: 'p1', qty: 1, unitCost: 40 }] },
    { id: 'c', supplierId: '', date: '2026-11-27T12:00:00', items: [{ productId: 'p1', qty: 1, unitCost: 40 }] },
  ];
  const d = vm.runInContext(`App.purchaseDraft.deriveSupplier('p1', ${JSON.stringify(purchases)}, ${JSON.stringify(SUPPLIERS)}, ${JSON.stringify(PRODUCTS)})`, ctx);
  assert.equal(d.supplierId, 's2', 'tied 1-1, the later invoice wins');
});

test('deriveSupplier: no invoices → no supplier + warning; deleted supplier → no supplier + warning', () => {
  const ctx = load();
  const none = vm.runInContext(`App.purchaseDraft.deriveSupplier('p2', ${JSON.stringify(PURCHASES)}, ${JSON.stringify(SUPPLIERS)}, ${JSON.stringify(PRODUCTS)})`, ctx);
  assert.equal(none.supplierId, null);
  assert.equal(none.basis, 'none');
  assert.ok(none.warning.includes('اختر المورد'));
  const deleted = vm.runInContext(`App.purchaseDraft.deriveSupplier('p1', ${JSON.stringify([{ id: 'x', supplierId: 'gone', date: '2026-11-27T12:00:00', items: [{ productId: 'p1', qty: 1, unitCost: 40 }] }])}, ${JSON.stringify(SUPPLIERS)}, ${JSON.stringify(PRODUCTS)})`, ctx);
  assert.equal(deleted.supplierId, null);
  assert.equal(deleted.basis, 'deleted');
  assert.ok(deleted.warning.includes('محذوف'));
});

test('deriveSupplier: a store product with no local counterpart never derives a supplier', () => {
  const ctx = load();
  const d = vm.runInContext(`App.purchaseDraft.deriveSupplier('store-only', ${JSON.stringify(PURCHASES)}, ${JSON.stringify(SUPPLIERS)}, ${JSON.stringify(PRODUCTS)})`, ctx);
  assert.equal(d.supplierId, null);
  assert.equal(d.basis, 'no-local');
});

// M6 (D18-1): when the latest invoice's supplier is deleted, the
// answer is null + warning — NOT the most-frequent live supplier.
// A draft that silently names الفتح when the last buy was from a
// deleted supplier would order from the wrong place.
test('deriveSupplier (M6): latest supplier deleted but an older live supplier exists → null, not the frequent one', () => {
  const ctx = load();
  const purchases = [
    { id: 'a', supplierId: 's1', date: '2026-11-20T12:00:00', items: [{ productId: 'p1', qty: 1, unitCost: 38 }] },
    { id: 'b', supplierId: 's1', date: '2026-11-21T12:00:00', items: [{ productId: 'p1', qty: 1, unitCost: 39 }] },
    { id: 'c', supplierId: 'gone', date: '2026-11-27T12:00:00', items: [{ productId: 'p1', qty: 1, unitCost: 40 }] },
  ];
  const d = vm.runInContext(`App.purchaseDraft.deriveSupplier('p1', ${JSON.stringify(purchases)}, ${JSON.stringify(SUPPLIERS)}, ${JSON.stringify(PRODUCTS)})`, ctx);
  assert.equal(d.supplierId, null, 'no silent fallback to the frequent supplier s1');
  assert.equal(d.supplierName, null);
  assert.equal(d.basis, 'deleted');
  assert.ok(d.warning.includes('محذوف'), 'the warning says the supplier is deleted: ' + d.warning);
});

test('suggestedQty: store uses minStock − available, local uses the general limit, minimum 1', () => {
  const ctx = load();
  const q = vm.runInContext('App.purchaseDraft.suggestedQty', ctx);
  assert.equal(q('store', { minStock: 10, available: 2 }), 8);
  assert.equal(q('store', { minStock: 10, available: 10 }), 1, 'exactly at the limit still suggests 1, never 0');
  assert.equal(q('local', { lowStockLimit: 5, stock: 4 }), 1);
  assert.equal(q('local', { lowStockLimit: 5, stock: 0 }), 5);
  assert.equal(q('local', { lowStockLimit: 5, stock: 5 }), 1);
});

test('buildPurchaseDraft: store row fills supplier + qty + last unit cost; local row uses the general limit', () => {
  const ctx = load();
  const storeCtx = {
    purchases: PURCHASES, suppliers: SUPPLIERS, products: PRODUCTS, cfg: { lowStockLimit: 5 },
    storeProducts: [{ id: 'p1', name: 'سكر 1ك', minStock: 10 }],
    storeInventoryMap: { p1: { stock: 2, reserved: 0 } },
  };
  const d = vm.runInContext(`App.purchaseDraft.buildPurchaseDraft('p1', 'store', ${JSON.stringify(storeCtx)})`, ctx);
  assert.equal(d.supplierName, 'الفتح');
  assert.equal(d.items[0].qty, 8, 'minStock 10 − available 2');
  assert.equal(d.items[0].unitCost, 41, 'last paid unit cost');
  assert.ok(d.note.includes('PUR-0003'));
  const local = vm.runInContext(`App.purchaseDraft.buildPurchaseDraft('p2', 'local', ${JSON.stringify(storeCtx)})`, ctx);
  assert.equal(local.items[0].qty, 1, 'lowStockLimit 5 − stock 4');
  assert.equal(local.items[0].unitCost, 70, 'no purchase history → recorded costPrice');
  assert.equal(local.supplierId, null, 'p2 was never purchased');
});

test('suggestedUnitCost: last paid unit cost beats the recorded cost', () => {
  const ctx = load();
  const u = vm.runInContext('App.purchaseDraft.suggestedUnitCost', ctx);
  assert.equal(u('p1', PURCHASES, PRODUCTS), 41);
  assert.equal(u('p2', PURCHASES, PRODUCTS), 70);
  assert.equal(u('pX', PURCHASES, PRODUCTS), 0, 'unknown product → 0, never a guessed figure');
});
