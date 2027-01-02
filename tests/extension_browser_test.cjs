const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const extensionDir = path.join(root, 'dist/extension');
const contentPath = path.join(extensionDir, 'content.js');
const manifestPath = path.join(extensionDir, 'manifest.json');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const out = process.env.EXTENSION_BROWSER_OUTPUT || path.join(root, 'dist/test-results/extension');
const checks = [];
const errors = [];
const requests = [];
fs.mkdirSync(out, { recursive: true });

const gameFixture = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">
<style>body{margin:0;background:#263139}</style>
<script>
window.game = {
  settings: { renderDist: 8, shaders: 2, clouds: true, graphics: 'fancy', fov: 90 },
  renderer: { renderDist: 8, resScale: 1, showClouds: true },
  state: 'menu'
};
window.Account = { id: 'offline' };
(function mark() {
  const version = document.querySelector('#pe-hud .pe-brand small')?.textContent;
  if (window.__peLoaded === true && version) {
    document.documentElement.dataset.peLoaded = '1';
    document.documentElement.dataset.peVersion = version;
    return;
  }
  setTimeout(mark, 50);
})();
</script>`;
const wrapperFixture = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">
<style>html,body{margin:0;padding:0;height:100%;background:#263139}iframe{display:block;border:0;width:100%;height:100%}</style>
<iframe src="https://www.bilibilitoy.com/toy/potatoepic/57267118414848-v69283/index.html" sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-downloads allow-pointer-lock allow-top-navigation-by-user-activation" allow="pointer-lock" allowfullscreen></iframe>`;

class CdpClient {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', event => {
      let message;
      try { message = JSON.parse(String(event.data)); } catch (error) { return; }
      if (message.id) {
        const task = this.pending.get(message.id);
        if (!task) return;
        this.pending.delete(message.id);
        if (message.error) task.reject(new Error(message.error.message));
        else task.resolve(message.result || {});
      } else if (message.method) {
        for (const listener of this.listeners.get(message.method) || []) listener(message.params || {});
      }
    });
    this.ws.addEventListener('close', () => {
      for (const task of this.pending.values()) task.reject(new Error('Chrome DevTools connection closed'));
      this.pending.clear();
    });
  }

  async connect() { await this.opened; }

  send(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try { this.ws.send(JSON.stringify({ id, method, params })); }
      catch (error) { this.pending.delete(id); reject(error); }
    });
  }

  on(method, listener) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(listener);
    return () => this.listeners.get(method)?.delete(listener);
  }

  waitFor(method, timeout = 15000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { off(); reject(new Error('Timed out waiting for ' + method)); }, timeout);
      const off = this.on(method, params => { clearTimeout(timer); off(); resolve(params); });
    });
  }

  async evaluate(expression, contextId) {
    const params = {
      expression, awaitPromise: true, returnByValue: true, userGesture: true,
    };
    if (contextId) params.contextId = contextId;
    const reply = await this.send('Runtime.evaluate', params);
    if (reply.exceptionDetails) {
      const detail = reply.exceptionDetails.exception?.description || reply.exceptionDetails.text;
      throw new Error('Browser evaluation failed: ' + detail);
    }
    return reply.result?.value;
  }

  close() { try { this.ws.close(); } catch (error) { } }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitUntil(test, timeout = 10000, label = 'condition') {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await test();
    if (value) return value;
    await sleep(40);
  }
  throw new Error('Timed out waiting for ' + label);
}

function findBrowser() {
  const candidates = [
    process.env.EXTENSION_BROWSER_PATH,
    process.env.CHROME_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
  ].filter(Boolean);
  return candidates.find(candidate => fs.existsSync(candidate));
}

async function run() {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const source = fs.readFileSync(contentPath, 'utf8');
  assert.equal(manifest.manifest_version, 3, 'extension must use Manifest V3');
  assert.equal(manifest.version, pkg.version, 'manifest version must match package.json');
  const contentScript = manifest.content_scripts && manifest.content_scripts[0];
  assert.ok(contentScript, 'manifest must declare a content script');
  assert.equal(contentScript.world, 'MAIN', 'content script must run in the page MAIN world');
  assert.equal(contentScript.run_at, 'document_start', 'content script must run at document_start');
  assert.equal(contentScript.all_frames, true, 'content script must inject into the game iframe');
  assert.deepEqual(contentScript.js, ['content.js'], 'content script entry mismatch');
  assert.ok(!source.startsWith('// ==UserScript=='), 'content script must not contain userscript metadata');
  assert.equal(typeof WebSocket, 'function', 'Node.js with built-in WebSocket is required');
  const chromePath = findBrowser();
  assert(chromePath, 'Edge, Chromium or Chrome was not found; set EXTENSION_BROWSER_PATH to a browser that allows --load-extension');

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'erbium-legit-extension-chrome-'));
  const activePortFile = path.join(profile, 'DevToolsActivePort');
  let chrome;
  let browserCdp;
  let pageCdp;
  try {
    chrome = spawn(chromePath, [
      '--headless=new', '--no-first-run', '--no-default-browser-check', '--no-sandbox',
      '--disable-gpu', '--disable-background-networking', '--disable-component-update',
      '--disable-site-isolation-trials', '--disable-features=IsolateOrigins,site-per-process',
      '--remote-allow-origins=*', '--remote-debugging-port=0', '--user-data-dir=' + profile,
      '--disable-extensions-except=' + extensionDir,
      '--load-extension=' + extensionDir,
      'about:blank',
    ], { stdio: 'ignore', windowsHide: true });
    let spawnError;
    chrome.once('error', error => { spawnError = error; });
    await waitUntil(() => {
      if (spawnError) throw spawnError;
      if (!fs.existsSync(activePortFile)) return false;
      const lines = fs.readFileSync(activePortFile, 'utf8').trim().split(/\r?\n/);
      return lines.length >= 2 ? lines : false;
    }, 20000, 'Chrome DevTools startup');
    const [portText, browserPath] = fs.readFileSync(activePortFile, 'utf8').trim().split(/\r?\n/);
    const port = Number(portText);
    assert(Number.isInteger(port) && port > 0, 'Chrome returned an invalid DevTools port');
    const browserUrl = 'ws://127.0.0.1:' + port + browserPath;

    browserCdp = new CdpClient(browserUrl);
    await browserCdp.connect();
    const { targetId } = await browserCdp.send('Target.createTarget', { url: 'about:blank' });
    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    const target = targets.find(item => item.id === targetId);
    assert(target?.webSocketDebuggerUrl, 'Could not attach to the offline browser tab');
    pageCdp = new CdpClient(target.webSocketDebuggerUrl);
    await pageCdp.connect();
    await pageCdp.send('Page.enable');
    await pageCdp.send('Runtime.enable');
    await pageCdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    pageCdp.on('Runtime.exceptionThrown', event => {
      errors.push(event.exceptionDetails.exception?.description || event.exceptionDetails.text || 'browser exception');
    });
    pageCdp.on('Fetch.requestPaused', event => {
      requests.push(event.request.url);
      const isWrapper = event.request.url.startsWith('https://www.bilibili.com/toy/potatoepic/');
      pageCdp.send('Fetch.fulfillRequest', {
        requestId: event.requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
        body: Buffer.from(isWrapper ? wrapperFixture : gameFixture).toString('base64'),
      }).catch(error => errors.push(error.message));
    });

    const loadedWrapper = pageCdp.waitFor('Page.loadEventFired');
    await pageCdp.send('Page.navigate', { url: 'https://www.bilibili.com/toy/potatoepic/index.html' });
    await loadedWrapper;
    const gameFrame = await waitUntil(async () => {
      const { frameTree } = await pageCdp.send('Page.getFrameTree');
      const found = (frameTree.childFrames || []).find(item => /bilibilitoy\.com\/toy\/potatoepic\//.test(item.frame.url));
      return found ? found.frame : null;
    }, 10000, 'game iframe');
    const { executionContextId } = await pageCdp.send('Page.createIsolatedWorld', {
      frameId: gameFrame.id, worldName: 'extension-test',
    });
    await waitUntil(() => pageCdp.evaluate(`Boolean(
      document.documentElement.dataset.peLoaded === '1' &&
      document.documentElement.dataset.peVersion === ${JSON.stringify(pkg.version)}
    )`, executionContextId), 10000, 'iframe extension content script injection');
    const injected = await pageCdp.evaluate(`(() => ({
      loaded: document.documentElement.dataset.peLoaded === '1',
      brand: document.querySelector('#pe-hud .pe-brand')?.childNodes[0]?.textContent || '',
      version: document.querySelector('#pe-hud .pe-brand small')?.textContent || '',
      hasFonts: Boolean(document.getElementById('naven-fonts')),
      hasCss: Boolean(document.getElementById('pe-ui-css')),
    }))()`, executionContextId);
    const topFrame = await pageCdp.evaluate(`({
      hasHud: Boolean(document.getElementById('pe-hud')),
      hasCss: Boolean(document.getElementById('pe-ui-css')),
    })`);
    assert.equal(injected.loaded, true, 'content script must run in the game iframe MAIN world');
    assert.equal(injected.brand, 'Erbium', 'extension UI did not build in the game iframe');
    assert.equal(injected.version, pkg.version, 'extension UI version mismatch');
    assert.equal(injected.hasFonts, true, 'embedded fonts were not injected into the game iframe');
    assert.equal(injected.hasCss, true, 'UI stylesheet was not injected into the game iframe');
    assert.equal(topFrame.hasHud, false, 'platform wrapper page must not build the game UI');
    assert.equal(topFrame.hasCss, false, 'platform wrapper page must not inject game styles');
    checks.push('Unpacked Manifest V3 extension loads and injects its MAIN world content script into the sandboxed game iframe');
    checks.push('Extension UI builds inside the game iframe with the numeric version, embedded fonts and stylesheet');

    const loadedDirect = pageCdp.waitFor('Page.loadEventFired');
    await pageCdp.send('Page.navigate', { url: 'https://www.bilibilitoy.com/toy/potatoepic/offline-extension' });
    await loadedDirect;
    await waitUntil(() => pageCdp.evaluate(`Boolean(
      window.__peLoaded === true &&
      document.querySelector('#pe-hud .pe-brand small')?.textContent === ${JSON.stringify(pkg.version)}
    )`), 10000, 'direct game page injection');
    const direct = await pageCdp.evaluate(`({
      loaded: window.__peLoaded === true,
      version: document.querySelector('#pe-hud .pe-brand small')?.textContent || '',
      globalsVisible: Boolean(window.game && window.game.renderer && window.Account),
    })`);
    assert.equal(direct.loaded, true, 'content script must run in the page MAIN world');
    assert.equal(direct.version, pkg.version, 'direct game page version mismatch');
    assert.equal(direct.globalsVisible, true, 'page game globals must be available to the content script');
    checks.push('Direct game page also receives the MAIN world content script with game globals visible');

    const loadedOther = pageCdp.waitFor('Page.loadEventFired');
    await pageCdp.send('Page.navigate', { url: 'https://www.bilibilitoy.com/toy/other/offline-extension' });
    await loadedOther;
    await sleep(500);
    const other = await pageCdp.evaluate(`({
      loaded: window.__peLoaded === true,
      hasHud: Boolean(document.getElementById('pe-hud')),
      hasCss: Boolean(document.getElementById('pe-ui-css')),
    })`);
    assert.equal(other.loaded, false, 'content script must not inject on unmatched game paths');
    assert.equal(other.hasHud, false, 'extension UI must not build on unmatched game paths');
    assert.equal(other.hasCss, false, 'extension styles must not inject on unmatched game paths');
    checks.push('Content script stays inactive on unmatched paths');

    assert.deepEqual(errors, [], 'browser errors: ' + errors.join(' | '));
    checks.push('No browser errors occurred while loading the unpacked extension');

    const report = { checks, requests, errors, extension: extensionDir, version: pkg.version };
    fs.writeFileSync(path.join(out, 'extension-browser-results.json'), JSON.stringify(report, null, 2));
    for (const name of checks) console.log('PASS ' + name);
    console.log(JSON.stringify({ count: checks.length, report: path.join(out, 'extension-browser-results.json') }));
  } finally {
    try { pageCdp?.close(); } catch (error) { }
    try { browserCdp?.close(); } catch (error) { }
    if (chrome && chrome.exitCode === null) {
      try { chrome.kill(); } catch (error) { }
      await sleep(200);
    }
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (error) { }
  }
}

run().catch(error => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
