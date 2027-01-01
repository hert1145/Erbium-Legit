import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const gui = read('src/data/gui-items.js');
const source = ['src/core/config.js', 'src/core/runtime.js', 'src/data/gui-items.js',
  'src/ui/i18n.js', 'src/ui/binds.js', 'src/ui/settings.js'].map(read).join('\n');
const plain = value => JSON.parse(JSON.stringify(value));
const removedKeys = [
  'legitAim', 'legitAimMode', 'legitAimFov', 'legitAimRange', 'legitAimSpeed', 'legitAimReaction', 'legitAimNoise',
  'legitRecoil', 'legitRecoilStrength', 'legitRecoilSpeed', 'legitRecoilDelay',
  'legitBallistics', 'legitBallisticsFov', 'legitBallisticsStrength', 'legitMoveFix',
  'aim', 'silent', 'trigger', 'nospread', 'noRecoil', 'noWatermark', 'esp', 'espPlayers', 'espBots',
  'name', 'hp', 'dist', 'showFov', 'aimFov', 'tracer', 'tracerFade', 'thirdPerson', 'rollSpeed',
  'bhop', 'fly', 'flyMode', 'disabler', 'acBypass', 'unlock', 'gateSync', 'killsay', 'uidspoof',
];
const callbacks = new Set([...gui.matchAll(/(?:onChange|onClick): (\w+)/g)].map(match => match[1]));
const toggleSides = gui.match(/const TOGGLE_SIDE = \{([\s\S]*?)\n  \};/);
assert(toggleSides, 'The catalog must declare toggle callbacks');
for (const match of toggleSides[1].matchAll(/:\s*(\w+)/g)) callbacks.add(match[1]);

function createHarness(saved = {}, rawConfig) {
  const values = new Map([['pe_assist_cfg_v1', rawConfig ?? JSON.stringify(saved)]]);
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
  let uuid = 0;
  const noop = () => {};
  const context = vm.createContext({
    ...Object.fromEntries([...callbacks].map(name => [name, noop])),
    console, performance, localStorage: storage,
    clamp: (value, min, max) => Math.max(min, Math.min(max, value)),
    window: { addEventListener: noop }, document: { addEventListener: noop, getElementById: () => null },
    root: { querySelectorAll: () => [] }, crypto: { randomUUID: () => 'ui-profile-' + (++uuid) },
    setTimeout: () => 1, clearTimeout: noop,
    syncChecks: noop, rebuildBinds: noop, updatePanelLayout: noop, applyRiseTheme: noop,
    updateArrayList: noop, updateWatermark: noop, clearRiseNotifications: noop, toast: noop, riseArraySignature: '',
  });
  vm.runInContext(source + `\nglobalThis.api = {
    KEY, cfg, FACTORY_CONFIG, UI_DEFAULTS, CONFIG_ALLOWED_KEYS, CONFIG_BIND_KEYS, CONFIG_ENUMS,
    GUI_ITEMS, GUI_CATS, MODULE_GROUPS, MODULE_NAMES, MODULE_DESCRIPTIONS,
    moduleEntries, normalizeSettings, snapshotSettings, setModuleBinding,
    applySettings, importProfile, exportProfile, translate, bilingualSearch, save, readCfg,
  };`, context);
  return { api: context.api, storage };
}

let checks = 0;
function check(name, run) {
  run(); checks++;
  console.log('PASS ' + name);
}

check('defaults contain only the retained interface settings', () => {
  const { api } = createHarness();
  const defaults = {
    watermark: true, arraylist: true, performance: false, performanceBoost: false, horizontalSensitivity: 100, viewFov: 0, renderDistance: 0,
    customSkin: false, customSkinSlim: 'Classic',
    bladeSlash: false, bladeSlashColor: '#FFFFFF', bladeSlashGlow: false, bladeSlashGlowSize: 8,
    playerHighlight: false, playerHighlightPlayerColor: '#FFFFFF', playerHighlightTeammateColor: '#55FF55', playerHighlightBotColor: '#FFFFFF',
    playerHighlightExcludeSelf: false, playerHighlightGlow: false,
    targetHud: false, noFireShake: false, aimAssist: false, raidFeedToChat: false, champions2021: false, champions2021Size: 100, guiScale: 1, panel: true,
    theme: 'BLEND', chinese: false, configAutoSave: true, notifications: true,
    notificationDuration: 3000, notificationPosition: 'Rise',
    arrayBackground: true, arraySidebar: true, arrayGlow: true, arrayShadow: true,
    arrayTags: true, arrayFontSize: 13.5, arrayFilter: 'All', arrayColorMode: 'Fade',
    hudWatermarkX: -1, hudWatermarkY: -1, hudArrayX: -1, hudArrayY: -1,
    hudChampionsX: -1, hudChampionsY: -1, hudNotificationsX: -1, hudNotificationsY: -1, hudSnapping: true,
  };
  for (const [key, expected] of Object.entries(defaults)) {
    assert.equal(api.cfg[key], expected, 'startup ' + key);
    assert.equal(api.FACTORY_CONFIG[key] ?? api.UI_DEFAULTS[key], expected, 'factory ' + key);
  }
  assert.deepEqual(plain(api.cfg.keys), { panel: 'ShiftRight' });
  for (const key of removedKeys) {
    assert.equal(api.cfg[key], undefined, 'removed setting ' + key);
    assert.equal(Object.prototype.hasOwnProperty.call(api.cfg, key), false, 'cfg has no ' + key);
    assert.equal(api.CONFIG_ALLOWED_KEYS.has(key), false, 'whitelist excludes ' + key);
    assert.equal(api.CONFIG_BIND_KEYS.has(key), false, 'bind whitelist excludes ' + key);
  }
  assert.deepEqual([...api.CONFIG_BIND_KEYS].sort(), ['aimAssist', 'arraylist', 'bladeSlash', 'champions2021', 'chinese', 'customSkin', 'noFireShake', 'panel', 'performance', 'performanceBoost', 'playerHighlight', 'raidFeedToChat', 'targetHud', 'watermark']);
  assert.equal(api.CONFIG_ENUMS.legitAimMode, undefined);
  assert.equal(api.CONFIG_ENUMS.flyMode, undefined);
  assert.deepEqual(plain(api.CONFIG_ENUMS.customSkinSlim), ['Classic', 'Slim']);
  assert.deepEqual([...api.GUI_CATS], ['Render', 'Legit', 'Misc']);
  assert.deepEqual(plain(api.GUI_ITEMS.map(item => item.key)), [
    'watermark', 'arraylist', 'performance', 'performanceBoost', 'viewFov', 'renderDistance', 'customSkin', 'customSkinSlim',
    'customSkinFile', 'customSkinClear', 'bladeSlash', 'bladeSlashColor', 'bladeSlashGlow', 'bladeSlashGlowSize', 'playerHighlight',
    'playerHighlightPlayerColor', 'playerHighlightTeammateColor', 'playerHighlightBotColor',
    'playerHighlightExcludeSelf', 'playerHighlightGlow', 'targetHud', 'noFireShake', 'champions2021', 'champions2021Size', 'aimAssist', 'guiScale', 'horizontalSensitivity', 'chinese', 'raidFeedToChat', 'binds',
  ]);
  assert.deepEqual(plain(api.MODULE_GROUPS), {
    customSkin: ['customSkinSlim', 'customSkinFile', 'customSkinClear'],
    bladeSlash: ['bladeSlashColor', 'bladeSlashGlow', 'bladeSlashGlowSize'],
    champions2021: ['champions2021Size'],
    playerHighlight: ['playerHighlightPlayerColor', 'playerHighlightTeammateColor', 'playerHighlightBotColor', 'playerHighlightExcludeSelf', 'playerHighlightGlow'],
  });
  assert.deepEqual(plain(api.moduleEntries().map(item => item.key)),
    ['watermark', 'arraylist', 'performance', 'performanceBoost', 'customSkin', 'bladeSlash', 'playerHighlight', 'targetHud', 'noFireShake', 'champions2021', 'aimAssist', 'chinese', 'raidFeedToChat', 'panel']);
  assert.deepEqual(plain(api.GUI_ITEMS.filter(item => item.cat === 'Legit').map(item => item.key)), ['aimAssist']);
});

check('retained UI items have matching bilingual metadata without removed features', () => {
  const { api } = createHarness();
  assert.equal(api.translate('Render', true), '渲染');
  assert.equal(api.translate('Legit', true), '合法');
  assert.equal(api.translate('Misc', true), '杂项');
  for (const item of api.GUI_ITEMS) {
    const name = api.MODULE_NAMES[item.key], description = api.MODULE_DESCRIPTIONS[item.key];
    assert(Array.isArray(name) && name.length === 2, item.key);
    assert(Array.isArray(description) && description.length === 2, item.key);
    assert(/[\u4e00-\u9fff]/.test(name[1]) && /[\u4e00-\u9fff]/.test(description[1]), item.key);
    assert(description[0].length > 20, item.key);
    assert.equal(api.translate(item.label, false), name[0], item.key + ' English');
    assert.equal(api.translate(item.label, true), name[1], item.key + ' Chinese');
    assert.equal(api.translate(item.hint, true), description[1], item.key + ' description');
    assert(api.bilingualSearch(item.label).includes(name[1]), item.key + ' search');
  }
  for (const removed of ['Noise Aim', 'Legit Recoil', 'Legit Ballistics', 'Move Fix', 'Bhop', 'Name Tags', 'Disabler', 'Normal', 'Silent']) {
    assert.equal(api.translate(removed, true), removed, 'removed label must not keep a translation: ' + removed);
  }
  assert.equal(api.translate('View FOV', true), '镜头视野');
  assert.equal(api.translate('Custom Skin', true), '自定义皮肤');
  assert.equal(api.translate('Hand Outline', true), '刀光');
  assert.equal(api.translate('Outline Color', true), '描边颜色');
  assert.equal(api.translate('Player Highlight', true), '人物高亮');
  assert.equal(api.translate('Player Color', true), '玩家颜色');
  assert.equal(api.translate('Teammate Color', true), '队友颜色');
  assert.equal(api.translate('Bot Color', true), '人机颜色');
  assert.equal(api.translate('Exclude Self', true), '排除自己');
  assert.equal(api.translate('Glow', true), '发光');
  assert.equal(api.translate('Glow Size', true), '发光大小');
  assert.equal(api.translate('Size', true), '大小');
  assert.equal(api.translate('TargetHUD', true), '目标信息');
  assert.equal(api.translate('No Fire Shake', true), '开枪无抖动');
  assert.equal(api.translate('Target Assist', true), '辅助瞄准');
  assert.equal(api.translate('Render Distance', true), '渲染距离');
  assert.equal(api.translate('Kill Feed to Chat', true), '淘汰信息进聊天栏');
  assert.equal(api.translate('Performance Boost', true), '性能优化');
  assert.equal(api.translate('Horizontal Sensitivity', true), '水平灵敏度');
  assert.equal(api.translate('Champions 2021', true), '21冠军击杀反馈');
  assert.equal(api.translate('Target', true), '目标');
  assert.equal(api.translate('Preview', true), '预览');
  assert.equal(api.translate('Target information', true), '当前目标信息');
  assert.equal(api.translate('Watermark', true), '客户端水印');
  assert.equal(api.translate('Risk', true), '危险');
});

check('range metadata and normalization cover View FOV and GUI Scale', () => {
  const { api } = createHarness();
  const viewFov = api.GUI_ITEMS.find(item => item.key === 'viewFov');
  const guiScale = api.GUI_ITEMS.find(item => item.key === 'guiScale');
  assert.deepEqual([viewFov.cat, viewFov.kind, viewFov.min, viewFov.max, viewFov.step], ['Render', 'range', 0, 140, 1]);
  assert.deepEqual([guiScale.cat, guiScale.kind, guiScale.min, guiScale.max, guiScale.step], ['Misc', 'range', 0.8, 2, 0.1]);
  assert.equal(api.normalizeSettings({ viewFov: 95 }).viewFov, 95);
  assert.equal(api.normalizeSettings({ viewFov: -1 }).viewFov, 0);
  assert.equal(api.normalizeSettings({ viewFov: 999 }).viewFov, 140);
  assert.equal(api.normalizeSettings({ renderDistance: 12 }).renderDistance, 12);
  assert.equal(api.normalizeSettings({ renderDistance: -1 }).renderDistance, 0);
  assert.equal(api.normalizeSettings({ renderDistance: 99 }).renderDistance, 16);
  assert.equal(api.normalizeSettings({ horizontalSensitivity: 50 }).horizontalSensitivity, 50);
  assert.equal(api.normalizeSettings({ horizontalSensitivity: -1 }).horizontalSensitivity, 0);
  assert.equal(api.normalizeSettings({ horizontalSensitivity: 150 }).horizontalSensitivity, 100);
  assert.equal(api.normalizeSettings({ champions2021Size: 150 }).champions2021Size, 150);
  assert.equal(api.normalizeSettings({ champions2021Size: 0 }).champions2021Size, 50);
  assert.equal(api.normalizeSettings({ champions2021Size: 999 }).champions2021Size, 200);
  assert.throws(() => api.normalizeSettings({ champions2021Size: '150' }), /Invalid champions2021Size/);
  const glowSize = api.GUI_ITEMS.find(item => item.key === 'bladeSlashGlowSize');
  assert.deepEqual([glowSize.cat, glowSize.kind, glowSize.min, glowSize.max, glowSize.step], ['Render', 'range', 1, 24, 1]);
  assert.equal(api.normalizeSettings({ bladeSlashGlowSize: 12 }).bladeSlashGlowSize, 12);
  assert.equal(api.normalizeSettings({ bladeSlashGlowSize: 0 }).bladeSlashGlowSize, 1);
  assert.equal(api.normalizeSettings({ bladeSlashGlowSize: 99 }).bladeSlashGlowSize, 24);
  assert.throws(() => api.normalizeSettings({ bladeSlashGlowSize: '12' }), /Invalid bladeSlashGlowSize/);
  assert.throws(() => api.normalizeSettings({ viewFov: '95' }), /Invalid viewFov/);
  assert.throws(() => api.normalizeSettings({ renderDistance: '12' }), /Invalid renderDistance/);
  assert.throws(() => api.normalizeSettings({ horizontalSensitivity: '1' }), /Invalid horizontalSensitivity/);
  assert.equal(api.normalizeSettings({ guiScale: 10 }).guiScale, 2);
  assert.equal(api.normalizeSettings({ guiScale: 0.1 }).guiScale, 0.8);
  assert.deepEqual(plain(api.normalizeSettings({ customSkin: true, customSkinSlim: 'Slim' })), { customSkin: true, customSkinSlim: 'Slim' });
  assert.throws(() => api.normalizeSettings({ customSkinSlim: 'Wide' }), /Invalid customSkinSlim/);
  assert.throws(() => api.normalizeSettings({ customSkin: 'yes' }), /Invalid customSkin/);
  assert.deepEqual(plain(api.normalizeSettings({ bladeSlash: true, bladeSlashColor: '#aabbcc' })), { bladeSlash: true, bladeSlashColor: '#AABBCC' });
  assert.throws(() => api.normalizeSettings({ bladeSlashColor: 'red' }), /Invalid bladeSlashColor/);
  assert.throws(() => api.normalizeSettings({ bladeSlash: 1 }), /Invalid bladeSlash/);
  assert.deepEqual(plain(api.normalizeSettings({ bladeSlashGlow: true, bladeSlashGlowSize: 15 })), { bladeSlashGlow: true, bladeSlashGlowSize: 15 });
  assert.throws(() => api.normalizeSettings({ bladeSlashGlow: 1 }), /Invalid bladeSlashGlow/);
  assert.throws(() => api.normalizeSettings({ playerHighlight: 'yes' }), /Invalid playerHighlight/);
  assert.deepEqual(plain(api.normalizeSettings({ playerHighlightPlayerColor: '#aabbcc', playerHighlightTeammateColor: '#334455', playerHighlightBotColor: '#123456' })), { playerHighlightPlayerColor: '#AABBCC', playerHighlightTeammateColor: '#334455', playerHighlightBotColor: '#123456' });
  assert.throws(() => api.normalizeSettings({ playerHighlightPlayerColor: 'red' }), /Invalid playerHighlightPlayerColor/);
  assert.throws(() => api.normalizeSettings({ playerHighlightTeammateColor: 'red' }), /Invalid playerHighlightTeammateColor/);
  assert.throws(() => api.normalizeSettings({ playerHighlightBotColor: 'red' }), /Invalid playerHighlightBotColor/);
  assert.throws(() => api.normalizeSettings({ playerHighlightExcludeSelf: 'yes' }), /Invalid playerHighlightExcludeSelf/);
  assert.throws(() => api.normalizeSettings({ playerHighlightGlow: 1 }), /Invalid playerHighlightGlow/);
  assert.deepEqual(plain(api.normalizeSettings({ playerHighlightExcludeSelf: true, playerHighlightGlow: true })), { playerHighlightExcludeSelf: true, playerHighlightGlow: true });
  assert.deepEqual(plain(api.normalizeSettings({ targetHud: true })), { targetHud: true });
  assert.throws(() => api.normalizeSettings({ targetHud: 'yes' }), /Invalid targetHud/);
  assert.deepEqual(plain(api.normalizeSettings({ noFireShake: true })), { noFireShake: true });
  assert.throws(() => api.normalizeSettings({ noFireShake: 'yes' }), /Invalid noFireShake/);
  assert.deepEqual(plain(api.normalizeSettings({ aimAssist: true })), { aimAssist: true });
  assert.throws(() => api.normalizeSettings({ aimAssist: 'yes' }), /Invalid aimAssist/);
  assert.deepEqual(plain(api.normalizeSettings({ raidFeedToChat: true })), { raidFeedToChat: true });
  assert.throws(() => api.normalizeSettings({ raidFeedToChat: 'yes' }), /Invalid raidFeedToChat/);
  assert.deepEqual(plain(api.normalizeSettings({ performanceBoost: true })), { performanceBoost: true });
  assert.throws(() => api.normalizeSettings({ performanceBoost: 1 }), /Invalid performanceBoost/);
  assert.deepEqual(plain(api.normalizeSettings({ champions2021: true })), { champions2021: true });
  assert.throws(() => api.normalizeSettings({ champions2021: 'yes' }), /Invalid champions2021/);
});

check('startup repairs invalid fields and prunes removed Legit and cheat settings and bindings', () => {
  const { api, storage } = createHarness({
    viewFov: 'bad', renderDistance: 'bad', performanceBoost: 'yes', horizontalSensitivity: 'bad', customSkin: 'yes', customSkinSlim: 'Wide', bladeSlash: 'yes', bladeSlashColor: 'red', bladeSlashGlow: 'yes', bladeSlashGlowSize: 'bad',
    playerHighlight: 'yes', playerHighlightPlayerColor: 'red', playerHighlightTeammateColor: 'blue', playerHighlightBotColor: 123,
    playerHighlightExcludeSelf: 'yes', playerHighlightGlow: 'yes', champions2021: 'yes', champions2021Size: 'bad', targetHud: 'yes', noFireShake: 'yes', aimAssist: 'yes', raidFeedToChat: 'yes',
    guiScale: 99, chinese: 'yes', notifications: false,
    ...Object.fromEntries(removedKeys.map((key, index) => [key, index % 2 === 0])),
    keys: { arraylist: 'KeyA', customSkin: 'KeyK', bladeSlash: 'KeyS', playerHighlight: 'KeyH', targetHud: 'KeyT', legitAim: 'KeyL', aim: 'KeyX', thirdPerson: 'KeyU', panel: 'Numpad9' },
  });
  assert.equal(api.cfg.viewFov, 0);
  assert.equal(api.cfg.renderDistance, 0);
  assert.equal(api.cfg.performanceBoost, false);
  assert.equal(api.cfg.horizontalSensitivity, 100);
  assert.equal(api.cfg.customSkin, false);
  assert.equal(api.cfg.customSkinSlim, 'Classic');
  assert.equal(api.cfg.bladeSlash, false);
  assert.equal(api.cfg.bladeSlashColor, '#FFFFFF');
  assert.equal(api.cfg.bladeSlashGlow, false);
  assert.equal(api.cfg.bladeSlashGlowSize, 8);
  assert.equal(api.cfg.playerHighlight, false);
  assert.equal(api.cfg.playerHighlightPlayerColor, '#FFFFFF');
  assert.equal(api.cfg.playerHighlightTeammateColor, '#55FF55');
  assert.equal(api.cfg.playerHighlightBotColor, '#FFFFFF');
  assert.equal(api.cfg.playerHighlightExcludeSelf, false);
  assert.equal(api.cfg.playerHighlightGlow, false);
  assert.equal(api.cfg.targetHud, false);
  assert.equal(api.cfg.noFireShake, false);
  assert.equal(api.cfg.aimAssist, false);
  assert.equal(api.cfg.raidFeedToChat, false);
  assert.equal(api.cfg.champions2021, false);
  assert.equal(api.cfg.champions2021Size, 100);
  assert.equal(api.cfg.guiScale, 99);
  assert.equal(api.cfg.chinese, false);
  assert.equal(api.cfg.notifications, false);
  for (const key of removedKeys) {
    assert.equal(api.cfg[key], undefined, 'cfg pruned ' + key);
    assert.equal(Object.prototype.hasOwnProperty.call(api.cfg, key), false, 'cfg has no ' + key);
  }
  assert.deepEqual(plain(api.cfg.keys), { arraylist: 'KeyA', customSkin: 'KeyK', bladeSlash: 'KeyS', playerHighlight: 'KeyH', targetHud: 'KeyT', panel: 'Numpad9' });
  const repaired = JSON.parse(storage.getItem(api.KEY));
  for (const key of removedKeys) assert.equal(Object.prototype.hasOwnProperty.call(repaired, key), false, 'stored pruned ' + key);
  assert.deepEqual(repaired.keys, { arraylist: 'KeyA', customSkin: 'KeyK', bladeSlash: 'KeyS', playerHighlight: 'KeyH', targetHud: 'KeyT', panel: 'Numpad9' });
  assert.equal(createHarness({ viewFov: 95 }).api.cfg.viewFov, 95);
  assert.equal(createHarness({ viewFov: 999 }).api.cfg.viewFov, 140);
  assert.equal(createHarness({ viewFov: 12.6 }).api.cfg.viewFov, 13);
  assert.equal(createHarness({ renderDistance: 12 }).api.cfg.renderDistance, 12);
  assert.equal(createHarness({ renderDistance: 99 }).api.cfg.renderDistance, 16);
  assert.equal(createHarness({ renderDistance: '12' }).api.cfg.renderDistance, 0);
  assert.equal(createHarness({ bladeSlashGlowSize: 0 }).api.cfg.bladeSlashGlowSize, 1);
  assert.equal(createHarness({ bladeSlashGlowSize: 99 }).api.cfg.bladeSlashGlowSize, 24);
  assert.equal(createHarness({ champions2021Size: 0 }).api.cfg.champions2021Size, 50);
  assert.equal(createHarness({ champions2021Size: 999 }).api.cfg.champions2021Size, 200);
  assert.equal(createHarness({ horizontalSensitivity: 0 }).api.cfg.horizontalSensitivity, 0);
  assert.equal(createHarness({ horizontalSensitivity: 9 }).api.cfg.horizontalSensitivity, 9);
  assert.equal(createHarness({}, '{broken json').api.cfg.viewFov, 0);
  assert.throws(() => createHarness().api.normalizeSettings({ nospread: true, noRecoil: true, aim: true, legitAim: true }), /No recognized settings/);
  assert.throws(() => createHarness().api.applySettings({ espPlayers: true }), /No recognized settings/);
  assert.deepEqual(plain(createHarness().api.normalizeSettings({ watermark: false, legitAim: true })), { watermark: false });
});

check('removed Legit enum and profile fields cannot be imported', () => {
  const { api } = createHarness();
  assert.throws(() => api.normalizeSettings({ legitAimMode: 'Silent' }), /No recognized settings/);
  assert.deepEqual(plain(api.normalizeSettings({ watermark: false, legitAimMode: 'Silent' })), { watermark: false });
  const imported = api.importProfile(JSON.stringify({ schema: 'erbium.config', version: 1, name: 'Old', settings: { viewFov: 80, legitAim: true, esp: true, nospread: true } }));
  assert.deepEqual(plain(imported.settings), { viewFov: 80 });
  assert.equal(JSON.stringify(api.exportProfile()).includes('legit'), false);
});

check('UI module bindings save, reject conflicts and clear, and removed bindings are rejected', () => {
  const { api, storage } = createHarness();
  assert.throws(() => api.setModuleBinding('legitAim', 'KeyL'), /Unknown module/);
  const bindings = { aimAssist: 'KeyJ', performanceBoost: 'KeyB', raidFeedToChat: 'KeyI', watermark: 'KeyW', arraylist: 'KeyA', performance: 'KeyP', customSkin: 'KeyK', bladeSlash: 'KeyS', playerHighlight: 'KeyH', targetHud: 'KeyT', noFireShake: 'KeyN', chinese: 'KeyC', panel: 'Numpad9' };
  for (const [key, value] of Object.entries(bindings)) api.setModuleBinding(key, value);
  assert.throws(() => api.setModuleBinding('chinese', 'KeyW'), /Already bound/);
  assert.throws(() => api.setModuleBinding('watermark', 'F8'), /F8 is reserved/);
  api.setModuleBinding('performance', '');
  assert.equal(api.cfg.keys.performance, '');
  api.setModuleBinding('performance', 'KeyP');
  const saved = JSON.parse(storage.getItem(api.KEY));
  const reloaded = createHarness(saved).api;
  for (const [key, value] of Object.entries(bindings)) {
    assert.equal(saved.keys[key], value, key);
    assert.equal(reloaded.cfg.keys[key], value, 'reload ' + key);
    assert.equal(api.snapshotSettings().keys[key], value, 'snapshot ' + key);
  }
});

check('interface settings persist through save, startup, snapshots and profile import/export', () => {
  const { api, storage } = createHarness();
  const changed = {
    watermark: false, arraylist: false, performance: true, performanceBoost: true, horizontalSensitivity: 75, viewFov: 95, renderDistance: 10, customSkin: true, customSkinSlim: 'Slim',
    bladeSlash: true, bladeSlashColor: '#FFAA33', bladeSlashGlow: true, bladeSlashGlowSize: 14, playerHighlight: true,
    playerHighlightPlayerColor: '#11AAFF', playerHighlightTeammateColor: '#22CC88', playerHighlightBotColor: '#FF2255',
    playerHighlightExcludeSelf: true, playerHighlightGlow: true,
    targetHud: true, noFireShake: true, aimAssist: true, raidFeedToChat: true, champions2021: true, champions2021Size: 150, guiScale: 1.5,
    theme: 'AQUA', chinese: true, configAutoSave: false, notifications: false,
    notificationDuration: 1500, notificationPosition: 'Bottom right',
    arrayBackground: false, arraySidebar: false, arrayGlow: false, arrayShadow: false,
    arrayTags: false, arrayFontSize: 16.5, arrayFilter: 'Only bound', arrayColorMode: 'Rainbow',
    hudWatermarkX: 0.2, hudWatermarkY: 0.8, hudArrayX: 0.4, hudArrayY: 0.6,
    hudChampionsX: 0.15, hudChampionsY: 0.85, hudTargetX: 0.3, hudTargetY: 0.7, hudNotificationsX: 0.1, hudNotificationsY: 0.9, hudSnapping: false,
  };
  for (const [index, key] of ['aimAssist', 'watermark', 'arraylist', 'performance', 'performanceBoost', 'customSkin', 'bladeSlash', 'playerHighlight', 'targetHud', 'noFireShake', 'chinese', 'raidFeedToChat'].entries()) api.setModuleBinding(key, 'Key' + 'JWAPBKSHTCNR'[index]);
  api.applySettings(changed);
  assert.equal(api.save(), true);
  const saved = JSON.parse(storage.getItem(api.KEY));
  const reloaded = createHarness(saved).api;
  const snapshot = api.snapshotSettings();
  const exported = JSON.parse(api.exportProfile());
  const imported = createHarness().api.importProfile(JSON.stringify(exported));
  assert.equal(exported.schema, 'erbium.config');
  assert.equal(exported.version, 1);
  assert.equal(JSON.stringify(exported).includes('legit'), false);
  for (const [key, value] of Object.entries(changed)) {
    for (const [label, settings] of [['saved', saved], ['reload', reloaded.cfg], ['snapshot', snapshot], ['export', exported.settings], ['import', imported.settings]]) {
      assert.equal(settings[key], value, label + ' ' + key);
    }
  }
  assert.deepEqual(plain(imported.settings.keys), plain(snapshot.keys));
});

console.log('All ' + checks + ' UI/configuration source checks passed (offline VM; no game or build required).');
