  const KEY = 'pe_assist_cfg_v1';
  const CONFIG_ALLOWED_KEYS = new Set([
    'watermark', 'arraylist', 'performance', 'performanceBoost', 'viewFov', 'renderDistance', 'customSkin', 'customSkinSlim',
    'horizontalSensitivity',
    'bladeSlash', 'bladeSlashColor', 'bladeSlashGlow', 'bladeSlashGlowSize', 'playerHighlight', 'playerHighlightPlayerColor', 'playerHighlightTeammateColor', 'playerHighlightBotColor',
    'playerHighlightExcludeSelf', 'playerHighlightGlow', 'noFireShake',
    'aimAssist', 'raidFeedToChat',
    'champions2021', 'champions2021Size',
    'targetHud',
    'guiScale', 'panel', 'keys',
    'theme', 'chinese', 'configAutoSave', 'notifications', 'notificationDuration', 'notificationPosition',
    'arrayBackground', 'arraySidebar', 'arrayGlow', 'arrayShadow', 'arrayTags', 'arrayFontSize', 'arrayFilter', 'arrayColorMode',
    'hudWatermarkX', 'hudWatermarkY', 'hudArrayX', 'hudArrayY', 'hudTargetX', 'hudTargetY', 'hudChampionsX', 'hudChampionsY', 'hudNotificationsX', 'hudNotificationsY', 'hudSnapping',
  ]);
  const CONFIG_BIND_KEYS = new Set([
    'watermark', 'arraylist', 'performance', 'performanceBoost', 'customSkin', 'bladeSlash', 'playerHighlight', 'noFireShake', 'aimAssist', 'raidFeedToChat', 'champions2021', 'targetHud', 'chinese', 'panel',
  ]);
  const savedCfg = readCfg() || {};
  const savedCfgKeys = savedCfg && typeof savedCfg === 'object' && !Array.isArray(savedCfg) ? savedCfg : {};
  const savedKeys = savedCfgKeys.keys && typeof savedCfgKeys.keys === 'object' && !Array.isArray(savedCfgKeys.keys) ? savedCfgKeys.keys : {};
  let cfgWasPruned = Object.keys(savedKeys).some(key => !CONFIG_BIND_KEYS.has(key) || typeof savedKeys[key] !== 'string');
  const cfg = {
    watermark: true,
    arraylist: true,
    performance: false,
    performanceBoost: false,
    horizontalSensitivity: 100,
    viewFov: 0,
    renderDistance: 0,
    customSkin: false,
    customSkinSlim: 'Classic',
    bladeSlash: false,
    bladeSlashColor: '#FFFFFF',
    bladeSlashGlow: false,
    bladeSlashGlowSize: 8,
    playerHighlight: false,
    playerHighlightPlayerColor: '#FFFFFF',
    playerHighlightTeammateColor: '#55FF55',
    playerHighlightBotColor: '#FFFFFF',
    playerHighlightExcludeSelf: false,
    playerHighlightGlow: false,
    noFireShake: false,
    aimAssist: false,
    raidFeedToChat: false,
    champions2021: false,
    champions2021Size: 100,
    targetHud: false,
    guiScale: 1,
    panel: true,
  };
  for (const [key, value] of Object.entries(savedCfgKeys)) {
    if (!CONFIG_ALLOWED_KEYS.has(key)) { cfgWasPruned = true; continue; }
    cfg[key] = value;
  }
  if (typeof cfg.performanceBoost !== 'boolean') cfg.performanceBoost = false;
  if (typeof cfg.horizontalSensitivity !== 'number' || !Number.isFinite(cfg.horizontalSensitivity)) cfg.horizontalSensitivity = 100;
  cfg.horizontalSensitivity = Math.round(Math.max(0, Math.min(100, cfg.horizontalSensitivity)));
  if (typeof cfg.viewFov !== 'number' || !Number.isFinite(cfg.viewFov)) cfg.viewFov = 0;
  cfg.viewFov = Math.max(0, Math.min(140, Math.round(cfg.viewFov)));
  if (typeof cfg.renderDistance !== 'number' || !Number.isFinite(cfg.renderDistance)) cfg.renderDistance = 0;
  cfg.renderDistance = Math.max(0, Math.min(16, Math.round(cfg.renderDistance)));
  if (typeof cfg.customSkin !== 'boolean') cfg.customSkin = false;
  if (cfg.customSkinSlim !== 'Classic' && cfg.customSkinSlim !== 'Slim') cfg.customSkinSlim = 'Classic';
  if (typeof cfg.bladeSlash !== 'boolean') cfg.bladeSlash = false;
  if (typeof cfg.bladeSlashColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(cfg.bladeSlashColor)) cfg.bladeSlashColor = '#FFFFFF';
  cfg.bladeSlashColor = cfg.bladeSlashColor.toUpperCase();
  if (typeof cfg.bladeSlashGlow !== 'boolean') cfg.bladeSlashGlow = false;
  if (typeof cfg.bladeSlashGlowSize !== 'number' || !Number.isFinite(cfg.bladeSlashGlowSize)) cfg.bladeSlashGlowSize = 8;
  cfg.bladeSlashGlowSize = Math.round(Math.max(1, Math.min(24, cfg.bladeSlashGlowSize)));
  if (typeof cfg.playerHighlight !== 'boolean') cfg.playerHighlight = false;
  for (const key of ['playerHighlightPlayerColor', 'playerHighlightTeammateColor', 'playerHighlightBotColor']) {
    if (typeof cfg[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(cfg[key])) cfg[key] = key === 'playerHighlightTeammateColor' ? '#55FF55' : '#FFFFFF';
    cfg[key] = cfg[key].toUpperCase();
  }
  if (typeof cfg.playerHighlightExcludeSelf !== 'boolean') cfg.playerHighlightExcludeSelf = false;
  if (typeof cfg.playerHighlightGlow !== 'boolean') cfg.playerHighlightGlow = false;
  if (typeof cfg.noFireShake !== 'boolean') cfg.noFireShake = false;
  if (typeof cfg.aimAssist !== 'boolean') cfg.aimAssist = false;
  if (typeof cfg.raidFeedToChat !== 'boolean') cfg.raidFeedToChat = false;
  if (typeof cfg.champions2021 !== 'boolean') cfg.champions2021 = false;
  if (typeof cfg.champions2021Size !== 'number' || !Number.isFinite(cfg.champions2021Size)) cfg.champions2021Size = 100;
  cfg.champions2021Size = Math.round(Math.max(50, Math.min(200, cfg.champions2021Size)) / 5) * 5;
  if (typeof cfg.targetHud !== 'boolean') cfg.targetHud = false;
  cfg.keys = { panel: 'ShiftRight' };
  for (const [key, value] of Object.entries(savedKeys)) {
    if (!CONFIG_BIND_KEYS.has(key)) { cfgWasPruned = true; continue; }
    if (typeof value === 'string') cfg.keys[key] = value;
  }

