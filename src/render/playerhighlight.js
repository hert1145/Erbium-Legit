  const PLAYER_HIGHLIGHT_TEXTURE_KEY = '@erbium_player_highlight';
  const PLAYER_HIGHLIGHT_BOT_TEXTURE_KEY = '@erbium_player_highlight_bot';
  const PLAYER_HIGHLIGHT_TEAMMATE_TEXTURE_KEY = '@erbium_player_highlight_teammate';
  const PLAYER_HIGHLIGHT_DEFAULT_COLOR = '#FFFFFF';
  const PLAYER_HIGHLIGHT_TEAMMATE_DEFAULT_COLOR = '#55FF55';
  const playerHighlightCanvasState = { player: null, bot: null, teammate: null };
  const playerHighlightTextureState = {
    player: { owner: null, color: '' },
    bot: { owner: null, color: '' },
    teammate: { owner: null, color: '' },
  };
  let playerHighlightGlowCanvas = null;
  let playerHighlightGlowCtx = null;
  let playerHighlightGlowWidth = 0;
  let playerHighlightGlowHeight = 0;
  let playerHighlightGlowDpr = 0;
  let playerHighlightGlowBounds = null;
  const playerHighlightGlowSprites = typeof Map === 'function' ? new Map() : null;

  function playerHighlightActive() {
    return !!cfg.playerHighlight;
  }

  function playerHighlightGlowActive() {
    return !!(cfg.playerHighlight && cfg.playerHighlightGlow);
  }

  function playerHighlightIsTeammate(entity) {
    if (!entity || typeof entity !== 'object') return false;
    return !!(entity.xzMate === true || entity.mate === true || entity.isTeammate === true);
  }

  function playerHighlightIsBot(entity) {
    if (!entity || typeof entity !== 'object') return false;
    return !!(entity.xzeBot || entity.bot === true || entity.isBot === true);
  }

  function playerHighlightCategory(game, entity) {
    if (entity && (!game || entity !== game.player) && playerHighlightIsTeammate(entity)) return 'teammate';
    if (entity && (!game || entity !== game.player) && playerHighlightIsBot(entity)) return 'bot';
    return 'player';
  }

  function playerHighlightTarget(game, entity) {
    if (!playerHighlightActive() || !game || !entity) return false;
    if (entity === game.player) return !cfg.playerHighlightExcludeSelf;
    return entity.type === 'player';
  }

  function playerHighlightColor(category) {
    const kind = category === 'bot' || category === 'teammate' ? category : 'player';
    const raw = kind === 'teammate' ? cfg.playerHighlightTeammateColor : kind === 'bot' ? cfg.playerHighlightBotColor : cfg.playerHighlightPlayerColor;
    const fallback = kind === 'teammate' ? PLAYER_HIGHLIGHT_TEAMMATE_DEFAULT_COLOR : PLAYER_HIGHLIGHT_DEFAULT_COLOR;
    return typeof raw === 'string' && /^#[0-9a-f]{6}$/i.test(raw) ? raw.toUpperCase() : fallback;
  }

  function playerHighlightRgb(color) {
    const value = parseInt(color.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }

  function playerHighlightGlowSprite(color) {
    const key = String(color || '#FFFFFF').toUpperCase();
    let sprite = playerHighlightGlowSprites && playerHighlightGlowSprites.get(key);
    if (sprite) return sprite;
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 128;
    const context = canvas.getContext && canvas.getContext('2d');
    if (!context) return null;
    try {
      const rgb = playerHighlightRgb(key);
      const prefix = rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',';
      const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, 'rgba(' + prefix + '0.55)');
      gradient.addColorStop(0.38, 'rgba(' + prefix + '0.28)');
      gradient.addColorStop(0.7, 'rgba(' + prefix + '0.10)');
      gradient.addColorStop(1, 'rgba(' + prefix + '0)');
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(64, 64, 64, 0, Math.PI * 2);
      context.fill();
    } catch (error) { return null; }
    if (playerHighlightGlowSprites) playerHighlightGlowSprites.set(key, canvas);
    return canvas;
  }

  function playerHighlightCanvasForSkin(category = 'player') {
    const kind = category === 'bot' || category === 'teammate' ? category : 'player';
    const color = playerHighlightColor(kind);
    let state = playerHighlightCanvasState[kind];
    if (!state) {
      if (typeof document === 'undefined') return null;
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const context = canvas.getContext('2d');
      if (!context) return null;
      context.imageSmoothingEnabled = false;
      context.globalAlpha = 1;
      state = playerHighlightCanvasState[kind] = { canvas, context, color: '' };
    }
    if (state.color !== color) {
      state.context.globalAlpha = 1;
      state.context.fillStyle = color;
      state.context.fillRect(0, 0, 64, 64);
      state.color = color;
    }
    return state.canvas;
  }

  function playerHighlightTextureFor(game, category = 'player') {
    if (!playerHighlightActive()) return null;
    const renderer = game && game.renderer;
    if (!renderer || typeof renderer.tex2D !== 'function') return null;
    const kind = category === 'bot' || category === 'teammate' ? category : 'player';
    const key = kind === 'bot' ? PLAYER_HIGHLIGHT_BOT_TEXTURE_KEY : kind === 'teammate' ? PLAYER_HIGHLIGHT_TEAMMATE_TEXTURE_KEY : PLAYER_HIGHLIGHT_TEXTURE_KEY;
    const color = playerHighlightColor(kind);
    const canvas = playerHighlightCanvasForSkin(kind);
    if (!canvas) return null;
    try {
      renderer.entityTex = renderer.entityTex || {};
      const state = playerHighlightTextureState[kind];
      const previous = renderer.entityTex[key];
      if (state.owner === renderer && state.color === color && previous) return key;
      const texture = renderer.tex2D(canvas, false);
      if (!texture) return null;
      renderer.entityTex[key] = texture;
      if (previous && previous !== texture && renderer.gl && typeof renderer.gl.deleteTexture === 'function') {
        try { renderer.gl.deleteTexture(previous); } catch (error) { }
      }
      state.owner = renderer;
      state.color = color;
      return key;
    } catch (error) { return null; }
  }

  function resolvePlayerHighlightTexture(game, entity) {
    if (!playerHighlightTarget(game, entity)) return null;
    return playerHighlightTextureFor(game, playerHighlightCategory(game, entity));
  }

  function ensurePlayerHighlightGlowCanvas() {
    if (typeof document === 'undefined') return null;
    let canvas = document.getElementById('pe-highlight-glow');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'pe-highlight-glow';
      canvas.dataset.potUi = '1';
      canvas.setAttribute('aria-hidden', 'true');
      Object.assign(canvas.style, {
        position: 'fixed', left: '0', top: '0', width: '100%', height: '100%',
        pointerEvents: 'none', zIndex: '2147482987', display: 'none',
      });
      (document.body || document.documentElement).appendChild(canvas);
    }
    if (playerHighlightGlowCanvas !== canvas) {
      playerHighlightGlowCanvas = canvas;
      playerHighlightGlowCtx = null;
      playerHighlightGlowWidth = 0;
      playerHighlightGlowHeight = 0;
      playerHighlightGlowDpr = 0;
      playerHighlightGlowBounds = null;
    }
    if (!playerHighlightGlowCtx) {
      try { playerHighlightGlowCtx = canvas.getContext('2d'); } catch (error) { playerHighlightGlowCtx = null; }
    }
    if (!playerHighlightGlowCtx) return null;
    const width = Math.max(1, window.innerWidth || 1), height = Math.max(1, window.innerHeight || 1);
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    if (playerHighlightGlowWidth !== width || playerHighlightGlowHeight !== height || playerHighlightGlowDpr !== dpr) {
      playerHighlightGlowWidth = width; playerHighlightGlowHeight = height; playerHighlightGlowDpr = dpr;
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      playerHighlightGlowBounds = null;
    }
    return playerHighlightGlowCtx;
  }

  function clearPlayerHighlightGlow(hide = true) {
    if (!playerHighlightGlowCanvas) return;
    try {
      if (playerHighlightGlowCtx && playerHighlightGlowBounds) {
        const bounds = playerHighlightGlowBounds;
        playerHighlightGlowBounds = null;
        playerHighlightGlowCtx.setTransform(playerHighlightGlowDpr, 0, 0, playerHighlightGlowDpr, 0, 0);
        playerHighlightGlowCtx.clearRect(bounds.x, bounds.y, bounds.w, bounds.h);
      }
      if (hide && playerHighlightGlowCanvas.style.display !== 'none') playerHighlightGlowCanvas.style.display = 'none';
    } catch (error) { }
  }

  function playerHighlightProject(renderer, point, width, height) {
    const m = renderer && renderer.vp;
    if (!m || !Array.isArray(point) || point.length < 3) return null;
    const x = point[0], y = point[1], z = point[2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (!(cw > 0.02)) return null;
    const sx = (cx / cw * 0.5 + 0.5) * width;
    const sy = (0.5 - cy / cw * 0.5) * height;
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) return null;
    return { x: sx, y: sy };
  }

  function playerHighlightEntityVisible(entity) {
    if (!entity || entity.dead || entity.deathTime > 0 || entity.invisible || entity.xzFig === true || entity.ghost === true) return false;
    return !(Number.isFinite(entity.health) && entity.health <= 0);
  }

  function playerHighlightEye(game) {
    const renderer = game && game.renderer;
    const cam = renderer && renderer.camPos;
    if (Array.isArray(cam) && cam.length >= 3 && cam.slice(0, 3).every(Number.isFinite)) return [cam[0], cam[1], cam[2]];
    const player = game && game.player;
    const pos = player && player.pos;
    if (!Array.isArray(pos) || pos.length < 3 || !pos.slice(0, 3).every(Number.isFinite)) return null;
    let eyeHeight = 1.62;
    try {
      if (typeof player.eye === 'function') {
        const value = Number(player.eye());
        if (Number.isFinite(value)) eyeHeight = value;
      } else if (Number.isFinite(player.eyeH)) eyeHeight = player.eyeH;
    } catch (error) { }
    return [pos[0], pos[1] + eyeHeight, pos[2]];
  }

  function playerHighlightPointInSight(game, point) {
    const raycast = game && game.raycast;
    if (typeof raycast !== 'function') return true;
    const eye = playerHighlightEye(game);
    if (!eye) return true;
    const dx = point[0] - eye[0], dy = point[1] - eye[1], dz = point[2] - eye[2];
    const distance = Math.hypot(dx, dy, dz);
    if (!(distance > 0.05)) return true;
    let hit = null;
    try { hit = raycast.call(game, eye, [dx / distance, dy / distance, dz / distance], distance, false, true); } catch (error) { return true; }
    if (!hit) return true;
    let hitDistance = Number(hit.t);
    if (!Number.isFinite(hitDistance)) {
      const hp = hit.point;
      if (Array.isArray(hp) && hp.length >= 3) hitDistance = Math.hypot(hp[0] - eye[0], hp[1] - eye[1], hp[2] - eye[2]);
    }
    if (!Number.isFinite(hitDistance)) return true;
    return hitDistance >= distance - 0.05;
  }

  function playerHighlightEntityInSight(game, entity) {
    const pos = entity && entity.pos;
    if (!Array.isArray(pos) || pos.length < 3) return false;
    const h = Number.isFinite(entity.h) && entity.h > 0 ? entity.h : 1.8;
    if (playerHighlightPointInSight(game, [pos[0], pos[1] + h * 0.55, pos[2]])) return true;
    return playerHighlightPointInSight(game, [pos[0], pos[1] + Math.min(h - 0.1, h * 0.85), pos[2]]);
  }

  function drawPlayerHighlightGlows(game, context, width, height, now, boundsOut) {
    const renderer = game && game.renderer;
    if (!renderer) return 0;
    const list = [], seen = new Set();
    const add = entity => {
      if (!entity || seen.has(entity) || !playerHighlightEntityVisible(entity) || !playerHighlightTarget(game, entity)) return;
      seen.add(entity); list.push(entity);
    };
    if (game.player && !cfg.playerHighlightExcludeSelf && game.perspective && game.perspective !== 0) add(game.player);
    for (const entity of game.entities || []) {
      if (entity && entity !== game.player && entity.type === 'player') add(entity);
    }
    if (!list.length) return 0;
    let drawn = 0;
    const pulse = 0.86 + 0.14 * Math.sin(now / 180);
    context.save();
    context.globalCompositeOperation = 'lighter';
    if ('imageSmoothingEnabled' in context) context.imageSmoothingEnabled = true;
    for (const entity of list) {
      const pos = entity.pos;
      if (!Array.isArray(pos) || pos.length < 3) continue;
      if (!playerHighlightEntityInSight(game, entity)) continue;
      const h = Number.isFinite(entity.h) && entity.h > 0 ? entity.h : 1.8;
      const feet = playerHighlightProject(renderer, [pos[0], pos[1], pos[2]], width, height);
      const head = playerHighlightProject(renderer, [pos[0], pos[1] + h, pos[2]], width, height);
      if (!feet || !head) continue;
      const top = Math.min(feet.y, head.y), bottom = Math.max(feet.y, head.y);
      const heightPx = Math.max(10, Math.min(height * 1.5, bottom - top));
      const cx = (feet.x + head.x) / 2, cy = (feet.y + head.y) / 2;
      const rx = Math.max(18, Math.min(width * 0.45, heightPx * 0.58));
      const ry = Math.max(18, Math.min(height * 0.75, heightPx * 0.75));
      if (cx + rx < 0 || cx - rx > width || cy + ry < 0 || cy - ry > height) continue;
      const sprite = playerHighlightGlowSprite(playerHighlightColor(playerHighlightCategory(game, entity)));
      if (!sprite) continue;
      context.globalAlpha = pulse;
      context.drawImage(sprite, cx - rx, cy - ry, rx * 2, ry * 2);
      if (boundsOut) {
        const x0 = cx - rx, y0 = cy - ry, x1 = cx + rx, y1 = cy + ry;
        if (x0 < boundsOut.minX) boundsOut.minX = x0;
        if (y0 < boundsOut.minY) boundsOut.minY = y0;
        if (x1 > boundsOut.maxX) boundsOut.maxX = x1;
        if (y1 > boundsOut.maxY) boundsOut.maxY = y1;
      }
      drawn++;
    }
    context.globalAlpha = 1;
    context.restore();
    return drawn;
  }

  function playerHighlightRendererCtor() {
    try { if (typeof Renderer !== 'undefined') return Renderer; } catch (error) { }
    try { return window.Renderer || null; } catch (error) { return null; }
  }

  function installPlayerHighlightHooks() {
    const ctor = playerHighlightRendererCtor();
    const proto = ctor && ctor.prototype;
    if (!proto || typeof proto.drawModel !== 'function' || proto.drawModel.__erbiumPlayerHighlight) return false;
    const original = proto.drawModel;
    const wrapped = function (model, texture, matrix, poses, light, env, options) {
      if (playerHighlightGlowActive() && (texture === PLAYER_HIGHLIGHT_TEXTURE_KEY || texture === PLAYER_HIGHLIGHT_BOT_TEXTURE_KEY || texture === PLAYER_HIGHLIGHT_TEAMMATE_TEXTURE_KEY)) {
        const next = Object.assign({}, options || {}, { bright: true });
        return original.call(this, model, texture, matrix, poses, light, env, next);
      }
      return original.apply(this, arguments);
    };
    wrapped.__erbiumPlayerHighlight = true;
    if (original.__erbiumBladeOutline) wrapped.__erbiumBladeOutline = true;
    for (const key of ['xzo', 'vlw']) if (original[key]) wrapped[key] = original[key];
    proto.drawModel = wrapped;
    return true;
  }

  function updatePlayerHighlight(now = performance.now()) {
    installPlayerHighlightHooks();
    const g = window.game, p = g && g.player;
    if (!playerHighlightGlowActive() || !g || g.state !== 'play' || !p || p.dead || p.deathTime > 0 || (g.ui && g.ui.screen) || document.hidden) {
      clearPlayerHighlightGlow(true);
      return;
    }
    const context = ensurePlayerHighlightGlowCanvas();
    if (!context) return;
    clearPlayerHighlightGlow(false);
    context.setTransform(playerHighlightGlowDpr, 0, 0, playerHighlightGlowDpr, 0, 0);
    const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    const drawn = drawPlayerHighlightGlows(g, context, playerHighlightGlowWidth, playerHighlightGlowHeight, now, bounds);
    if (!drawn) {
      clearPlayerHighlightGlow(true);
      return;
    }
    playerHighlightGlowBounds = {
      x: bounds.minX, y: bounds.minY,
      w: Math.max(1, bounds.maxX - bounds.minX), h: Math.max(1, bounds.maxY - bounds.minY),
    };
    if (playerHighlightGlowCanvas.style.display !== 'block') playerHighlightGlowCanvas.style.display = 'block';
  }
