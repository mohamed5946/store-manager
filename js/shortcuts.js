// Store Manager 1.1.8 — keyboard shortcuts registry (item 14).
// One source of truth for the shortcuts page (pg-shortcuts) and the
// "?" overlay (kbOverlay): both render from SHORTCUTS, so they can
// never drift apart. No Firebase, no writes — a local reference page.
globalThis.App = globalThis.App || {};

var SHORTCUT_GROUPS = [
  { id: 'nav', title: 'التنقل' },
  { id: 'search', title: 'بحث' },
  { id: 'actions', title: 'إجراءات' },
  { id: 'windows', title: 'نوافذ' },
];

// keys: the labels as shown on the key caps, in press order.
// match: how the event is matched (1.1.9 item 1) — {code} a single
// physical key (e.code, layout-independent), {codes:[a,b]} a
// two-key sequence (G then a letter), {key} / {matchKeys} a
// layout-independent non-letter key matched by e.key. `key` on a
// letter row is the Latin fallback key (D8), used only when
// e.code is empty. `strict:true` means absent modifiers must be
// off (N and the G arm row only); otherwise an absent modifier is
// don't-care (1.1.8 behaviour, preserved). `alt:true` requires Alt
// to be held (1.1.9 item 6, Alt+A) — matchShortcut had no alt
// modifier before, so a bare KeyA press used to be unmatchable
// without misfiring on plain 'a' typing.
// action: what dispatchShortcut runs — 'arm' arms the G sequence,
// {call} names a global function, {nav} a page id, null for
// Esc/Enter (dispatched by their dedicated branches, not the
// dispatcher). scope: 'h1' rows belong to the first keydown
// handler in core.js, 'h2' rows to the second.
var SHORTCUTS = [
  { group: 'nav', keys: ['G', 'D'], desc: 'لوحة التحكم', match: { codes: ['KeyG', 'KeyD'], key: 'd' }, action: { nav: 'dashboard' }, scope: 'h2' },
  { group: 'nav', keys: ['G', 'S'], desc: 'فواتير البيع', match: { codes: ['KeyG', 'KeyS'], key: 's' }, action: { nav: 'sales' }, scope: 'h2' },
  { group: 'nav', keys: ['G', 'I'], desc: 'المنتجات', match: { codes: ['KeyG', 'KeyI'], key: 'i' }, action: { nav: 'inventory' }, scope: 'h2' },
  { group: 'nav', keys: ['G', 'C'], desc: 'العملاء', match: { codes: ['KeyG', 'KeyC'], key: 'c' }, action: { nav: 'customers' }, scope: 'h2' },
  { group: 'nav', keys: ['G', 'O'], desc: 'الطلبات', match: { codes: ['KeyG', 'KeyO'], key: 'o' }, action: { nav: 'orders' }, scope: 'h2' },
  { group: 'nav', keys: ['G', 'P'], desc: 'الأرباح', match: { codes: ['KeyG', 'KeyP'], key: 'p' }, action: { nav: 'profits' }, scope: 'h2' },
  { group: 'nav', keys: ['G', 'E'], desc: 'المصروفات', match: { codes: ['KeyG', 'KeyE'], key: 'e' }, action: { nav: 'expenses' }, scope: 'h2' },
  { group: 'nav', keys: ['G', 'R'], desc: 'المرتجعات', match: { codes: ['KeyG', 'KeyR'], key: 'r' }, action: { nav: 'returns' }, scope: 'h2' },
  { group: 'nav', keys: ['G', 'U'], desc: 'الموردون', match: { codes: ['KeyG', 'KeyU'], key: 'u' }, action: { nav: 'suppliers' }, scope: 'h2' },
  // 10th row of the nav group: the G arm row itself. Hidden from
  // the page and the overlay (display:false) — it is not a shortcut
  // a user presses on its own, only the first half of G+letter.
  { group: 'nav', keys: ['G'], desc: 'تسليح الانتقال السريع (G ثم حرف)', match: { code: 'KeyG', key: 'g', strict: true }, action: 'arm', scope: 'h2', display: false },
  { group: 'search', keys: ['Ctrl', 'K'], desc: 'بحث عام سريع (طلبات / عملاء / منتجات)', match: { code: 'KeyK', ctrl: true, key: 'k' }, action: { call: 'openSpotlight' }, scope: 'h1' },
  { group: 'actions', keys: ['N'], desc: 'فاتورة بيع جديدة', match: { code: 'KeyN', key: 'n', strict: true }, action: { call: 'openSaleM' }, scope: 'h2' },
  // Shift+P sits before Ctrl+P on purpose: with Ctrl+Shift+P both
  // rows match, and 1.1.8 opened the product modal (its Ctrl+P
  // check was a case-sensitive e.key==='p', so 'P' never matched
  // there) — §10.9 pins that behaviour.
  { group: 'actions', keys: ['Shift', 'P'], desc: 'منتج جديد', match: { code: 'KeyP', shift: true, key: 'p' }, action: { call: 'openNewProductChooser' }, scope: 'h2' }, // 1.1.9 item 5: Shift+P opens the shared new-product chooser (local/site); a single visible option auto-opens its modal — the old direct openProdM call is preserved as the chooser's single-option path, not as the shortcut target.
  { group: 'actions', keys: ['Shift', 'C'], desc: 'عميل جديد', match: { code: 'KeyC', shift: true, key: 'c' }, action: { call: 'openCustM' }, scope: 'h2' },
  { group: 'actions', keys: ['Ctrl', 'P'], desc: 'طباعة (في صفحة المبيعات)', match: { code: 'KeyP', ctrl: true, key: 'p' }, action: { call: 'printSalesPage' }, scope: 'h1' },
  { group: 'windows', keys: ['؟'], desc: 'قائمة الاختصارات', match: { matchKeys: ['؟', '?'] }, action: { call: 'openKbOverlay' }, scope: 'h2' },
  // 1.1.9 item 6: Alt+A toggles the assistant drawer. Routed through
  // the registry like every other row (handler 1 dispatches it via
  // matchShortcut + dispatchShortcut); `alt:true` keeps a bare KeyA
  // press from matching. The target is the global exposed by
  // js/ai/assistantPanel.js (window.toggleAssistant).
  { group: 'windows', keys: ['Alt', 'A'], desc: 'المساعد الذكي', match: { code: 'KeyA', key: 'a', alt: true }, action: { call: 'toggleAssistant' }, scope: 'h1' },
  { group: 'windows', keys: ['Esc'], desc: 'إغلاق الطبقة المفتوحة', match: { key: 'Escape' }, action: null, scope: 'h1' },
  { group: 'windows', keys: ['Enter'], desc: 'تأكيد / إغلاق صفحة الترحيب', match: { key: 'Enter' }, action: null, scope: 'h1' },
];

// 1.1.9 item 1: the registry lookup. matchShortcut(event, state)
// is a pure function — it never arms, disarms, or touches a timer;
// state is {_gPressed: boolean} and lives in core.js. Singles
// first (this preserves the 1.1.8 branch order: N / Shift+P /
// Shift+C / ؟ are checked before the armed branch, so G then
// Shift+P opens the product modal instead of navigating), codes
// rows second and only while armed. Scope is NOT filtered here:
// the lookup returns the matching row from the whole registry and
// the caller dispatches only its own scope.
// In the code path the comparison is code + modifiers only — the
// key is ignored entirely, otherwise an Arabic layout ('ن' for K)
// or CapsLock ('K') would break the match again. The Latin `key`
// in the row is consulted only in the fallback path (D8), when
// e.code is empty (remote desktop / on-screen keyboard / IME).
function matchShortcut(event, state) {
  if (!event) return null;
  var code = event.code || '';
  var keyLower = (typeof event.key === 'string') ? event.key.toLowerCase() : '';
  var ctrl = !!(event.ctrlKey || event.metaKey);
  var shift = !!event.shiftKey;
  var alt = !!event.altKey;
  var armed = !!(state && state._gPressed);
  function modifiersOk(m) {
    if (m.ctrl && !ctrl) return false;
    if (m.shift && !shift) return false;
    if (m.alt && !alt) return false;
    if (m.strict && (ctrl || shift || alt)) return false;
    return true;
  }
  function matchSingle(m) {
    if (!m || m.codes) return false;
    if (!modifiersOk(m)) return false;
    if (m.code) {
      if (code) return code === m.code;
      return !!m.key && keyLower === m.key;
    }
    if (m.matchKeys) return m.matchKeys.indexOf(event.key) !== -1;
    if (m.key) return event.key === m.key;
    return false;
  }
  function matchCodes(m) {
    if (!m || !m.codes || m.codes.length !== 2) return false;
    if (code) return code === m.codes[1];
    return !!m.key && keyLower === m.key;
  }
  var i, row;
  for (i = 0; i < SHORTCUTS.length; i++) {
    row = SHORTCUTS[i];
    if (matchSingle(row.match)) return row;
  }
  if (armed) {
    for (i = 0; i < SHORTCUTS.length; i++) {
      row = SHORTCUTS[i];
      if (matchCodes(row.match)) return row;
    }
  }
  return null;
}

// Open state lives in a flag, not a class check: stub-DOM worlds
// fabricate an element for any id, so a class read there would say
// "open" for an overlay that was never shown.
var kbOverlayOpen = false;

function shortcutKeysHtml(keys) {
  return (keys || []).map(function (k) {
    return '<span class="kb-key">' + k + '</span>';
  }).join('');
}

function shortcutsInGroup(groupId) {
  // Rows with display:false (the G arm row) are matching machinery,
  // not shortcuts a user presses — neither renderer shows them.
  return SHORTCUTS.filter(function (s) { return s.group === groupId && s.display !== false; });
}

// The sidebar page: one table per group, so the shared stagger
// (tbody tr) plays on open like every other list.
function renderShortcutsPage() {
  if (typeof $ !== 'function') return;
  var pg = $('pg-shortcuts');
  if (!pg) return;
  var html = '<div class="pg-hd"><div><div class="pg-t">الاختصارات</div>' +
    '<div class="pg-s">كل اختصارات لوحة المفاتيح في مكان واحد — اضغط ؟ لعرض القائمة السريعة</div></div></div>';
  SHORTCUT_GROUPS.forEach(function (g) {
    var rows = shortcutsInGroup(g.id);
    if (!rows.length) return;
    html += '<div class="cd" style="margin-bottom:16px"><div class="cd-hd"><div class="cd-t">' + g.title + '</div></div>' +
      '<table><thead><tr><th style="width:180px">المفاتيح</th><th>بيعمل إيه</th></tr></thead><tbody>' +
      rows.map(function (s) {
        return '<tr><td><span class="kb-keys">' + shortcutKeysHtml(s.keys) + '</span></td><td>' + s.desc + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  });
  html += '<div style="padding:10px 14px;background:var(--hov);border-radius:10px;font-size:11px;color:var(--t3)">للتنقل: اضغط <strong style="color:var(--t2)">G</strong> ثم الحرف خلال ثانية<br>تسلسلات G لا تعمل أثناء الكتابة في حقل أو أثناء مودال مفتوح؛ والاختصارات بمعدِّل (Ctrl+K، Alt+A) تعمل من أي مكان.</div>';
  pg.innerHTML = html;
}

// The "?" overlay renders the same registry, in its own compact rows.
function renderKbOverlay() {
  if (typeof $ !== 'function') return;
  var body = $('kbOverlayBody');
  if (!body) return;
  var html = '';
  SHORTCUT_GROUPS.forEach(function (g) {
    var rows = shortcutsInGroup(g.id);
    if (!rows.length) return;
    html += '<div class="kb-section">' + g.title + '</div>' +
      rows.map(function (s) {
        return '<div class="kb-row"><span class="kb-desc">' + s.desc + '</span>' +
          '<span class="kb-keys">' + shortcutKeysHtml(s.keys) + '</span></div>';
      }).join('');
  });
  body.innerHTML = html;
}

function openKbOverlay() {
  renderKbOverlay();
  if (typeof $ !== 'function') return;
  var el = $('kbOverlay');
  if (el) el.classList.remove('hidden');
  kbOverlayOpen = true;
}

function closeKbOverlay() {
  if (typeof $ !== 'function') return;
  var el = $('kbOverlay');
  if (el) el.classList.add('hidden');
  kbOverlayOpen = false;
}

function isKbOverlayOpen() {
  return kbOverlayOpen;
}

App.shortcuts = {
  SHORTCUTS: SHORTCUTS,
  SHORTCUT_GROUPS: SHORTCUT_GROUPS,
  matchShortcut: matchShortcut,
  shortcutsInGroup: shortcutsInGroup,
  renderShortcutsPage: renderShortcutsPage,
  renderKbOverlay: renderKbOverlay,
  openKbOverlay: openKbOverlay,
  closeKbOverlay: closeKbOverlay,
  isKbOverlayOpen: isKbOverlayOpen,
};
