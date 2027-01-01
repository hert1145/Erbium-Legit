  const CHAMPIONS2021_DISPLAY_MS = 2600;
  const CHAMPIONS2021_DISPLAY_NANOS = 2600000000;
  const CHAMPIONS2021_SCALE = 0.85 * 0.95;
  const CHAMPIONS2021_EMBLEM_SIZE = 116 * 0.9 * 0.6;
  const CHAMPIONS2021_FRAME_WIDTH = 116 * 0.8;
  const CHAMPIONS2021_FRAME_HEIGHT = 116;
  const CHAMPIONS2021_BAR_SIZE = 32;
  const CHAMPIONS2021_BAR_RADIUS = 36;
  const CHAMPIONS2021_BASE_SIZE = 112;
  const CHAMPIONS2021_BASE_ANCHOR_Y = 206 / 256;
  const CHAMPIONS2021_HALO_RADIUS = 30;
  const CHAMPIONS2021_HALO_WIDTH = 1.5;
  const CHAMPIONS2021_HALO_SEGMENTS = 72;
  const CHAMPIONS2021_PARTICLE_COLOR = '#947046';
  const CHAMPIONS2021_FLASH_COLOR = '#FF2A36';
  const CHAMPIONS2021_STREAK_WINDOW_MS = 300000;
  const CHAMPIONS2021_OVERLAY_SIZE = 256;
  const CHAMPIONS2021_OVERLAY_HALF = CHAMPIONS2021_OVERLAY_SIZE / 2;
  const CHAMPIONS2021_ANGLES = [
    [0],
    [-90, 90],
    [0, -120, 120],
    [0, -90, 90, 180],
    [0, -72, 72, -144, 144],
    [0, -60, 60, -120, 120, 180],
  ];
  const CHAMPIONS2021_TEXTURES = {
    emblem: { src: 'data:image/png;base64,__CHAMPIONS2021_EMBLEM__', width: 264, height: 264, frames: 1, frameHeight: 264, interval: 100 },
    frame: { src: 'data:image/png;base64,__CHAMPIONS2021_FRAME__', width: 400, height: 512, frames: 1, frameHeight: 512, interval: 100 },
    bar: { src: 'data:image/png;base64,__CHAMPIONS2021_BAR__', width: 152, height: 72, frames: 1, frameHeight: 72, interval: 100 },
    flash: { src: 'data:image/png;base64,__CHAMPIONS2021_FLASH__', width: 264, height: 264, frames: 1, frameHeight: 264, interval: 100 },
    base: { src: 'data:image/png;base64,__CHAMPIONS2021_BASE__', width: 256, height: 12544, frames: 49, frameHeight: 256, interval: 25 },
    hero: { src: 'data:image/png;base64,__CHAMPIONS2021_HERO__', width: 400, height: 8960, frames: 20, frameHeight: 448, interval: 29 },
    sparks: { src: 'data:image/png;base64,__CHAMPIONS2021_SPARKS__', width: 256, height: 13312, frames: 52, frameHeight: 256, interval: 25 },
  };
  const CHAMPIONS2021_SOUND_SOURCES = [
    'data:audio/ogg;base64,__CHAMPIONS2021_SOUND_1__',
    'data:audio/ogg;base64,__CHAMPIONS2021_SOUND_2__',
    'data:audio/ogg;base64,__CHAMPIONS2021_SOUND_3__',
    'data:audio/ogg;base64,__CHAMPIONS2021_SOUND_4__',
    'data:audio/ogg;base64,__CHAMPIONS2021_SOUND_5__',
  ];
  const champions2021Images = {};
  const champions2021PlayingAudio = typeof Set === 'function' ? new Set() : null;
  const champions2021ActiveVoices = typeof Set === 'function' ? new Set() : null;
  let champions2021Canvas = null;
  let champions2021Context = null;
  let champions2021CanvasWidth = 0;
  let champions2021CanvasHeight = 0;
  let champions2021CanvasDpr = 0;
  let champions2021CanvasDirty = false;
  let champions2021CanvasLeft = '';
  let champions2021CanvasTop = '';
  let champions2021AudioContext = null;
  let champions2021AudioBuffers = null;
  let champions2021AudioLoading = false;
  let champions2021Kills = 0;
  let champions2021LastKill = 0;
  let champions2021AnimationStart = 0;
  let champions2021SpinDirection = 1;
  let champions2021Suppressing = false;
  let champions2021LastGame = null;
  let champions2021WasEnabled = false;

  function champions2021Scale() {
    const value = Number(cfg.champions2021Size);
    if (!Number.isFinite(value)) return 1;
    return Math.max(0.5, Math.min(2, value / 100));
  }

  function champions2021OverlaySide() {
    return Math.max(160, Math.ceil(256 * champions2021Scale()));
  }

  function champions2021GraphicTier(count) {
    return Math.max(1, Math.min(count, 6));
  }

  function champions2021LayoutAngle(tier, index) {
    return CHAMPIONS2021_ANGLES[champions2021GraphicTier(tier) - 1][index];
  }

  function champions2021CenterX(guiWidth) {
    return Math.round(guiWidth * 0.5);
  }

  function champions2021CenterY(guiHeight) {
    return guiHeight - 80 + 6;
  }

  function champions2021EaseOutQuad(value) {
    const clamped = Math.max(0, Math.min(1, value));
    const inverse = 1 - clamped;
    return 1 - inverse * inverse;
  }

  function champions2021EaseOutCubic(value) {
    const clamped = Math.max(0, Math.min(1, value));
    const inverse = 1 - clamped;
    return 1 - inverse * inverse * inverse;
  }

  function champions2021Lerp(amount, start, end) {
    return start + amount * (end - start);
  }

  function champions2021FlashAlpha(t) {
    if (t >= 500) return 0;
    const phase = t % 140;
    if (phase >= 80) return 0;
    const pulse = phase < 20 ? phase / 20 : phase > 60 ? (80 - phase) / 20 : 1;
    return Math.max(0, Math.min(1, pulse)) * 0.9;
  }

  function champions2021BarTravel(t) {
    if (t < 20 || t >= 620) return 0;
    if (t <= 180) {
      const p = (t - 20) / 160;
      return 9 * champions2021Lerp(0.2, champions2021EaseOutQuad(p), champions2021EaseOutCubic(p));
    }
    if (t <= 270) return 9;
    const p = Math.max(0, Math.min(1, (t - 270) / 350));
    return champions2021Lerp(p * p * p * p, 9, 0);
  }

  function champions2021HaloAngle(elapsedMillis) {
    return (Math.max(0, elapsedMillis) % 2200) / 2200 * Math.PI * 2;
  }

  function champions2021HeroWidth() {
    return CHAMPIONS2021_EMBLEM_SIZE * 8 * (200 / 1729);
  }

  function champions2021HeroHeight() {
    return CHAMPIONS2021_EMBLEM_SIZE * 8 * (224 / 1729);
  }

  function champions2021SparksSize() {
    return CHAMPIONS2021_EMBLEM_SIZE * (6.8 * 2.2) * (256 / 1729);
  }

  function champions2021Sample(elapsedNanos, count, spinDirection) {
    const t = Math.max(0, elapsedNanos) / 1000000;
    const tier = champions2021GraphicTier(count);
    let alpha = tier >= 5 ? champions2021EaseOutQuad(t / 300) : 1;
    if (t > CHAMPIONS2021_DISPLAY_MS - 220) {
      alpha *= 1 - Math.max(0, Math.min(1, (t - (CHAMPIONS2021_DISPLAY_MS - 220)) / 220));
    }
    const entryOffsetY = t >= 100 ? 0 : champions2021Lerp(champions2021EaseOutCubic(t / 100), -16, 0);
    const barScale = t >= 180 ? 1 : champions2021Lerp(champions2021EaseOutCubic(t / 180), 1.6, 1);
    let barRotation = 0;
    if (tier > 1 && t > 750) {
      const duration = tier >= 5 ? 1000 : 700;
      const angle = tier >= 5 ? 360 : 180;
      barRotation = angle * champions2021EaseOutCubic((t - 750) / duration) * (spinDirection < 0 ? -1 : 1);
    }
    return {
      elapsedMillis: t, graphicTier: tier, visible: t <= CHAMPIONS2021_DISPLAY_MS,
      alpha, entryOffsetY, flashAlpha: champions2021FlashAlpha(t),
      barTravel: champions2021BarTravel(t), barScale, barRotation,
    };
  }

  function champions2021TextureFrameIndex(texture, elapsedMillis) {
    return Math.floor(Math.min(Math.max(0, elapsedMillis) / texture.interval, texture.frames - 1));
  }

  function champions2021Preload() {
    if (typeof Image !== 'function') return;
    for (const key of Object.keys(CHAMPIONS2021_TEXTURES)) {
      if (champions2021Images[key]) continue;
      const entry = { image: null, ready: false };
      champions2021Images[key] = entry;
      try {
        const image = new Image();
        try { image.decoding = 'async'; } catch (error) { }
        image.onload = () => { entry.image = image; entry.ready = true; };
        image.src = CHAMPIONS2021_TEXTURES[key].src;
      } catch (error) { }
    }
  }

  function champions2021Image(key) {
    const entry = champions2021Images[key];
    if (!entry) return null;
    if (entry.ready && entry.image) return entry.image;
    return null;
  }

  function champions2021DrawImage(context, image, sx, sy, sw, sh, x, y, w, h, flipX) {
    if (!image) return;
    if (!flipX) {
      context.drawImage(image, sx, sy, sw, sh, x, y, w, h);
      return;
    }
    context.save();
    context.translate(x + w, y);
    context.scale(-1, 1);
    context.drawImage(image, sx, sy, sw, sh, 0, 0, w, h);
    context.restore();
  }

  function champions2021EnsureCanvas() {
    if (typeof document === 'undefined') return null;
    const side = champions2021OverlaySide();
    let canvas = document.getElementById('pe-champions2021');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'pe-champions2021';
      canvas.dataset.potUi = '1';
      canvas.setAttribute('aria-hidden', 'true');
      Object.assign(canvas.style, {
        position: 'fixed', left: '0px', top: '0px',
        width: side + 'px', height: side + 'px',
        pointerEvents: 'none', zIndex: '2147482994', display: 'none',
      });
      (document.body || document.documentElement).appendChild(canvas);
      if (typeof invalidateHudLayout === 'function') invalidateHudLayout();
    }
    if (champions2021Canvas !== canvas) {
      champions2021Canvas = canvas;
      champions2021Context = null;
      champions2021CanvasWidth = 0;
      champions2021CanvasHeight = 0;
      champions2021CanvasDpr = 0;
      champions2021CanvasDirty = false;
      if (typeof invalidateHudLayout === 'function') invalidateHudLayout();
    }
    if (!champions2021Context) {
      try { champions2021Context = canvas.getContext('2d'); } catch (error) { champions2021Context = null; }
    }
    if (!champions2021Context) return null;
    if (champions2021CanvasWidth !== side || champions2021CanvasHeight !== side) {
      champions2021CanvasWidth = side;
      champions2021CanvasHeight = side;
      canvas.style.width = side + 'px';
      canvas.style.height = side + 'px';
      champions2021CanvasDirty = false;
      if (typeof invalidateHudLayout === 'function') invalidateHudLayout();
    }
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1, 1024 / side));
    if (champions2021CanvasDpr !== dpr) {
      champions2021CanvasDpr = dpr;
      canvas.width = Math.round(side * dpr);
      canvas.height = Math.round(side * dpr);
      champions2021CanvasDirty = false;
    }
    return champions2021Context;
  }

  function champions2021ClearCanvas(hide = true) {
    if (!champions2021Canvas) return;
    try {
      if (champions2021Context && champions2021CanvasDirty) {
        champions2021Context.setTransform(1, 0, 0, 1, 0, 0);
        champions2021Context.globalCompositeOperation = 'source-over';
        champions2021Context.globalAlpha = 1;
        champions2021Context.clearRect(0, 0, champions2021Canvas.width, champions2021Canvas.height);
        champions2021CanvasDirty = false;
      }
      if (hide && champions2021Canvas.style.display !== 'none') champions2021Canvas.style.display = 'none';
    } catch (error) { }
  }

  function champions2021PreloadAudio() {
    if (champions2021AudioBuffers || champions2021AudioLoading) return;
    if (typeof window === 'undefined' || typeof atob !== 'function') return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (typeof Ctor !== 'function') return;
    try { champions2021AudioContext = new Ctor(); } catch (error) { champions2021AudioContext = null; return; }
    const context = champions2021AudioContext;
    champions2021AudioLoading = true;
    const decodeNext = index => {
      if (index >= CHAMPIONS2021_SOUND_SOURCES.length) {
        champions2021AudioLoading = false;
        if (!champions2021AudioBuffers || !champions2021AudioBuffers.some(Boolean)) champions2021AudioBuffers = null;
        return;
      }
      let settled = false;
      const fail = () => { if (settled) return; settled = true; decodeNext(index + 1); };
      const success = buffer => {
        if (settled) return; settled = true;
        if (!champions2021AudioBuffers) champions2021AudioBuffers = [];
        champions2021AudioBuffers[index] = buffer;
        decodeNext(index + 1);
      };
      try {
        const source = CHAMPIONS2021_SOUND_SOURCES[index];
        const comma = source.indexOf(',');
        const binary = atob(comma >= 0 ? source.slice(comma + 1) : source);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const pending = context.decodeAudioData(bytes.buffer, success, fail);
        if (pending && typeof pending.then === 'function') pending.then(success, fail);
      } catch (error) { fail(); }
    };
    decodeNext(0);
  }

  function champions2021StopAudio() {
    if (champions2021ActiveVoices) {
      for (const voice of champions2021ActiveVoices) {
        try { voice.source.stop(0); } catch (error) { }
        try { voice.source.disconnect(); voice.gain.disconnect(); } catch (error) { }
      }
      champions2021ActiveVoices.clear();
    }
    if (champions2021PlayingAudio) {
      for (const audio of champions2021PlayingAudio) {
        try { audio.pause(); audio.currentTime = 0; } catch (error) { }
      }
      champions2021PlayingAudio.clear();
    }
  }

  function champions2021PlaySound(tier) {
    const index = Math.max(1, Math.min(5, Math.round(Number(tier) || 1))) - 1;
    const buffer = champions2021AudioBuffers && champions2021AudioBuffers[index];
    if (champions2021AudioContext && buffer) {
      try {
        const context = champions2021AudioContext;
        if (context.state === 'suspended' && typeof context.resume === 'function') {
          const resumed = context.resume();
          if (resumed && typeof resumed.catch === 'function') resumed.catch(() => { });
        }
        const source = context.createBufferSource();
        const gain = context.createGain();
        source.buffer = buffer;
        gain.gain.value = 1;
        source.connect(gain);
        gain.connect(context.destination);
        const entry = { source, gain };
        if (champions2021ActiveVoices) champions2021ActiveVoices.add(entry);
        source.onended = () => {
          if (champions2021ActiveVoices) champions2021ActiveVoices.delete(entry);
          try { source.disconnect(); gain.disconnect(); } catch (error) { }
        };
        source.start(0);
        return;
      } catch (error) { }
    }
    if (typeof Audio !== 'function') return;
    const sourceUrl = CHAMPIONS2021_SOUND_SOURCES[index];
    if (!sourceUrl) return;
    try {
      const audio = new Audio(sourceUrl);
      audio.volume = 1;
      const cleanup = () => { if (champions2021PlayingAudio) champions2021PlayingAudio.delete(audio); };
      if (typeof audio.addEventListener === 'function') {
        audio.addEventListener('ended', cleanup);
        audio.addEventListener('error', cleanup);
      }
      if (champions2021PlayingAudio) champions2021PlayingAudio.add(audio);
      const played = audio.play();
      if (played && typeof played.catch === 'function') played.catch(cleanup);
    } catch (error) { }
  }

  function champions2021ResetState(stopAudio = true) {
    champions2021Kills = 0;
    champions2021LastKill = 0;
    champions2021AnimationStart = 0;
    if (stopAudio) champions2021StopAudio();
    champions2021ClearCanvas(true);
  }

  function champions2021SuppressOriginal(fb) {
    if (!fb) return;
    fb.streak = 0;
    fb.shown = 0;
    fb.pop = 0;
  }

  function champions2021StartKill(now) {
    if (!cfg.champions2021) return;
    if (!champions2021LastKill || now - champions2021LastKill >= CHAMPIONS2021_STREAK_WINDOW_MS) champions2021Kills = 0;
    champions2021Kills++;
    champions2021LastKill = now;
    champions2021AnimationStart = now;
    champions2021SpinDirection = Math.random() < 0.5 ? -1 : 1;
    const xz = champions2021XZ();
    if (xz && xz.fb) champions2021SuppressOriginal(xz.fb);
    champions2021Preload();
    champions2021PreloadAudio();
    champions2021PlaySound(Math.min(champions2021Kills, 5));
  }

  function champions2021XZ() {
    let xz = null;
    try { if (typeof getXZ === 'function') xz = getXZ(); } catch (error) { }
    if (xz) return xz;
    try { if (typeof XZ !== 'undefined' && XZ) return XZ; } catch (error) { }
    try { return window.XZ || null; } catch (error) { return null; }
  }

  function champions2021CopyMarkers(wrapped, original) {
    try {
      for (const key of Object.keys(original || {})) {
        if (key === '__erbiumChampions2021' || key in wrapped) continue;
        wrapped[key] = original[key];
      }
    } catch (error) { }
  }

  function champions2021InstallHooks() {
    const xz = champions2021XZ();
    if (!xz) return false;
    if (typeof xz.sound === 'function' && !xz.sound.__erbiumChampions2021Sound) {
      const original = xz.sound;
      const wrapped = function () {
        if (cfg.champions2021 && champions2021Suppressing) return;
        return original.apply(this, arguments);
      };
      champions2021CopyMarkers(wrapped, original);
      wrapped.__erbiumChampions2021Sound = true;
      xz.sound = wrapped;
    }
    if (typeof xz.vlKillFeedback === 'function' && !xz.vlKillFeedback.__erbiumChampions2021) {
      const original = xz.vlKillFeedback;
      const wrapped = function () {
        if (!cfg.champions2021) return original.apply(this, arguments);
        const now = performance.now();
        const fb = xz.fb;
        const before = fb ? fb.shown : 0;
        const previous = champions2021Suppressing;
        champions2021Suppressing = true;
        let result;
        try { result = original.apply(this, arguments); }
        finally { champions2021Suppressing = previous; }
        if (fb && fb.shown !== before) champions2021StartKill(now);
        return result;
      };
      champions2021CopyMarkers(wrapped, original);
      wrapped.__erbiumChampions2021 = true;
      xz.vlKillFeedback = wrapped;
    }
    if (typeof xz.onHitEntity === 'function' && !xz.onHitEntity.__erbiumChampions2021) {
      const original = xz.onHitEntity;
      const wrapped = function () {
        if (!cfg.champions2021) return original.apply(this, arguments);
        const now = performance.now();
        const fb = xz.fb;
        const before = fb ? fb.shown : 0;
        const killCall = !!arguments[5];
        const previous = champions2021Suppressing;
        if (killCall) champions2021Suppressing = true;
        let result;
        try { result = original.apply(this, arguments); }
        finally { if (killCall) champions2021Suppressing = previous; }
        if (fb && fb.shown !== before) champions2021StartKill(now);
        return result;
      };
      champions2021CopyMarkers(wrapped, original);
      wrapped.__erbiumChampions2021 = true;
      xz.onHitEntity = wrapped;
    }
    return true;
  }

  function champions2021RenderFrame(frame, elapsedMillis, game) {
    const context = champions2021EnsureCanvas();
    if (!context) return;
    const viewportWidth = Math.max(1, window.innerWidth || 1);
    const viewportHeight = Math.max(1, window.innerHeight || 1);
    const dpr = champions2021CanvasDpr;
    const guiWidth = game && game.ui && Number.isFinite(game.ui.w) && game.ui.w > 0 ? game.ui.w : viewportWidth;
    const guiHeight = game && game.ui && Number.isFinite(game.ui.h) && game.ui.h > 0 ? game.ui.h : viewportHeight;
    const scaleX = viewportWidth / guiWidth;
    const scaleY = viewportHeight / guiHeight;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.clearRect(0, 0, champions2021Canvas.width, champions2021Canvas.height);
    champions2021CanvasDirty = true;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in context) context.imageSmoothingQuality = 'high';
    context.save();
    const effectScale = CHAMPIONS2021_SCALE * champions2021Scale();
    const center = champions2021CanvasWidth / 2;
    context.translate(center, center + frame.entryOffsetY * scaleY * champions2021Scale());
    context.scale(effectScale * scaleX, effectScale * scaleY);

    const baseDef = CHAMPIONS2021_TEXTURES.base;
    const baseImage = champions2021Image('base');
    const baseIndex = champions2021TextureFrameIndex(baseDef, elapsedMillis);
    if (baseImage) {
      context.save();
      context.translate(0, 45);
      context.globalAlpha = frame.alpha;
      const baseY = -CHAMPIONS2021_BASE_SIZE * CHAMPIONS2021_BASE_ANCHOR_Y;
      const sy = baseIndex * baseDef.frameHeight;
      champions2021DrawImage(context, baseImage, 0, sy, baseDef.width, baseDef.frameHeight, 0, baseY, CHAMPIONS2021_BASE_SIZE, CHAMPIONS2021_BASE_SIZE, false);
      champions2021DrawImage(context, baseImage, 0, sy, baseDef.width, baseDef.frameHeight, -CHAMPIONS2021_BASE_SIZE, baseY, CHAMPIONS2021_BASE_SIZE, CHAMPIONS2021_BASE_SIZE, true);
      context.restore();
    }

    context.save();
    const outer = CHAMPIONS2021_HALO_RADIUS + CHAMPIONS2021_HALO_WIDTH * 0.5;
    const inner = CHAMPIONS2021_HALO_RADIUS - CHAMPIONS2021_HALO_WIDTH * 0.5;
    const haloOffset = champions2021HaloAngle(elapsedMillis);
    const haloGradient = context.createLinearGradient(0, -outer, 0, outer);
    haloGradient.addColorStop(0, 'rgba(255,255,255,' + frame.alpha.toFixed(4) + ')');
    haloGradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = haloGradient;
    context.beginPath();
    for (let i = 0; i <= CHAMPIONS2021_HALO_SEGMENTS; i++) {
      const angle = Math.PI * 2 * i / CHAMPIONS2021_HALO_SEGMENTS + haloOffset;
      const x = Math.cos(angle) * outer, y = Math.sin(angle) * outer;
      if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
    }
    for (let i = CHAMPIONS2021_HALO_SEGMENTS; i >= 0; i--) {
      const angle = Math.PI * 2 * i / CHAMPIONS2021_HALO_SEGMENTS + haloOffset;
      context.lineTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    }
    context.closePath();
    context.fill();
    context.restore();

    const barDef = CHAMPIONS2021_TEXTURES.bar;
    const barImage = champions2021Image('bar');
    for (let i = 0; i < frame.graphicTier; i++) {
      context.save();
      context.rotate((champions2021LayoutAngle(frame.graphicTier, i) + frame.barRotation) * Math.PI / 180);
      context.translate(0, -(CHAMPIONS2021_BAR_RADIUS + frame.barTravel));
      if (Math.abs(frame.barScale - 1) > 0.001) context.scale(frame.barScale, frame.barScale);
      context.globalAlpha = frame.alpha;
      if (barImage) champions2021DrawImage(context, barImage, 0, 0, barDef.width, barDef.frameHeight, -CHAMPIONS2021_BAR_SIZE * 0.5, -CHAMPIONS2021_BAR_SIZE * 0.5, CHAMPIONS2021_BAR_SIZE, CHAMPIONS2021_BAR_SIZE, false);
      context.restore();
    }

    const frameDef = CHAMPIONS2021_TEXTURES.frame;
    const frameImage = champions2021Image('frame');
    context.save();
    context.globalAlpha = frame.alpha;
    if (frameImage) champions2021DrawImage(context, frameImage, 0, 0, frameDef.width, frameDef.frameHeight, -CHAMPIONS2021_FRAME_WIDTH * 0.5, -CHAMPIONS2021_FRAME_HEIGHT * 0.5, CHAMPIONS2021_FRAME_WIDTH, CHAMPIONS2021_FRAME_HEIGHT, false);
    context.restore();

    const emblemDef = CHAMPIONS2021_TEXTURES.emblem;
    const emblemImage = champions2021Image('emblem');
    context.save();
    context.globalAlpha = frame.alpha;
    if (emblemImage) champions2021DrawImage(context, emblemImage, 0, 0, emblemDef.width, emblemDef.frameHeight, -CHAMPIONS2021_EMBLEM_SIZE * 0.5, -CHAMPIONS2021_EMBLEM_SIZE * 0.5, CHAMPIONS2021_EMBLEM_SIZE, CHAMPIONS2021_EMBLEM_SIZE, false);
    context.restore();

    if (frame.flashAlpha > 0) {
      const flashDef = CHAMPIONS2021_TEXTURES.flash;
      const flashImage = champions2021Image('flash');
      if (flashImage) {
        context.save();
        context.globalAlpha = frame.alpha * frame.flashAlpha;
        champions2021DrawImage(context, flashImage, 0, 0, flashDef.width, flashDef.frameHeight, -CHAMPIONS2021_EMBLEM_SIZE * 0.5, -CHAMPIONS2021_EMBLEM_SIZE * 0.5, CHAMPIONS2021_EMBLEM_SIZE, CHAMPIONS2021_EMBLEM_SIZE, false);
        context.restore();
      }
    }

    const heroDef = CHAMPIONS2021_TEXTURES.hero;
    const heroImage = champions2021Image('hero');
    const heroWidth = champions2021HeroWidth(), heroHeight = champions2021HeroHeight();
    if (heroImage) {
      const sy = champions2021TextureFrameIndex(heroDef, elapsedMillis) * heroDef.frameHeight;
      context.save();
      context.translate(0, -30);
      context.globalAlpha = frame.alpha;
      champions2021DrawImage(context, heroImage, 0, sy, heroDef.width, heroDef.frameHeight,
        -heroWidth * 0.4934375, -heroHeight * 0.49079242, heroWidth, heroHeight, false);
      context.restore();
    }

    if (frame.graphicTier >= 5) {
      const sparksDef = CHAMPIONS2021_TEXTURES.sparks;
      const sparksImage = champions2021Image('sparks');
      const sparksSize = champions2021SparksSize();
      if (sparksImage) {
        const sy = champions2021TextureFrameIndex(sparksDef, elapsedMillis) * sparksDef.frameHeight;
        context.save();
        context.globalCompositeOperation = 'lighter';
        context.translate(0, 2);
        context.globalAlpha = frame.alpha;
        champions2021DrawImage(context, sparksImage, 0, sy, sparksDef.width, sparksDef.frameHeight,
          -sparksSize * 0.49052733, -sparksSize * 0.5185547, sparksSize, sparksSize, false);
        context.restore();
      }
    }

    context.restore();
    if (champions2021Canvas.style.display !== 'block') champions2021Canvas.style.display = 'block';
  }

  function updateChampions2021(now = performance.now()) {
    champions2021InstallHooks();
    const time = Number.isFinite(now) ? now : performance.now();
    const hudEditor = (typeof riseHudEditor !== 'undefined' && riseHudEditor) || (typeof window !== 'undefined' && window.riseHudEditor) || null;
    if (hudEditor) {
      champions2021Preload();
      const elapsed = ((time % CHAMPIONS2021_DISPLAY_MS) + CHAMPIONS2021_DISPLAY_MS) % CHAMPIONS2021_DISPLAY_MS;
      const preview = champions2021Sample(elapsed * 1000000, 3, 1);
      const editorGame = (typeof window !== 'undefined' && window.game) || null;
      champions2021RenderFrame(preview, elapsed, editorGame);
      return;
    }
    if (!cfg.champions2021) {
      if (champions2021WasEnabled) {
        champions2021WasEnabled = false;
        champions2021ResetState(true);
      }
      return;
    }
    if (!champions2021WasEnabled) {
      champions2021WasEnabled = true;
      champions2021Preload();
      champions2021PreloadAudio();
    }
    const game = (typeof window !== 'undefined' && window.game) || null;
    if (!game || game.state !== 'play' || !game.player) {
      if (champions2021AnimationStart || champions2021Kills) champions2021ResetState(true);
      else champions2021ClearCanvas(true);
      champions2021LastGame = game;
      return;
    }
    if (champions2021LastGame !== game) {
      champions2021LastGame = game;
      champions2021ResetState(true);
    }
    if (game.player.dead || game.player.deathTime > 0) {
      if (champions2021AnimationStart || champions2021Kills) champions2021ResetState(true);
      else champions2021ClearCanvas(true);
      return;
    }
    if (champions2021LastKill && time - champions2021LastKill >= CHAMPIONS2021_STREAK_WINDOW_MS) {
      champions2021ResetState(false);
    }
    if (!champions2021AnimationStart) {
      champions2021ClearCanvas(true);
      return;
    }
    const elapsed = time - champions2021AnimationStart;
    const frame = champions2021Sample(elapsed * 1000000, champions2021Kills, champions2021SpinDirection);
    if (!frame.visible) {
      champions2021AnimationStart = 0;
      champions2021ClearCanvas(true);
      return;
    }
    if (game.ui && game.ui.screen) {
      champions2021ClearCanvas(true);
      return;
    }
    champions2021RenderFrame(frame, frame.elapsedMillis, game);
  }
