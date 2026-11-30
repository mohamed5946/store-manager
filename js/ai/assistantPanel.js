// Store Manager 1.1.9 — Item 6 (Gemini assistant): the drawer panel.
// Drawer from the LEFT, non-modal (D1); sidebar entry + Alt+A (D2);
// day summary hosted here, rendered by dailyBrief.js (thin renderer
// over computeTodayTasks + todayOrders — M1); context chip (page +
// selected row, last 6 chars); quick chips per page; chat log (last
// 50, redacted, in-memory by default — gate 6-c); confirm cards for
// level-2 writes (D15 + TOCTOU + idempotency); honest local mode (D8).
// Model output is rendered as TEXT ONLY (textContent — D9); the CSP
// (§7.0) is the second line of defence. All buttons are wired with
// addEventListener (zero inline handlers, zero dead buttons).
// Classic script (renderer only). Exposed as window.AiPanel for
// tests + as globals openAssistant / closeAssistant /
// isAiDrawerOpen / setAiSelectedRow for core.js and the row hooks.
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') {
    window.AiPanel = api;
    window.openAssistant = api.openAssistant;
    window.closeAssistant = api.closeAssistant;
    window.toggleAssistant = api.toggleAssistant;
    window.isAiDrawerOpen = api.isAiDrawerOpen;
    window.setAiSelectedRow = api.setAiSelectedRow;
    window.refreshAiContext = api.refreshContextChip;
  }
  if (typeof root !== 'undefined' && root !== null && typeof window === 'undefined') root.AiPanel = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Nav key -> guide pageId (§7.3c mapping table). The JSON side of
  // this table is guarded by test/ai-guide.test.js; this copy is the
  // renderer's lookup for chips + local answers.
  var NAV_TO_GUIDE = { orders: 'orders', inventory: 'products', customers: 'customers', debts: 'debts', settings: 'settings' };
  var GUIDE_PAGE_NAMES = { orders: 'الطلبات', products: 'المنتجات', customers: 'العملاء', debts: 'الديون', settings: 'الإعدادات' };
  var GUIDE_QUICK = {
    orders: ['لخّص الطلبات الجديدة', 'إيه المتأخر؟'],
    products: ['إيه اللي قرب يخلص؟'],
    customers: ['مين أكتر عميل عنده طلبات؟'],
    debts: ['مين عليه أكتر ديون؟'],
    settings: ['اشرح لي إعدادات التوصيل'],
  };
  // One-line local summaries (for offline answers). The full guide
  // goes to the model via main; these are UI strings only.
  var GUIDE_SUMMARIES = {
    orders: 'صفحة الطلبات: كل طلب ليه حالة (جديد، مقبول، قيد التجهيز، جاهز، في الطريق، تم التوصيل، ملغي، منتهي، مرتجع). النقل بين الحالات من القايمة المنسدلة في صف الطلب. الاسترجاع ليه مهلة 14 يوم من التوصيل.',
    products: 'صفحة المنتجات: كل منتج ليه اسم وسعر بيع ومخزون وحد تنبيه. المنتجات اللي مخزونها أقل من الحد بتظهر في لوحة التحكم. المساعد مبيغيّرش أسعار.',
    customers: 'صفحة العملاء: كل عميل ليه ملف فيه طلباته وديونه. الملف بيتفتح بالضغط على اسم العميل.',
    debts: 'صفحة الديون: فواتير البيع الآجلة وديون الدفع عند الاستلام. تسجيل السداد بيتم يدويًا من الصفحة — المساعد مبيسجّلش سداد.',
    settings: 'صفحة الإعدادات: بيانات الشركة، حد تنبيه المخزون، رسوم التوصيل، محافظات التوصيل، النسخ الاحتياطي، وقسم المساعد الذكي. المساعد هنا بيشرح وبينقّل بس — مبيغيّرش أي قيمة إعدادات. لكن المساعد عمومًا يقدر يغيّر حالة طلب أو مخزون (بتأكيدك) من صفحاتهم.',
  };
  var LOCAL_TAG = 'وضع محلي — إجابة من الدليل، من غير نموذج';
  var NEEDS_CONNECTION = 'ده محتاج اتصال — جرّب لما النت يرجع.';

  var drawerOpen = false;
  var history = []; // [{role:'user'|'assistant'|'local', text, at}] — redacted, max 50
  var selectedRow = null; // {kind:'order'|'product'|'customer'|'debt', id}
  var includeRow = true;
  var probeState = null; // 'ok' | 'no-key' | 'offline' | 'unauthorized' | 'error' | null
  var probeInFlight = false;
  var pendingCards = {}; // cardId -> card (confirm cards awaiting a decision)

  function $(id) {
    try { return document.getElementById(id); } catch (e) { return null; }
  }

  function redact() {
    try {
      if (typeof window !== 'undefined' && window.AiRedact) return window.AiRedact;
      if (typeof globalThis !== 'undefined' && globalThis.AiRedact) return globalThis.AiRedact;
    } catch (e) {}
    return null;
  }

  function actions() {
    try {
      if (typeof window !== 'undefined' && window.AiActions) return window.AiActions;
      if (typeof globalThis !== 'undefined' && globalThis.AiActions) return globalThis.AiActions;
    } catch (e) {}
    return null;
  }

  function brief() {
    try {
      if (typeof window !== 'undefined' && window.AiDailyBrief) return window.AiDailyBrief;
      if (typeof globalThis !== 'undefined' && globalThis.AiDailyBrief) return globalThis.AiDailyBrief;
    } catch (e) {}
    return null;
  }

  function logAi(event, detail) {
    try {
      if (typeof logActivity === 'function') logActivity(event, detail || '', { category: 'general' });
    } catch (e) {}
  }

  function displayId(id) { return String(id || '').slice(-6); }

  function currentPageNavKey() {
    try {
      if (typeof currentPageId === 'function') { var p = currentPageId(); if (p) return p; }
    } catch (e) {}
    try {
      var pg = document.querySelector('.pg:not(.hidden)');
      if (pg && pg.id) return String(pg.id).replace(/^pg-/, '');
    } catch (e) {}
    return 'dashboard';
  }

  function currentGuidePageId() {
    return NAV_TO_GUIDE[currentPageNavKey()] || null;
  }

  function aiEnabled() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem('sb_ai_enabled') === '0') return false;
    } catch (e) {}
    return true;
  }

  function persistHistory() {
    try {
      if (typeof localStorage !== 'undefined') return localStorage.getItem('sb_ai_persist_history') === '1';
    } catch (e) {}
    return false;
  }

  function getFreshIdToken() {
    try {
      if (typeof firebase !== 'undefined' && firebase.auth) {
        var user = firebase.auth().currentUser;
        if (user && typeof user.getIdToken === 'function') return user.getIdToken();
      }
    } catch (e) {}
    return Promise.resolve(null);
  }

  function getMyUid() {
    try {
      if (typeof window !== 'undefined' && window.StoreFB && window.StoreFB.state && window.StoreFB.state.user) {
        return window.StoreFB.state.user.uid || null;
      }
    } catch (e) {}
    return null;
  }

  function myPerms() {
    try {
      if (typeof getMyPermissions === 'function') {
        var p = getMyPermissions();
        return { resolved: p !== null, can: function (a) { return typeof can === 'function' ? can(a) : false; }, canSee: function (pg) { return typeof canSee === 'function' ? canSee(pg) : false; } };
      }
    } catch (e) {}
    return { resolved: false, can: function () { return false; }, canSee: function () { return false; } };
  }

  // ---- History (redacted, max 50) ----
  function addMessage(role, text) {
    var r = redact();
    var clean = r ? r.redactText(text) : String(text || '');
    history.push({ role: role, text: clean, at: new Date().toISOString() });
    if (history.length > 50) history = history.slice(-50);
    renderHistory();
    saveHistoryToFile();
    return clean;
  }

  function getHistory() { return history.slice(); }

  function saveHistoryToFile() {
    try {
      if (!persistHistory()) return;
      if (typeof window !== 'undefined' && window.api && typeof window.api.aiHistory === 'function') {
        window.api.aiHistory({ op: 'save', messages: history }).catch(function () {});
      }
    } catch (e) {}
  }

  function loadHistoryFromFile() {
    try {
      if (typeof window !== 'undefined' && window.api && typeof window.api.aiHistory === 'function') {
        return window.api.aiHistory({ op: 'load' }).then(function (res) {
          if (res && Array.isArray(res.messages)) {
            history = res.messages.slice(-50);
            renderHistory();
          }
        }).catch(function () {});
      }
    } catch (e) {}
    return Promise.resolve();
  }

  function clearHistory() {
    history = [];
    renderHistory();
    try {
      if (typeof window !== 'undefined' && window.api && typeof window.api.aiHistory === 'function') {
        window.api.aiHistory({ op: 'clear' }).catch(function () {});
      }
    } catch (e) {}
    try { if (typeof toast === 'function') toast('السجل اتمسح'); } catch (e) {}
  }

  // ---- Rendering ----
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function renderHistory() {
    var log = $('aiChatLog');
    if (!log) return;
    while (log.firstChild) log.removeChild(log.firstChild);
    history.forEach(function (m) {
      var div = el('div', 'ai-msg ai-msg-' + m.role, m.text);
      log.appendChild(div);
    });
    try { log.scrollTop = log.scrollHeight; } catch (e) {}
  }

  function renderBrief() {
    var host = $('aiBriefHost');
    var b = brief();
    if (!host || !b) return;
    var data = null;
    try {
      var tasks = null;
      if (typeof computeTodayTasks === 'function') tasks = computeTodayTasks().tasks;
      var todayCount = 0;
      if (typeof td === 'function' && typeof orders !== 'undefined') {
        todayCount = b.countTodayOrders(orders, td());
      }
      data = b.buildDailyBriefData({ tasks: tasks || {}, todayOrdersCount: todayCount });
    } catch (e) { data = null; }
    if (!data) { host.textContent = ''; return; }
    b.renderDailyBrief(host, data, function (page) {
      try { if (typeof nav === 'function') nav(page); } catch (e) {}
    });
  }

  function renderContextChip() {
    var host = $('aiContextChip');
    if (!host) return;
    while (host.firstChild) host.removeChild(host.firstChild);
    var pageId = currentGuidePageId();
    var chip = el('div', 'ai-ctx');
    var label = el('span', 'ai-ctx-label', 'السياق: ' + (GUIDE_PAGE_NAMES[pageId] || 'لوحة التحكم'));
    chip.appendChild(label);
    if (selectedRow) {
      var rowLabel = el('span', 'ai-ctx-row', ' • ' + rowKindLabel(selectedRow.kind) + ' #' + displayId(selectedRow.id));
      chip.appendChild(rowLabel);
      var x = el('button', 'ai-ctx-x', '✕');
      x.type = 'button';
      x.title = 'إزالة سياق الصف المحدد';
      x.addEventListener('click', function () { clearSelectedRow(); });
      chip.appendChild(x);
      var cbx = el('label', 'cbx ai-ctx-inc');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = includeRow;
      cb.addEventListener('change', function () { includeRow = !!cb.checked; });
      var box = el('span', 'cbx-box', '✓');
      var txt = el('span', null, 'ضمّن العنصر المحدد');
      cbx.appendChild(cb);
      cbx.appendChild(box);
      cbx.appendChild(txt);
      chip.appendChild(cbx);
    }
    host.appendChild(chip);
  }

  function rowKindLabel(kind) {
    return { order: 'طلب', product: 'منتج', customer: 'عميل', debt: 'دين' }[kind] || 'عنصر';
  }

  function renderChips() {
    var host = $('aiChips');
    if (!host) return;
    while (host.firstChild) host.removeChild(host.firstChild);
    var pageId = currentGuidePageId();
    var qs = GUIDE_QUICK[pageId] || GUIDE_QUICK.orders;
    qs.forEach(function (q) {
      var chip = el('button', 'ai-chip', q);
      chip.type = 'button';
      var needsNet = probeState === 'offline';
      if (needsNet) {
        chip.disabled = false; // not a dead button: the click explains why
        chip.classList.add('ai-chip-offline');
        chip.title = 'محتاج اتصال';
      }
      chip.addEventListener('click', function () { sendQuestion(q); });
      host.appendChild(chip);
    });
  }

  function setStatus(text, state) {
    var line = $('aiStatusLine');
    if (line) line.textContent = text;
    updateStatusDot(state || 'unknown');
  }

  function updateStatusDot(state) {
    var dot = $('aiStatusDot');
    if (dot) {
      dot.style.background = (state === 'ready') ? 'var(--grn)' : 'var(--t3)';
      dot.title = state === 'ready' ? 'جاهز' : 'مش جاهز';
    }
  }

  // ---- Probe (renderer triggers; main caches once per session) ----
  function probe() {
    // A concurrent caller waits on the SAME probe — never on a stale
    // cached state (a stale null would read as "online").
    if (probeInFlight) return probeInFlight;
    if (typeof window === 'undefined' || !window.api || typeof window.api.aiProbe !== 'function') {
      probeState = 'offline';
      return Promise.resolve(probeState);
    }
    probeInFlight = window.api.aiProbe().then(function (res) {
      probeState = (res && res.state) || 'offline';
      return probeState;
    }).catch(function () {
      probeState = 'offline';
      return probeState;
    }).finally(function () { probeInFlight = null; });
    return probeInFlight;
  }

  function refreshStatus() {
    if (!aiEnabled()) {
      setStatus('المساعد متوقف — فعّله من الإعدادات ← المساعد الذكي', 'off');
      return Promise.resolve('off');
    }
    return probe().then(function (state) {
      if (state === 'ok') setStatus('جاهز', 'ready');
      else if (state === 'no-key') setStatus('المساعد مش متفعل — فعّله من الإعدادات ← المساعد الذكي', 'no-key');
      else if (state === 'offline') setStatus('مفيش اتصال — الوضع المحلي شغال', 'offline');
      else if (state === 'unauthorized') setStatus('المفتاح غلط — راجعه في الإعدادات', 'unauthorized');
      else setStatus('Gemini مش بيرد دلوقتي — جرّب تاني بعد شوية', 'error');
      renderChips();
      return state;
    });
  }

  // ---- Local mode (D8): honest, labelled, template-based ----
  function localAnswer(question, pageId, deps) {
    var q = String(question || '');
    var d = deps || {};
    var b = brief();
    // New orders today (local count).
    if (/(طلب|طلبات).*جديد|جديد.*طلب|إيه الجديد/.test(q)) {
      var n = 0;
      try {
        if (b && typeof d.countTodayOrders === 'function') n = d.countTodayOrders(d.orders || [], d.todayStr || '');
        else if (b && typeof orders !== 'undefined' && typeof td === 'function') n = b.countTodayOrders(orders, td());
      } catch (e) {}
      return { text: 'النهاردة فيه ' + n + ' طلب جديد.', tag: 'local' };
    }
    // Low stock (local list — names shown to the user only, never sent).
    if (/مخزون|يخلص|قرب يخلص/.test(q)) {
      var items = [];
      try {
        var feed = (typeof d.feedProducts !== 'undefined') ? d.feedProducts
          : (typeof buildUnifiedFeed === 'function' ? (buildUnifiedFeed() || {}).products : (typeof products !== 'undefined' ? products : []));
        var limit = (typeof cfg !== 'undefined' && cfg && cfg.lowStockLimit) || 5;
        items = (feed || []).filter(function (p) { return p && (p.stock || 0) <= limit; })
          .slice(0, 5).map(function (p) { return (p.name || 'منتج') + ' (' + (p.stock || 0) + ')'; });
      } catch (e) {}
      if (!items.length) return { text: 'مفيش منتجات مخزونها أقل من الحد دلوقتي.', tag: 'local' };
      return { text: 'اللي قرب يخلص: ' + items.join('، ') + '.', tag: 'local' };
    }
    // Biggest debtors (local ledger — read-only).
    if (/ديون|مين عليه|أكبر ديون|مستحق/.test(q)) {
      var rows = [];
      try {
        var load = d.loadCodDebts || (typeof loadCodDebts === 'function' ? loadCodDebts : null);
        if (load) {
          rows = (load() || []).filter(function (x) { return x && (x.remaining || 0) > 0; })
            .sort(function (a, b) { return (b.remaining || 0) - (a.remaining || 0); })
            .slice(0, 3).map(function (x) { return (x.customerName || x.name || 'عميل') + ' — ' + (x.remaining || 0) + ' ج.م'; });
        }
      } catch (e) {}
      if (!rows.length) return { text: 'مفيش ديون مستحقة دلوقتي.', tag: 'local' };
      return { text: 'أكتر ديون مستحقة: ' + rows.join('، ') + '.', tag: 'local' };
    }
    // Guide explanation for the current page.
    if (/اشرح|إيه ده|إعدادات/.test(q) && pageId && GUIDE_SUMMARIES[pageId]) {
      return { text: GUIDE_SUMMARIES[pageId], tag: 'local' };
    }
    // Navigation request.
    var navMatch = q.match(/افتح (صفحة )?(.+)/);
    if (navMatch) {
      var want = navMatch[2].trim();
      var target = null;
      if (/طلبات/.test(want)) target = 'orders';
      else if (/منتجات|مخزون/.test(want)) target = 'inventory';
      else if (/عملاء/.test(want)) target = 'customers';
      else if (/ديون/.test(want)) target = 'debts';
      else if (/إعدادات/.test(want)) target = 'settings';
      if (target) {
        try { if (typeof nav === 'function') nav(target); } catch (e) {}
        return { text: 'فتحت صفحة ' + (GUIDE_PAGE_NAMES[NAV_TO_GUIDE[target]] || target) + '.', tag: 'local' };
      }
    }
    return { text: NEEDS_CONNECTION, tag: 'needs-connection' };
  }

  // ---- Ask payload (redacted before send) ----
  function buildAskPayload(question, pageId) {
    var r = redact();
    var cleanQ = r ? r.redactText(question) : String(question || '');
    var context = { kind: 'none', data: {} };
    if (includeRow && selectedRow) {
      var row = findSelectedRow(selectedRow);
      if (r) context = r.buildContext(selectedRow.kind, row, rowStats(selectedRow, row));
    }
    var hist = history.slice(-4).map(function (m) { return { role: m.role, text: m.text }; });
    return {
      question: cleanQ,
      context: context,
      pageId: pageId,
      history: hist,
      persistHistory: persistHistory(),
    };
  }

  function findSelectedRow(sel) {
    if (!sel) return null;
    try {
      if (sel.kind === 'order' && typeof storeOrders !== 'undefined') {
        return (storeOrders || []).find(function (x) { return x && x.id === sel.id; }) || null;
      }
      if (sel.kind === 'product' && typeof storeProducts !== 'undefined') {
        return (storeProducts || []).find(function (x) { return x && x.id === sel.id; }) || null;
      }
      if (sel.kind === 'product' && typeof products !== 'undefined') {
        return (products || []).find(function (x) { return x && x.id === sel.id; }) || null;
      }
      if (sel.kind === 'customer' && typeof customers !== 'undefined') {
        return (customers || []).find(function (x) { return x && x.id === sel.id; }) || null;
      }
    } catch (e) {}
    return null;
  }

  function rowStats(sel, row) {
    if (!sel || sel.kind !== 'customer' || !row) return null;
    try {
      var list = (typeof storeOrders !== 'undefined' ? storeOrders : []).concat(typeof orders !== 'undefined' ? orders : []);
      var count = list.filter(function (o) { return o && (o.customerPhone === row.phone || o.customerName === row.name); }).length;
      var debts = 0;
      if (typeof loadCodDebts === 'function') {
        debts = loadCodDebts().filter(function (x) { return x && (x.remaining || 0) > 0; }).length;
      }
      return { orderCount: count, totalDebts: debts };
    } catch (e) { return null; }
  }

  // ---- Send ----
  function sendQuestion(text) {
    var input = $('aiQuestionInput');
    var q = String(text != null ? text : (input ? input.value : '')).trim();
    if (!q) return Promise.resolve(null);
    if (input) input.value = '';
    var A = actions();
    var r = redact();
    var redacted = r ? r.redactTextDetailed(q) : { text: q, count: 0 };
    if (redacted.count > 0) logAi('ai.redaction.applied', 'fields=' + redacted.count);
    addMessage('user', redacted.text);
    var intent = A ? A.classifyIntent(q) : 'general';
    logAi('ai.request', 'intent=' + intent + ' len=' + redacted.text.length);
    var pageId = currentGuidePageId() || 'orders';

    // Permission gate on QUESTIONS (D11): refuse questions about a
    // page the member cannot see. Fail CLOSED while permissions are
    // unresolved (Goldfish M1): team.js canSee() fails OPEN on a null
    // myPermissions, so the gate must check `resolved` first — the
    // same pattern as the action gate in actions.js (permissionGate).
    if (pageId) {
      var perms = myPerms();
      var navKey = Object.keys(NAV_TO_GUIDE).find(function (k) { return NAV_TO_GUIDE[k] === pageId; }) || pageId;
      if (!perms.resolved || !perms.canSee(navKey)) {
        var msg = 'الصفحة دي مش من الصفحات المتاحة لدورك.';
        addMessage('assistant', msg);
        logAi('ai.action.rejected', 'question page=' + pageId);
        return Promise.resolve({ kind: 'refused', reason: 'no-page-access' });
      }
    }

    if (!aiEnabled()) {
      addMessage('assistant', 'المساعد متوقف — فعّله من الإعدادات ← المساعد الذكي');
      return Promise.resolve({ kind: 'refused', reason: 'disabled' });
    }

    return refreshStatus().then(function (state) {
      if (state === 'offline' || state === 'error') {
        var ans = localAnswer(q, pageId);
        addMessage('local', ans.text);
        if (state === 'offline') logAi('ai.offline.detected', 'probe=offline');
        return { kind: 'local', text: ans.text };
      }
      if (state === 'no-key' || state === 'unauthorized' || state === 'off') {
        addMessage('assistant', state === 'no-key'
          ? 'المساعد مش متفعل — فعّله من الإعدادات ← المساعد الذكي'
          : 'المفتاح غلط — راجعه في الإعدادات');
        return { kind: 'refused', reason: state };
      }
      // Online: ask the model.
      var payload = buildAskPayload(q, pageId);
      var t0 = Date.now();
      return window.api.aiAsk(payload).then(function (res) {
        if (!res || !res.ok) {
          var kind = (res && res.kind) || 'error';
          var errMsg = errorMessageAr(kind, res);
          addMessage('assistant', errMsg);
          logAi('ai.error', 'kind=' + kind);
          // A fetch failure after a good probe is still local mode.
          if (kind === 'offline' || kind === 'network') {
            probeState = 'offline';
            setStatus('مفيش اتصال — الوضع المحلي شغال', 'offline');
          }
          return { kind: 'error', errorKind: kind };
        }
        var ms = Date.now() - t0;
        logAi('ai.response', 'ms=' + ms + (res.usage && res.usage.totalTokens != null ? ' tokens=' + res.usage.totalTokens : ''));
        return handleModelReply(res.text || '', { selectedId: selectedRow ? selectedRow.id : null });
      }).catch(function (e) {
        addMessage('assistant', 'Gemini مش بيرد دلوقتي — جرّب تاني بعد شوية');
        logAi('ai.error', 'kind=network');
        return { kind: 'error', errorKind: 'network' };
      });
    });
  }

  function errorMessageAr(kind, res) {
    if (kind === 'unauthorized') return 'المفتاح غلط أو اتلغى — راجعه في AI Studio وحطه تاني';
    if (kind === 'rate-limited') return 'الحد المجاني خلص — جرّب بعد شوية';
    if (kind === 'timeout') return 'Gemini مش بيرد دلوقتي — جرّب تاني بعد شوية';
    if (kind === 'offline' || kind === 'network') return 'مفيش اتصال — جرّب لما النت يرجع';
    if (kind === 'no-key') return 'المساعد مش متفعل — فعّله من الإعدادات ← المساعد الذكي';
    if (kind === 'disabled') return 'المساعد متوقف — فعّله من الإعدادات ← المساعد الذكي';
    if (res && res.error) return String(res.error);
    return 'حصل خطأ — جرّب تاني بعد شوية';
  }

  // ---- Model reply: text, refusal, or confirm card ----
  function handleModelReply(text, opts) {
    var A = actions();
    var o = opts || {};
    if (!A) { addMessage('assistant', text); return { kind: 'text' }; }
    var parsed = A.parseActionReply(text);
    if (parsed.kind === 'text') {
      addMessage('assistant', text);
      return { kind: 'text' };
    }
    if (parsed.kind === 'forbidden') {
      addMessage('assistant', 'مقدرش أعمل ده من المساعد — ' + forbiddenAlternative(parsed.action));
      logAi('ai.action.rejected', 'action=' + parsed.action);
      return { kind: 'forbidden', action: parsed.action };
    }
    if (parsed.kind === 'invalid') {
      addMessage('assistant', 'الفعل المقترح مش مكتمل — جرّب تصيغ الطلب تاني أو اعمله يدويًا من الصفحة.');
      logAi('ai.action.rejected', 'action=' + parsed.action + ' invalid');
      return { kind: 'invalid', action: parsed.action };
    }
    // A well-formed level-2 action: validate against live state,
    // then show the confirm card (no execution before confirm).
    var ctx = buildValidateCtx(parsed);
    var v = A.validateAction(parsed, ctx);
    if (!v.ok) {
      addMessage('assistant', validateReasonAr(v.reason));
      logAi('ai.action.rejected', 'action=' + parsed.action + ' ' + v.reason);
      return { kind: 'rejected', reason: v.reason };
    }
    logAi('ai.action.proposed', 'action=' + parsed.action + ' #' + displayId(parsed.id));
    showConfirmCard(parsed, v.via);
    return { kind: 'action', action: parsed.action, via: v.via };
  }

  function forbiddenAlternative(action) {
    if (action && action.indexOf('delete') !== -1) return 'الحذف من زرار الحذف في الصفحة نفسها.';
    if (action && (action.indexOf('Price') !== -1 || action.indexOf('price') !== -1)) return 'تغيير السعر يدوي من صفحة المنتجات.';
    if (action && action.indexOf('Payment') !== -1) return 'تسجيل السداد يدوي من صفحة الديون.';
    return 'اعمله يدويًا من الصفحة نفسها.';
  }

  function validateReasonAr(reason) {
    if (reason === 'wrong-id') return 'العنصر المحدد اتغير — حدد الصف تاني وجرّب.';
    if (reason === 'transition-denied') return 'النقلة دي مش مسموحة من الحالة الحالية.';
    if (reason === 'below-reserved') return 'الكمية أقل من الكمية المحجوزة — قلّل الحجز الأول أو زوّد المخزون.';
    if (reason === 'no-permission') return 'الصلاحية دي مش متاحة لدورك.';
    if (reason === 'permissions-unresolved') return 'الصلاحيات لسه متحلتش — استنى ثواني وجرّب تاني.';
    if (reason === 'unknown-template') return 'قالب الرسالة ده مش موجود.';
    if (reason === 'no-page-access') return 'الصفحة دي مش من الصفحات المتاحة لدورك.';
    return 'مقدرش أنفذ الفعل ده دلوقتي.';
  }

  function buildValidateCtx(parsed) {
    var ctx = {
      selectedId: selectedRow ? selectedRow.id : null,
      currentStatus: null,
      reserved: 0,
      permissions: myPerms(),
      templates: null,
    };
    try {
      if (typeof window !== 'undefined' && window.AiWhatsappTemplates) ctx.templates = window.AiWhatsappTemplates;
    } catch (e) {}
    if (parsed.action === 'order.setStatus') {
      var row = findSelectedRow(selectedRow);
      ctx.currentStatus = row ? (row.status || 'new') : null;
    }
    if (parsed.action === 'stock.setQty') {
      try {
        if (typeof storeInventoryMap !== 'undefined' && storeInventoryMap && storeInventoryMap[parsed.id]) {
          ctx.reserved = storeInventoryMap[parsed.id].reserved || 0;
        }
      } catch (e) {}
    }
    return ctx;
  }

  // ---- Confirm card ----
  function showConfirmCard(parsed, via) {
    var A = actions();
    var host = $('aiConfirmHost');
    if (!host || !A) return null;
    var card = A.createConfirmCard(parsed, null);
    pendingCards[card.cardId] = card;
    var box = el('div', 'ai-confirm');
    var title = el('div', 'ai-confirm-title', confirmTitle(parsed));
    var body = el('div', 'ai-confirm-body', confirmBody(parsed));
    var row = el('div', 'ai-confirm-btns');
    var okBtn = el('button', 'btn btn-p btn-sm', 'تأكيد');
    okBtn.type = 'button';
    var cancelBtn = el('button', 'btn btn-g btn-sm', 'إلغاء');
    cancelBtn.type = 'button';
    okBtn.addEventListener('click', function () { confirmCard(card.cardId, okBtn); });
    cancelBtn.addEventListener('click', function () {
      delete pendingCards[card.cardId];
      logAi('ai.action.rejected', 'action=' + parsed.action + ' cancelled');
      box.remove();
    });
    row.appendChild(okBtn);
    row.appendChild(cancelBtn);
    box.appendChild(title);
    box.appendChild(body);
    box.appendChild(row);
    host.appendChild(box);
    return card.cardId;
  }

  function confirmTitle(parsed) {
    if (parsed.action === 'order.setStatus') return 'تغيير حالة طلب #' + displayId(parsed.id);
    if (parsed.action === 'stock.setQty') return 'تحديث مخزون #' + displayId(parsed.id);
    if (parsed.action === 'whatsapp.draft') return 'تجهيز رسالة واتساب #' + displayId(parsed.id);
    return 'تأكيد الفعل';
  }

  function confirmBody(parsed) {
    if (parsed.action === 'order.setStatus') {
      var row = findSelectedRow(selectedRow);
      var from = row ? (row.status || 'new') : '؟';
      if (parsed.to === 'returned') return from + ' ← طلب استرجاع (بموافقة من قايمة المرتجع)';
      return from + ' ← ' + parsed.to;
    }
    if (parsed.action === 'stock.setQty') {
      var row2 = findSelectedRow(selectedRow);
      var cur = row2 ? (row2.stock || 0) : '؟';
      return 'المخزون الحالي: ' + cur + ' ← الجديد: ' + parsed.qty;
    }
    if (parsed.action === 'whatsapp.draft') return 'قالب: ' + parsed.template;
    return '';
  }

  function confirmCard(cardId, okBtn) {
    var A = actions();
    var card = pendingCards[cardId];
    if (!card || !A) return Promise.resolve({ ok: false, reason: 'no-card' });
    if (okBtn) okBtn.disabled = true; // idempotency: the button locks on first press
    var claim = A.claimConfirmCard(card);
    if (!claim.ok) return Promise.resolve({ ok: false, reason: claim.reason });
    logAi('ai.action.confirmed', 'action=' + card.action.action + ' #' + displayId(card.action.id));
    // TOCTOU: re-validate against the state read NOW.
    var ctx = buildValidateCtx(card.action);
    var v = A.validateAction(card.action, ctx);
    if (!v.ok) {
      addMessage('assistant', validateReasonAr(v.reason));
      logAi('ai.action.rejected', 'action=' + card.action.action + ' ' + v.reason + ' (toctou)');
      removeCardBox(cardId);
      return Promise.resolve({ ok: false, reason: v.reason });
    }
    return executeConfirmed(card.action, v.via).then(function (res) {
      removeCardBox(cardId);
      return res;
    });
  }

  function removeCardBox(cardId) {
    delete pendingCards[cardId];
    var host = $('aiConfirmHost');
    if (host) { while (host.firstChild) host.removeChild(host.firstChild); }
  }

  function hasPendingOutbox(orderId) {
    try {
      var outbox = null;
      if (typeof storeCache !== 'undefined' && storeCache && Array.isArray(storeCache.outbox)) outbox = storeCache.outbox;
      else if (typeof outbox !== 'undefined' && Array.isArray(outbox)) outbox = outbox;
      if (!outbox) return false;
      return outbox.some(function (e) { return e && (e.orderId === orderId || e.id === orderId); });
    } catch (e) { return false; }
  }

  function executeConfirmed(action, via) {
    var A = actions();
    return getFreshIdToken().then(function (idToken) {
      var payload = {
        action: action,
        idToken: idToken,
        expectedStatus: null,
        hasPendingOutbox: action.id ? hasPendingOutbox(action.id) : false,
      };
      if (action.action === 'order.setStatus') {
        var row = findSelectedRow(selectedRow);
        payload.expectedStatus = row ? (row.status || 'new') : null;
      }
      if (!window.api || typeof window.api.aiExecute !== 'function') {
        addMessage('assistant', 'التنفيذ مش متاح — حدّث البرنامج.');
        return { ok: false, reason: 'no-api' };
      }
      return window.api.aiExecute(payload).then(function (verdict) {
        if (!verdict || !verdict.ok) {
          var reason = (verdict && verdict.reason) || 'denied';
          addMessage('assistant', executeReasonAr(reason));
          logAi('ai.action.rejected', 'action=' + action.action + ' ' + reason + ' (main)');
          return { ok: false, reason: reason };
        }
        return runManualExecution(action, via);
      });
    });
  }

  function executeReasonAr(reason) {
    if (reason === 'pending-outbox') return 'فيه تغيير معلّق على الطلب ده — استنى المزامنة.';
    if (reason === 'state-changed') return 'الحالة اتغيرت — أعد المحاولة.';
    if (reason === 'pending-return') return 'فيه طلب استرجاع معلّق على الطلب ده.';
    if (reason === 'forbidden') return 'الصلاحية دي مش متاحة لدورك.';
    if (reason === 'unauthorized') return 'سجّل دخول المتجر الأول.';
    return 'مقدرش أنفذ الفعل ده دلوقتي.';
  }

  function runManualExecution(action, via) {
    // Same manual-click functions (D10) — the assistant never has
    // its own execution path.
    if (action.action === 'order.setStatus' && via === 'return-request') {
      var fb = null;
      try { fb = (typeof window !== 'undefined' && window.StoreFB) || null; } catch (e) {}
      if (!fb || typeof fb.requestStoreReturn !== 'function') {
        addMessage('assistant', 'طلب الاسترجاع مش متاح لسه — ميزة الاسترجاع (البند 4) لسه متشحنتش في النسخة دي.');
        logAi('ai.action.rejected', 'action=order.setStatus returned (no requestStoreReturn)');
        return Promise.resolve({ ok: false, reason: 'no-return-path' });
      }
      var order = findSelectedRow(selectedRow);
      try {
        var p = fb.requestStoreReturn(order, { reason: '' });
        if (p && typeof p.then === 'function') {
          return p.then(function (res) {
            // Goldfish M4: requestStoreReturn resolves {ok:false,
            // reason:'already-pending'} for a duplicate — report that,
            // never a false success.
            if (res && res.ok === false) {
              addMessage('assistant', 'فيه طلب استرجاع معلّق أصلًا للطلب ده — الموافقة من قايمة المرتجع.');
              logAi('ai.action.rejected', 'action=order.setStatus returned duplicate #' + displayId(action.id));
              return { ok: false, reason: res.reason || 'already-pending' };
            }
            addMessage('assistant', 'تم إرسال طلب الاسترجاع — الموافقة من قايمة المرتجع.');
            logAi('ai.action.executed', 'action=order.setStatus returned #' + displayId(action.id));
            return { ok: true };
          });
        }
        addMessage('assistant', 'تم إرسال طلب الاسترجاع — الموافقة من قايمة المرتجع.');
        logAi('ai.action.executed', 'action=order.setStatus returned #' + displayId(action.id));
        return Promise.resolve({ ok: true });
      } catch (e) {
        addMessage('assistant', 'تعذر إرسال طلب الاسترجاع.');
        return Promise.resolve({ ok: false, reason: 'return-failed' });
      }
    }
    if (action.action === 'order.setStatus') {
      try {
        if (typeof setStoreOrderStatus !== 'function') throw new Error('no fn');
        var row2 = findSelectedRow(selectedRow);
        var from = row2 ? (row2.status || 'new') : '';
        var done = setStoreOrderStatus(action.id, from, action.to);
        if (done && typeof done.then === 'function') {
          return done.then(function () {
            logActivitySafe('تغيير حالة طلب', 'عبر المساعد #' + displayId(action.id), 'orders', action.id);
            logAi('ai.action.executed', 'action=order.setStatus #' + displayId(action.id));
            addMessage('assistant', 'تم تغيير الحالة.');
            return { ok: true };
          });
        }
        logActivitySafe('تغيير حالة طلب', 'عبر المساعد #' + displayId(action.id), 'orders', action.id);
        logAi('ai.action.executed', 'action=order.setStatus #' + displayId(action.id));
        addMessage('assistant', 'تم تغيير الحالة.');
        return Promise.resolve({ ok: true });
      } catch (e) {
        addMessage('assistant', 'تعذر تغيير الحالة.');
        return Promise.resolve({ ok: false, reason: 'exec-failed' });
      }
    }
    if (action.action === 'stock.setQty') {
      try {
        if (typeof updateStockOnly !== 'function') throw new Error('no fn');
        var done2 = updateStockOnly(action.id, action.qty);
        if (done2 && typeof done2.then === 'function') {
          return done2.then(function (r) {
            if (r && r.ok === false) { addMessage('assistant', 'تعذر تحديث المخزون: ' + (r.reason || '')); return { ok: false, reason: r.reason }; }
            logActivitySafe('تحديث مخزون', 'عبر المساعد #' + displayId(action.id), 'inventory', action.id);
            logAi('ai.action.executed', 'action=stock.setQty #' + displayId(action.id));
            addMessage('assistant', 'تم تحديث المخزون.');
            return { ok: true };
          });
        }
        logActivitySafe('تحديث مخزون', 'عبر المساعد #' + displayId(action.id), 'inventory', action.id);
        logAi('ai.action.executed', 'action=stock.setQty #' + displayId(action.id));
        addMessage('assistant', 'تم تحديث المخزون.');
        return Promise.resolve({ ok: true });
      } catch (e) {
        addMessage('assistant', 'تعذر تحديث المخزون.');
        return Promise.resolve({ ok: false, reason: 'exec-failed' });
      }
    }
    if (action.action === 'whatsapp.draft') {
      var order3 = findSelectedRow(selectedRow);
      var draft = A.buildWhatsappDraft(action.template, order3, { catalog: (typeof window !== 'undefined' && window.AiWhatsappTemplates) || null, loadCodDebts: (typeof loadCodDebts === 'function' ? loadCodDebts : null) });
      if (!draft.ok) {
        addMessage('assistant', draft.reason === 'no-invoice' ? 'مفيش مبلغ مستحق على الطلب ده.' : 'قالب الرسالة ده مش موجود.');
        return Promise.resolve({ ok: false, reason: draft.reason });
      }
      showWhatsappDraftCard(draft, order3);
      logAi('ai.action.executed', 'action=whatsapp.draft #' + displayId(action.id));
      return Promise.resolve({ ok: true });
    }
    return Promise.resolve({ ok: false, reason: 'not-allowed' });
  }

  function logActivitySafe(actionName, detail, category, entityId) {
    try {
      if (typeof logActivity === 'function') logActivity(actionName, detail, { category: category, entityId: entityId });
    } catch (e) {}
  }

  function showWhatsappDraftCard(draft, order) {
    var host = $('aiConfirmHost');
    if (!host) return;
    var box = el('div', 'ai-wa-card');
    box.appendChild(el('div', 'ai-confirm-title', 'مسودة واتساب'));
    box.appendChild(el('div', 'ai-wa-text', draft.text));
    var row = el('div', 'ai-confirm-btns');
    var openBtn = el('button', 'btn btn-p btn-sm', 'افتح في واتساب');
    openBtn.type = 'button';
    var copyBtn = el('button', 'btn btn-g btn-sm', 'نسخ النص');
    copyBtn.type = 'button';
    openBtn.addEventListener('click', function () {
      var A = actions();
      var url = A ? A.buildWhatsappOpenUrl(order, draft.text) : null;
      if (!url) { if (typeof toast === 'function') toast('مفيش رقم واتساب صالح للطلب ده', 'err'); return; }
      try {
        if (typeof openExternalOrCopy === 'function') openExternalOrCopy(url);
        else if (window.api && typeof window.api.openExternal === 'function') window.api.openExternal(url);
      } catch (e) {}
      logActivitySafe('واتساب اتفتح', 'عبر المساعد #' + displayId(order && order.id), 'orders', order && order.id);
    });
    copyBtn.addEventListener('click', function () {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(draft.text);
        if (typeof toast === 'function') toast('اتنسخ النص');
      } catch (e) {}
    });
    row.appendChild(openBtn);
    row.appendChild(copyBtn);
    box.appendChild(row);
    host.appendChild(box);
  }

  // ---- Open / close ----
  function openAssistant() {
    var drawer = $('aiDrawer');
    if (!drawer) return false;
    drawer.classList.remove('hidden');
    drawerOpen = true;
    renderBrief();
    renderContextChip();
    renderHistory();
    refreshStatus();
    if (persistHistory()) loadHistoryFromFile();
    try {
      var input = $('aiQuestionInput');
      if (input) input.focus();
    } catch (e) {}
    return true;
  }

  function closeAssistant() {
    var drawer = $('aiDrawer');
    if (drawer) drawer.classList.add('hidden');
    drawerOpen = false;
    return true;
  }

  function isAiDrawerOpen() { return drawerOpen; }

  function toggleAssistant() {
    if (drawerOpen) closeAssistant();
    else openAssistant();
  }

  // ---- Selection ----
  function setAiSelectedRow(kind, id) {
    if (!kind || !id) { selectedRow = null; }
    else selectedRow = { kind: kind, id: String(id) };
    includeRow = true;
    renderContextChip();
  }

  function clearSelectedRow() {
    selectedRow = null;
    renderContextChip();
  }

  function getAiSelectedRow() { return selectedRow ? { kind: selectedRow.kind, id: selectedRow.id } : null; }

  // ---- Init (wired once at boot) ----
  var _wired = false;
  function initAiPanel() {
    if (_wired) return;
    _wired = true;
    var closeBtn = $('aiCloseBtn');
    if (closeBtn) closeBtn.addEventListener('click', closeAssistant);
    var sendBtn = $('aiSendBtn');
    if (sendBtn) sendBtn.addEventListener('click', function () { sendQuestion(); });
    var input = $('aiQuestionInput');
    if (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendQuestion(); }
      });
    }
    var clearBtn = $('aiClearHistoryBtn');
    if (clearBtn) clearBtn.addEventListener('click', clearHistory);
    var settingsBtn = $('aiGoSettingsBtn');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', function () {
        closeAssistant();
        try { if (typeof nav === 'function') nav('settings'); } catch (e) {}
      });
    }
    var navEntry = $('aiNavEntry');
    if (navEntry) navEntry.addEventListener('click', toggleAssistant);
    // The WhatsApp template catalog is the single source of truth
    // (js/ai/whatsapp-templates.json). The renderer fetches it once;
    // until it arrives, whatsapp.draft validation fails closed
    // (unknown-template) — never an open default.
    try {
      if (typeof fetch === 'function') {
        fetch('js/ai/whatsapp-templates.json').then(function (res) { return res.json(); }).then(function (j) {
          if (typeof window !== 'undefined') window.AiWhatsappTemplates = j;
        }).catch(function () {});
      }
    } catch (e) {}
    try {
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('online', function () {
          probeState = null; // re-probe when the network comes back
          if (drawerOpen) refreshStatus();
        });
      }
    } catch (e) {}
    updateStatusDot('unknown');
  }

  // Auto-wire at load (the script tag sits after the drawer markup
  // in index.html, so the elements already exist).
  try {
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAiPanel);
      else initAiPanel();
    }
  } catch (e) {}

  return {
    NAV_TO_GUIDE: NAV_TO_GUIDE,
    GUIDE_PAGE_NAMES: GUIDE_PAGE_NAMES,
    LOCAL_TAG: LOCAL_TAG,
    NEEDS_CONNECTION: NEEDS_CONNECTION,
    openAssistant: openAssistant,
    closeAssistant: closeAssistant,
    isAiDrawerOpen: isAiDrawerOpen,
    toggleAssistant: toggleAssistant,
    setAiSelectedRow: setAiSelectedRow,
    clearSelectedRow: clearSelectedRow,
    getAiSelectedRow: getAiSelectedRow,
    refreshContextChip: renderContextChip,
    sendQuestion: sendQuestion,
    localAnswer: localAnswer,
    buildAskPayload: buildAskPayload,
    handleModelReply: handleModelReply,
    addMessage: addMessage,
    getHistory: getHistory,
    clearHistory: clearHistory,
    renderBrief: renderBrief,
    renderChips: renderChips,
    refreshStatus: refreshStatus,
    probe: probe,
    initAiPanel: initAiPanel,
    // test seams
    _setProbeState: function (s) { probeState = s; },
    _getProbeState: function () { return probeState; },
    _setHistory: function (h) { history = h.slice(); },
    _pendingCards: pendingCards,
    confirmCard: confirmCard,
    showConfirmCard: showConfirmCard,
  };
});
