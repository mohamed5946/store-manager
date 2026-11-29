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
var SHORTCUTS = [
  { group: 'nav', keys: ['G', 'D'], desc: 'لوحة التحكم' },
  { group: 'nav', keys: ['G', 'S'], desc: 'فواتير البيع' },
  { group: 'nav', keys: ['G', 'I'], desc: 'المنتجات' },
  { group: 'nav', keys: ['G', 'C'], desc: 'العملاء' },
  { group: 'nav', keys: ['G', 'O'], desc: 'الطلبات' },
  { group: 'nav', keys: ['G', 'P'], desc: 'الأرباح' },
  { group: 'nav', keys: ['G', 'E'], desc: 'المصروفات' },
  { group: 'nav', keys: ['G', 'R'], desc: 'المرتجعات' },
  { group: 'nav', keys: ['G', 'U'], desc: 'الموردون' },
  { group: 'search', keys: ['Ctrl', 'K'], desc: 'بحث عام سريع (طلبات / عملاء / منتجات)' },
  { group: 'actions', keys: ['N'], desc: 'فاتورة بيع جديدة' },
  { group: 'actions', keys: ['Shift', 'P'], desc: 'منتج جديد' },
  { group: 'actions', keys: ['Shift', 'C'], desc: 'عميل جديد' },
  { group: 'actions', keys: ['Ctrl', 'P'], desc: 'طباعة (في صفحة المبيعات)' },
  { group: 'windows', keys: ['؟'], desc: 'قائمة الاختصارات' },
  { group: 'windows', keys: ['Esc'], desc: 'إغلاق الطبقة المفتوحة' },
  { group: 'windows', keys: ['Enter'], desc: 'تأكيد / إغلاق صفحة الترحيب' },
];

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
  return SHORTCUTS.filter(function (s) { return s.group === groupId; });
}

// The sidebar page: one table per group, so the shared stagger
// (tbody tr) plays on open like every other list.
function renderShortcutsPage() {
  if (typeof $ !== 'function') return;
  var pg = $('pg-shortcuts');
  if (!pg) return;
  var html = '<div class="pg-hd"><div><div class="pg-t">الاختصارات</div>' +
    '<div class="pg-s">كل اختصارات لوحة المفاتيح في مكان واحد — اضغط ؟ في أي وقت لعرض القائمة السريعة</div></div></div>';
  SHORTCUT_GROUPS.forEach(function (g) {
    var rows = shortcutsInGroup(g.id);
    if (!rows.length) return;
    html += '<div class="cd" style="margin-bottom:16px"><div class="cd-hd"><div class="cd-t">' + g.title + '</div></div>' +
      '<table><thead><tr><th style="width:180px">المفاتيح</th><th>بيعمل إيه</th></tr></thead><tbody>' +
      rows.map(function (s) {
        return '<tr><td><span class="kb-keys">' + shortcutKeysHtml(s.keys) + '</span></td><td>' + s.desc + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  });
  html += '<div style="padding:10px 14px;background:var(--hov);border-radius:10px;font-size:11px;color:var(--t3)">للتنقل: اضغط <strong style="color:var(--t2)">G</strong> ثم الحرف خلال ثانية</div>';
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
  shortcutsInGroup: shortcutsInGroup,
  renderShortcutsPage: renderShortcutsPage,
  renderKbOverlay: renderKbOverlay,
  openKbOverlay: openKbOverlay,
  closeKbOverlay: closeKbOverlay,
  isKbOverlayOpen: isKbOverlayOpen,
};
