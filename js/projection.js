// Store Manager 1.1.6 — projection (Step 0 stub; full implementation is Task 1).
// Converts one Firestore order document into the sale shape the
// dashboard/sales/customers screens consume. The stub returns the
// order unchanged; Task 1 replaces it with the real projection.
globalThis.App = globalThis.App || {};
function storeOrderToSale(orderDoc){ return orderDoc; }
// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.projection = {
  storeOrderToSale,
};
