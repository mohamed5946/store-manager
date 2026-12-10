// Tests for seo-rebuild.js (Store Manager PC — GitHub workflow
// dispatch for the store SEO rebuild). Spins up a local HTTP server
// as a fake api.github.com; no network, no Electron, no real token
// (the token used here is a dummy string, never a real secret).
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const http = require('node:http');

const { dispatchSeoRebuild } = require(path.join(__dirname, '..', 'seo-rebuild.js'));

const FAKE_TOKEN = 'test-token-123';

// Local server; `handler` sees the exact request the helper sends.
async function withServer(t, handler) {
  const server = http.createServer(handler);
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return 'http://127.0.0.1:' + server.address().port;
}

// Reads the JSON body of one request.
function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

test('success 204: POSTs the dispatch with ref + target live and the token header', async (t) => {
  let seen = null;
  const base = await withServer(t, async (req, res) => {
    seen = { method: req.method, url: req.url, auth: req.headers.authorization, body: await readJson(req) };
    res.writeHead(204);
    res.end();
  });
  const result = await dispatchSeoRebuild({ token: FAKE_TOKEN, ref: 'main', apiBase: base });
  assert.deepEqual(result, { ok: true, ref: 'main' });
  assert.equal(seen.method, 'POST');
  assert.equal(seen.url, '/repos/mohamed5946/store/actions/workflows/seo-rebuild.yml/dispatches');
  assert.equal(seen.auth, 'Bearer ' + FAKE_TOKEN);
  assert.deepEqual(seen.body, { ref: 'main', inputs: { target: 'live' } });
});

test('custom ref: the ref from settings is sent as-is', async (t) => {
  let body = null;
  const base = await withServer(t, async (req, res) => {
    body = await readJson(req);
    res.writeHead(204);
    res.end();
  });
  const result = await dispatchSeoRebuild({ token: FAKE_TOKEN, ref: 'seo-product-pages', apiBase: base });
  assert.equal(result.ok, true);
  assert.equal(result.ref, 'seo-product-pages');
  assert.equal(body.ref, 'seo-product-pages');
});

test('missing ref: defaults to main', async (t) => {
  let body = null;
  const base = await withServer(t, async (req, res) => {
    body = await readJson(req);
    res.writeHead(204);
    res.end();
  });
  const result = await dispatchSeoRebuild({ token: FAKE_TOKEN, apiBase: base });
  assert.equal(result.ok, true);
  assert.equal(body.ref, 'main');
});

test('missing token: fails before any HTTP call', async (t) => {
  let called = false;
  const result = await dispatchSeoRebuild({
    token: '',
    fetchImpl: async () => { called = true; throw new Error('must not be called'); }
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'أضف رمز GitHub أولاً');
  assert.equal(called, false, 'no HTTP call without a token');
});

test('401: bad token, message names the token (never its value)', async (t) => {
  const base = await withServer(t, (req, res) => { res.writeHead(401); res.end('{}'); });
  const result = await dispatchSeoRebuild({ token: FAKE_TOKEN, ref: 'main', apiBase: base });
  assert.equal(result.ok, false);
  assert.equal(result.status, 401);
  assert.match(result.error, /غير صحيح/);
  assert.ok(!result.error.includes(FAKE_TOKEN), 'error must never contain the token');
});

test('404: workflow or branch not found', async (t) => {
  const base = await withServer(t, (req, res) => { res.writeHead(404); res.end('{}'); });
  const result = await dispatchSeoRebuild({ token: FAKE_TOKEN, ref: 'main', apiBase: base });
  assert.equal(result.ok, false);
  assert.equal(result.status, 404);
  assert.match(result.error, /غير موجود/);
  assert.ok(!result.error.includes(FAKE_TOKEN), 'error must never contain the token');
});

test('422: dispatch rejected', async (t) => {
  const base = await withServer(t, (req, res) => { res.writeHead(422); res.end('{}'); });
  const result = await dispatchSeoRebuild({ token: FAKE_TOKEN, ref: 'main', apiBase: base });
  assert.equal(result.ok, false);
  assert.equal(result.status, 422);
  assert.match(result.error, /تعذّر تشغيل/);
});

test('500: generic HTTP failure carries the status', async (t) => {
  const base = await withServer(t, (req, res) => { res.writeHead(500); res.end('{}'); });
  const result = await dispatchSeoRebuild({ token: FAKE_TOKEN, ref: 'main', apiBase: base });
  assert.equal(result.ok, false);
  assert.equal(result.status, 500);
  assert.match(result.error, /HTTP 500/);
});

test('network failure: reports a connection problem, not a crash', async (t) => {
  const result = await dispatchSeoRebuild({
    token: FAKE_TOKEN,
    fetchImpl: async () => { throw new Error('fetch failed'); }
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /تعذّر الاتصال/);
  assert.ok(!result.error.includes(FAKE_TOKEN), 'error must never contain the token');
});
