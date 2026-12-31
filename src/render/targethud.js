  const TARGET_HUD_HOLD_MS = 1000;
  const TARGET_HUD_PREVIEW_ENTITY = { name: 'Erbium-Legit', type: 'player', health: 20, maxHealth: 20, look: { skin: '' } };
  let targetHudWidget = null;
  let targetHudCrosshair = null;
  let targetHudCrosshairKey = '';
  const targetHudState = {
    game: null, world: null, player: null, target: null, hitAt: 0, lethal: false,
    renderedTarget: null, renderedHealth: null,
  };

  function targetHudNow() {
    try {
      if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') return performance.now();
    } catch (error) { }
    return Date.now();
  }

  function targetHudClamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function targetHudTranslate(source) {
    try { if (typeof translate === 'function') return translate(source); } catch (error) { }
    return String(source);
  }

  function targetHudTheme(element) {
    try { if (typeof styleTheme === 'function') styleTheme(element); } catch (error) { }
  }

  function targetHudInvalidateLayout() {
    try { if (typeof invalidateHudLayout === 'function') invalidateHudLayout(); } catch (error) { }
  }

  function targetHudElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  }

  function targetHudFormatHealth(value) {
    const health = Number(value);
    if (!Number.isFinite(health)) return '?';
    return String(Math.round(Math.max(0, health) * 10) / 10);
  }

  function targetHudHealth(entity) {
    const raw = entity && entity.health;
    if (raw == null || raw === '') return null;
    const health = Number(raw);
    return Number.isFinite(health) ? Math.max(0, health) : null;
  }

  function targetHudMaxHealth(entity) {
    const raw = entity && entity.maxHealth;
    if (raw == null || raw === '') return null;
    const maxHealth = Number(raw);
    return Number.isFinite(maxHealth) && maxHealth > 0 ? maxHealth : null;
  }

  function targetHudFiniteHealth(entity) {
    if (!entity || typeof entity !== 'object') return false;
    for (const key of ['health', 'maxHealth']) {
      const raw = entity[key];
      if (raw == null || raw === '') continue;
      if (Number.isFinite(Number(raw))) return true;
    }
    return false;
  }

  function targetHudIsLiving(entity) {
    if (!entity || typeof entity !== 'object') return false;
    const ctor = targetHudCtor('Living');
    if (ctor) {
      try { if (entity instanceof ctor) return true; } catch (error) { }
    }
    return targetHudFiniteHealth(entity);
  }

  function targetHudCtor(name) {
    try {
      if (name === 'Living' && typeof Living === 'function') return Living;
      if (name === 'Game' && typeof Game === 'function') return Game;
    } catch (error) { }
    try {
      const fallback = typeof window !== 'undefined' ? window[name] : null;
      return typeof fallback === 'function' ? fallback : null;
    } catch (error) { return null; }
  }

  function targetHudGetXZ() {
    const candidates = [];
    try { if (typeof getXZ === 'function') candidates.push(getXZ()); } catch (error) { }
    try { if (typeof XZ !== 'undefined') candidates.push(XZ); } catch (error) { }
    try { if (typeof window !== 'undefined' && window.XZ) candidates.push(window.XZ); } catch (error) { }
    for (const candidate of candidates) {
      if (!candidate || (typeof candidate !== 'object' && typeof candidate !== 'function')) continue;
      if (typeof candidate.onHitEntity === 'function') return candidate;
    }
    return null;
  }

  function targetHudRawName(entity) {
    if (!entity || typeof entity !== 'object') return '';
    for (const value of [entity.xzeName, entity.name, entity.displayName, entity.username]) {
      if (typeof value !== 'string') continue;
      const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
      if (cleaned) return cleaned;
    }
    return '';
  }

  function targetHudDisplayName(entity, preview = false) {
    const raw = targetHudRawName(entity);
    if (raw) return raw;
    if (preview) return 'Erbium-Legit';
    if (entity && typeof entity.type === 'string' && entity.type && entity.type !== 'player') return entity.type;
    return targetHudTranslate('Target');
  }

  function targetHudRecordHit(target, game, now, lethal = false) {
    if (!cfg.targetHud || !target || !game) return false;
    if (game.state !== 'play') return false;
    const local = game.player;
    if (!local || target === local || !targetHudIsLiving(target)) return false;
    const time = Number.isFinite(now) ? now : targetHudNow();
    const state = targetHudState;
    if (state.game !== game || state.world !== game.world || state.player !== local) {
      state.target = null; state.renderedTarget = null; state.renderedHealth = null; state.hitAt = 0; state.lethal = false;
      state.game = game; state.world = game.world; state.player = local;
    }
    if (state.target !== target) {
      state.renderedTarget = null; state.renderedHealth = null;
    }
    state.target = target;
    state.hitAt = time;
    state.lethal = !!lethal;
    return true;
  }

  function targetHudHandleXZHit(game, player, target, killed = false) {
    if (!cfg.targetHud) return;
    const g = game || ((typeof window !== 'undefined' && window.game) || null);
    if (!g || g.state !== 'play') return;
    const local = g.player;
    if (!local || player !== local || !target || target === local) return;
    if (!targetHudIsLiving(target)) return;
    targetHudRecordHit(target, g, targetHudNow(), killed);
  }

  function targetHudMarkWrapper(wrapped, original) {
    try {
      for (const key of Object.keys(original || {})) {
        if (key === '__erbiumTargetHud' || key in wrapped) continue;
        wrapped[key] = original[key];
      }
    } catch (error) { }
    wrapped.__erbiumTargetHud = true;
    return wrapped;
  }

  function installTargetHudLivingHook() {
    try {
      const ctor = targetHudCtor('Living');
      const proto = ctor && ctor.prototype;
      if (!proto || typeof proto.hurt !== 'function') return false;
      if (proto.hurt.__erbiumTargetHud) return true;
      const original = proto.hurt;
      const wrapped = function (damage, source) {
        const result = original.apply(this, arguments);
        if (!cfg.targetHud) return result;
        try {
          const attacker = source && source.attacker;
          if (result && attacker) {
            const g = (this && this.game) || (typeof window !== 'undefined' ? window.game : null);
            const local = g && g.player;
            if (g && g.state === 'play' && local && attacker === local && this !== local && targetHudIsLiving(this)) {
              targetHudRecordHit(this, g, targetHudNow());
            }
          }
        } catch (error) { }
        return result;
      };
      proto.hurt = targetHudMarkWrapper(wrapped, original);
      return true;
    } catch (error) { return false; }
  }

  function installTargetHudXZHook() {
    try {
      const xz = targetHudGetXZ();
      if (!xz || typeof xz.onHitEntity !== 'function') return false;
      if (xz.onHitEntity.__erbiumTargetHud) return true;
      const original = xz.onHitEntity;
      const wrapped = function (game, player, target, headshot, damage, killed) {
        const result = original.apply(this, arguments);
        if (!cfg.targetHud) return result;
        try { targetHudHandleXZHit(game, player, target, killed); } catch (error) { }
        return result;
      };
      xz.onHitEntity = targetHudMarkWrapper(wrapped, original);
      return true;
    } catch (error) { return false; }
  }

  function installTargetHudHooks() {
    const living = installTargetHudLivingHook();
    const xz = installTargetHudXZHook();
    return living || xz;
  }

  function ensureTargetHud() {
    if (targetHudWidget && targetHudWidget.element && targetHudWidget.element.isConnected) return targetHudWidget;
    const element = targetHudElement('div');
    element.id = 'pe-target-hud'; element.dataset.potUi = '1';
    element.dataset.visible = '0'; element.dataset.preview = '0';
    element.setAttribute('aria-label', targetHudTranslate('Target information'));
    const face = targetHudElement('canvas', 'pe-target-face');
    face.width = face.height = 32; face.setAttribute('aria-hidden', 'true');
    const fallback = targetHudElement('span', 'pe-target-initial');
    fallback.setAttribute('aria-hidden', 'true');
    const avatar = targetHudElement('div', 'pe-target-avatar');
    avatar.append(face, fallback);
    const info = targetHudElement('div', 'pe-target-info');
    const heading = targetHudElement('div', 'pe-target-heading');
    const label = targetHudElement('span', 'pe-target-label', 'Target');
    const name = targetHudElement('span', 'pe-target-name');
    heading.append(label, name);
    const row = targetHudElement('div', 'pe-target-health-row');
    const track = targetHudElement('div', 'pe-target-track');
    const fill = targetHudElement('div', 'pe-target-fill');
    const value = targetHudElement('span', 'pe-target-health');
    track.appendChild(fill); row.append(track, value); info.append(heading, row);
    element.append(avatar, info);
    (document.body || document.documentElement).appendChild(element);
    targetHudWidget = {
      element, avatar, face, fallback, label, name, fill, value,
      portraitEntity: null, portraitSkin: '', portraitGame: null, portraitToken: 0,
      renderKey: '', renderEntity: null,
    };
    return targetHudWidget;
  }

  function ensureTargetHudCrosshair() {
    if (targetHudCrosshair && targetHudCrosshair.isConnected) return targetHudCrosshair;
    const element = targetHudElement('span');
    element.id = 'pe-crosshair-health'; element.dataset.potUi = '1';
    element.dataset.visible = '0'; element.dataset.preview = '0';
    element.setAttribute('aria-hidden', 'true');
    (document.body || document.documentElement).appendChild(element);
    targetHudCrosshair = element;
    return element;
  }

  function targetHudPortrait(hud, entity, game) {
    const look = entity && entity.look;
    const skin = look && look.skin || '';
    const skinKey = typeof skin === 'string' ? skin : String((skin && (skin.id || skin.key || skin.url || skin.name)) || '');
    if (hud.portraitEntity === entity && hud.portraitSkin === skinKey && hud.portraitGame === game) return;
    hud.portraitEntity = entity; hud.portraitSkin = skinKey; hud.portraitGame = game;
    const token = ++hud.portraitToken;
    hud.avatar.dataset.portrait = '0';
    const paint = image => {
      if (!image || token !== hud.portraitToken || !hud.element.isConnected) return;
      const context = hud.face.getContext && hud.face.getContext('2d');
      if (!context) return;
      try {
        context.clearRect(0, 0, 32, 32);
        context.imageSmoothingEnabled = false;
        context.drawImage(image, 8, 8, 8, 8, 0, 0, 32, 32);
        context.drawImage(image, 40, 8, 8, 8, 0, 0, 32, 32);
        hud.avatar.dataset.portrait = '1';
      } catch (error) { hud.avatar.dataset.portrait = '0'; }
    };
    paint(game && game.renderer && game.renderer.images && game.renderer.images.steve);
    try {
      const skins = typeof Skins !== 'undefined' ? Skins : (typeof window !== 'undefined' ? window.Skins : null);
      if (skin && skins && typeof skins.load === 'function') {
        Promise.resolve(skins.load(skin)).then(paint).catch(() => { });
      }
    } catch (error) { }
  }

  function targetHudDamage(hud) {
    try {
      if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const avatar = hud && hud.avatar;
      if (!avatar || !avatar.classList) return;
      avatar.classList.remove('pe-target-hurt');
      void avatar.offsetWidth;
      avatar.classList.add('pe-target-hurt');
    } catch (error) { }
  }

  function renderTargetHudCrosshair(entity, preview = false) {
    if (typeof document === 'undefined') return;
    const element = ensureTargetHudCrosshair();
    const health = targetHudHealth(entity);
    const text = health === null ? '?' : targetHudFormatHealth(health);
    const lang = cfg.chinese ? 'zh-CN' : 'en';
    const key = (preview ? '1' : '0') + '|' + lang + '|' + text;
    if (targetHudCrosshairKey !== key || element.dataset.visible !== '1') {
      targetHudCrosshairKey = key;
      element.dataset.visible = '1';
      element.dataset.preview = preview ? '1' : '0';
      element.lang = lang;
      element.textContent = text;
      targetHudInvalidateLayout();
    }
    targetHudTheme(element);
  }

  function renderTargetHud(entity, game, preview = false, lethal = false) {
    if (typeof document === 'undefined' || !entity) return;
    const hud = ensureTargetHud();
    const state = targetHudState;
    const health = lethal ? 0 : targetHudHealth(entity);
    const maxHealth = targetHudMaxHealth(entity);
    const sameTarget = !preview && state.renderedTarget === entity && state.renderedHealth !== null;
    if (sameTarget && health !== null && health < state.renderedHealth - 1e-6) targetHudDamage(hud);
    if (!preview) { state.renderedTarget = entity; state.renderedHealth = health; }
    const name = targetHudDisplayName(entity, preview);
    const healthText = health === null ? '?' : targetHudFormatHealth(health);
    const fraction = health !== null && maxHealth ? targetHudClamp(health / maxHealth, 0, 1) : 0;
    const lang = cfg.chinese ? 'zh-CN' : 'en';
    const label = targetHudTranslate(preview ? 'Preview' : 'Target');
    const aria = targetHudTranslate('Target information');
    const kind = String(entity.type || 'entity');
    const viewportWidth = typeof window !== 'undefined' && Number.isFinite(window.innerWidth) ? window.innerWidth : 1280;
    const fillWidth = (fraction * 100) + '%';
    const known = maxHealth ? '1' : '0';
    const key = (preview ? '1' : '0') + '|' + (lethal ? '1' : '0') + '|' + lang + '|' + kind + '|' + label + '|' + aria + '|' + name + '|' + healthText + '|' + known + '|' + fillWidth + '|' + viewportWidth;
    if (hud.renderKey !== key || hud.renderEntity !== entity || hud.element.dataset.visible !== '1') {
      hud.renderKey = key; hud.renderEntity = entity;
      hud.element.dataset.preview = preview ? '1' : '0';
      hud.element.dataset.visible = '1';
      hud.element.dataset.kind = kind;
      hud.element.lang = lang;
      hud.element.setAttribute('aria-label', aria);
      hud.label.textContent = label;
      hud.name.textContent = name;
      hud.name.title = name;
      hud.fallback.textContent = Array.from(name)[0] || '?';
      hud.value.textContent = healthText;
      hud.fill.style.width = fillWidth;
      hud.fill.dataset.known = known;
      const width = Math.max(1, hud.element.offsetWidth || 248);
      const scale = Math.min(1, Math.max(.1, (viewportWidth - 16) / width));
      hud.element.style.setProperty('--pe-target-scale', String(scale));
      targetHudInvalidateLayout();
    }
    targetHudTheme(hud.element);
    targetHudPortrait(hud, entity, game);
  }

  function hideTargetHud() {
    const element = targetHudWidget && targetHudWidget.element;
    if (element && element.dataset.visible !== '0') {
      element.dataset.visible = '0';
      targetHudInvalidateLayout();
    }
  }

  function clearTargetHud() {
    const state = targetHudState;
    state.game = null; state.world = null; state.player = null; state.target = null; state.hitAt = 0; state.lethal = false;
    state.renderedTarget = null; state.renderedHealth = null;
    let changed = false;
    if (targetHudWidget && targetHudWidget.element) {
      const widget = targetHudWidget, element = widget.element;
      if (element.dataset.visible !== '0') { element.dataset.visible = '0'; changed = true; }
      if (element.dataset.preview !== '0') element.dataset.preview = '0';
      if (widget.portraitEntity || widget.portraitSkin || widget.portraitGame) {
        widget.portraitEntity = null; widget.portraitSkin = ''; widget.portraitGame = null;
        widget.portraitToken++;
      }
      widget.renderKey = ''; widget.renderEntity = null;
    }
    if (targetHudCrosshair) {
      if (targetHudCrosshair.dataset.visible !== '0') { targetHudCrosshair.dataset.visible = '0'; changed = true; }
      if (targetHudCrosshair.dataset.preview !== '0') targetHudCrosshair.dataset.preview = '0';
    }
    targetHudCrosshairKey = '';
    if (changed) targetHudInvalidateLayout();
  }

  function updateTargetHud(now = targetHudNow()) {
    if (typeof document === 'undefined') return;
    const time = Number.isFinite(now) ? now : targetHudNow();
    const game = (typeof window !== 'undefined' && window.game) || null;
    if (typeof riseHudEditor !== 'undefined' && riseHudEditor) {
      const me = game && game.player;
      const previewEntity = me || TARGET_HUD_PREVIEW_ENTITY;
      renderTargetHud(previewEntity, game, true, false);
      renderTargetHudCrosshair(previewEntity, true);
      return;
    }
    if (!cfg.targetHud || !game || game.state !== 'play' || !game.player) { clearTargetHud(); return; }
    installTargetHudHooks();
    const state = targetHudState;
    if (state.game !== game || state.world !== game.world || state.player !== game.player || time < state.hitAt) {
      clearTargetHud();
      state.game = game; state.world = game.world; state.player = game.player;
    }
    renderTargetHudCrosshair(game.player, false);
    if (!state.target || state.target === game.player) { hideTargetHud(); return; }
    if (time - state.hitAt > TARGET_HUD_HOLD_MS) { hideTargetHud(); return; }
    renderTargetHud(state.target, game, false, state.lethal);
  }
