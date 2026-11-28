// Store Manager 1.1.6 — waybill data page (Task 6).
// The waybill data page owns the data printed on every waybill:
// brand name, delivery-company name, contact phone. Set once,
// printed on every waybill. Storage: Firestore storeSettings/waybill
// (a single document, pulled by the normal sync into the settings
// cache — no listener of its own). Edit permission: owner and admin
// only; everyone else who can see Settings gets the card read-only.
// The print path (waybill.js) reads this data at print time through
// getWaybillData(); the per-order shipping-company field is the
// fallback. Loaded by index.html after core.js (it uses escHtml/$ at
// load) and after auth.js (it wires applyCfg()).
globalThis.App = globalThis.App || {};

var WAYBILL_DEFAULT_PHONE = '01557887719';

function normalizeWaybillData(raw) {
  var r = raw || {};
  var phone = String(r.contactPhone == null ? '' : r.contactPhone).trim();
  return {
    brandName: String(r.brandName == null ? '' : r.brandName).trim(),
    deliveryCompanyName: String(r.deliveryCompanyName == null ? '' : r.deliveryCompanyName).trim(),
    contactPhone: phone || WAYBILL_DEFAULT_PHONE
  };
}

// The cached waybill doc (sync pulls storeSettings/waybill) with the
// defaults applied. Never reads live — the cache is the source.
function getWaybillData() {
  var st = (typeof storeCache !== 'undefined' && storeCache && storeCache.collections && storeCache.collections.settings) || {};
  return normalizeWaybillData(st.waybill || {});
}

// Edit permission: owner and admin only. Fail closed when the member
// permissions have not resolved yet.
function canEditWaybill() {
  var p = (typeof App !== 'undefined' && App.team && typeof App.team.getMyPermissions === 'function')
    ? App.team.getMyPermissions() : null;
  if (!p) return false;
  return p.role === 'owner' || p.role === 'admin';
}

function renderWaybillDataSettings() {
  var page = (typeof document !== 'undefined') ? document.getElementById('pg-settings') : null;
  if (!page) return;
  var host = document.getElementById('waybillDataHost');
  if (!host) {
    host = document.createElement('div');
    host.id = 'waybillDataHost';
    page.appendChild(host);
  }
  var d = getWaybillData();
  var editable = canEditWaybill();
  var dis = editable ? '' : ' disabled';
  host.innerHTML = '<div class="cd" style="max-width:500px;margin-top:16px">' +
    '<div class="cd-hd"><div class="cd-t"><div class="cd-ti" style="background:var(--accg)">' +
    '<svg class="ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>' +
    '</div><span>بيانات البوليصة</span></div></div>' +
    '<div style="padding:22px">' +
    '<div style="font-size:12px;color:var(--t3);margin-bottom:12px">البيانات دي بتتطبع على كل بوليصة شحن — اسم المتجر وشركة الشحن ورقم التواصل. بتتظبط مرة واحدة من هنا.</div>' +
    '<div class="fg">' +
    '<div class="fgr full"><label>اسم المتجر (يظهر أعلى البوليصة)</label><input id="wbBrand" value="' + escHtml(d.brandName) + '"' + dis + '></div>' +
    '<div class="fgr full"><label>شركة الشحن</label><input id="wbShipCo" value="' + escHtml(d.deliveryCompanyName) + '"' + dis + '></div>' +
    '<div class="fgr full"><label>رقم التواصل (يظهر أسفل البوليصة)</label><input id="wbPhone" value="' + escHtml(d.contactPhone) + '"' + dis + ' style="direction:ltr;text-align:left"></div>' +
    '</div>' +
    (editable
      ? '<div style="margin-top:16px;display:flex;gap:8px"><button class="btn btn-p" onclick="saveWaybillDataSettings()">حفظ بيانات البوليصة</button><button class="btn btn-g" onclick="renderWaybillDataSettings()">إلغاء التعديلات</button></div>'
      : '<div style="font-size:12px;color:var(--t3);margin-top:12px">التعديل متاح لمالك البرنامج والأدمن بس.</div>') +
    '</div></div>';
}

async function saveWaybillDataSettings() {
  if (!canEditWaybill()) { toast('دي مش من صلاحياتك', 'err'); return { ok: false, error: 'forbidden' }; }
  var fb = (typeof window !== 'undefined') ? window.StoreFB : null;
  if (!fb || typeof fb.saveWaybillData !== 'function') {
    toast('حفظ بيانات البوليصة مش متاح في النسخة دي', 'err');
    return { ok: false, error: 'unavailable' };
  }
  var brand = (($('wbBrand') ? $('wbBrand').value : '') || '').trim();
  var shipCo = (($('wbShipCo') ? $('wbShipCo').value : '') || '').trim();
  var phone = (($('wbPhone') ? $('wbPhone').value : '') || '').replace(/[^0-9]/g, '');
  if (phone && (phone.length < 10 || phone.length > 15)) {
    toast('رقم التواصل لازم يكون 10–15 رقم', 'err');
    return { ok: false, error: 'phone' };
  }
  var data = normalizeWaybillData({ brandName: brand, deliveryCompanyName: shipCo, contactPhone: phone });
  try {
    await fb.saveWaybillData(data);
  } catch (e) {
    toast((e && e.message) || 'تعذر الحفظ', 'err');
    return { ok: false, error: 'save-failed' };
  }
  // Optimistic cache update so the print path uses the new data
  // before the next sync pulls the doc.
  try {
    if (typeof storeCache !== 'undefined' && storeCache && storeCache.collections) {
      storeCache.collections.settings = storeCache.collections.settings || {};
      storeCache.collections.settings.waybill = data;
      if (typeof App !== 'undefined' && App.sync && typeof App.sync.saveSnapshot === 'function') App.sync.saveSnapshot();
    }
  } catch (e) { /* the next sync pulls the doc anyway */ }
  if (typeof logActivity === 'function') {
    logActivity('حفظ بيانات البوليصة', data.brandName || '', {
      category: 'write-through', entityId: 'waybill',
      fields: { brandName: data.brandName, deliveryCompanyName: data.deliveryCompanyName }
    });
  }
  toast('تم حفظ بيانات البوليصة');
  renderWaybillDataSettings();
  return { ok: true, data: data };
}

// Settings-page wiring: showPage('settings') runs applyCfg() —
// refresh both the waybill card and the migration card then. This
// module loads after auth.js, so applyCfg exists by now.
function installWaybillSettingsWiring() {
  if (installWaybillSettingsWiring.done) return;
  installWaybillSettingsWiring.done = true;
  if (typeof window !== 'undefined' && typeof window.applyCfg === 'function' && !window.applyCfg.__waybillWrapped) {
    var orig = window.applyCfg;
    var wrapped = function () {
      var r = orig.apply(this, arguments);
      try { renderWaybillDataSettings(); } catch (e) {}
      try { if (typeof renderMigrationSettings === 'function') renderMigrationSettings(); } catch (e) {}
      return r;
    };
    wrapped.__waybillWrapped = true;
    window.applyCfg = wrapped;
  }
  renderWaybillDataSettings();
  try { if (typeof renderMigrationSettings === 'function') renderMigrationSettings(); } catch (e) {}
}
installWaybillSettingsWiring();

App.waybillData = {
  WAYBILL_DEFAULT_PHONE: WAYBILL_DEFAULT_PHONE,
  getWaybillData: getWaybillData,
  normalizeWaybillData: normalizeWaybillData,
  canEditWaybill: canEditWaybill,
  renderWaybillDataSettings: renderWaybillDataSettings,
  saveWaybillDataSettings: saveWaybillDataSettings,
  installWaybillSettingsWiring: installWaybillSettingsWiring
};
