// CSP smoke test (1.1.9 §7.0, §10 test 16 — automated part).
// Run: npm run smoke:csp  (electron scripts/ai-csp-smoke.js)
// Opens the REAL index.html in Electron and proves the activated CSP
// does not break the app, and does block injected scripts:
//   1. the app boots to the login screen (#loginScreen visible);
//   2. the Cairo webfont loads (font-src / style-src allow the Google
//      Fonts hosts — a CSP regression here would leave the UI in a
//      fallback font);
//   3. no CSP violation is reported by the app itself before we
//      inject anything;
//   4. a <script> injected into the live DOM does NOT execute
//      (window.__cspProbe stays undefined) — script-src 'self' works.
// Exit 0 = green, 1 = red. No network calls except the app's own
// (Google Fonts); no Firebase login is attempted.
// NOTE: cannot run in the implementation VM (no Electron there) —
// this runs in CI (build-windows.yml, after `node --test`) and on
// Mohamed's laptop. The MANUAL part of test 16 (sync / auth /
// Cloudinary / iframe / manifest / print with a real login) is a
// field checklist, not part of this script.
'use strict';
const path = require('path');

const TIMEOUT_MS = 60000;
const FONT_TIMEOUT_MS = 15000;

function fail(msg) {
  console.error('CSP SMOKE FAIL: ' + msg);
  process.exit(1);
}

async function main() {
  // eslint-disable-next-line global-require
  const { app, BrowserWindow } = require('electron');
  const hardTimeout = setTimeout(() => fail('timed out after ' + TIMEOUT_MS + 'ms'), TIMEOUT_MS);
  hardTimeout.unref();

  await app.whenReady();
  const violations = [];
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true },
  });
  win.webContents.on('console-message', (event, level, message) => {
    if (/Content Security Policy/i.test(message)) violations.push(message);
  });
  win.webContents.on('did-fail-load', (event, code, desc) => {
    fail('index.html failed to load: ' + code + ' ' + desc);
  });

  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  // Let the renderer boot (auth state resolves, login screen shows).
  await new Promise((r) => setTimeout(r, 3000));

  const boot = await win.webContents.executeJavaScript(
    `(() => {
      const login = document.getElementById('loginScreen');
      const app = document.getElementById('app');
      return {
        loginExists: !!login,
        loginVisible: !!login && !login.classList.contains('hidden'),
        appExists: !!app,
        title: document.title,
      };
    })()`
  );
  if (!boot.loginExists) fail('login screen element #loginScreen is missing');
  if (!boot.appExists) fail('app shell #app is missing');
  if (!boot.loginVisible) fail('the app did not boot to the login screen (loginScreen still hidden)');
  console.log('CSP SMOKE: booted to the login screen');

  // Cairo must load: proves font-src/style-src allow Google Fonts.
  const fontOk = await Promise.race([
    win.webContents.executeJavaScript(
      `document.fonts.load('16px Cairo').then(() => document.fonts.check('16px Cairo')).catch(() => false)`
    ),
    new Promise((r) => setTimeout(() => r('timeout'), FONT_TIMEOUT_MS)),
  ]);
  if (fontOk === 'timeout') fail('Cairo font did not load within ' + FONT_TIMEOUT_MS + 'ms (CSP or network)');
  if (fontOk !== true) fail('Cairo font failed to load (document.fonts.check returned false)');
  console.log('CSP SMOKE: Cairo font loaded');

  // The app itself must not trip CSP before we inject anything.
  if (violations.length > 0) {
    fail('the app reported CSP violations on boot:\n' + violations.join('\n'));
  }

  // Inject a script into the live DOM: CSP must block it.
  await win.webContents.executeJavaScript(
    `(() => {
      const s = document.createElement('script');
      s.textContent = 'window.__cspProbe = true;';
      document.head.appendChild(s);
      return true;
    })()`
  );
  await new Promise((r) => setTimeout(r, 500));
  const probe = await win.webContents.executeJavaScript(
    'typeof window.__cspProbe === "undefined" ? "blocked" : "EXECUTED"'
  );
  if (probe !== 'blocked') fail('injected inline script EXECUTED — script-src is not enforcing');
  console.log('CSP SMOKE: injected script was blocked');

  clearTimeout(hardTimeout);
  console.log('CSP SMOKE: green');
  app.quit();
  process.exit(0);
}

main().catch((e) => fail(e && e.stack ? e.stack : String(e)));
