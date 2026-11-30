// Store Manager 1.1.6 — team + permissions.
// Team: the member list, the owner-only add/edit form, and the
// permission model (role defaults, picks, default-allow) + its
// runtime enforcement (nav hiding, revocation redirect).
// Member creation itself is NOT here: the Auth account is created in
// Firebase Console (owner only) and the Team page
// only writes admins/{uid} — the UID comes from the Console receipt.
globalThis.App = globalThis.App || {};

// ── Pages & actions ──
// Page ids are the sidebar data-p values (index.html #sb .ni) and the
// pg-<id> page ids. Unlisted = denied (default-deny).
const TEAM_PAGES = ['dashboard', 'sales', 'customers', 'orders', 'incomplete', 'templates', 'feedback', 'website-products', 'website-categories', 'website-homepage', 'website-preview', 'purchases', 'suppliers', 'inventory', 'returns', 'profits', 'debts', 'expenses', 'settings', 'updates', 'team', 'activitylog', 'shortcuts'];
const TEAM_ACTIONS = ['orders.view', 'orders.changeStatus', 'orders.notes', 'orders.delete', 'products.edit', 'inventory.editPrice', 'cost.view', 'cost.edit', 'debts.collect'];
const TEAM_ROLES = ['owner', 'admin', 'sales-manager', 'customer-replies'];
const PAGE_LABELS = {
  dashboard: 'لوحة التحكم', sales: 'فواتير البيع', customers: 'العملاء',
  orders: 'الطلبات والتوصيل', incomplete: 'طلبات ناقصة', templates: 'قوالب المتجر',
  feedback: 'الشكاوى والاقتراحات', 'website-products': 'منتجات الموقع',
  'website-categories': 'فئات الموقع', 'website-homepage': 'الرئيسية والتصميم',
  'website-preview': 'معاينة الموقع', purchases: 'فواتير الشراء', suppliers: 'الموردون',
  inventory: 'المنتجات', returns: 'المرتجعات', profits: 'الأرباح والتقارير',
  debts: 'الديون', expenses: 'المصروفات', settings: 'الإعدادات', updates: 'التحديثات', team: 'الفريق', activitylog: 'سجل النشاط',
  shortcuts: 'الاختصارات',
};
const ACTION_LABELS = {
  'orders.view': 'عرض الطلبات', 'orders.changeStatus': 'تغيير حالة الطلب',
  'orders.notes': 'ملاحظات الطلبات', 'orders.delete': 'حذف الطلب', 'products.edit': 'تعديل المنتجات',
  'inventory.editPrice': 'تعديل الأسعار', 'cost.view': 'عرض عمود التكلفة',
  'cost.edit': 'تعديل التكلفة', 'debts.collect': 'تحصيل الديون',
};
const ROLE_LABELS = {
  owner: 'مالك', admin: 'أدمن', 'sales-manager': 'مدير مبيعات',
  'customer-replies': 'الرد على العملاء',
};
// Role defaults (design line 219 — proposed, author to confirm at the
// gate). Owner/admin: everything. sales-manager: the selling +
// stock + money pages, no team/settings/activity log, no purchases,
// no templates/website-* pages. customer-replies: orders, customers,
// incomplete, feedback; order notes only; no cost column.
const ROLE_DEFAULTS = {
  owner: { pages: TEAM_PAGES.slice(), actions: TEAM_ACTIONS.slice(), quotaView: true },
  admin: { pages: TEAM_PAGES.slice(), actions: TEAM_ACTIONS.slice(), quotaView: false },
  'sales-manager': {
    pages: ['dashboard', 'orders', 'inventory', 'sales', 'customers', 'suppliers', 'returns', 'expenses', 'incomplete', 'feedback', 'profits', 'debts'],
    actions: ['orders.view', 'orders.changeStatus', 'orders.notes', 'products.edit', 'inventory.editPrice', 'cost.view', 'debts.collect'],
    quotaView: false,
  },
  'customer-replies': {
    pages: ['orders', 'customers', 'incomplete', 'feedback'],
    actions: ['orders.view', 'orders.notes'],
    quotaView: false,
  },
};
// Default-allow grace (D8/D9): the two named existing accounts — the
// store owner (ma4670156@gmail.com) + the backup manager mhamed
// (ma46701564@gmail.com) — keep FULL access until the owner sets
// picks for them, no later than the release after 1.1.6. Everyone
// else with no picks gets DENY. (ma46701563@gmail.com is the
// DeliveryFlow admin account — NOT a store account — and is
// deliberately NOT in this list.)
const LEGACY_DEFAULT_ALLOW_EMAILS = ['ma4670156@gmail.com', 'ma46701564@gmail.com'];

function normalizeTeamRole(role) {
  if (role === 'manager') return 'sales-manager'; // legacy role, pre-1.1.6
  return TEAM_ROLES.indexOf(role) !== -1 ? role : 'customer-replies';
}
function roleLabel(role) { return ROLE_LABELS[normalizeTeamRole(role)] || '—'; }

// Resolve one member's effective permissions. Picks (permissions.pages
// / permissions.actions on the admins doc) override the role
// defaults; either list alone replaces its own default. Owner/admin
// always have everything, picks or not. D8: role defaults are the
// Team form's pre-checked starting values ONLY, not a runtime
// fallback — a member with no picks at all gets full access only if
// they are one of the two named existing accounts, otherwise DENY
// (empty pages/actions); a member with one list set and the other
// unset is denied the unset list.
function resolvePermissions(member) {
  member = member || {};
  var role = normalizeTeamRole(member.role);
  // 1.1.8 item 14: the shortcuts page is a local reference page
  // with no sensitive data, so every member sees it whatever their
  // role or stored picks say — the carve-out below appends it to
  // every result, with no Firestore backfill. It lives here (not in
  // canSee alone) because refreshMyPermissions() redirects away
  // from a page missing from myPermissions.pages.
  var out;
  if (role === 'owner' || role === 'admin') {
    out = { role: role, pages: TEAM_PAGES.slice(), actions: TEAM_ACTIONS.slice(), quotaView: role === 'owner' };
  } else {
    var picks = member.permissions || {};
    var pages = Array.isArray(picks.pages) ? picks.pages.slice() : (Array.isArray(member.pages) ? member.pages.slice() : null);
    var actions = Array.isArray(picks.actions) ? picks.actions.slice() : (Array.isArray(member.actions) ? member.actions.slice() : null);
    if (pages === null && actions === null) {
      if (LEGACY_DEFAULT_ALLOW_EMAILS.indexOf(String(member.email || '').toLowerCase()) !== -1) {
        out = { role: role, pages: TEAM_PAGES.slice(), actions: TEAM_ACTIONS.slice(), quotaView: false };
      } else {
        out = { role: role, pages: [], actions: [], quotaView: false };
      }
    } else {
      out = {
        role: role,
        pages: pages || [],
        actions: actions || [],
        quotaView: false,
      };
    }
  }
  if (out.pages.indexOf('shortcuts') === -1) out.pages.push('shortcuts');
  return out;
}

// ── Current member (null = unresolved, pre-sign-in) ──
// Fail-open while unresolved: the login screen is the gate then, and
// the program never reaches a page before the member resolves.
let myPermissions = null;
function setMyPermissions(member) {
  myPermissions = member ? resolvePermissions(member) : null;
  applyPageVisibility();
}
function getMyPermissions() { return myPermissions; }
function canSee(page) { return !myPermissions || myPermissions.pages.indexOf(page) !== -1; }
function can(action) { return !myPermissions || myPermissions.actions.indexOf(action) !== -1; }
function isOwner() { return !!(myPermissions && myPermissions.role === 'owner'); }
function isAdmin() { return !!(myPermissions && myPermissions.role === 'admin'); }

// Who may edit whom (1.1.7). The editor role comes from
// myPermissions.role — never from localStorage or the form. Both the
// target's CURRENT role and the NEW role must be editable by the
// editor, or the form could promote a member (admin edits a
// sales-manager and flips the role to admin). Unknown / undefined
// editor roles are denied by default.
//   owner: admin / sales-manager / customer-replies (current AND new);
//     his own record only when it stays owner (self-demotion would
//     leave the program with no owner); never another owner.
//   admin: sales-manager / customer-replies only (current AND new).
//   sales-manager / customer-replies: nobody.
var EDITABLE_BY_OWNER = ['admin', 'sales-manager', 'customer-replies'];
var EDITABLE_BY_ADMIN = ['sales-manager', 'customer-replies'];
function canEditMember(editorRole, targetCurrentRole, targetNewRole, isSelf) {
  if (editorRole === 'owner') {
    if (isSelf) return targetCurrentRole === 'owner' && targetNewRole === 'owner';
    return EDITABLE_BY_OWNER.indexOf(targetCurrentRole) !== -1
      && EDITABLE_BY_OWNER.indexOf(targetNewRole) !== -1;
  }
  if (editorRole === 'admin') {
    return EDITABLE_BY_ADMIN.indexOf(targetCurrentRole) !== -1
      && EDITABLE_BY_ADMIN.indexOf(targetNewRole) !== -1;
  }
  return false;
}

// Toast that never throws (the stub-DOM test worlds have no toast
// element and no SFX; production keeps the real toast).
function teamToast(msg, type) {
  try { if (typeof toast === 'function') toast(msg, type); } catch (e) { /* logging must never break the flow */ }
}

// ── Runtime enforcement ──
// Hide the sidebar items the member may not see (and any nav group
// whose items are all hidden). Runs on sign-in and on every
// permission refresh; the nav items live in index.html, so this is
// DOM-level enforcement without touching index.html or core.js.
function applyPageVisibility() {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  try {
    var items = document.querySelectorAll('.ni');
    items.forEach(function (el) {
      var p = el.dataset && el.dataset.p;
      if (!p) return;
      // 1.1.9 item 5: the merged products page has ONE sidebar entry
      // (data-p="inventory") but TWO permission keys — it shows when
      // the member has either one.
      var visible = (p === 'inventory')
        ? (canSee('inventory') || canSee('website-products'))
        : canSee(p);
      el.style.display = visible ? '' : 'none';
    });
    var groups = document.querySelectorAll('.ng');
    groups.forEach(function (g) {
      var vis = false;
      var children = g.querySelectorAll ? g.querySelectorAll('.ni') : [];
      children.forEach(function (el) { if (el.style.display !== 'none') vis = true; });
      g.style.display = vis ? '' : 'none';
    });
  } catch (e) { /* a missing sidebar is not a permission failure */ }
}

function currentMemberDoc() {
  var fb = window.StoreFB;
  var uid = fb && fb.state && fb.state.user && fb.state.user.uid;
  var email = fb && fb.state && fb.state.user && fb.state.user.email;
  if (!uid && !email) return null;
  return (teamMembers || []).find(function (m) {
    return (uid && m.id === uid) || (email && String(m.email || '').toLowerCase() === String(email).toLowerCase());
  }) || null;
}
function currentPageId() {
  if (typeof document === 'undefined' || !document.querySelector) return null;
  var pg = document.querySelector('.pg:not(.hidden)');
  if (!pg || !pg.id) return null;
  return String(pg.id).replace(/^pg-/, '');
}

// Re-read the member's admins doc from the cached team list and
// re-resolve. An open page that just became denied navigates to the
// first permitted page, with a notice.
function refreshMyPermissions() {
  var me = currentMemberDoc();
  if (!me) return;
  myPermissions = resolvePermissions(me);
  applyPageVisibility();
  var cur = currentPageId();
  // 1.1.9 item 5: 'inventory' counts as permitted when the member
  // has either products key — otherwise a website-only member would
  // be bounced off the merged page on the next focus/sync.
  var curAllowed = cur && (myPermissions.pages.indexOf(cur) !== -1
    || (cur === 'inventory' && myPermissions.pages.indexOf('website-products') !== -1));
  if (cur && !curAllowed) {
    var first = myPermissions.pages[0] || 'dashboard';
    teamToast('اتغيرت صلاحياتك — اتنقلت لأول صفحة مسموحة ليك', 'err');
    if (typeof nav === 'function') nav(first);
  }
}

let permRefreshInstalled = false;
function installPermissionRefresh() {
  if (permRefreshInstalled) return;
  permRefreshInstalled = true;
  // Revocation takes effect at next focus and every sync press.
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('focus', function () { refreshMyPermissions(); });
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshMyPermissions(); });
  }
  // Sync press: wrap the global manualSync so permissions refresh
  // after the pull lands. (sync.js is not in the file list for that change, so
  // the hook lives here instead of inside manualSync.)
  if (typeof manualSync === 'function' && !manualSync.__permWrapped) {
    var origSync = manualSync;
    var wrappedSync = function () {
      var r = origSync.apply(this, arguments);
      if (r && typeof r.then === 'function') {
        return r.then(function (v) { refreshMyPermissions(); return v; });
      }
      refreshMyPermissions();
      return r;
    };
    wrappedSync.__permWrapped = true;
    manualSync = wrappedSync;
  }
  // Navigation guard: a denied page is never opened, from the nav or
  // from anywhere else that calls nav(). (core.js is not in the file
  // list for that change, so the guard wraps the global instead of editing it.)
  if (typeof nav === 'function' && !nav.__permWrapped) {
    var origNav = nav;
    var wrappedNav = function (p) {
      // 1.1.9 item 5: nav('inventory') is allowed with either
      // products key — the merged page serves both.
      var allowed = (p === 'inventory')
        ? (canSee('inventory') || canSee('website-products'))
        : canSee(p);
      if (!allowed) { teamToast('دي مش من صلاحياتك', 'err'); return; }
      return origNav.apply(this, arguments);
    };
    wrappedNav.__permWrapped = true;
    nav = wrappedNav;
  }
}

// ── TEAM (1.1.5): read-only list of everyone registered with access ──
// Source: the admins collection (doc id = Auth uid; fields email, phone,
// role, createdAt, plus name once the account panel writes it). The name
// shows '—' until a member sets one in their account panel. The list
// rule is isAdmin()-only, so a manager login sees the admin-only note.
function rTeam(){
  renderTeamForm();
  renderTeamLimitationNotice();
  const tb = $('teamList'); if (!tb) return;
  if (teamDenied) {
    tb.innerHTML='<tr><td colspan="5">'+es(icOrDot('lock'),'عرض الفريق متاح لحساب الأدمن فقط')+'</td></tr>';
    return;
  }
  tb.innerHTML = teamMembers.length ? teamMembers.map((m, i) => {
    const nm = (m.name || '').trim();
    return '<tr><td class="ci">' + (i + 1) + '</td><td style="font-weight:700">' + escHtml(nm||'—') + '</td><td dir="ltr" style="text-align:left">' + escHtml(m.email||'—') + '</td><td dir="ltr" style="text-align:left">' + escHtml(m.phone||'—') + '</td><td>' + roleLabel(m.role) + '</td></tr>';
  }).join(''):'<tr><td colspan="5">'+es(icOrDot('users'),'مفيش أعضاء فريق لسه')+'</td></tr>';
}
let teamMembers=[], teamDenied=false;

// The Team page says in plain language that
// page permissions hide pages inside the app — they do not block
// data access for old app versions; update the app to enforce them.
// Plain text (textContent), injected above the table like the form
// host, so the page never implies the picks are access control.
function renderTeamLimitationNotice(){
  if (typeof document === 'undefined' || !document.getElementById) return;
  var page = document.getElementById('pg-team');
  if (!page) return;
  var note = document.getElementById('teamLimitNote');
  if (!note) {
    note = document.createElement('div');
    note.id = 'teamLimitNote';
    note.style.cssText = 'font-size:12px;color:var(--t2);background:var(--bg2);border-radius:10px;padding:10px 14px;margin-bottom:12px;line-height:1.8';
    var tableCard = page.querySelector('.cd');
    if (tableCard) page.insertBefore(note, tableCard);
    else page.appendChild(note);
  }
  note.textContent = 'صلاحيات الصفحات بتخفي الصفحات جوه البرنامج بس — مش بتمنع الوصول للبيانات من نسخة قديمة من البرنامج. حدّث البرنامج عند كل عضو عشان الصلاحيات تتطبق عليه.';
}

// ── Team form (owner only, JS-injected — index.html is not in the file list for that change) ──
// The UID comes from the Console creation receipt: the Auth account
// must exist before the Team page writes admins/{uid}. No password
// field anywhere — passwords live in Console only.
function teamFormCheckbox(id, value, label, checked) {
  return '<label class="cbx" style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer"><input type="checkbox" id="' + id + '" value="' + value + '"' + (checked ? ' checked' : '') + '><span class="cbx-box">✓</span>' + escHtml(label) + '</label>';
}
function renderTeamForm() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  var page = document.getElementById('pg-team');
  if (!page) return;
  var host = document.getElementById('teamFormHost');
  if (!host) {
    host = document.createElement('div');
    host.id = 'teamFormHost';
    var tableCard = page.querySelector('.cd');
    if (tableCard) page.insertBefore(host, tableCard);
    else page.appendChild(host);
  }
  if (!isOwner() && !isAdmin()) { host.innerHTML = ''; return; }
  var memberOpts = '<option value="">— عضو جديد —</option>' + (teamMembers || []).map(function (m) {
    return '<option value="' + escHtml(m.id || '') + '">' + escHtml((m.name || m.email || m.id || '—')) + '</option>';
  }).join('');
  // The role select only offers roles the editor may actually grant:
  // an admin can never pick admin/owner (the promotion hole).
  var roleOpts = (isOwner() ? TEAM_ROLES : ['sales-manager', 'customer-replies']).map(function (r) { return '<option value="' + r + '">' + ROLE_LABELS[r] + '</option>'; }).join('');
  host.innerHTML = '<div class="cd" style="margin-bottom:16px"><div class="cd-hd"><div class="cd-t"><span>إضافة / تعديل عضو</span></div></div>'
    + '<div style="padding:22px;display:flex;flex-direction:column;gap:14px">'
    + '<div class="fg"><div class="fgr full"><label>العضو</label><select id="tfMember" data-eh-change="onTeamMemberSelect">' + memberOpts + '</select>'
    + '<div style="font-size:11px;color:var(--t3);margin-top:6px">اختار عضو للتعديل، أو سيبها على «عضو جديد». حساب الدخول نفسه بيتعمل من Firebase Console الأول.</div></div></div>'
    + '<div style="display:flex;gap:12px;flex-wrap:wrap">'
    + '<div class="fg" style="flex:1;min-width:200px"><div class="fgr full"><label>الاسم</label><input id="tfName" placeholder="اسم العضو"></div></div>'
    + '<div class="fg" style="flex:1;min-width:200px"><div class="fgr full"><label>الإيميل</label><input id="tfEmail" type="email" dir="ltr" style="text-align:left" placeholder="member@store.com"></div></div>'
    + '</div>'
    + '<div style="display:flex;gap:12px;flex-wrap:wrap">'
    + '<div class="fg" style="flex:1;min-width:200px"><div class="fgr full"><label>UID — من إيصال إنشاء الحساب في Console</label><input id="tfUid" dir="ltr" style="text-align:left" placeholder="Auth UID"></div></div>'
    + '<div class="fg" style="flex:1;min-width:200px"><div class="fgr full"><label>الدور</label><select id="tfRole" data-eh-change="syncTeamFormPicks">'
    + roleOpts
    + '</select></div></div>'
    + '<div class="fg" style="flex:0 0 auto;align-self:flex-end"><button class="btn btn-g" data-eh-click="loadTeamMemberIntoForm">تحميل بيانات العضو</button></div>'
    + '</div>'
    + '<div><div style="font-weight:700;font-size:13px;margin-bottom:8px">الصفحات اللي يشوفها</div>'
    + '<div id="tfPages" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px">'
    + TEAM_PAGES.map(function (p) { return teamFormCheckbox('tfPage_' + p, p, PAGE_LABELS[p] || p, false); }).join('')
    + '</div></div>'
    + '<div><div style="font-weight:700;font-size:13px;margin-bottom:8px">الإجراءات المسموحة</div>'
    + '<div id="tfActions" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px">'
    + TEAM_ACTIONS.map(function (a) { return teamFormCheckbox('tfAction_' + a, a, ACTION_LABELS[a] || a, false); }).join('')
    + '</div></div>'
    + '<div id="tfMsg" style="font-size:12px;color:var(--t3)"></div>'
    + '<div style="display:flex;gap:8px"><button id="tfSaveBtn" class="btn btn-p" data-eh-click="submitTeamForm">حفظ العضو</button><button class="btn btn-g" data-eh-click="renderTeamForm">إلغاء</button></div>'
    + (isOwner()?'<div style="margin-top:10px"><button class="btn btn-g btn-sm" data-eh-click="grantDebtsPageToSalesManagers">إضافة صفحة الديون لمديري المبيعات الحاليين</button><span style="font-size:11px;color:var(--t3);margin-right:8px">هجرة لمرة واحدة — اللي عندهم صلاحيات مخزنة ناقصة «الديون» بس.</span></div>':'')
    + '</div></div>';
  syncTeamFormPicks();
  // 1.1.7: themed selects (tfMember / tfRole).
  if(window.Menus&&window.Menus.enhanceSelect){
    window.Menus.enhanceSelect($('tfMember'));
    window.Menus.enhanceSelect($('tfRole'));
  }
}

// Reset the form's checkboxes to the selected role's defaults (the
// starting template the owner then adjusts).
function syncTeamFormPicks() {
  var roleEl = typeof $ === 'function' ? $('tfRole') : null;
  var role = roleEl ? normalizeTeamRole(roleEl.value) : 'sales-manager';
  var def = ROLE_DEFAULTS[role];
  TEAM_PAGES.forEach(function (p) {
    var el = typeof $ === 'function' ? $('tfPage_' + p) : null;
    if (el) el.checked = def.pages.indexOf(p) !== -1;
  });
  TEAM_ACTIONS.forEach(function (a) {
    var el = typeof $ === 'function' ? $('tfAction_' + a) : null;
    if (el) el.checked = def.actions.indexOf(a) !== -1;
  });
}

function setTeamFormMsg(text) {
  var el = typeof $ === 'function' ? $('tfMsg') : null;
  if (el) el.textContent = text || '';
}

// Read-only mode for a member the editor may not edit: every field,
// select and checkbox in the form is disabled, and so is the save
// button — the values still load, for viewing only. Call with false
// to re-enable (e.g. after loading an editable member).
function setTeamFormReadOnly(ro) {
  var ids = ['tfMember', 'tfName', 'tfEmail', 'tfUid', 'tfRole', 'tfSaveBtn'];
  ids.forEach(function (id) {
    var el = typeof $ === 'function' ? $(id) : null;
    if (el) el.disabled = !!ro;
  });
  TEAM_PAGES.forEach(function (p) {
    var el = typeof $ === 'function' ? $('tfPage_' + p) : null;
    if (el) el.disabled = !!ro;
  });
  TEAM_ACTIONS.forEach(function (a) {
    var el = typeof $ === 'function' ? $('tfAction_' + a) : null;
    if (el) el.disabled = !!ro;
  });
}

// Fill the form from a member (edit mode) or report create mode.
// This is the "email in Auth with no admins doc" offer: the owner
// pastes the UID from the Console receipt and attaches the role here.
async function loadTeamMemberIntoForm() {
  var uidEl = typeof $ === 'function' ? $('tfUid') : null;
  var uid = uidEl ? (uidEl.value || '').trim() : '';
  if (!uid) { setTeamFormMsg('اكتب الـ UID الأول.'); return { ok: false, error: 'الـ UID مطلوب' }; }
  var local = (teamMembers || []).find(function (m) { return m.id === uid; }) || null;
  var doc = local;
  var fb = window.StoreFB;
  if (!doc && fb && typeof fb.getAdminDoc === 'function') {
    try { doc = await fb.getAdminDoc(uid); } catch (e) { doc = null; }
  }
  if (!doc) {
    setTeamFormReadOnly(false);
    setTeamFormMsg('الـ UID ده لسه مفيش ليه ملف — تأكد إن الحساب اتعمل في Console الأول، وبعدين احفظ الدور من هنا.');
    return { ok: true, mode: 'create' };
  }
  // A member the editor may not edit still loads — read-only, for
  // viewing: every field/select/checkbox and the save button are
  // disabled. The current and the new role are both the member's
  // role here (no role change happens at load time).
  var myUid = (window.StoreFB && window.StoreFB.state && window.StoreFB.state.user && window.StoreFB.state.user.uid) || null;
  var editable = canEditMember(myPermissions ? myPermissions.role : undefined, normalizeTeamRole(doc.role), normalizeTeamRole(doc.role), !!(myUid && uid === myUid));
  setTeamFormReadOnly(!editable);
  if (!editable) setTeamFormMsg('العضو ده مش قابل للتعديل من حسابك — العرض بس.');
  var setVal = function (id, v) { var el = typeof $ === 'function' ? $(id) : null; if (el) el.value = v || ''; };
  setVal('tfName', doc.name);
  setVal('tfEmail', doc.email);
  setVal('tfRole', normalizeTeamRole(doc.role));
  var perms = resolvePermissions(doc);
  TEAM_PAGES.forEach(function (p) {
    var el = typeof $ === 'function' ? $('tfPage_' + p) : null;
    if (el) el.checked = perms.pages.indexOf(p) !== -1;
  });
  TEAM_ACTIONS.forEach(function (a) {
    var el = typeof $ === 'function' ? $('tfAction_' + a) : null;
    if (el) el.checked = perms.actions.indexOf(a) !== -1;
  });
  if (editable) setTeamFormMsg('بيانات العضو اتحملت — عدّل واحفظ.');
  return { ok: true, mode: 'edit', readOnly: !editable };
}

function onTeamMemberSelect() {
  var sel = typeof $ === 'function' ? $('tfMember') : null;
  var uid = sel ? (sel.value || '').trim() : '';
  var uidEl = typeof $ === 'function' ? $('tfUid') : null;
  if (uidEl) uidEl.value = uid;
  if (uid) loadTeamMemberIntoForm();
  else {
    var setVal = function (id, v) { var el = typeof $ === 'function' ? $(id) : null; if (el) el.value = v || ''; };
    setVal('tfName', ''); setVal('tfEmail', ''); setVal('tfRole', 'sales-manager');
    setTeamFormMsg('');
    setTeamFormReadOnly(false);
    syncTeamFormPicks();
  }
}

async function submitTeamForm() {
  var getVal = function (id) {
    var el = typeof $ === 'function' ? $(id) : null;
    return el ? (el.value || '').trim() : '';
  };
  var uid = getVal('tfUid');
  var email = getVal('tfEmail');
  var name = getVal('tfName');
  var role = normalizeTeamRole(getVal('tfRole'));
  if (!uid) {
    teamToast('اكتب الـ UID — من إيصال إنشاء الحساب في Console', 'err');
    return { ok: false, error: 'الـ UID مطلوب — من إيصال إنشاء الحساب في Console' };
  }
  if (!email) {
    teamToast('اكتب إيميل العضو', 'err');
    return { ok: false, error: 'الإيميل مطلوب' };
  }
  // Signed out mid-flow: refuse to submit (nothing may be written
  // without a signed-in actor for the audit log).
  var fb = window.StoreFB;
  if (!fb || !fb.state || !fb.state.user) {
    teamToast('سجّل دخول الأول — مينفعش تحفظ وانت مسجّل خروج', 'err');
    return { ok: false, error: 'سجّل دخول الأول — مينفعش تحفظ وانت مسجّل خروج' };
  }
  // Edit gate (1.1.7): the editor's role from myPermissions, checked
  // against the target's CURRENT role (from the member list) and the
  // NEW role (from the form) before anything is enqueued.
  var editorRole = myPermissions ? myPermissions.role : undefined;
  var targetMember = (teamMembers || []).find(function (m) { return m.id === uid; }) || null;
  var currentRole = targetMember ? normalizeTeamRole(targetMember.role) : role;
  var isSelf = fb.state.user.uid === uid;
  if (!canEditMember(editorRole, currentRole, role, isSelf)) {
    teamToast('دي مش من صلاحياتك', 'err');
    return { ok: false, error: 'دي مش من صلاحياتك' };
  }
  var pages = TEAM_PAGES.filter(function (p) {
    var el = typeof $ === 'function' ? $('tfPage_' + p) : null;
    return el && el.checked;
  });
  var actions = TEAM_ACTIONS.filter(function (a) {
    var el = typeof $ === 'function' ? $('tfAction_' + a) : null;
    return el && el.checked;
  });
  // Picks ceiling (1.1.7): the submitted picks must stay inside
  // ROLE_DEFAULTS of the target's NEW role — an admin cannot grant a
  // sales-manager a pick outside that role's ceiling. The submit
  // TRIMS the picks to the ceiling (it does not refuse the whole
  // save). The owner is exempt: the root's permissions are complete
  // by definition.
  if (editorRole === 'admin') {
    var cap = ROLE_DEFAULTS[role] || { pages: [], actions: [] };
    pages = pages.filter(function (p) { return cap.pages.indexOf(p) !== -1; });
    actions = actions.filter(function (a) { return cap.actions.indexOf(a) !== -1; });
  }
  var before = targetMember;
  // The WHOLE submit (name, email, role, picks) goes
  // through the outbox as one role-edit write — the sync push
  // applies it via updateAdminRole. Nothing is written directly:
  // a direct profile write would split the submit in two and
  // fail offline while the role change queued.
  var enq;
  try {
    if (!App.sync || typeof App.sync.enqueueOutbox !== 'function') throw new Error('المزامنة مش متاحة');
    enq = await App.sync.enqueueOutbox({ kind: 'role-edit', uid: uid, role: role, pages: pages, actions: actions, name: name, email: email });
  } catch (e) {
    teamToast('تعذر حفظ العضو: ' + (e.message || e), 'err');
    return { ok: false, error: (e && e.message) || String(e) };
  }
  if (!enq || enq.ok === false) {
    teamToast('تعذر حفظ العضو في قائمة الانتظار', 'err');
    return { ok: false, error: 'تعذر حفظ العضو في قائمة الانتظار' };
  }
  // Optimistic list update — the member shows immediately.
  var member = { id: uid, name: name, email: email, role: role, permissions: { pages: pages, actions: actions } };
  var i = (teamMembers || []).findIndex(function (m) { return m.id === uid; });
  if (i !== -1) teamMembers[i] = Object.assign({}, teamMembers[i], member);
  else teamMembers.push(member);
  try { logActivity('تعديل صلاحية', uid + ' — ' + (before ? (before.role || '—') : 'جديد') + ' → ' + role); } catch (_) {}
  rTeam();
  teamToast('تم حفظ العضو — هيتبعت في المزامنة');
  return { ok: true, uid: uid };
}

// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
// 1.1.8 item 11: the debts page is new — sales-managers who
// already have stored picks do NOT inherit it (picks replace the
// role defaults), so the owner runs this one-time migration:
// every sales-manager with stored picks missing 'debts' gets it
// (and 'debts.collect') through the same role-edit outbox the Team
// form uses. Members with NO picks are untouched — they stay on
// the legacy default-allow / DENY rules, and the legacy emails get
// the page automatically through TEAM_PAGES.
async function grantDebtsPageToSalesManagers() {
  if (typeof isOwner !== 'function' || !isOwner()) {
    if (typeof toast === 'function') toast('الهجرة دي للمالك بس', 'err');
    return { error: 'forbidden' };
  }
  var updated = [], skipped = [];
  for (var i = 0; i < (teamMembers || []).length; i++) {
    var m = teamMembers[i];
    if (!m || normalizeTeamRole(m.role) !== 'sales-manager') continue;
    var perms = m.permissions || {};
    if (!Array.isArray(perms.pages)) { skipped.push(m.id || m.email || '?'); continue; }
    if (perms.pages.indexOf('debts') !== -1) { skipped.push(m.id || m.email || '?'); continue; }
    var pages = perms.pages.concat(['debts']);
    var actions = Array.isArray(perms.actions) ? perms.actions.slice() : [];
    if (actions.indexOf('debts.collect') === -1) actions.push('debts.collect');
    try {
      await App.sync.enqueueOutbox({ kind: 'role-edit', uid: m.id, role: m.role, pages: pages, actions: actions, name: m.name || '', email: m.email || '' });
      m.permissions = Object.assign({}, perms, { pages: pages, actions: actions });
      updated.push(m.id || m.email || '?');
    } catch (e) {
      try { if (typeof logActivity === 'function') logActivity('debts-migration-failed', (m.id || '') + ' ' + (e.message || e)); } catch (_) {}
      skipped.push(m.id || m.email || '?');
    }
  }
  try { if (typeof logActivity === 'function') logActivity('debts-migration', 'updated ' + updated.length + ' skipped ' + skipped.length, { category: 'general' }); } catch (e) {}
  if (typeof toast === 'function') toast(updated.length ? 'اتضافت صفحة الديون لـ ' + updated.length + ' مدير مبيعات' : 'مفيش حد محتاج الهجرة');
  return { updated: updated, skipped: skipped };
}
App.team = {
  render: rTeam,
  resolvePermissions,
  canSee,
  can,
  isOwner,
  isAdmin,
  canEditMember,
  setTeamFormReadOnly,
  setMyPermissions,
  getMyPermissions,
  applyPageVisibility,
  refreshMyPermissions,
  installPermissionRefresh,
  renderTeamForm,
  syncTeamFormPicks,
  submitTeamForm,
  loadTeamMemberIntoForm,
  onTeamMemberSelect,
  roleLabel,
  grantDebtsPageToSalesManagers,
  allPages: function () { return TEAM_PAGES.slice(); },
  allActions: function () { return TEAM_ACTIONS.slice(); },
};
