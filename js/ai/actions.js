// Store Manager 1.1.9 — Item 6 (Gemini assistant): action allowlist
// + structured-action protocol (D15) + permission gate (D11).
// Level 1 (read) executes immediately; level 2 (write) needs a
// confirm card + main ai:execute verdict + the manual-click function
// (D10); level 3 (forbidden) has NO execution path from the assistant
// surface (D3 — the registry simply has no entry for it).
// UMD: required by main.js (Node, schema + allowlist re-check) and
// loaded as a classic script in the renderer (window.AiActions).
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.AiActions = api;
  if (typeof root !== 'undefined' && root !== null && typeof window === 'undefined') root.AiActions = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ORDER_STATUSES = ['new', 'accepted', 'preparing', 'ready', 'in_transit', 'delivered', 'cancelled', 'expired', 'returned'];

  // Local mirror of firebase-store.js ORDER_TRANSITIONS (v1.4
  // Decision 23). The factory export wins when it is loaded
  // (getTransitions); in main there is no factory, so this mirror IS
  // the table there — keep it in sync, pinned by the mirror test in
  // test/ai-actions.test.js (Goldfish B1: it drifted on `returned`).
  var ORDER_TRANSITIONS_MIRROR = {
    'new': ['accepted', 'cancelled', 'expired'],
    accepted: ['preparing', 'cancelled'],
    preparing: ['ready', 'cancelled'],
    ready: ['in_transit', 'cancelled'],
    in_transit: ['delivered'],
    delivered: ['returned'],
    cancelled: ['new'],
    expired: [],
    // 1.1.9 item 2: a returned order can be cancelled (non-stock).
    returned: ['cancelled']
  };

  function getTransitions() {
    try {
      var F = (typeof window !== 'undefined' && window.StoreFBFactory) || null;
      if (F && F.ORDER_TRANSITIONS) return F.ORDER_TRANSITIONS;
    } catch (e) {}
    try {
      if (typeof globalThis !== 'undefined' && globalThis.StoreFBFactory && globalThis.StoreFBFactory.ORDER_TRANSITIONS) {
        return globalThis.StoreFBFactory.ORDER_TRANSITIONS;
      }
    } catch (e) {}
    return ORDER_TRANSITIONS_MIRROR;
  }

  function transitionAllowed(from, to) {
    if (from === to) return true; // same-state is a no-op (allowed)
    var map = getTransitions();
    var next = map[from] || [];
    return next.indexOf(to) !== -1;
  }

  // Level-2 registry: the ONLY write actions the assistant can ever
  // propose. Each entry names the permission the gate checks.
  //   order.setStatus — permission orders.changeStatus
  //   stock.setQty    — permission products.edit (NOT inventory.editPrice)
  //   whatsapp.draft  — page visibility for orders (canSee) — the
  //                     draft is prepared locally, the user sends it.
  // Level 3 (delete anything, change prices, record a debt payment,
  // any payment, change roles/permissions, manage the API key, export
  // customer data, bulk ops) has no entry here — no execution path.
  var ALLOWLIST = {
    'order.setStatus': { permission: 'orders.changeStatus', kind: 'action' },
    'stock.setQty': { permission: 'products.edit', kind: 'action' },
    'whatsapp.draft': { permission: null, kind: 'action', page: 'orders' },
  };

  function exactKeys(obj, keys) {
    var got = Object.keys(obj).sort();
    var want = keys.slice().sort();
    if (got.length !== want.length) return false;
    for (var i = 0; i < want.length; i++) if (got[i] !== want[i]) return false;
    return true;
  }

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  // Parse a model reply into {kind:'text'} | {kind:'forbidden',action}
  // | {kind:'invalid',action,reason} | {kind:'action',action,...}.
  // The WHOLE reply must be one JSON object (raw or in a ```json
  // fence). JSON embedded in prose is plain text, never an action
  // (D15 extraction rule). A known action with a wrong schema is
  // refused explicitly (invalid); an unknown action is forbidden;
  // anything else is text.
  function parseActionReply(text) {
    var raw = String(text == null ? '' : text).trim();
    if (!raw) return { kind: 'text' };
    var json = raw;
    var fence = raw.match(/^```json\s*([\s\S]*?)\s*```$/);
    if (fence) json = fence[1].trim();
    else if (raw.indexOf('```') === 0) return { kind: 'text' };
    if (json.charAt(0) !== '{' || json.charAt(json.length - 1) !== '}') return { kind: 'text' };
    var obj;
    try { obj = JSON.parse(json); } catch (e) { return { kind: 'text' }; }
    if (!isPlainObject(obj)) return { kind: 'text' };
    if (typeof obj.action !== 'string' || !obj.action) return { kind: 'text' };
    var action = obj.action;
    if (!ALLOWLIST[action]) return { kind: 'forbidden', action: action };
    if (action === 'order.setStatus') {
      if (!exactKeys(obj, ['action', 'id', 'to'])) return { kind: 'invalid', action: action, reason: 'schema' };
      if (typeof obj.id !== 'string' || !obj.id) return { kind: 'invalid', action: action, reason: 'schema' };
      if (ORDER_STATUSES.indexOf(obj.to) === -1) return { kind: 'invalid', action: action, reason: 'schema' };
      return { kind: 'action', action: action, id: obj.id, to: obj.to };
    }
    if (action === 'stock.setQty') {
      if (!exactKeys(obj, ['action', 'id', 'qty'])) return { kind: 'invalid', action: action, reason: 'schema' };
      if (typeof obj.id !== 'string' || !obj.id) return { kind: 'invalid', action: action, reason: 'schema' };
      if (typeof obj.qty !== 'number' || !isFinite(obj.qty) || Math.floor(obj.qty) !== obj.qty || obj.qty < 0) {
        return { kind: 'invalid', action: action, reason: 'schema' };
      }
      return { kind: 'action', action: action, id: obj.id, qty: obj.qty };
    }
    if (action === 'whatsapp.draft') {
      // No free-text field exists in this schema on purpose: the
      // model picks a local template id only; the text is built
      // locally. Any extra key (e.g. `text`) is a refusal, not text.
      if (!exactKeys(obj, ['action', 'id', 'template'])) return { kind: 'invalid', action: action, reason: 'schema' };
      if (typeof obj.id !== 'string' || !obj.id) return { kind: 'invalid', action: action, reason: 'schema' };
      if (typeof obj.template !== 'string' || !obj.template) return { kind: 'invalid', action: action, reason: 'schema' };
      return { kind: 'action', action: action, id: obj.id, template: obj.template };
    }
    return { kind: 'text' };
  }

  // Permission gate (D11, fail-closed): `perms` is
  // {resolved:boolean, can:function(action), canSee:function(page)}.
  // Unresolved permissions (myPermissions === null) refuse — can()
  // fails OPEN while unresolved, so the gate must not call it alone.
  function permissionGate(action, perms) {
    var p = perms || {};
    if (!p.resolved) return { ok: false, reason: 'permissions-unresolved' };
    var entry = ALLOWLIST[action];
    if (!entry) return { ok: false, reason: 'not-allowed' };
    if (entry.page) {
      if (typeof p.canSee !== 'function' || !p.canSee(entry.page)) return { ok: false, reason: 'no-page-access' };
      return { ok: true };
    }
    if (typeof p.can !== 'function' || !p.can(entry.permission)) return { ok: false, reason: 'no-permission' };
    return { ok: true };
  }

  // Full validation, in the draft's order (§7.3t):
  // (1) schema — done by parseActionReply; (2) allowlist — same;
  // (3) id equals the actually selected row; (4) the new state is
  // allowed by ORDER_TRANSITIONS from the state read at confirm time
  // (TOCTOU — ctx.currentStatus); (5) amounts from local calc/human
  // confirm (qty >= reserved, ctx.reserved); (6) permission gate;
  // (7) whatsapp template in the catalog (ctx.templates).
  // Returns {ok:true, via} or {ok:false, reason}. `via` is
  // 'return-request' when to === 'returned' (never a direct status
  // change — cross-draft contract with Item 4).
  function validateAction(parsed, ctx) {
    var c = ctx || {};
    if (!parsed || parsed.kind !== 'action') return { ok: false, reason: 'not-an-action' };
    if (c.selectedId != null && parsed.id !== c.selectedId) return { ok: false, reason: 'wrong-id' };
    if (parsed.action === 'order.setStatus') {
      if (!transitionAllowed(c.currentStatus, parsed.to)) return { ok: false, reason: 'transition-denied' };
      var gate = permissionGate(parsed.action, c.permissions);
      if (!gate.ok) return gate;
      if (parsed.to === 'returned') return { ok: true, via: 'return-request' };
      return { ok: true, via: 'direct' };
    }
    if (parsed.action === 'stock.setQty') {
      if (c.reserved != null && parsed.qty < c.reserved) return { ok: false, reason: 'below-reserved' };
      var gate2 = permissionGate(parsed.action, c.permissions);
      if (!gate2.ok) return gate2;
      return { ok: true, via: 'direct' };
    }
    if (parsed.action === 'whatsapp.draft') {
      var gate3 = permissionGate(parsed.action, c.permissions);
      if (!gate3.ok) return gate3;
      var catalog = (c.templates && c.templates.templates) || c.templates || {};
      if (!catalog[parsed.template]) return { ok: false, reason: 'unknown-template' };
      return { ok: true, via: 'direct' };
    }
    return { ok: false, reason: 'not-allowed' };
  }

  // ---- WhatsApp draft (J3 / §7.3t) ----
  // Placeholders are filled BY CODE from local data only:
  // {{name}} from the order itself (customerName), {{orderId}} as the
  // short id the app shows customers (last 6 chars), {{amount}} from
  // loadCodDebts().find(x => x.orderId === orderId) then `remaining`
  // — read-only, never syncCodDebts(). No invoice for the order →
  // the draft is refused (never filled with undefined).
  function buildWhatsappDraft(templateId, order, deps) {
    var d = deps || {};
    var catalog = (d.catalog && d.catalog.templates) || d.catalog || {};
    var tpl = catalog[templateId];
    if (!tpl) return { ok: false, reason: 'unknown-template' };
    var o = order || {};
    var values = {
      name: '',
      orderId: String(o.id || '').slice(-6),
      amount: '',
    };
    try {
      if (typeof globalThis !== 'undefined' && typeof globalThis.whatsappCustomerName === 'function') {
        values.name = globalThis.whatsappCustomerName(o);
      } else {
        values.name = String((o.customerName || (o.customer && o.customer.name)) || '').trim() || 'عميلنا العزيز';
      }
    } catch (e) { values.name = 'عميلنا العزيز'; }
    if (tpl.text.indexOf('{{amount}}') !== -1) {
      var load = d.loadCodDebts;
      if (typeof load !== 'function') {
        try {
          if (typeof globalThis !== 'undefined' && typeof globalThis.loadCodDebts === 'function') load = globalThis.loadCodDebts;
        } catch (e) {}
      }
      if (typeof load !== 'function') return { ok: false, reason: 'no-invoice' };
      var inv = null;
      try { inv = (load() || []).find(function (x) { return x && x.orderId === o.id; }) || null; } catch (e) { inv = null; }
      if (!inv || inv.remaining == null) return { ok: false, reason: 'no-invoice' };
      values.amount = String(inv.remaining);
    }
    var text = String(tpl.text || '');
    text = text.split('{{name}}').join(values.name);
    text = text.split('{{orderId}}').join(values.orderId);
    text = text.split('{{amount}}').join(values.amount);
    return { ok: true, text: text, templateId: templateId, orderId: o.id || '' };
  }

  // wa.me URL for a locally built draft text (NOT the status-based
  // whatsappUrlFor — that one builds its own message). The phone is
  // validated by the existing orderWhatsAppPhone; no valid primary
  // phone → null (no link at all).
  function buildWhatsappOpenUrl(order, text) {
    var phone = null;
    try {
      if (typeof globalThis !== 'undefined' && typeof globalThis.orderWhatsAppPhone === 'function') {
        phone = globalThis.orderWhatsAppPhone(order);
      }
    } catch (e) { phone = null; }
    if (!phone) return null;
    if ((order && order.status) === 'expired') return null;
    return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(text);
  }

  // ---- Confirm card state (TOCTOU + idempotency, §7.3t) ----
  // The idempotency key lives in-memory in the renderer, keyed by
  // card id; a double confirm executes once.
  var _cardSeq = 0;
  function createConfirmCard(action, display) {
    _cardSeq++;
    return {
      cardId: 'ai-card-' + Date.now().toString(36) + '-' + _cardSeq,
      action: action,
      display: display || null,
      executed: false,
      createdAt: Date.now(),
    };
  }

  function claimConfirmCard(card) {
    if (!card || card.executed) return { ok: false, reason: 'already-executed' };
    card.executed = true;
    return { ok: true };
  }

  // ---- Intent classifier (§7.3h) ----
  // Local keyword matching on a fixed list — never the model. Used
  // only for the ai.request diagnostics event (intent label + prompt
  // length in numbers, no IDs, no context).
  var INTENT_KEYWORDS = [
    { intent: 'settings', re: /إعداد|رسوم|توصيل.*مجاني|حد.*توصيل/ },
    { intent: 'debts', re: /ديون|دين|آجل|مستحق|مديون/ },
    { intent: 'products', re: /منتج|مخزون|يخلص|خلص|ناقص.*مخزون/ },
    { intent: 'orders', re: /طلب|فاتورة|شحن|توصيل/ },
  ];

  function classifyIntent(question) {
    var q = String(question || '');
    for (var i = 0; i < INTENT_KEYWORDS.length; i++) {
      if (INTENT_KEYWORDS[i].re.test(q)) return INTENT_KEYWORDS[i].intent;
    }
    return 'general';
  }

  return {
    ORDER_STATUSES: ORDER_STATUSES,
    ORDER_TRANSITIONS_MIRROR: ORDER_TRANSITIONS_MIRROR,
    ALLOWLIST: ALLOWLIST,
    getTransitions: getTransitions,
    transitionAllowed: transitionAllowed,
    parseActionReply: parseActionReply,
    permissionGate: permissionGate,
    validateAction: validateAction,
    buildWhatsappDraft: buildWhatsappDraft,
    buildWhatsappOpenUrl: buildWhatsappOpenUrl,
    createConfirmCard: createConfirmCard,
    claimConfirmCard: claimConfirmCard,
    classifyIntent: classifyIntent,
  };
});
