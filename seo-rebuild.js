// GitHub workflow dispatch for the store SEO rebuild (Store Manager PC).
//
// The store site (https://store-3384c.web.app) gets its SEO product
// pages from a GitHub Actions workflow in the store repo
// (mohamed5946/store, .github/workflows/seo-rebuild.yml). This module
// triggers that workflow through the GitHub API — POST
// /repos/mohamed5946/store/actions/workflows/seo-rebuild.yml/dispatches
// with {ref, inputs: {target: "live"}}.
//
// Pure Node (fetch only) with no Electron dependency, so it is
// unit-testable from plain node — see test/seo-rebuild.test.js.
//
// Security: the token arrives as an argument from the caller (the
// renderer reads it from the local config file, never from source).
// It is sent in the Authorization header only and is NEVER written
// to any log, error message, or return value.
'use strict';

const SEO_OWNER = 'mohamed5946';
const SEO_REPO = 'store';
const SEO_WORKFLOW = 'seo-rebuild.yml';
const SEO_API_BASE = 'https://api.github.com';
const SEO_TIMEOUT_MS = 15000; // same budget as the updater's manifest fetch

function dispatchUrl(apiBase) {
  return String(apiBase || SEO_API_BASE).replace(/\/+$/, '')
    + '/repos/' + SEO_OWNER + '/' + SEO_REPO
    + '/actions/workflows/' + SEO_WORKFLOW + '/dispatches';
}

// Maps a failed dispatch to a short Arabic message. The token is
// never part of any message.
function failureMessage(status, detail) {
  if (status === 401) return 'رمز GitHub غير صحيح أو منتهي — راجع الرمز المحفوظ في الإعدادات';
  if (status === 404) return 'سير العمل أو الفرع غير موجود — تأكد من دمج فرع seo-product-pages في main';
  if (status === 422) return 'تعذّر تشغيل سير العمل — تحقق من اسم الفرع';
  if (status) return 'تعذّر إرسال طلب التحديث (HTTP ' + status + ')';
  return 'تعذّر الاتصال بـ GitHub — تحقق من الإنترنت ثم حاول مرة أخرى';
}

async function dispatchSeoRebuild(opts) {
  const o = opts || {};
  const token = String(o.token || '').trim();
  const ref = String(o.ref || 'main').trim() || 'main';
  if (!token) return { ok: false, error: 'أضف رمز GitHub أولاً' };

  const fetchImpl = o.fetchImpl || fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, o.timeoutMs || SEO_TIMEOUT_MS);
  try {
    const res = await fetchImpl(dispatchUrl(o.apiBase), {
      method: 'POST',
      headers: {
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ ref: ref, inputs: { target: 'live' } }),
      signal: ctrl.signal
    });
    // 204 No Content is the only success: the dispatch was accepted
    // and the workflow run is queued.
    if (res.status === 204) return { ok: true, ref: ref };
    return { ok: false, error: failureMessage(res.status), status: res.status, ref: ref };
  } catch (e) {
    return { ok: false, error: e && e.name === 'AbortError' ? 'انتهت المهلة — مفيش اتصال؟' : failureMessage(0), ref: ref };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  dispatchSeoRebuild: dispatchSeoRebuild,
  dispatchUrl: dispatchUrl,
  failureMessage: failureMessage,
  SEO_OWNER: SEO_OWNER,
  SEO_REPO: SEO_REPO,
  SEO_WORKFLOW: SEO_WORKFLOW,
  SEO_API_BASE: SEO_API_BASE
};
