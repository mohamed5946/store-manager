const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Window
  minimize: () => ipcRenderer.send('win-minimize'),
  maximize: () => ipcRenderer.send('win-maximize'),
  close: () => ipcRenderer.send('win-close'),

  // Config
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (cfg) => ipcRenderer.invoke('save-config', cfg),

  // Products
  getProducts: () => ipcRenderer.invoke('get-products'),
  saveProduct: (p) => ipcRenderer.invoke('save-product', p),
  deleteProduct: (id) => ipcRenderer.invoke('delete-product', id),

  // Sales
  getSales: () => ipcRenderer.invoke('get-sales'),
  saveSale: (s) => ipcRenderer.invoke('save-sale', s),
  deleteSale: (id) => ipcRenderer.invoke('delete-sale', id),       // was missing

  // Purchases
  getPurchases: () => ipcRenderer.invoke('get-purchases'),
  savePurchase: (p) => ipcRenderer.invoke('save-purchase', p),
  deletePurchase: (id) => ipcRenderer.invoke('delete-purchase', id), // was missing

  // Returns
  getReturns: () => ipcRenderer.invoke('get-returns'),
  saveReturn: (r) => ipcRenderer.invoke('save-return', r),
  deleteReturn: (id) => ipcRenderer.invoke('delete-return', id),    // was missing

  // Customers
  getCustomers: () => ipcRenderer.invoke('get-customers'),
  saveCustomer: (c) => ipcRenderer.invoke('save-customer', c),
  deleteCustomer: (id) => ipcRenderer.invoke('delete-customer', id),

  // Suppliers
  getSuppliers: () => ipcRenderer.invoke('get-suppliers'),
  saveSupplier: (s) => ipcRenderer.invoke('save-supplier', s),
  deleteSupplier: (id) => ipcRenderer.invoke('delete-supplier', id),

  // Expenses
  getExpenses: () => ipcRenderer.invoke('get-expenses'),
  saveExpense: (e) => ipcRenderer.invoke('save-expense', e),
  deleteExpense: (id) => ipcRenderer.invoke('delete-expense', id),

  // Orders
  getOrders: () => ipcRenderer.invoke('get-orders'),
  saveOrder: (o) => ipcRenderer.invoke('save-order', o),           // was missing
  deleteOrder: (id) => ipcRenderer.invoke('delete-order', id),     // was missing

  // Offline snapshot cache: userData/cache/snapshot.json
  cacheRead: () => ipcRenderer.invoke('cache:read'),
  cacheWrite: (snap) => ipcRenderer.invoke('cache:write', snap),
  outboxPush: (entry) => ipcRenderer.invoke('outbox:push', entry),

  // Write full snapshot (local disk persistence)
  writeLocalSnapshot: (data) => ipcRenderer.invoke('write-local-snapshot', data),

  // Manual backup / restore (1.1.8 item 13)
  backupCreate: (payload) => ipcRenderer.invoke('backup:create', payload),
  backupPickFile: () => ipcRenderer.invoke('backup:pick-file'),
  backupValidate: (filePath) => ipcRenderer.invoke('backup:validate', filePath),
  backupRestore: (payload) => ipcRenderer.invoke('backup:restore', payload),
  backupSections: (filePath) => ipcRenderer.invoke('backup:sections', filePath),
  backupLast: () => ipcRenderer.invoke('backup:last'),

  // Backfill snapshot (1.1.8 item 9a)
  backfillWriteSnapshot: (runId, snapshot) => ipcRenderer.invoke('backfill:write-snapshot', runId, snapshot),
  backfillReadSnapshot: (runId) => ipcRenderer.invoke('backfill:read-snapshot', runId),
  backfillDeleteSnapshot: (runId) => ipcRenderer.invoke('backfill:delete-snapshot', runId),

  // Price history (1.1.8 item 17)
  appendPriceHistory: (entry) => ipcRenderer.invoke('price-history:append', entry),
  getPriceHistoryPage: (opts) => ipcRenderer.invoke('get-price-history-page', opts),

  // AI assistant (1.1.9 Item 6 — Gemini). No separate verify-key
  // channel and no id-token channel on purpose: the key is verified
  // inside the save-key handler, and the ID token is taken in the
  // renderer and sent with the execute payload.
  aiAsk: (payload) => ipcRenderer.invoke('ai:ask', payload),
  aiExecute: (payload) => ipcRenderer.invoke('ai:execute', payload),
  aiSaveKey: (payload) => ipcRenderer.invoke('ai:save-key', payload),
  aiClearKey: (payload) => ipcRenderer.invoke('ai:clear-key', payload),
  aiSetLimit: (payload) => ipcRenderer.invoke('ai:set-limit', payload),
  aiProbe: () => ipcRenderer.invoke('ai:probe'),
  aiGetUsage: () => ipcRenderer.invoke('ai:get-usage'),
  aiHistory: (payload) => ipcRenderer.invoke('ai:history', payload),

  // App version (package.json via electron app.getVersion()) — the
  // min-version gate reads it from here, never from a hardcoded
  // string in the renderer.
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),

  // In-app update (Hosting manifest, /updates/)
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  downloadUpdate: () => ipcRenderer.invoke('download-update'),
  installUpdate: (opts) => ipcRenderer.invoke('install-update', opts),
  // Live download progress: main sends {received, total} while the EXE
  // streams in. The renderer subscribes once (see downloadAndInstallUpdate).
  onUpdateDownloadProgress: (cb) => ipcRenderer.on('update-download-progress', (_, p) => cb(p)),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
});
