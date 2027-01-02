const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'dist/extension/content.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'dist/extension/manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const out = process.env.UI_BROWSER_OUTPUT || path.join(root, 'dist/test-results/ui');
const fixture = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>body{margin:0;background:#263139}</style>';
const checks = [];
const errors = [];
const requests = [];
fs.mkdirSync(out, { recursive: true });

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

  async evaluate(expression) {
    const reply = await this.send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true, userGesture: true,
    });
    if (reply.exceptionDetails) {
      const detail = reply.exceptionDetails.exception?.description || reply.exceptionDetails.text;
      throw new Error('Browser evaluation failed: ' + detail);
    }
    return reply.result?.value;
  }

  close() { try { this.ws.close(); } catch (error) { } }
}

function expose() {
  window.uiBrowserTest = {
    cfg, GUI_ITEMS, GUI_CATS, MODULE_GROUPS, MODULE_NAMES, MODULE_DESCRIPTIONS,
    buildPanel, setPanelVisible, updateOpenPanelButton, applyLanguage, translate, applyViewFov, applyRenderDistance, applyPerformanceBoost,
    applyCustomSkinData, clearCustomSkin, resolveCustomSkinTexture, resolveCustomSkinModel,
    resolveCustomSkinArm, installCustomSkinHooks, updateBladeSlash,
    resolvePlayerHighlightTexture, updatePlayerHighlight, updateNoFireShake,
    updateAimAssist, updateHorizontalSensitivity, updateRaidFeedToChat, updateTargetHud, clearTargetHud, targetHudFormatHealth,
  };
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

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find(candidate => fs.existsSync(candidate));
}

async function run() {
  assert.match(pkg.version, /^\d+(?:\.\d+)*$/, 'package version must be numeric');
  assert.equal(manifest.version, pkg.version, 'extension manifest version must match package.json');
  assert.equal(manifest.manifest_version, 3, 'extension must use Manifest V3');
  const marker = "console.log('[Erbium-Legit] loaded');";
  assert.equal(source.split(marker).length, 2, 'bundle must contain the unique test injection point');
  assert.equal(typeof WebSocket, 'function', 'Node.js with built-in WebSocket is required');
  const chromePath = findChrome();
  assert(chromePath, 'Chrome or Edge was not found; set CHROME_PATH to its executable');

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'erbium-legit-ui-chrome-'));
  const activePortFile = path.join(profile, 'DevToolsActivePort');
  let chrome;
  let browserCdp;
  let pageCdp;
  let targetId;
  try {
    chrome = spawn(chromePath, [
      '--headless=new', '--no-first-run', '--no-default-browser-check', '--no-sandbox',
      '--disable-gpu', '--disable-background-networking', '--disable-component-update',
      '--remote-allow-origins=*', '--remote-debugging-port=0', '--user-data-dir=' + profile,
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
    ({ targetId } = await browserCdp.send('Target.createTarget', { url: 'about:blank' }));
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
      pageCdp.send('Fetch.fulfillRequest', {
        requestId: event.requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
        body: Buffer.from(fixture).toString('base64'),
      }).catch(error => errors.push(error.message));
    });

    const loaded = pageCdp.waitFor('Page.loadEventFired');
    await pageCdp.send('Page.navigate', { url: 'https://www.bilibilitoy.com/toy/potatoepic/offline-ui' });
    await loaded;
    await pageCdp.evaluate(`(() => {
      localStorage.clear();
      localStorage.setItem('pe_assist_cfg_v1', JSON.stringify({
        panel: false, chinese: false, watermark: true, arraylist: true, performance: false, viewFov: 0, guiScale: 1,
        legitRecoil: true, legitBallistics: true, legitMoveFix: true,
        esp: true, aim: true, nospread: true, bhop: true,
        keys: { esp: 'F9', bhop: 'KeyX' },
      }));
      window.setInterval = () => 1;
      return true;
    })()`);

    const injection = source.replace(marker, '(' + expose.toString() + ')();');
    await pageCdp.evaluate(`(() => {
      let injectionError = '';
      window.addEventListener('error', event => { injectionError = event.message + ' @ ' + event.lineno + ':' + event.colno; });
      const script = document.createElement('script');
      script.textContent = ${JSON.stringify(injection)};
      (document.head || document.documentElement).appendChild(script);
      script.remove();
      if (!window.uiBrowserTest) throw new Error('Injection failed: ' + (injectionError || 'no global exposed'));
      uiBrowserTest.buildPanel();
      uiBrowserTest.setPanelVisible(true);
      return true;
    })()`);
    await waitUntil(() => pageCdp.evaluate(`getComputedStyle(document.querySelector('.pe-shell')).opacity === '1'`), 5000, 'panel to appear');

    const names = {
      watermark: ['Watermark', '客户端水印'], arraylist: ['Module List', '功能列表'],
      performance: ['Performance', '性能显示'], performanceBoost: ['Performance Boost', '性能优化'], viewFov: ['View FOV', '镜头视野'],
      renderDistance: ['Render Distance', '渲染距离'],
      customSkin: ['Custom Skin', '自定义皮肤'], bladeSlash: ['Hand Outline', '刀光'],
      playerHighlight: ['Player Highlight', '人物高亮'], targetHud: ['TargetHUD', '目标信息'],
      noFireShake: ['No Fire Shake', '开枪无抖动'], aimAssist: ['Target Assist', '辅助瞄准'],
      raidFeedToChat: ['Kill Feed to Chat', '淘汰信息进聊天栏'],
      champions2021: ['Champions 2021', '21冠军击杀反馈'],
      horizontalSensitivity: ['Horizontal Sensitivity', '水平灵敏度'],
      guiScale: ['GUI Scale', '菜单缩放'], chinese: ['Chinese', '中文界面'], binds: ['Key Bindings', '按键绑定'],
    };
    const result = await pageCdp.evaluate(`(async () => {
      const checks = [];
      const check = async (name, fn) => { await fn(); checks.push(name); };
      const assert = (condition, message) => { if (!condition) throw new Error(message || 'assertion failed'); };
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const waitFor = async (fn, label) => {
        const end = Date.now() + 5000;
        while (Date.now() < end) { if (fn()) return; await wait(25); }
        throw new Error('Timed out waiting for ' + label);
      };
      const names = ${JSON.stringify(names)};
      const card = key => document.querySelector('[data-module="' + key + '"]');
      const category = name => document.querySelector('.pe-cat[data-cat="' + name + '"]');
      const click = node => { assert(node, 'missing clickable element'); node.click(); };
      const visibleCards = () => [...document.querySelectorAll('.pe-mod:not([hidden])')].map(node => node.dataset.module);
      const removedCards = ['legitRecoil', 'legitRecoilStrength', 'legitRecoilSpeed', 'legitRecoilDelay', 'legitBallistics', 'legitBallisticsFov', 'legitBallisticsStrength', 'legitMoveFix', 'aim', 'silent', 'trigger', 'esp', 'name', 'hp', 'dist', 'showFov', 'tracer', 'thirdPerson', 'rollSpeed', 'bhop', 'fly', 'disabler', 'acBypass'];

      await check('Erbium-Legit ' + ${JSON.stringify(pkg.version)} + ' UI build renders numeric version and only Render/Legit/Misc categories', async () => {
        assert(document.querySelector('.pe-brand').childNodes[0].textContent === 'Erbium', 'brand mismatch');
        assert(document.querySelector('.pe-brand small').textContent === ${JSON.stringify(pkg.version)}, 'version display mismatch');
        assert(JSON.stringify(uiBrowserTest.GUI_CATS) === JSON.stringify(['Render', 'Legit', 'Misc']), 'category catalog mismatch');
        assert(category('Render') && category('Legit') && category('Misc'), 'sidebar categories mismatch');
        assert(uiBrowserTest.cfg.esp === undefined, 'removed settings remained');
        assert(JSON.stringify(uiBrowserTest.cfg.keys) === JSON.stringify({ panel: 'ShiftRight' }), 'removed bindings remained');
        const stored = JSON.parse(localStorage.getItem('pe_assist_cfg_v1'));
        assert(stored.esp === undefined, 'removed settings were not pruned from storage');
        for (const key of ${JSON.stringify(Object.keys(names))}) {
          if (key === 'binds') continue;
          assert(card(key)?.querySelector('.pe-mod-name').textContent === names[key][0], key + ' label mismatch');
        }
        for (const key of removedCards) assert(!card(key), key + ' card must not be rendered');
      });

      click(category('Render'));
      await waitFor(() => category('Render').dataset.active === '1' && card('guiScale').hidden && !card('watermark').hidden && !card('viewFov').hidden, 'Render category');
      await check('Render exposes only Watermark, ArrayList, Performance, Performance Boost, View FOV, Render Distance, Custom Skin, Hand Outline, Player Highlight, TargetHUD, No Fire Shake and Champions 2021', async () => {
        assert(JSON.stringify(visibleCards()) === JSON.stringify(['watermark', 'arraylist', 'performance', 'performanceBoost', 'viewFov', 'renderDistance', 'customSkin', 'bladeSlash', 'playerHighlight', 'targetHud', 'noFireShake', 'champions2021']), 'Render modules mismatch');
        const toggle = card('watermark').querySelector('.pe-mod-head');
        assert(card('watermark').dataset.on === '1' && toggle.getAttribute('aria-pressed') === 'true', 'watermark should start enabled');
        click(toggle);
        assert(card('watermark').dataset.on === '0' && uiBrowserTest.cfg.watermark === false, 'watermark did not toggle off');
        assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).watermark === false, 'watermark off was not persisted');
        click(toggle);
        assert(uiBrowserTest.cfg.watermark === true, 'watermark did not toggle back on');
      });

      await check('View FOV controls update, persist and restore the original camera FOV', async () => {
        const fovCard = card('viewFov');
        click(fovCard.querySelector('.pe-mod-head'));
        await waitFor(() => fovCard.dataset.expanded === '1', 'View FOV settings');
        const fovInput = fovCard.querySelector('[data-key="viewFov"] input[type="number"]');
        fovInput.value = '95'; fovInput.dispatchEvent(new Event('change', { bubbles: true }));
        assert(uiBrowserTest.cfg.viewFov === 95, 'View FOV did not update');
        assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).viewFov === 95, 'View FOV was not persisted');
        const oldGame = window.game;
        window.game = { settings: { fov: 90 } };
        uiBrowserTest.cfg.viewFov = 95; uiBrowserTest.applyViewFov();
        assert(window.game.settings.fov === 95, 'View FOV did not apply to the camera');
        uiBrowserTest.cfg.viewFov = 0; uiBrowserTest.applyViewFov();
        assert(window.game.settings.fov === 90, 'View FOV 0 did not restore the original camera');
        window.game = oldGame;
        uiBrowserTest.cfg.viewFov = 95;
      });

      await check('Performance Boost aggressively optimizes game rendering and restores it when disabled', async () => {
        const boostCard = card('performanceBoost');
        const head = boostCard.querySelector('.pe-mod-head');
        click(head);
        assert(uiBrowserTest.cfg.performanceBoost === true && boostCard.dataset.on === '1', 'performance boost did not enable');
        assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).performanceBoost === true, 'performance boost was not persisted');
        const oldGame = window.game;
        const game = {
          settings: { renderDist: 12, shaders: 2, clouds: true, graphics: 'fancy' },
          renderer: { renderDist: 12, resScale: 1, showClouds: true },
          sizeCalls: 0, graphicsCalls: 0,
          sizeCanvas() { this.sizeCalls++; },
          graphicsChanged() { this.graphicsCalls++; },
        };
        window.game = game;
        try {
          uiBrowserTest.applyPerformanceBoost();
          assert(game.settings.renderDist === 3 && game.renderer.renderDist === 3, 'render distance was not capped');
          assert(game.settings.shaders === 0 && game.settings.clouds === false && game.settings.graphics === 'fast', 'shader/cloud/graphics optimization mismatch');
          assert(game.renderer.showClouds === false && game.renderer.resScale === 0.5, 'renderer optimization mismatch');
          assert(game.sizeCalls === 1 && game.graphicsCalls === 1, 'optimization side effects missing');
          click(head);
          assert(uiBrowserTest.cfg.performanceBoost === false && boostCard.dataset.on === '0', 'performance boost did not disable');
          uiBrowserTest.applyPerformanceBoost();
          assert(game.settings.renderDist === 12 && game.renderer.renderDist === 12, 'render distance was not restored');
          assert(game.settings.shaders === 2 && game.settings.clouds === true && game.settings.graphics === 'fancy', 'shader/cloud/graphics was not restored');
          assert(game.renderer.showClouds === true && game.renderer.resScale === 1, 'renderer was not restored');
          assert(game.sizeCalls === 2 && game.graphicsCalls === 2, 'restoration side effects missing');
        } finally {
          window.game = oldGame;
          uiBrowserTest.cfg.performanceBoost = false;
          if (boostCard.dataset.on === '1') click(head);
        }
      });

      await check('Render Distance controls override and restore both game and renderer distance', async () => {
        const distanceCard = card('renderDistance');
        click(distanceCard.querySelector('.pe-mod-head'));
        await waitFor(() => distanceCard.dataset.expanded === '1', 'Render Distance settings');
        const distanceInput = distanceCard.querySelector('[data-key="renderDistance"] input[type="number"]');
        const oldGame = window.game;
        const game = { settings: { renderDist: 8 }, renderer: { renderDist: 8 } };
        window.game = game;
        try {
          distanceInput.value = '12'; distanceInput.dispatchEvent(new Event('change', { bubbles: true }));
          assert(uiBrowserTest.cfg.renderDistance === 12, 'Render Distance did not update');
          assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).renderDistance === 12, 'Render Distance was not persisted');
          assert(game.settings.renderDist === 12 && game.renderer.renderDist === 12, 'Render Distance did not apply');
          distanceInput.value = '0'; distanceInput.dispatchEvent(new Event('change', { bubbles: true }));
          assert(uiBrowserTest.cfg.renderDistance === 0, 'Render Distance did not clear');
          assert(game.settings.renderDist === 8 && game.renderer.renderDist === 8, 'Render Distance 0 did not restore the original');
        } finally {
          window.game = oldGame;
          uiBrowserTest.cfg.renderDistance = 0;
        }
      });

      await check('Custom Skin settings expose local PNG picker and model selection', async () => {
        const skinCard = card('customSkin');
        skinCard.querySelector('.pe-mod-head').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
        await waitFor(() => skinCard.dataset.expanded === '1', 'Custom Skin settings');
        const model = skinCard.querySelector('[data-key="customSkinSlim"] select');
        assert(JSON.stringify([...model.options].map(option => option.value)) === JSON.stringify(['Classic', 'Slim']), 'skin model options mismatch');
        assert(skinCard.querySelector('[data-key="customSkinFile"]').classList.contains('pe-action-row'), 'choose skin action missing');
        assert(skinCard.querySelector('[data-key="customSkinClear"]').classList.contains('pe-action-row'), 'clear skin action missing');
        model.value = 'Slim'; model.dispatchEvent(new Event('change', { bubbles: true }));
        assert(uiBrowserTest.cfg.customSkinSlim === 'Slim', 'skin model did not update');
        assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).customSkinSlim === 'Slim', 'skin model was not persisted');
        model.value = 'Classic'; model.dispatchEvent(new Event('change', { bubbles: true }));
      });

      await check('Custom Skin loads a local Minecraft PNG only for the local player', async () => {
        const skin = document.createElement('canvas'); skin.width = 64; skin.height = 64;
        const ctx = skin.getContext('2d');
        ctx.fillStyle = '#c0392b'; ctx.fillRect(0, 0, 64, 64);
        ctx.fillStyle = '#f1c40f'; ctx.fillRect(8, 8, 8, 8);
        const dataUrl = skin.toDataURL('image/png');
        const canvas = await uiBrowserTest.applyCustomSkinData(dataUrl);
        assert(canvas.width === 64 && canvas.height === 64, 'skin normalize size mismatch');
        assert(String(localStorage.getItem('erbium_custom_skin_v1')).startsWith('data:image/png;base64,'), 'skin was not stored locally');
        const created = [];
        const renderer = {
          entityTex: {}, gl: { deleteTexture() {} },
          tex2D(image, flag) { created.push([image.width, image.height, flag]); return { id: created.length }; },
          models: { steve: { parts: [
            { name: 'head', pivot: [0, 0, 0], boxes: [] },
            { name: 'rarm', pivot: [0, 0, 0], boxes: [] },
            { name: 'larm', pivot: [0, 0, 0], boxes: [] },
          ] } },
          makeModelPart(boxes) { return { boxes }; },
        };
        const game = { player: { id: 'self' }, other: { id: 'other' }, renderer };
        uiBrowserTest.cfg.customSkin = true; uiBrowserTest.cfg.customSkinSlim = 'Classic';
        assert(uiBrowserTest.resolveCustomSkinTexture(game, game.other) === null, 'other player must not use the custom skin');
        assert(uiBrowserTest.resolveCustomSkinTexture(game, game.player) === '@erbium_custom_skin', 'local skin texture key mismatch');
        assert(JSON.stringify(created) === JSON.stringify([[64, 64, false]]), 'skin texture upload mismatch');
        assert(uiBrowserTest.resolveCustomSkinTexture(game, game.player) === '@erbium_custom_skin' && created.length === 1, 'skin texture should be cached');
        assert(uiBrowserTest.resolveCustomSkinModel(game, game.player) === 'steve', 'classic model mismatch');
        assert(uiBrowserTest.resolveCustomSkinModel(game, game.other) === null, 'other player must not use the custom model');
        assert(uiBrowserTest.resolveCustomSkinArm(game, true) === 'arm_left' && uiBrowserTest.resolveCustomSkinArm(game, false) === 'arm', 'classic arm mismatch');
        uiBrowserTest.cfg.customSkinSlim = 'Slim';
        assert(uiBrowserTest.resolveCustomSkinModel(game, game.player) === 'steve_slim', 'slim model mismatch');
        assert(uiBrowserTest.resolveCustomSkinArm(game, true) === 'arm_left_slim', 'slim left arm mismatch');
        assert(uiBrowserTest.resolveCustomSkinArm(game, false) === 'arm_slim', 'slim right arm mismatch');
        const previousSkins = window.Skins;
        const previousXZ = window.XZ;
        window.Skins = {
          texOf() { return 'orig-tex'; },
          modelOf() { return 'orig-model'; },
          armOf() { return 'orig-arm'; },
        };
        window.XZ = { fpArms() { return 'potato_fp_arms'; } };
        try {
          uiBrowserTest.installCustomSkinHooks();
          assert(window.Skins.texOf(game, game.player) === '@erbium_custom_skin', 'hooked local texture mismatch');
          assert(window.Skins.texOf(game, game.other) === 'orig-tex', 'hooked other texture mismatch');
          assert(window.Skins.modelOf(game, game.player) === 'steve_slim', 'hooked slim model mismatch');
          assert(window.Skins.modelOf(game, game.other) === 'orig-model', 'hooked other model mismatch');
          assert(window.Skins.armOf(game, true) === 'arm_left_slim' && window.Skins.armOf(game, false) === 'arm_slim', 'hooked slim arm mismatch');
          assert(window.XZ.fpArms(game.renderer) === null, 'custom skin must bypass the game first-person arm texture');
          uiBrowserTest.cfg.customSkin = false;
          assert(window.Skins.texOf(game, game.player) === 'orig-tex', 'disabled hook must restore the original skin');
          assert(window.XZ.fpArms(game.renderer) === 'potato_fp_arms', 'disabled hook must restore the game first-person arm texture');
        } finally {
          window.Skins = previousSkins;
          window.XZ = previousXZ;
        }
        uiBrowserTest.cfg.customSkin = true; uiBrowserTest.cfg.customSkinSlim = 'Classic';
        uiBrowserTest.clearCustomSkin();
        assert(uiBrowserTest.cfg.customSkin === false, 'clear did not disable the custom skin');
        assert(localStorage.getItem('erbium_custom_skin_v1') === null, 'clear did not remove stored skin');
      });

      await check('Hand Outline exposes only color/outline settings and no fake block option', async () => {
        const slashCard = card('bladeSlash');
        slashCard.querySelector('.pe-mod-head').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
        await waitFor(() => slashCard.dataset.expanded === '1', 'Hand Outline settings');
        const color = slashCard.querySelector('[data-key="bladeSlashColor"] input[type="color"]');
        assert(color, 'hand outline color control missing');
        color.value = '#ff8800'; color.dispatchEvent(new Event('input', { bubbles: true }));
        assert(uiBrowserTest.cfg.bladeSlashColor === '#FF8800', 'outline color did not update');
        assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).bladeSlashColor === '#FF8800', 'outline color was not persisted');
        const glowToggle = slashCard.querySelector('[data-key="bladeSlashGlow"]');
        const glowSize = slashCard.querySelector('[data-key="bladeSlashGlowSize"] input[type="number"]');
        assert(glowToggle && glowSize, 'hand outline glow controls missing');
        click(glowToggle);
        assert(uiBrowserTest.cfg.bladeSlashGlow === true, 'hand outline glow did not enable');
        assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).bladeSlashGlow === true, 'hand outline glow was not persisted');
        glowSize.value = '12'; glowSize.dispatchEvent(new Event('change', { bubbles: true }));
        assert(uiBrowserTest.cfg.bladeSlashGlowSize === 12, 'hand outline glow size did not update');
        assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).bladeSlashGlowSize === 12, 'hand outline glow size was not persisted');
        click(glowToggle);
        glowSize.value = '8'; glowSize.dispatchEvent(new Event('change', { bubbles: true }));
        assert(uiBrowserTest.cfg.bladeSlashGlow === false && uiBrowserTest.cfg.bladeSlashGlowSize === 8, 'hand outline glow controls did not reset');
        const head = slashCard.querySelector('.pe-mod-head');
        click(head);
        assert(uiBrowserTest.cfg.bladeSlash === true && slashCard.dataset.on === '1', 'hand outline did not enable');
        click(head);
        assert(uiBrowserTest.cfg.bladeSlash === false && slashCard.dataset.on === '0', 'hand outline did not disable');
        assert(JSON.stringify(uiBrowserTest.MODULE_GROUPS.bladeSlash) === JSON.stringify(['bladeSlashColor', 'bladeSlashGlow', 'bladeSlashGlowSize']), 'hand outline settings mismatch');
        assert(!slashCard.querySelector('[data-key="blockMode"], [data-key="swingSpeed"], [data-key="blocking"]'), 'fake block or swing options must not be added');
      });

      await check('Hand Outline builds a 2D silhouette mask from hand depth and outlines only the first-person view', async () => {
        const calls = { draws: [], blits: [], clears: 0, fbos: 0, textures: 0, uniforms: new Map() };
        let nextProgram = 0;
        const gl = {
          BLEND: 1, DEPTH_TEST: 2, SCISSOR_TEST: 3, CULL_FACE: 4,
          TEXTURE_2D: 10, TEXTURE_2D_ARRAY: 11, TEXTURE0: 20, TEXTURE1: 21,
          TEXTURE_MIN_FILTER: 30, TEXTURE_MAG_FILTER: 31, TEXTURE_WRAP_S: 32, TEXTURE_WRAP_T: 33,
          LINEAR: 40, NEAREST: 41, CLAMP_TO_EDGE: 42, RGBA: 50, RGBA8: 51, UNSIGNED_BYTE: 52, UNSIGNED_INT: 53,
          DEPTH_COMPONENT: 54, DEPTH_COMPONENT24: 55, DEPTH_STENCIL: 56, DEPTH24_STENCIL8: 57, UNSIGNED_INT_24_8: 58,
          VERTEX_SHADER: 60, FRAGMENT_SHADER: 61, COMPILE_STATUS: 62, LINK_STATUS: 63,
          FRAMEBUFFER: 70, FRAMEBUFFER_BINDING: 71, COLOR_ATTACHMENT0: 72, FRAMEBUFFER_COMPLETE: 73,
          DEPTH_ATTACHMENT: 74, DRAW_FRAMEBUFFER: 75, READ_FRAMEBUFFER: 76,
          DRAW_FRAMEBUFFER_BINDING: 77, READ_FRAMEBUFFER_BINDING: 78,
          COLOR_BUFFER_BIT: 80, DEPTH_BUFFER_BIT: 81, TRIANGLES: 82,
          VIEWPORT: 90, DEPTH_WRITEMASK: 91, COLOR_WRITEMASK: 92, COLOR_CLEAR_VALUE: 93,
          BLEND_SRC_RGB: 94, BLEND_DST_RGB: 95, BLEND_SRC_ALPHA: 96, BLEND_DST_ALPHA: 97,
          SRC_ALPHA: 770, ONE_MINUS_SRC_ALPHA: 771, ONE: 1, ZERO: 0,
          ACTIVE_TEXTURE: 110, CURRENT_PROGRAM: 111, VERTEX_ARRAY_BINDING: 112,
          TEXTURE_BINDING_2D: 113, TEXTURE_BINDING_2D_ARRAY: 114, NONE: 0, NO_ERROR: 0,
          drawFbo: null, readFbo: null, viewportValue: [0, 0, 1280, 720],
          flags: { 1: true, 2: true, 3: false, 4: false },
          blend: [770, 771, 770, 771], depthMaskValue: true,
          colorMaskValue: [true, true, true, true], clearColorValue: [0, 0, 0, 0],
          active: 20,
          gameProgram: { id: 'game-program' }, gameVao: { id: 'game-vao' },
          program: null, vao: null, errorQueue: 0,
        };
        const units = { 20: { 10: { id: 'game-tex' }, 11: { id: 'game-array-tex' } }, 21: { 10: { id: 'game-unit1-tex' }, 11: null } };
        gl.program = gl.gameProgram; gl.vao = gl.gameVao;
        const unit = () => units[gl.active] || (units[gl.active] = { 10: null, 11: null });
        gl.isEnabled = kind => !!gl.flags[kind];
        gl.enable = kind => { gl.flags[kind] = true; };
        gl.disable = kind => { gl.flags[kind] = false; };
        gl.getParameter = kind => {
          if (kind === gl.FRAMEBUFFER_BINDING || kind === gl.DRAW_FRAMEBUFFER_BINDING) return gl.drawFbo;
          if (kind === gl.READ_FRAMEBUFFER_BINDING) return gl.readFbo;
          if (kind === gl.VIEWPORT) return new Int32Array(gl.viewportValue);
          if (kind === gl.DEPTH_WRITEMASK) return gl.depthMaskValue;
          if (kind === gl.COLOR_WRITEMASK) return gl.colorMaskValue.slice();
          if (kind === gl.COLOR_CLEAR_VALUE) return new Float32Array(gl.clearColorValue);
          if (kind === gl.BLEND_SRC_RGB) return gl.blend[0];
          if (kind === gl.BLEND_DST_RGB) return gl.blend[1];
          if (kind === gl.BLEND_SRC_ALPHA) return gl.blend[2];
          if (kind === gl.BLEND_DST_ALPHA) return gl.blend[3];
          if (kind === gl.ACTIVE_TEXTURE) return gl.active;
          if (kind === gl.CURRENT_PROGRAM) return gl.program;
          if (kind === gl.VERTEX_ARRAY_BINDING) return gl.vao;
          if (kind === gl.TEXTURE_BINDING_2D) return unit()[10];
          if (kind === gl.TEXTURE_BINDING_2D_ARRAY) return unit()[11];
          return null;
        };
        gl.getError = () => { const value = gl.errorQueue || 0; gl.errorQueue = 0; return value; };
        gl.createShader = type => ({ type });
        gl.shaderSource = () => { };
        gl.compileShader = () => { };
        gl.getShaderParameter = () => true;
        gl.deleteShader = () => { };
        gl.createProgram = () => ({ id: 'program-' + (++nextProgram) });
        gl.attachShader = () => { };
        gl.linkProgram = () => { };
        gl.getProgramParameter = () => true;
        gl.getUniformLocation = (program, name) => name;
        gl.useProgram = program => { gl.program = program; };
        gl.createVertexArray = () => ({ id: 'outline-vao' });
        gl.bindVertexArray = vao => { gl.vao = vao; };
        gl.createTexture = () => { calls.textures++; return { id: 'tex-' + calls.textures }; };
        gl.deleteTexture = () => { };
        gl.createFramebuffer = () => { calls.fbos++; return { id: 'fbo-' + calls.fbos }; };
        gl.deleteFramebuffer = () => { };
        gl.bindFramebuffer = (target, fbo) => {
          if (target === gl.READ_FRAMEBUFFER) gl.readFbo = fbo;
          else if (target === gl.DRAW_FRAMEBUFFER) gl.drawFbo = fbo;
          else { gl.drawFbo = fbo; gl.readFbo = fbo; }
        };
        gl.framebufferTexture2D = (target, attachment, texTarget, tex) => {
          if (attachment === gl.DEPTH_ATTACHMENT) gl.drawFbo.depthTex = tex;
          else gl.drawFbo.tex = tex;
        };
        gl.blitFramebuffer = (sx0, sy0, sx1, sy1, dx0, dy0, dx1, dy1, mask) => {
          const sourceFormat = gl.readFbo === null ? gl.DEPTH24_STENCIL8 : (gl.readFbo.depthTex ? gl.readFbo.depthTex.internalFormat : null);
          const destFormat = gl.drawFbo && gl.drawFbo.depthTex ? gl.drawFbo.depthTex.internalFormat : null;
          const success = mask === gl.DEPTH_BUFFER_BIT && sourceFormat === destFormat;
          calls.blits.push({ success, sourceFormat, destFormat });
          if (!success) gl.errorQueue = 1282;
        };
        gl.checkFramebufferStatus = () => gl.FRAMEBUFFER_COMPLETE;
        gl.drawBuffers = () => { };
        gl.readBuffer = () => { };
        gl.bindTexture = (target, tex) => { unit()[target] = tex; };
        gl.texParameteri = () => { };
        gl.texImage2D = (target, level, internal, w, h) => { const tex = unit()[10]; if (tex) { tex.internalFormat = internal; tex.width = w; tex.height = h; } };
        gl.activeTexture = value => { gl.active = value; };
        gl.viewport = (...values) => { gl.viewportValue = values; };
        gl.colorMask = (...values) => { gl.colorMaskValue = values; };
        gl.depthMask = value => { gl.depthMaskValue = value; };
        gl.clearColor = (...values) => { gl.clearColorValue = values; };
        gl.clear = () => { calls.clears++; };
        gl.blendFunc = (src, dst) => { gl.blend = [src, dst, src, dst]; };
        gl.blendFuncSeparate = (sr, dr, sa, da) => { gl.blend = [sr, dr, sa, da]; };
        const setUniform = (name, values) => {
          if (!calls.uniforms.has(gl.program)) calls.uniforms.set(gl.program, {});
          calls.uniforms.get(gl.program)[name] = values;
        };
        gl.uniform1i = (name, value) => setUniform(name, [value]);
        gl.uniform1f = (name, value) => setUniform(name, [value]);
        gl.uniform2f = (name, a, b) => setUniform(name, [a, b]);
        gl.uniform3f = (name, a, b, c) => setUniform(name, [a, b, c]);
        gl.drawArrays = (mode, first, count) => {
          calls.draws.push({
            mode, first, count, fb: gl.drawFbo, program: gl.program, vao: gl.vao,
            viewport: gl.viewportValue.slice(),
            texture: unit()[10], texture1: units[21][10],
            uniforms: Object.assign({}, calls.uniforms.get(gl.program) || {}),
            blend: gl.blend.slice(), depthTest: gl.flags[gl.DEPTH_TEST], depthMask: gl.depthMaskValue,
          });
        };
        class FakeRenderer {
          constructor() {
            this.gl = gl;
            this.canvas = { width: 1280, height: 720 };
            this.fxOn = false;
          }
        }
        class FakeGame {
          constructor() { this.renderer = new FakeRenderer(); }
          drawHand() {
            if (!this.renderer.fxOn) this.renderer.gl.clear(this.renderer.gl.DEPTH_BUFFER_BIT);
            return 'hand';
          }
        }
        const previousRenderer = window.Renderer, previousGame = window.Game;
        window.Renderer = FakeRenderer; window.Game = FakeGame;
        const snapshot = () => JSON.stringify({
          drawFbo: gl.drawFbo ? gl.drawFbo.id : null, readFbo: gl.readFbo ? gl.readFbo.id : null,
          viewport: gl.viewportValue, flags: gl.flags, blend: gl.blend, depthMask: gl.depthMaskValue,
          colorMask: gl.colorMaskValue, clearColor: gl.clearColorValue, active: gl.active,
          program: gl.program && gl.program.id, vao: gl.vao && gl.vao.id,
          tex2d: unit()[10] && unit()[10].id, texArray: unit()[11] && unit()[11].id,
          tex2d1: units[21][10] && units[21][10].id,
        });
        try {
          uiBrowserTest.cfg.bladeSlash = false;
          uiBrowserTest.cfg.bladeSlashColor = '#FFFFFF';
          uiBrowserTest.cfg.bladeSlashGlow = false;
          uiBrowserTest.cfg.bladeSlashGlowSize = 8;
          uiBrowserTest.updateBladeSlash();
          const offGame = new FakeGame();
          const offBefore = snapshot();
          assert(offGame.drawHand() === 'hand', 'disabled outline changed drawHand result');
          assert(calls.draws.length === 0 && calls.blits.length === 0 && calls.fbos === 0, 'disabled outline must not touch GL targets');
          assert(snapshot() === offBefore, 'disabled outline restored the original state');
          calls.draws.length = 0; calls.blits.length = 0;
          uiBrowserTest.cfg.bladeSlash = true; uiBrowserTest.cfg.bladeSlashColor = '#FF8800';
          const onGame = new FakeGame();
          const onBefore = snapshot();
          assert(onGame.drawHand() === 'hand', 'enabled outline changed drawHand result');
          assert(calls.blits.length === 1 && calls.blits[0].success, 'hand depth must be blitted once');
          assert(calls.fbos === 2 && calls.textures === 2, 'mask target and depth target must be created');
          assert(calls.draws.length === 2, 'mask conversion plus one 2D outline pass');
          const maskPass = calls.draws[0], outlinePass = calls.draws[1];
          assert(maskPass.fb && maskPass.fb.id === 'fbo-1' && maskPass.texture.internalFormat === gl.DEPTH24_STENCIL8, 'mask conversion must read the blitted depth');
          assert(maskPass.program.id === 'program-2' && maskPass.uniforms.u_depth[0] === 0 && maskPass.uniforms.u_threshold[0] === 0.999999, 'mask pass uniforms mismatch');
          assert(outlinePass.fb === null && outlinePass.program.id === 'program-1' && outlinePass.mode === gl.TRIANGLES && outlinePass.count === 3, 'outline pass target mismatch');
          assert(outlinePass.texture === maskPass.fb.tex && outlinePass.texture1 === maskPass.fb.tex, 'outline pass must sample the mask texture');
          assert(outlinePass.uniforms.u_color[0] === 1 && Math.abs(outlinePass.uniforms.u_color[1] - 0.533333) < 1e-4 && outlinePass.uniforms.u_glow[0] === 0, 'outline color or glow state mismatch');
          assert(outlinePass.blend.join(',') === '770,771,770,771' && outlinePass.depthTest === false && outlinePass.depthMask === false, 'outline blend state mismatch');
          assert(snapshot() === onBefore, 'GL state must be restored after outline');
          uiBrowserTest.cfg.bladeSlashGlow = true;
          uiBrowserTest.cfg.bladeSlashGlowSize = 16;
          onGame.drawHand();
          assert(calls.draws.length === 6, 'glow must add horizontal blur, vertical blur and composited outline passes');
          assert(calls.fbos === 4 && calls.textures === 4, 'glow buffers must be created once');
          const composite = calls.draws[5];
          assert(calls.draws[3].fb !== null && calls.draws[4].fb !== null && calls.draws[3].fb !== calls.draws[4].fb, 'blur passes must use offscreen glow targets');
          assert(calls.draws[3].viewport.join(',') === '0,0,640,360' && calls.draws[4].viewport.join(',') === '0,0,640,360', 'blur passes must use half-size glow viewports');
          assert(composite.fb === null && composite.viewport.join(',') === '0,0,1280,720' && composite.uniforms.u_glow[0] === 1 && composite.texture1 === calls.draws[4].fb.tex, 'glow composite mismatch');
          assert(snapshot() === onBefore, 'GL state must be restored after glow');
          onGame.drawHand();
          assert(calls.draws.length === 10 && calls.fbos === 4 && calls.textures === 4, 'outline targets and programs must be cached');
        } finally {
          window.Renderer = previousRenderer; window.Game = previousGame;
          uiBrowserTest.cfg.bladeSlash = false; uiBrowserTest.cfg.bladeSlashColor = '#FFFFFF';
          uiBrowserTest.cfg.bladeSlashGlow = false; uiBrowserTest.cfg.bladeSlashGlowSize = 8;
        }
      });

      await check('Player Highlight exposes player/teammate/bot colors, exclude-self and glow options and renders locally', async () => {
        const highlightCard = card('playerHighlight');
        const head = highlightCard.querySelector('.pe-mod-head');
        click(head);
        assert(uiBrowserTest.cfg.playerHighlight === true && highlightCard.dataset.on === '1', 'player highlight did not enable');
        assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).playerHighlight === true, 'player highlight was not persisted');
        click(head);
        assert(uiBrowserTest.cfg.playerHighlight === false && highlightCard.dataset.on === '0', 'player highlight did not disable');
        head.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
        await waitFor(() => highlightCard.dataset.expanded === '1', 'Player Highlight settings');
        assert(JSON.stringify(uiBrowserTest.MODULE_GROUPS.playerHighlight) === JSON.stringify(['playerHighlightPlayerColor', 'playerHighlightTeammateColor', 'playerHighlightBotColor', 'playerHighlightExcludeSelf', 'playerHighlightGlow']), 'player highlight options mismatch');
        const playerColor = highlightCard.querySelector('[data-key="playerHighlightPlayerColor"] input[type="color"]');
        const teammateColor = highlightCard.querySelector('[data-key="playerHighlightTeammateColor"] input[type="color"]');
        const botColor = highlightCard.querySelector('[data-key="playerHighlightBotColor"] input[type="color"]');
        const exclude = highlightCard.querySelector('[data-key="playerHighlightExcludeSelf"]');
        const glow = highlightCard.querySelector('[data-key="playerHighlightGlow"]');
        assert(playerColor && teammateColor && botColor && exclude && glow, 'player/teammate/bot color, exclude self or glow control missing');
        playerColor.value = '#12ab34'; playerColor.dispatchEvent(new Event('input', { bubbles: true }));
        teammateColor.value = '#00ccff'; teammateColor.dispatchEvent(new Event('input', { bubbles: true }));
        botColor.value = '#ff8800'; botColor.dispatchEvent(new Event('input', { bubbles: true }));
        assert(uiBrowserTest.cfg.playerHighlightPlayerColor === '#12AB34' && uiBrowserTest.cfg.playerHighlightTeammateColor === '#00CCFF' && uiBrowserTest.cfg.playerHighlightBotColor === '#FF8800', 'highlight color did not update');
        click(exclude); click(glow);
        assert(uiBrowserTest.cfg.playerHighlightExcludeSelf === true && uiBrowserTest.cfg.playerHighlightGlow === true, 'highlight options did not enable');
        const storedOptions = JSON.parse(localStorage.getItem('pe_assist_cfg_v1'));
        assert(storedOptions.playerHighlightPlayerColor === '#12AB34' && storedOptions.playerHighlightTeammateColor === '#00CCFF' && storedOptions.playerHighlightBotColor === '#FF8800', 'highlight colors were not persisted');
        assert(storedOptions.playerHighlightExcludeSelf === true && storedOptions.playerHighlightGlow === true, 'highlight options were not persisted');
        const oldGame = window.game;
        const previousSkins = window.Skins;
        const previousXZ = window.XZ;
        const created = [];
        const renderer = {
          entityTex: {}, gl: { deleteTexture() {} },
          tex2D(image, flag) {
            const pixel = image.getContext('2d').getImageData(0, 0, 1, 1).data;
            created.push([image.width, image.height, flag, pixel[0], pixel[1], pixel[2], pixel[3]]);
            return { textureId: created.length };
          },
          vp: [0.15, 0, 0, 0, 0, 0.15, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        };
        const local = { id: 'self', pos: [0, 0, 0], h: 1.8, dead: false, deathTime: 0 };
        const remote = { id: 'remote', type: 'player', pos: [0, 0, 0], h: 1.8, dead: false, deathTime: 0 };
        const teammate = { id: 'mate', type: 'player', xzMate: true, pos: [0, 0, 0], h: 1.8, dead: false, deathTime: 0 };
        const bot = { id: 'bot', type: 'player', xzeBot: {}, pos: [0, 0, 0], h: 1.8, dead: false, deathTime: 0 };
        const zombie = { id: 'zombie', type: 'zombie', pos: [0, 0, 0], h: 1.8 };
        const game = { state: 'play', player: local, perspective: 1, renderer, entities: [remote, teammate, bot, zombie], ui: {} };
        window.game = game;
        window.Skins = { texOf() { return 'orig-tex'; }, modelOf() { return 'orig-model'; }, armOf() { return 'orig-arm'; } };
        window.XZ = { fpArms() { return 'potato_fp_arms'; } };
        uiBrowserTest.cfg.playerHighlight = true; uiBrowserTest.cfg.customSkin = false;
        try {
          assert(uiBrowserTest.resolvePlayerHighlightTexture(game, local) === null, 'exclude self must skip the local model');
          assert(uiBrowserTest.resolvePlayerHighlightTexture(game, remote) === '@erbium_player_highlight', 'remote player highlight missing');
          assert(uiBrowserTest.resolvePlayerHighlightTexture(game, teammate) === '@erbium_player_highlight_teammate', 'teammate highlight missing');
          assert(uiBrowserTest.resolvePlayerHighlightTexture(game, bot) === '@erbium_player_highlight_bot', 'bot highlight missing');
          assert(uiBrowserTest.resolvePlayerHighlightTexture(game, zombie) === null, 'mobs must not be highlighted');
          assert(created.length === 3, 'player, teammate and bot highlight textures must be separate');
          assert(created[0][0] === 64 && created[0][1] === 64 && created[0][2] === false, 'player texture dimensions mismatch');
          assert(created[0][3] === 0x12 && created[0][4] === 0xAB && created[0][5] === 0x34 && created[0][6] === 255, 'player texture color mismatch');
          assert(created[1][3] === 0 && created[1][4] === 0xCC && created[1][5] === 0xFF && created[1][6] === 255, 'teammate texture color mismatch');
          assert(created[2][3] === 0xFF && created[2][4] === 0x88 && created[2][5] === 0 && created[2][6] === 255, 'bot texture color mismatch');
          assert(game.renderer.entityTex['@erbium_player_highlight'] && game.renderer.entityTex['@erbium_player_highlight_teammate'] && game.renderer.entityTex['@erbium_player_highlight_bot'], 'highlight textures were not stored');
          uiBrowserTest.installCustomSkinHooks();
          assert(window.Skins.texOf(game, local) === 'orig-tex', 'hooked excluded self changed');
          assert(window.Skins.texOf(game, remote) === '@erbium_player_highlight', 'hooked remote highlight missing');
          assert(window.Skins.texOf(game, teammate) === '@erbium_player_highlight_teammate', 'hooked teammate highlight missing');
          assert(window.Skins.texOf(game, bot) === '@erbium_player_highlight_bot', 'hooked bot highlight missing');
          assert(window.Skins.texOf(game, zombie) === 'orig-tex', 'hooked mob texture changed');
          assert(window.XZ.fpArms(renderer) === null, 'highlight glow must allow colored first-person hand texture');
          uiBrowserTest.cfg.playerHighlightExcludeSelf = false;
          assert(uiBrowserTest.resolvePlayerHighlightTexture(game, local) === '@erbium_player_highlight', 'local highlight missing after clearing exclude self');
          assert(created.length === 3, 'existing category texture should be reused');
          uiBrowserTest.cfg.playerHighlightExcludeSelf = true; uiBrowserTest.cfg.playerHighlightGlow = true;
          uiBrowserTest.updatePlayerHighlight(1000);
          const glowCanvas = document.getElementById('pe-highlight-glow');
          assert(glowCanvas && glowCanvas.style.display === 'block', 'glow overlay did not open');
          const pixels = glowCanvas.getContext('2d').getImageData(0, 0, glowCanvas.width, glowCanvas.height).data;
          let lit = false;
          for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) { lit = true; break; }
          assert(lit, 'glow overlay did not draw visible pixels');
          game.raycast = (eye, dir, dist) => ({ t: 0.01, point: [eye[0], eye[1], eye[2]] });
          uiBrowserTest.updatePlayerHighlight(1008);
          assert(glowCanvas.style.display === 'none', 'glow overlay must hide when every target is behind walls');
          game.raycast = () => null;
          uiBrowserTest.updatePlayerHighlight(1010);
          assert(glowCanvas.style.display === 'block', 'glow overlay did not return when targets are visible');
          uiBrowserTest.cfg.playerHighlightGlow = false;
          uiBrowserTest.updatePlayerHighlight(1016);
          assert(glowCanvas.style.display === 'none', 'glow overlay did not close when disabled');
          uiBrowserTest.cfg.playerHighlight = false;
          assert(window.Skins.texOf(game, local) === 'orig-tex', 'disabled highlight did not restore self texture');
          assert(window.Skins.texOf(game, remote) === 'orig-tex', 'disabled highlight did not restore remote texture');
          assert(window.Skins.texOf(game, teammate) === 'orig-tex', 'disabled highlight did not restore teammate texture');
          assert(window.Skins.texOf(game, bot) === 'orig-tex', 'disabled highlight did not restore bot texture');
          assert(window.XZ.fpArms(renderer) === 'potato_fp_arms', 'disabled highlight did not restore first-person texture');
        } finally {
          window.game = oldGame;
          window.Skins = previousSkins;
          window.XZ = previousXZ;
          uiBrowserTest.cfg.playerHighlight = false;
          uiBrowserTest.cfg.playerHighlightPlayerColor = '#FFFFFF';
          uiBrowserTest.cfg.playerHighlightTeammateColor = '#55FF55';
          uiBrowserTest.cfg.playerHighlightBotColor = '#FFFFFF';
          uiBrowserTest.cfg.playerHighlightExcludeSelf = false;
          uiBrowserTest.cfg.playerHighlightGlow = false;
        }
      });

      await check('No Fire Shake toggles and suppresses firing shake without changing recoil', async () => {
        const shakeCard = card('noFireShake');
        const head = shakeCard.querySelector('.pe-mod-head');
        click(head);
        assert(uiBrowserTest.cfg.noFireShake === true && shakeCard.dataset.on === '1', 'no fire shake did not enable');
        assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).noFireShake === true, 'no fire shake was not persisted');
        const previousXZ = window.XZ;
        const calls = { kick: [], shake: [], fired: [] };
        const xz = {
          fireSoundOf() { return { name: 'fire_rifle' }; },
          kick(value) { calls.kick.push(value); return value; },
          shake(value) { calls.shake.push(value); return value; },
          onFired() { calls.fired.push(1); },
        };
        window.XZ = xz;
        uiBrowserTest.updateNoFireShake();
        try {
          xz.fireSoundOf(); xz.kick(5); xz.shake(2); xz.onFired();
          assert(calls.kick.length === 1 && calls.kick[0] === 5, 'recoil kick changed or was skipped');
          assert(calls.shake.length === 0, 'firing shake was not suppressed');
          assert(calls.fired.length === 1, 'onFired was not preserved');
          xz.shake(0.4);
          assert(calls.shake.length === 1 && calls.shake[0] === 0.4, 'non-firing shake must remain');
          click(head);
          assert(uiBrowserTest.cfg.noFireShake === false && shakeCard.dataset.on === '0', 'no fire shake did not toggle off');
          xz.fireSoundOf(); xz.kick(5); xz.shake(2); xz.onFired();
          assert(calls.shake[calls.shake.length - 1] === 2, 'disabled no fire shake must restore firing shake');
        } finally {
          window.XZ = previousXZ;
          uiBrowserTest.cfg.noFireShake = false;
          if (shakeCard.dataset.on === '1') click(head);
        }
      });

      await check('TargetHUD shows hit opponent panel while local crosshair health stays always visible', async () => {
        const oldGame = window.game;
        const previousLiving = window.Living;
        const previousXZ = window.XZ;
        const calls = [];
        class FakeLiving {
          constructor(game, name, health, maxHealth) {
            this.game = game; this.name = name; this.type = 'player';
            this.health = health; this.maxHealth = maxHealth;
          }
          hurt(damage, source) {
            if (!source || source.attacker !== this.game.player) return false;
            this.health = Math.max(0, this.health - damage);
            return true;
          }
        }
        const xz = {
          onHitEntity(game, player, target, headshot, damage, killed, part) {
            calls.push([game, player, target, headshot, damage, killed, part]);
            return 'xz-original';
          },
        };
        const local = new FakeLiving(null, 'Local', 18.5, 20);
        const game = { state: 'play', world: { id: 'target-hud-world' }, player: local, renderer: { images: {} } };
        local.game = game;
        window.Living = FakeLiving;
        window.XZ = xz;
        window.game = game;
        uiBrowserTest.cfg.targetHud = true;
        uiBrowserTest.cfg.chinese = false;
        try {
          const start = performance.now();
          uiBrowserTest.updateTargetHud(start);
          const earlyCrosshair = document.getElementById('pe-crosshair-health');
          assert(earlyCrosshair, 'crosshair health was not created');
          assert(earlyCrosshair.dataset.visible === '1' && earlyCrosshair.textContent === '18.5', 'local crosshair health must be visible before any hit');
          assert(!document.getElementById('pe-target-hud'), 'target panel must wait for a hit');

          const first = new FakeLiving(game, 'Dummy', 20, 20);
          assert(first.hurt(4, { attacker: local }) === true, 'melee hit was not accepted');
          uiBrowserTest.updateTargetHud(performance.now());
          const hud = document.getElementById('pe-target-hud');
          const crosshair = document.getElementById('pe-crosshair-health');
          assert(hud && crosshair, 'TargetHUD nodes were not created');
          assert(hud.dataset.visible === '1' && hud.dataset.preview === '0', 'melee hit did not open TargetHUD');
          assert(hud.querySelector('.pe-target-name').textContent === 'Dummy', 'TargetHUD target name mismatch');
          assert(hud.querySelector('.pe-target-label').textContent === 'Target', 'TargetHUD label mismatch');
          assert(hud.querySelector('.pe-target-health').textContent === '16', 'TargetHUD health value mismatch');
          assert(hud.querySelector('.pe-target-fill').style.width === '80%', 'TargetHUD health bar width mismatch');
          assert(crosshair.dataset.visible === '1' && crosshair.textContent === '18.5', 'crosshair must keep local player health');
          assert(crosshair.lang === 'en', 'crosshair language mismatch');

          const second = new FakeLiving(game, 'Ranged', 12.5, 20);
          assert(xz.onHitEntity(game, local, second, true, 7.5, false, 'head') === 'xz-original', 'XZ hook must return the original result');
          uiBrowserTest.updateTargetHud(performance.now());
          assert(calls.length === 1 && calls[0][2] === second && calls[0][3] === true && calls[0][5] === false && calls[0][6] === 'head', 'XZ original call mismatch');
          assert(hud.querySelector('.pe-target-name').textContent === 'Ranged', 'ranged hit did not switch target');
          assert(hud.querySelector('.pe-target-health').textContent === '12.5', 'decimal health formatting mismatch');
          assert(hud.querySelector('.pe-target-fill').style.width === '62.5%', 'decimal health bar width mismatch');
          assert(crosshair.textContent === '18.5', 'crosshair must follow local health, not target health');

          assert(xz.onHitEntity(game, local, second, false, 0, true, 'body') === 'xz-original', 'killed XZ hook must return the original result');
          uiBrowserTest.updateTargetHud(performance.now());
          assert(hud.querySelector('.pe-target-health').textContent === '0', 'killed target must display zero health');
          assert(crosshair.textContent === '18.5', 'killed target must not overwrite local crosshair health');

          local.health = 9.25;
          uiBrowserTest.updateTargetHud(performance.now());
          assert(crosshair.textContent === '9.3', 'crosshair must format local player health');
          assert(hud.querySelector('.pe-target-health').textContent === '0', 'local health change must not alter target panel');

          uiBrowserTest.cfg.chinese = true;
          uiBrowserTest.updateTargetHud(performance.now());
          assert(hud.querySelector('.pe-target-label').textContent === '目标' && crosshair.lang === 'zh-CN', 'TargetHUD Chinese locale mismatch');
          uiBrowserTest.cfg.chinese = false;

          uiBrowserTest.updateTargetHud(performance.now() + 1500);
          assert(hud.dataset.visible === '0', 'target panel did not expire after hold time');
          assert(crosshair.dataset.visible === '1' && crosshair.textContent === '9.3', 'local crosshair health must stay visible after target panel expires');

          const third = new FakeLiving(game, 'Disabled', 20, 20);
          uiBrowserTest.cfg.targetHud = false;
          uiBrowserTest.updateTargetHud(performance.now());
          assert(crosshair.dataset.visible === '0', 'disabled TargetHUD must hide crosshair health');
          assert(third.hurt(3, { attacker: local }) === true, 'melee hook must stay transparent when disabled');
          assert(xz.onHitEntity(game, local, third, false, 3, false, 'body') === 'xz-original', 'XZ hook must stay transparent when disabled');
          uiBrowserTest.updateTargetHud(performance.now() + 10);
          assert(hud.dataset.visible === '0' && crosshair.dataset.visible === '0', 'disabled TargetHUD must stay hidden');
          assert(calls.length === 3, 'XZ original hook must still be invoked');
        } finally {
          uiBrowserTest.cfg.targetHud = false;
          uiBrowserTest.cfg.chinese = false;
          uiBrowserTest.clearTargetHud();
          window.game = oldGame;
          window.Living = previousLiving;
          window.XZ = previousXZ;
        }
      });

      click(category('Legit'));
      await waitFor(() => category('Legit').dataset.active === '1' && card('watermark').hidden && !card('aimAssist').hidden, 'Legit category');
      await check('Legit exposes Target Assist / 辅助瞄准 and gently damps mouse input near enemies without snapping view', async () => {
        assert(visibleCards().includes('aimAssist'), 'Legit modules mismatch');
        const aimCard = card('aimAssist');
        const head = aimCard.querySelector('.pe-mod-head');
        click(head);
        assert(uiBrowserTest.cfg.aimAssist === true && aimCard.dataset.on === '1', 'aim assist did not enable');
        assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).aimAssist === true, 'aim assist was not persisted');
        const previousSens = window.Sens, oldGame = window.game;
        const calls = [];
        const sens = {
          turn(game, source, dx, dy, invertX, invertY) { calls.push([dx, dy, source, invertX, invertY]); return 'turn-result'; },
        };
        const player = { pos: [0, 0, 0], yaw: 0, pitch: 0, eye: () => 1.62, dead: false, deathTime: 0 };
        const enemy = { id: 'enemy', type: 'player', pos: [0, 0.324, -5], h: 1.8, w: 0.6 };
        const game = { state: 'play', player, ui: {}, entities: [enemy], lookDir() { return [0, 0, -1]; } };
        window.Sens = sens; window.game = game;
        try {
          uiBrowserTest.updateAimAssist();
          const result = sens.turn(game, 'mouse', 100, 50, false, true);
          assert(result === 'turn-result', 'Sens.turn return value changed');
          const last = calls[calls.length - 1];
          assert(last[0] < 100 && last[0] >= 92 && last[1] < 50 && last[1] >= 46, 'aim assist damping must be present but small');
          assert(last[2] === 'mouse' && last[3] === false && last[4] === true, 'Sens.turn arguments changed');
          assert(player.yaw === 0 && player.pitch === 0, 'aim assist must not snap camera automatically');
          click(head);
          assert(uiBrowserTest.cfg.aimAssist === false && aimCard.dataset.on === '0', 'aim assist did not disable');
          uiBrowserTest.updateAimAssist();
          sens.turn(game, 'mouse', 100, 50, false, true);
          assert(calls.at(-1)[0] === 100 && calls.at(-1)[1] === 50, 'disabled aim assist must not damp input');
        } finally {
          window.Sens = previousSens;
          window.game = oldGame;
          uiBrowserTest.cfg.aimAssist = false;
          if (aimCard.dataset.on === '1') click(head);
        }
      });

      click(category('Misc'));
      await waitFor(() => category('Misc').dataset.active === '1' && card('watermark').hidden && !card('guiScale').hidden, 'Misc category');
      await check('Misc exposes GUI Scale, Chinese and Kill Feed to Chat without removed modules', async () => {
        assert(JSON.stringify(visibleCards()) === JSON.stringify(['guiScale', 'horizontalSensitivity', 'chinese', 'raidFeedToChat']), 'Misc modules mismatch');
        const chineseToggle = card('chinese').querySelector('.pe-mod-head');
        click(chineseToggle);
        assert(uiBrowserTest.cfg.chinese === true && document.querySelector('#pe-hud').lang === 'zh-CN', 'Chinese toggle did not switch language');
        assert(category('Render').lastElementChild.textContent === '渲染', 'category label did not switch to Chinese');
        click(chineseToggle);
        assert(uiBrowserTest.cfg.chinese === false && document.querySelector('#pe-hud').lang === 'en', 'Chinese toggle did not restore English');
      });

      await check('Horizontal Sensitivity scales horizontal input without changing vertical sensitivity', async () => {
        const sensCard = card('horizontalSensitivity');
        click(sensCard.querySelector('.pe-mod-head'));
        await waitFor(() => sensCard.dataset.expanded === '1', 'Horizontal Sensitivity settings');
        const input = sensCard.querySelector('[data-key="horizontalSensitivity"] input[type="number"]');
        const oldSens = window.Sens;
        const calls = [];
        const sens = { turn(game, source, dx, dy, invertX, invertY) { calls.push([dx, dy, source, invertX, invertY]); return 'turned'; } };
        window.Sens = sens;
        try {
          input.value = '50'; input.dispatchEvent(new Event('change', { bubbles: true }));
          assert(uiBrowserTest.cfg.horizontalSensitivity === 50, 'horizontal sensitivity did not update');
          assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).horizontalSensitivity === 50, 'horizontal sensitivity was not persisted');
          uiBrowserTest.updateHorizontalSensitivity();
          const result = sens.turn({}, 'mouse', 100, 40, false, true);
          assert(result === 'turned', 'Sens.turn return value changed');
          assert(calls[0][0] === 50 && calls[0][1] === 40, 'only horizontal input must be scaled');
          assert(calls[0][2] === 'mouse' && calls[0][3] === false && calls[0][4] === true, 'Sens.turn arguments changed');
        } finally {
          window.Sens = oldSens;
          uiBrowserTest.cfg.horizontalSensitivity = 100;
        }
      });

      await check('Kill Feed to Chat mirrors new raid feed entries into the chat bar', async () => {
        const feedCard = card('raidFeedToChat');
        const head = feedCard.querySelector('.pe-mod-head');
        click(head);
        assert(uiBrowserTest.cfg.raidFeedToChat === true && feedCard.dataset.on === '1', 'kill feed to chat did not enable');
        assert(JSON.parse(localStorage.getItem('pe_assist_cfg_v1')).raidFeedToChat === true, 'kill feed to chat was not persisted');
        const oldGame = window.game, oldXZE = window.XZE;
        const messages = [];
        const feed = [];
        window.game = { ui: { message(text, color) { messages.push([text, color]); } } };
        window.XZE = { R: { feed } };
        try {
          uiBrowserTest.updateRaidFeedToChat();
          feed.push({ t: 1, s: '你击倒了 守卫 · 爆头' });
          feed.push({ t: 2, s: 'A 击倒了 B' });
          uiBrowserTest.updateRaidFeedToChat();
          assert(JSON.stringify(messages) === JSON.stringify([['你击倒了 守卫 · 爆头', '#F2EFE9'], ['A 击倒了 B', '#F2EFE9']]), 'raid feed messages were not copied to chat');
          uiBrowserTest.updateRaidFeedToChat();
          assert(messages.length === 2, 'raid feed messages must not duplicate');
          click(head);
          assert(uiBrowserTest.cfg.raidFeedToChat === false && feedCard.dataset.on === '0', 'kill feed to chat did not disable');
          feed.push({ t: 3, s: '关闭后的消息' });
          uiBrowserTest.updateRaidFeedToChat();
          assert(messages.length === 2, 'disabled kill feed to chat must not write to chat');
        } finally {
          window.game = oldGame;
          window.XZE = oldXZE;
          uiBrowserTest.cfg.raidFeedToChat = false;
          if (feedCard.dataset.on === '1') click(head);
        }
      });

      await check('Chinese and English searches find retained cards', async () => {
        click(category('Search'));
        await waitFor(() => category('Search').dataset.active === '1', 'Search category');
        const search = document.querySelector('.pe-search input');
        for (const [term, key] of [['Watermark', 'watermark'], ['镜头视野', 'viewFov'], ['渲染距离', 'renderDistance'], ['Render Distance', 'renderDistance'], ['性能优化', 'performanceBoost'], ['Performance Boost', 'performanceBoost'], ['自定义皮肤', 'customSkin'], ['刀光', 'bladeSlash'], ['人物高亮', 'playerHighlight'], ['目标信息', 'targetHud'], ['TargetHUD', 'targetHud'], ['菜单缩放', 'guiScale'], ['功能列表', 'arraylist'], ['中文界面', 'chinese'], ['开枪无抖动', 'noFireShake'], ['Target Assist', 'aimAssist'], ['辅助瞄准', 'aimAssist'], ['淘汰信息进聊天栏', 'raidFeedToChat'], ['Kill Feed to Chat', 'raidFeedToChat'], ['21冠军击杀反馈', 'champions2021'], ['Champions 2021', 'champions2021'], ['水平灵敏度', 'horizontalSensitivity'], ['Horizontal Sensitivity', 'horizontalSensitivity']]) {
          search.value = term; search.dispatchEvent(new Event('input', { bubbles: true }));
          assert(JSON.stringify(visibleCards()) === JSON.stringify([key]), term + ' search mismatch');
        }
        search.value = ''; search.dispatchEvent(new Event('input', { bubbles: true }));
      });

      await check('Mobile-only ClickGUI button detects phone and tablet but stays hidden on computers', async () => {
        const previousTouch = window.TouchDevice;
        try {
          delete window.TouchDevice;
          uiBrowserTest.updateOpenPanelButton();
          let button = document.getElementById('pe-open-panel');
          assert(!button || button.style.display === 'none', 'desktop must not show the ClickGUI button');
          window.TouchDevice = { kind: 'phone' };
          uiBrowserTest.updateOpenPanelButton();
          button = document.getElementById('pe-open-panel');
          assert(button && button.style.display !== 'none', 'phone must show the ClickGUI button');
          assert(button.textContent === 'ClickGUI', 'ClickGUI button label mismatch');
          uiBrowserTest.cfg.panel = true; uiBrowserTest.setPanelVisible(true);
          click(button);
          assert(uiBrowserTest.cfg.panel === false, 'ClickGUI button did not close the panel');
          click(button);
          assert(uiBrowserTest.cfg.panel === true, 'ClickGUI button did not open the panel');
          window.TouchDevice = { kind: 'tablet' };
          uiBrowserTest.updateOpenPanelButton();
          assert(button.style.display !== 'none', 'tablet must show the ClickGUI button');
          window.TouchDevice = { kind: 'touchpc' };
          uiBrowserTest.updateOpenPanelButton();
          assert(button.style.display === 'none', 'touch computer must hide the ClickGUI button');
          window.TouchDevice = { kind: 'pc' };
          uiBrowserTest.updateOpenPanelButton();
          assert(button.style.display === 'none', 'computer must hide the ClickGUI button');
        } finally {
          if (previousTouch === undefined) delete window.TouchDevice; else window.TouchDevice = previousTouch;
          uiBrowserTest.updateOpenPanelButton();
          uiBrowserTest.cfg.panel = true; uiBrowserTest.setPanelVisible(true);
        }
      });

      await check('Language changes update rendered category, labels and descriptions', async () => {
        uiBrowserTest.cfg.chinese = true; uiBrowserTest.applyLanguage();
        assert(category('Render').lastElementChild.textContent === '渲染', 'Chinese Render label mismatch');
        assert(category('Legit').lastElementChild.textContent === '合法', 'Chinese Legit label mismatch');
        assert(category('Misc').lastElementChild.textContent === '杂项', 'Chinese Misc label mismatch');
        for (const key of Object.keys(names)) {
          if (key === 'binds') continue;
          assert(card(key).querySelector('.pe-mod-name').textContent === names[key][1], key + ' Chinese title mismatch');
          assert(/\\p{Script=Han}/u.test(card(key).querySelector('.pe-description').textContent), key + ' description not translated');
        }
        uiBrowserTest.cfg.chinese = false; uiBrowserTest.applyLanguage();
        for (const key of Object.keys(names)) {
          if (key === 'binds') continue;
          assert(card(key).querySelector('.pe-mod-name').textContent === names[key][0], key + ' English title did not restore');
        }
      });

      await check('Theme, Config, Binding and Interface pages render and HUD editor opens', async () => {
        for (const [id, selector] of [['Themes', '.pe-theme-card'], ['Configs', '[data-config-autosave]'], ['Bindings', '#pe-binds'], ['Interface', '[data-hud-editor]']]) {
          click(category(id));
          await waitFor(() => category(id).dataset.active === '1' && !document.querySelector('.pe-extra-page[data-page="' + id + '"]').hidden, id + ' page');
          assert(document.querySelectorAll(selector).length > 0, id + ' content missing');
        }
        uiBrowserTest.cfg.panel = true;
        click(document.querySelector('[data-hud-editor]'));
        await waitFor(() => document.querySelector('#pe-hud-editor'), 'HUD editor');
        assert(document.querySelectorAll('#pe-hud-editor [data-widget]').length === 5, 'HUD editor widgets mismatch');
        assert(document.querySelector('#pe-hud-editor [data-widget="target"]'), 'TargetHUD widget missing from HUD editor');
        const championHandle = document.querySelector('#pe-hud-editor [data-widget="champions"]');
        assert(championHandle, 'Champions 2021 widget missing from HUD editor');
        const championCanvas = document.getElementById('pe-champions2021');
        assert(championCanvas && championCanvas.style.display === 'block', 'Champions 2021 preview not rendered in HUD editor');
        uiBrowserTest.cfg.hudSnapping = false;
        championHandle.setPointerCapture = () => { };
        const handleRect = championHandle.getBoundingClientRect();
        const startX = handleRect.x + handleRect.width / 2, startY = handleRect.y + handleRect.height / 2;
        const oldLeft = championCanvas.style.left, oldTop = championCanvas.style.top;
        const firePointer = (type, x, y) => championHandle.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: x, clientY: y }));
        firePointer('pointerdown', startX, startY);
        firePointer('pointermove', startX - 120, startY + 70);
        firePointer('pointerup', startX - 120, startY + 70);
        assert(uiBrowserTest.cfg.hudChampionsX >= 0 && uiBrowserTest.cfg.hudChampionsX <= 1 && uiBrowserTest.cfg.hudChampionsY >= 0 && uiBrowserTest.cfg.hudChampionsY <= 1, 'HUD editor did not save normalized Champions 2021 coordinates ' + JSON.stringify({ x: uiBrowserTest.cfg.hudChampionsX, y: uiBrowserTest.cfg.hudChampionsY, left: championCanvas.style.left, top: championCanvas.style.top }));
        assert(championCanvas.style.left !== oldLeft || championCanvas.style.top !== oldTop, 'HUD editor did not move the Champions 2021 overlay position ' + JSON.stringify({ cfgX: uiBrowserTest.cfg.hudChampionsX, cfgY: uiBrowserTest.cfg.hudChampionsY, oldLeft, oldTop, left: championCanvas.style.left, top: championCanvas.style.top }));
        click(document.querySelector('#pe-hud-editor button[title="Cancel"]'));
        await waitFor(() => !document.querySelector('#pe-hud-editor'), 'HUD editor close');
      });
      return checks;
    })()`);
    assert(Array.isArray(result), 'Browser tests did not return a check list');
    checks.push(...result);
    for (const name of result) console.log('PASS ' + name);

    await sleep(100);
    assert(requests.length >= 1, 'Expected the offline fixture document request');
    assert(requests.every(url => url.startsWith('https://www.bilibilitoy.com/')), 'Unexpected off-fixture browser request: ' + JSON.stringify(requests));
    assert.deepEqual(errors, [], 'Browser errors: ' + JSON.stringify(errors));
    checks.push('All browser requests were fulfilled by the offline fixture and no browser errors occurred');
    console.log('PASS ' + checks[checks.length - 1]);

    const browserVersion = await browserCdp.send('Browser.getVersion');
    const report = {
      version: pkg.version,
      count: checks.length,
      checks,
      errors,
      sourceSha256: crypto.createHash('sha256').update(source).digest('hex'),
      browser: browserVersion.product,
      requests,
      scope: 'Offline UI fixture only; no live game or multiplayer verification',
    };
    fs.writeFileSync(path.join(out, 'ui-browser-results.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ count: checks.length, report: path.join(out, 'ui-browser-results.json') }));
  } finally {
    if (pageCdp) pageCdp.close();
    if (browserCdp) {
      if (targetId) await browserCdp.send('Target.closeTarget', { targetId }).catch(() => {});
      await browserCdp.send('Browser.close').catch(() => {});
      browserCdp.close();
    }
    if (chrome && chrome.exitCode === null) {
      const exited = new Promise(resolve => chrome.once('exit', resolve));
      await Promise.race([exited, sleep(3000)]);
      if (chrome.exitCode === null) {
        chrome.kill();
        await Promise.race([exited, sleep(1500)]);
      }
    }
    const resolvedProfile = path.resolve(profile);
    if (path.dirname(resolvedProfile) === path.resolve(os.tmpdir()) && path.basename(resolvedProfile).startsWith('erbium-legit-ui-chrome-')) {
      try { fs.rmSync(resolvedProfile, { recursive: true, force: true }); }
      catch (error) { console.warn('Could not remove temporary Chrome profile:', error.message); }
    }
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
