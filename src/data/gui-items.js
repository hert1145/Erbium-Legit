  const TOGGLE_SIDE = {
    chinese: setChineseEnabled,
    customSkin: onCustomSkinToggle,
  };

  const MODULE_NAMES = {
    "watermark": ["Watermark", "客户端水印"],
    "arraylist": ["Module List", "功能列表"],
    "performance": ["Performance", "性能显示"],
    "performanceBoost": ["Performance Boost", "性能优化"],
    "horizontalSensitivity": ["Horizontal Sensitivity", "水平灵敏度"],
    "viewFov": ["View FOV", "镜头视野"],
    "renderDistance": ["Render Distance", "渲染距离"],
    "customSkin": ["Custom Skin", "自定义皮肤"],
    "customSkinSlim": ["Skin Model", "皮肤模型"],
    "customSkinFile": ["Choose Skin PNG", "选择皮肤图片"],
    "customSkinClear": ["Clear Custom Skin", "清除自定义皮肤"],
    "bladeSlash": ["Hand Outline", "刀光"],
    "bladeSlashColor": ["Outline Color", "描边颜色"],
    "bladeSlashGlow": ["Glow", "发光"],
    "bladeSlashGlowSize": ["Glow Size", "发光大小"],
    "playerHighlight": ["Player Highlight", "人物高亮"],
    "playerHighlightPlayerColor": ["Player Color", "玩家颜色"],
    "playerHighlightTeammateColor": ["Teammate Color", "队友颜色"],
    "playerHighlightBotColor": ["Bot Color", "人机颜色"],
    "playerHighlightExcludeSelf": ["Exclude Self", "排除自己"],
    "playerHighlightGlow": ["Glow", "发光"],
    "targetHud": ["TargetHUD", "目标信息"],
    "noFireShake": ["No Fire Shake", "开枪无抖动"],
    "aimAssist": ["Target Assist", "辅助瞄准"],
    "raidFeedToChat": ["Kill Feed to Chat", "淘汰信息进聊天栏"],
    "champions2021": ["Champions 2021", "21冠军击杀反馈"],
    "champions2021Size": ["Size", "大小"],
    "guiScale": ["GUI Scale", "菜单缩放"],
    "chinese": ["Chinese", "中文界面"],
    "binds": ["Key Bindings", "按键绑定"]
  };

  const MODULE_DESCRIPTIONS = {
    "watermark": ["Displays the Erbium-Legit logo using your selected theme, with optional bloom and animated colors.", "显示 Erbium-Legit 客户端标识，使用当前主题配色，并支持辉光和动态颜色。"],
    "arraylist": ["Shows enabled modules at the screen edge, sorted by label width with animated entry and removal.", "在屏幕边缘列出已启用模块，按名称宽度排序，并显示加入和退出动画。"],
    "performance": ["Adds local frames per second and frame time to the watermark to help monitor rendering performance.", "在水印旁显示本地帧率和每帧耗时，便于观察渲染性能。"],
    "performanceBoost": ["Aggressively optimizes the game for higher frame rates: caps render distance, halves render resolution, disables clouds, shaders and switches to fast graphics while active. Restores original settings when disabled.", "开启后大幅优化游戏性能：限制渲染距离、降低渲染分辨率、关闭云与光影并切换到流畅画质；关闭时恢复原设置。"],
    "horizontalSensitivity": ["Multiplies horizontal look speed from 0 to 100 percent without changing vertical sensitivity. 100 uses the game's normal horizontal speed.", "按 0 到 100 调整水平转向速度百分比，不改变垂直灵敏度；100 为游戏默认水平速度。"],
    "viewFov": ["Overrides the in-game camera field of view within the configured range. Set to 0 to restore the game's original camera FOV.", "在设定范围内调整游戏镜头视野角度；设为 0 时恢复游戏原本的镜头视野。"],
    "renderDistance": ["Overrides the game's render distance from 1 to 16 chunks. Set to 0 to restore the game's original render distance.", "调整游戏渲染距离（1 到 16 个区块）；设为 0 时恢复游戏原本的渲染距离。"],
    "customSkin": ["Replaces your own player appearance with a local Minecraft skin PNG. Only you can see it; it is never uploaded or sent to other players.", "使用本地 Minecraft 皮肤 PNG 替换自己的角色外观；仅本机玩家可见，不会上传或发送给其他玩家。"],
    "customSkinSlim": ["Selects the classic 4-pixel-arm model or the slim 3-pixel-arm (Alex) model for the custom skin.", "设置自定义皮肤使用的模型：Classic 为 4 像素宽手臂，Slim 为 3 像素宽手臂（Alex）。"],
    "customSkinFile": ["Opens a local PNG picker. Minecraft skins must be 64x64 or legacy 64x32, and the image stays in this browser only.", "打开本地 PNG 选择器；Minecraft 皮肤需为 64×64 或旧版 64×32，图片只保存在当前浏览器中。"],
    "customSkinClear": ["Removes the saved local custom skin and restores your normal game appearance.", "删除本地保存的自定义皮肤，恢复正常游戏外观。"],
    "bladeSlash": ["Draws a single 2D silhouette outline around your first-person hand and held item as seen in your view, without outlining interior gun parts, with an optional colored glow. Only you see it; it adds no fake sword blocking and never changes attacks or hand behavior.", "仅在第一人称视角下沿手臂与手持物品的整体外轮廓绘制 2D 描边，不会描出枪械内部结构，并可选添加彩色发光；仅本机可见，不添加假防砍，也不改变攻击或手持行为。"],
    "bladeSlashColor": ["Color of the 2D outline and glow around your first-person hand and held item.", "设置第一人称手臂与手持物品 2D 描边与发光的颜色。"],
    "bladeSlashGlow": ["Adds a soft colored glow around the 2D outline of your first-person hand and held item.", "为第一人称手臂与手持物品的 2D 描边添加柔和彩色光晕。"],
    "bladeSlashGlowSize": ["Adjusts the size of the hand outline glow halo.", "调整刀光发光光晕的大小。"],
    "playerHighlight": ["Replaces highlighted player, teammate and bot skins with a chosen solid color so they stand out. Only you can see it; equipment and gameplay are unchanged.", "将高亮玩家、队友与人机角色的全身皮肤替换为指定纯色，便于辨认；仅本机可见，不改变装备或战斗属性。"],
    "playerHighlightPlayerColor": ["Solid color applied to highlighted non-teammate players, including yourself when not excluded.", "高亮非队友真人玩家时替换的纯色；未排除自己时也用于自己。"],
    "playerHighlightTeammateColor": ["Solid color applied to highlighted teammates.", "高亮队友时替换的纯色。"],
    "playerHighlightBotColor": ["Solid color applied to highlighted non-teammate AI bots.", "高亮非队友人机角色时替换的纯色。"],
    "playerHighlightExcludeSelf": ["Keeps your own player model and first-person hand in their normal style while highlighting other players, teammates and bots.", "高亮其他玩家、队友与人机时保留自己的角色模型和第一人称手部原样。"],
    "playerHighlightGlow": ["Adds a soft colored glow around highlighted players, teammates and bots that are in sight, and keeps their solid skin full-bright.", "为视野内未被遮挡的高亮玩家、队友与人机添加柔和彩色光晕，并让纯色皮肤保持全亮。"],
    "targetHud": ["Shows a target panel with the hit opponent's name, skin face, health bar and health value, and keeps your own remaining health as Arabic numerals below the crosshair. Visual feedback only.", "命中对方时显示目标面板，包含名称、皮肤头像、血条与血量数值，并在准星下方常亮显示自己的剩余血量（阿拉伯数字）；仅作视觉反馈。"],
    "noFireShake": ["Removes the camera shake animation when firing while keeping normal recoil, spread and weapon behavior.", "移除开枪时的镜头抖动动画，不改变正常后坐力、散布或射击逻辑。"],
    "aimAssist": ["Gently damps mouse movement when the crosshair is near an enemy player or bot, making small adjustments easier without auto-snapping or changing recoil.", "准星靠近敌方玩家或人机时轻微降低转动速度，便于微调瞄准；不会自动吸附敌人，也不改变后坐力。"],
    "raidFeedToChat": ["Copies new elimination and status feed messages from the extraction mode into the game chat bar.", "将搜打撤模式中新增的淘汰与状态信息同步显示到游戏聊天栏。"],
    "champions2021": ["Replaces the original kill feedback with the VALORANT Champions 2021 normal kill emblem, particle animation and streak sounds. Supports overall size adjustment and moving its position in the HUD editor.", "将原版击杀反馈替换为 VALORANT 2021 冠军赛普通击杀徽章、粒子动画与连杀音效；支持调整整体大小，并可在 HUD 编辑器中拖动位置。"],
    "champions2021Size": ["Adjusts the overall size of the Champions 2021 kill feedback. 100 is the default size.", "调整 21 冠军击杀反馈特效的整体大小；100 为默认大小。"],
    "guiScale": ["Scales the module menu to your preference while keeping the window within the browser viewport.", "调整功能菜单的整体显示比例，并尽量让菜单窗口保持在浏览器可视范围内。"],
    "chinese": ["Switches module names, descriptions, settings and interface messages between Simplified Chinese and English.", "切换模块名称、功能介绍、选项和界面消息的显示语言；开启为简体中文，关闭为英文。"],
    "binds": ["Assigns, records or clears keyboard shortcuts for individual modules without changing their other settings.", "为各模块设置、录制或清除键盘快捷键，不改变模块的其他选项。"]
  };

  const GUI_ITEMS = [
    { cat: 'Render', key: 'watermark', label: 'Watermark' },
    { cat: 'Render', key: 'arraylist', label: 'ArrayList' },
    { cat: 'Render', key: 'performance', label: 'Performance', hint: 'Shows local FPS and frame time on the watermark' },
    { cat: 'Render', key: 'performanceBoost', label: 'Performance Boost' },
    { cat: 'Render', key: 'viewFov', label: 'View FOV', kind: 'range', min: 0, max: 140, step: 1 },
    { cat: 'Render', key: 'renderDistance', label: 'Render Distance', kind: 'range', min: 0, max: 16, step: 1, onChange: () => { if (typeof applyRenderDistance === 'function') applyRenderDistance(); } },
    { cat: 'Render', key: 'customSkin', label: 'Custom Skin' },
    { cat: 'Render', key: 'customSkinSlim', label: 'Skin Model', kind: 'select', options: ['Classic', 'Slim'] },
    { cat: 'Render', key: 'customSkinFile', label: 'Choose Skin PNG', kind: 'action', onClick: pickCustomSkinFile },
    { cat: 'Render', key: 'customSkinClear', label: 'Clear Custom Skin', kind: 'action', onClick: clearCustomSkin },
    { cat: 'Render', key: 'bladeSlash', label: 'Hand Outline' },
    { cat: 'Render', key: 'bladeSlashColor', label: 'Outline Color', kind: 'color' },
    { cat: 'Render', key: 'bladeSlashGlow', label: 'Glow' },
    { cat: 'Render', key: 'bladeSlashGlowSize', label: 'Glow Size', kind: 'range', min: 1, max: 24, step: 1 },
    { cat: 'Render', key: 'playerHighlight', label: 'Player Highlight' },
    { cat: 'Render', key: 'playerHighlightPlayerColor', label: 'Player Color', kind: 'color' },
    { cat: 'Render', key: 'playerHighlightTeammateColor', label: 'Teammate Color', kind: 'color' },
    { cat: 'Render', key: 'playerHighlightBotColor', label: 'Bot Color', kind: 'color' },
    { cat: 'Render', key: 'playerHighlightExcludeSelf', label: 'Exclude Self' },
    { cat: 'Render', key: 'playerHighlightGlow', label: 'Glow' },
    { cat: 'Render', key: 'targetHud', label: 'TargetHUD' },
    { cat: 'Render', key: 'noFireShake', label: 'No Fire Shake' },
    { cat: 'Render', key: 'champions2021', label: 'Champions 2021' },
    { cat: 'Render', key: 'champions2021Size', label: 'Size', kind: 'range', min: 50, max: 200, step: 5 },
    { cat: 'Legit', key: 'aimAssist', label: '辅助瞄准' },
    { cat: 'Misc', key: 'guiScale', label: 'GUI Scale', kind: 'range', min: 0.8, max: 2, step: 0.1 },
    { cat: 'Misc', key: 'horizontalSensitivity', label: 'Horizontal Sensitivity', kind: 'range', min: 0, max: 100, step: 1 },
    { cat: 'Misc', key: 'chinese', label: 'Chinese', hint: 'Use Chinese throughout the Erbium-Legit interface' },
    { cat: 'Misc', key: 'raidFeedToChat', label: 'Kill Feed to Chat' },
    { cat: 'Misc', key: 'binds', label: 'Binds', kind: 'binds' },
  ];

  for (const item of GUI_ITEMS) {
    const name = MODULE_NAMES[item.key];
    if (name) item.label = name[0];
    const description = MODULE_DESCRIPTIONS[item.key];
    if (description) item.hint = description[0];
  }

  const GUI_CATS = ['Render', 'Legit', 'Misc'];

  const RISE_THEMES = [{"id":"AUBERGINE","name":"Aubergine","colors":[[170,7,107],[97,4,95]],"keys":["PURPLE","RED"],"rainbow":false},{"id":"AQUA","name":"Aqua","colors":[[185,250,255],[79,199,200]],"keys":["AQUA"],"rainbow":false},{"id":"BANANA","name":"Banana","colors":[[253,236,177],[255,255,255]],"keys":["YELLOW"],"rainbow":false},{"id":"BLEND","name":"Blend","colors":[[71,148,253],[71,253,160]],"keys":["AQUA","LIME"],"rainbow":false},{"id":"BLOSSOM","name":"Blossom","colors":[[226,208,249],[49,119,115]],"keys":["PINK","GRAY"],"rainbow":false},{"id":"BUBBLEGUM","name":"Bubblegum","colors":[[243,145,216],[152,165,243]],"keys":["PINK","PURPLE"],"rainbow":false},{"id":"CANDY_CANE","name":"Candy Cane","colors":[[255,0,0],[255,255,255]],"keys":["RED"],"rainbow":false},{"id":"CHERRY","name":"Cherry","colors":[[187,55,125],[251,211,233]],"keys":["RED","PURPLE","PINK"],"rainbow":false},{"id":"CHRISTMAS","name":"Christmas","colors":[[255,64,64],[255,255,255],[64,255,64]],"keys":["RED","LIME"],"rainbow":false},{"id":"CORAL","name":"Coral","colors":[[244,168,150],[52,133,151]],"keys":["PINK","ORANGE","DARK_BLUE"],"rainbow":false},{"id":"DIGITAL_HORIZON","name":"Digital Horizon","colors":[[95,195,228],[229,93,135]],"keys":["AQUA","RED","PINK"],"rainbow":false},{"id":"EXPRESS","name":"Express","colors":[[173,83,137],[60,16,83]],"keys":["PURPLE","PINK"],"rainbow":false},{"id":"LIME_WATER","name":"Lime Water","colors":[[18,255,247],[179,255,171]],"keys":["AQUA","LIME"],"rainbow":false},{"id":"LUSH","name":"Lush","colors":[[168,224,99],[86,171,47]],"keys":["LIME","DARK_GREEN"],"rainbow":false},{"id":"HALOGEN","name":"Halogen","colors":[[255,65,108],[255,75,43]],"keys":["RED","ORANGE"],"rainbow":false},{"id":"HYPER","name":"Hyper","colors":[[236,110,173],[52,148,230]],"keys":["PINK","DARK_BLUE","AQUA"],"rainbow":false},{"id":"MAGIC","name":"Magic","colors":[[74,0,224],[142,45,226]],"keys":["DARK_BLUE","PURPLE"],"rainbow":false},{"id":"MAY","name":"May","colors":[[238,79,238],[253,219,245]],"keys":["PINK","PURPLE"],"rainbow":false},{"id":"ORANGE_JUICE","name":"Orange Juice","colors":[[252,74,26],[247,183,51]],"keys":["ORANGE","YELLOW"],"rainbow":false},{"id":"PASTEL","name":"Pastel","colors":[[243,155,178],[207,196,243]],"keys":["PINK"],"rainbow":false},{"id":"PUMPKIN","name":"Pumpkin","colors":[[241,166,98],[255,216,169],[227,139,42]],"keys":["ORANGE"],"rainbow":false},{"id":"SATIN","name":"Satin","colors":[[215,60,67],[140,23,39]],"keys":["RED"],"rainbow":false},{"id":"SNOWY_SKY","name":"Snowy Sky","colors":[[1,171,179],[234,234,234],[18,232,232]],"keys":["AQUA","GRAY"],"rainbow":false},{"id":"STEEL_FADE","name":"Steel Fade","colors":[[66,134,244],[55,59,68]],"keys":["DARK_BLUE","GRAY"],"rainbow":false},{"id":"SUNDAE","name":"Sundae","colors":[[206,74,126],[122,44,77]],"keys":["PINK","PURPLE","RED"],"rainbow":false},{"id":"SUNKIST","name":"Sunkist","colors":[[242,201,76],[242,153,74]],"keys":["YELLOW","ORANGE"],"rainbow":false},{"id":"WATER","name":"Water","colors":[[12,232,199],[12,163,232]],"keys":["AQUA","DARK_BLUE"],"rainbow":false},{"id":"LEGACY","name":"Legacy","colors":[[112,206,255],[112,206,255]],"keys":["AQUA","DARK_BLUE"],"rainbow":false},{"id":"WINTER","name":"Winter","colors":[[255,255,255],[255,255,255]],"keys":["GRAY","GRAY"],"rainbow":false},{"id":"PEONY","name":"Peony","colors":[[226,208,249],[207,171,255]],"keys":["PINK","GRAY"],"rainbow":false},{"id":"SHADOW","name":"Shadow","colors":[[97,131,255],[206,212,255]],"keys":["AQUA"],"rainbow":false},{"id":"WOOD","name":"Wood","colors":[[79,109,81],[170,139,87],[240,235,206]],"keys":["DARK_GREEN"],"rainbow":false},{"id":"CREIDA","name":"Creida","colors":[[158,167,228],[54,57,78]],"keys":["GRAY"],"rainbow":false},{"id":"CREIDA_TWO","name":"Creida Two","colors":[[154,202,235],[88,130,161]],"keys":["GRAY"],"rainbow":false},{"id":"GOTHIC","name":"Gothic","colors":[[31,30,30],[196,190,190]],"keys":["GRAY"],"rainbow":false},{"id":"SEN","name":"Rue","colors":[[234,118,176],[31,30,30]],"keys":["PINK"],"rainbow":false},{"id":"PURPLE","name":"Purple","colors":[[82,67,145],[117,95,207]],"keys":[],"rainbow":false},{"id":"TEST","name":"Rainbow","colors":[],"keys":[],"rainbow":true},{"id":"NORD","name":"Nord","colors":[[143,188,187],[163,190,140],[236,239,244]],"keys":["AQUA","GRAY"],"rainbow":false}];
  const FACTORY_CONFIG = { watermark: true, arraylist: true, performance: false, performanceBoost: false, horizontalSensitivity: 100, viewFov: 0, renderDistance: 0, customSkin: false, customSkinSlim: 'Classic', bladeSlash: false, bladeSlashColor: '#FFFFFF', bladeSlashGlow: false, bladeSlashGlowSize: 8, playerHighlight: false, playerHighlightPlayerColor: '#FFFFFF', playerHighlightTeammateColor: '#55FF55', playerHighlightBotColor: '#FFFFFF', playerHighlightExcludeSelf: false, playerHighlightGlow: false, targetHud: false, noFireShake: false, aimAssist: false, raidFeedToChat: false, champions2021: false, champions2021Size: 100, guiScale: 1, panel: true, keys: { panel: 'ShiftRight' } };
  const UI_DEFAULTS = {
    theme: 'BLEND', chinese: false, configAutoSave: true, notifications: true, notificationDuration: 3000, notificationPosition: 'Rise',
    arrayBackground: true, arraySidebar: true, arrayGlow: true, arrayShadow: true,
    arrayTags: true, arrayFontSize: 13.5, arrayFilter: 'All', arrayColorMode: 'Fade',
    hudWatermarkX: -1, hudWatermarkY: -1, hudArrayX: -1, hudArrayY: -1,
    hudChampionsX: -1, hudChampionsY: -1, hudTargetX: -1, hudTargetY: -1, hudNotificationsX: -1, hudNotificationsY: -1, hudSnapping: true,
  };
  for (const [key, value] of Object.entries(UI_DEFAULTS)) if (cfg[key] == null) cfg[key] = value;
  for (const key of Object.keys(UI_DEFAULTS).filter(key => /^hud.*[XY]$/.test(key))) {
    if (!Number.isFinite(cfg[key]) || cfg[key] < 0 && cfg[key] !== -1) cfg[key] = -1;
    else cfg[key] = Math.min(1, cfg[key]);
  }
  if (typeof cfg.chinese !== 'boolean') cfg.chinese = false;
  if (typeof cfgWasPruned !== 'undefined' && cfgWasPruned) {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (error) { }
  }
  const MODULE_GROUPS = {
    customSkin: ['customSkinSlim', 'customSkinFile', 'customSkinClear'],
    bladeSlash: ['bladeSlashColor', 'bladeSlashGlow', 'bladeSlashGlowSize'],
    champions2021: ['champions2021Size'],
    playerHighlight: ['playerHighlightPlayerColor', 'playerHighlightTeammateColor', 'playerHighlightBotColor', 'playerHighlightExcludeSelf', 'playerHighlightGlow'],
  };
  let risePageRefresh = null;
  const rgbCss = rgb => 'rgb(' + rgb.map(Math.round).join(',') + ')';
  const mixColor = (a, b, t) => a.map((c, i) => Math.round(c + (b[i] - c) * t));
