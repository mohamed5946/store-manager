// Store Manager 1.1.9 — real connectivity signal (products merge).
// One room for the signal: `online`/`offline` events + navigator.onLine,
// nothing else. There is no app-owned fetch to hang a "last fetch
// failure" on, and StoreFB.state.connected is set in the auth path
// only (it stays true while offline on the cached-role fallback), so
// neither of those can drive the "offline" banner or the
// offline-vs-signed-out split in saveWebProduct/openWebProductM.
// Public: window.isOnline() — the products renderer and the website
// modal branches call it as a plain global, and tests stub it.
// Diagnostics: every online<->offline transition is logged via
// logActivity — but ONLY from the event handlers, never from the
// top level: this file loads before js/diagnostics.js, so logActivity
// does not exist yet when the top level runs.
globalThis.App = globalThis.App || {};

(function () {
  'use strict';

  function isOnline() {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') return navigator.onLine;
    } catch (e) {}
    return true;
  }

  function onStatusChange(online) {
    try {
      if (typeof logActivity === 'function') logActivity('net-status', online ? 'online' : 'offline');
    } catch (e) {}
  }

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('online', function () { onStatusChange(true); });
    window.addEventListener('offline', function () { onStatusChange(false); });
  }

  window.isOnline = isOnline;
  if (typeof globalThis !== 'undefined') globalThis.isOnline = isOnline;

  App.netStatus = {
    isOnline: isOnline,
  };
})();
