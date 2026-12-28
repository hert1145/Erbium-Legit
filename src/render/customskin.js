  const CUSTOM_SKIN_KEY = 'erbium_custom_skin_v1';
  const CUSTOM_SKIN_TEXTURE_KEY = '@erbium_custom_skin';
  let customSkinCanvas = null;
  let customSkinTextureOwner = null;

  function customSkinApi() {
    try { return typeof Skins !== 'undefined' ? Skins : window.Skins || null; } catch (error) { return null; }
  }

  function customSkinActive() {
    return !!(cfg.customSkin && customSkinCanvas);
  }

  function onCustomSkinToggle(enabled) {
    if (enabled && !customSkinCanvas) pickCustomSkinFile();
  }

  function normalizeCustomSkinImage(image) {
    const api = customSkinApi();
    if (api && typeof api.normalize === 'function') return api.normalize(image);
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Invalid custom skin image');
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0);
    return canvas;
  }

  function customSkinImageFromUrl(dataUrl) {
    return new Promise((resolve, reject) => {
      if (typeof Image !== 'function') { reject(new Error('Invalid custom skin image')); return; }
      const image = new Image();
      image.onload = () => {
        const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height;
        if (width !== 64 || (height !== 64 && height !== 32)) {
          reject(new Error('Custom skin image must be 64x64 or 64x32 PNG'));
          return;
        }
        try { resolve(normalizeCustomSkinImage(image)); } catch (error) { reject(error); }
      };
      image.onerror = () => reject(new Error('Invalid custom skin image'));
      image.src = dataUrl;
    });
  }

  async function applyCustomSkinData(dataUrl) {
    const canvas = await customSkinImageFromUrl(dataUrl);
    customSkinCanvas = canvas;
    customSkinTextureOwner = null;
    const normalized = typeof canvas.toDataURL === 'function' ? canvas.toDataURL('image/png') : String(dataUrl);
    try { localStorage.setItem(CUSTOM_SKIN_KEY, normalized); } catch (error) { }
    return canvas;
  }

  async function loadSavedCustomSkin() {
    let data = '';
    try { data = localStorage.getItem(CUSTOM_SKIN_KEY) || ''; } catch (error) { return false; }
    if (typeof data !== 'string' || !data.startsWith('data:image/png;base64,') || data.length > 512 * 1024) return false;
    try {
      await applyCustomSkinData(data);
      return true;
    } catch (error) {
      try { localStorage.removeItem(CUSTOM_SKIN_KEY); } catch (removeError) { }
      return false;
    }
  }

  function readCustomSkinFile(file) {
    return new Promise((resolve, reject) => {
      if (typeof FileReader !== 'function') { reject(new Error('Invalid custom skin image')); return; }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Invalid custom skin image'));
      reader.readAsDataURL(file);
    });
  }

  async function handleCustomSkinFile(file) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) throw new Error('Skin file is too large');
    if (file.type && file.type !== 'image/png') throw new Error('Choose a PNG skin file');
    if (file.name && !/\.png$/i.test(file.name)) throw new Error('Choose a PNG skin file');
    const dataUrl = await readCustomSkinFile(file);
    await applyCustomSkinData(dataUrl);
    cfg.customSkin = true;
    save();
    if (typeof syncChecks === 'function') syncChecks();
    if (typeof toast === 'function') toast(message('Custom skin loaded'), 'success');
  }

  function pickCustomSkinFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,.png';
    input.style.display = 'none';
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      handleCustomSkinFile(file).catch(error => {
        if (typeof toast === 'function') toast(typeof localError === 'function' ? localError(error) : error.message, 'error');
      });
    });
    (document.body || document.documentElement).appendChild(input);
    input.click();
  }

  function clearCustomSkin() {
    customSkinCanvas = null;
    customSkinTextureOwner = null;
    try { localStorage.removeItem(CUSTOM_SKIN_KEY); } catch (error) { }
    if (cfg.customSkin) cfg.customSkin = false;
    try { save(); if (typeof syncChecks === 'function') syncChecks(); } catch (error) { }
    if (typeof toast === 'function') toast(message('Custom skin cleared'), 'info');
  }

  function initCustomSkin() {
    loadSavedCustomSkin().then(() => {
      if (cfg.customSkin && !customSkinCanvas) {
        cfg.customSkin = false;
        try { save(); if (typeof syncChecks === 'function') syncChecks(); } catch (error) { }
      }
    });
  }

  function ensureCustomSlimModels(renderer) {
    if (!renderer || !renderer.models) return false;
    if (renderer.models.steve_slim) return true;
    const models = renderer.models;
    if (!models.steve || !Array.isArray(models.steve.parts) || typeof renderer.makeModelPart !== 'function') return false;
    const makeParts = parts => {
      for (const part of parts) part.mesh = renderer.makeModelPart(part.boxes, 64, 64);
      return { parts };
    };
    try {
      models.steve_slim = makeParts(models.steve.parts.map(part =>
        part.name === 'rarm' ? { name: 'rarm', pivot: [5.5, 22, 0], boxes: [[40, 16, -1.5, -10, -2, 3, 12, 4], [40, 32, -1.5, -10, -2, 3, 12, 4, 0.25]] }
          : part.name === 'larm' ? { name: 'larm', pivot: [-5.5, 22, 0], boxes: [[32, 48, -1.5, -10, -2, 3, 12, 4], [48, 48, -1.5, -10, -2, 3, 12, 4, 0.25]] }
            : { name: part.name, pivot: part.pivot, boxes: part.boxes, rotX: part.rotX, rotY: part.rotY, parent: part.parent }));
      models.arm_slim = makeParts([{ name: 'arm', pivot: [0, 0, 0], boxes: [[40, 16, -1.5, -10, -2, 3, 12, 4], [40, 32, -1.5, -10, -2, 3, 12, 4, 0.25]] }]);
      models.arm_left_slim = makeParts([{ name: 'arm', pivot: [0, 0, 0], boxes: [[32, 48, -1.5, -10, -2, 3, 12, 4], [48, 48, -1.5, -10, -2, 3, 12, 4, 0.25]] }]);
      return true;
    } catch (error) { return false; }
  }

  function customSkinTextureFor(game) {
    if (!customSkinActive()) return null;
    const renderer = game && game.renderer;
    if (!renderer || !customSkinCanvas) return null;
    try {
      renderer.entityTex = renderer.entityTex || {};
      const previous = renderer.entityTex[CUSTOM_SKIN_TEXTURE_KEY];
      if (customSkinTextureOwner === renderer && previous) return CUSTOM_SKIN_TEXTURE_KEY;
      if (typeof renderer.tex2D !== 'function') return null;
      const texture = renderer.tex2D(customSkinCanvas, false);
      if (!texture) return null;
      renderer.entityTex[CUSTOM_SKIN_TEXTURE_KEY] = texture;
      if (previous && previous !== texture && renderer.gl && typeof renderer.gl.deleteTexture === 'function') {
        try { renderer.gl.deleteTexture(previous); } catch (error) { }
      }
      customSkinTextureOwner = renderer;
      return CUSTOM_SKIN_TEXTURE_KEY;
    } catch (error) { return null; }
  }

  function resolveCustomSkinTexture(game, entity) {
    if (!customSkinActive() || !game || !entity || entity !== game.player) return null;
    return customSkinTextureFor(game);
  }

  function resolveCustomSkinModel(game, entity) {
    if (!customSkinActive() || !game || !entity || entity !== game.player) return null;
    if (cfg.customSkinSlim === 'Slim') return ensureCustomSlimModels(game.renderer) ? 'steve_slim' : 'steve';
    return 'steve';
  }

  function resolveCustomSkinArm(game, left) {
    if (!customSkinActive() || !game || !game.player) return null;
    if (cfg.customSkinSlim === 'Slim') {
      if (!ensureCustomSlimModels(game.renderer)) return null;
      return left ? 'arm_left_slim' : 'arm_slim';
    }
    return left ? 'arm_left' : 'arm';
  }

  function customSkinXZ() {
    let xz = null;
    try { if (typeof getXZ === 'function') xz = getXZ(); } catch (error) { }
    if (xz) return xz;
    try { if (typeof XZ !== 'undefined' && XZ) return XZ; } catch (error) { }
    try { return window.XZ || null; } catch (error) { return null; }
  }

  function markCustomSkinHook(wrapped, original) {
    wrapped.__erbiumCustomSkin = true;
    for (const key of ['xzo', 'vlw']) if (original && original[key]) wrapped[key] = original[key];
    return wrapped;
  }

  function installCustomSkinHooks() {
    const api = customSkinApi();
    if (api) {
      if (typeof api.texOf === 'function' && !api.texOf.__erbiumCustomSkin) {
        const original = api.texOf;
        const wrapped = markCustomSkinHook(function (game, entity) {
          const highlight = typeof resolvePlayerHighlightTexture === 'function' ? resolvePlayerHighlightTexture(game, entity) : null;
          return highlight || resolveCustomSkinTexture(game, entity) || original.call(this, game, entity);
        }, original);
        api.texOf = wrapped;
      }
      if (typeof api.modelOf === 'function' && !api.modelOf.__erbiumCustomSkin) {
        const original = api.modelOf;
        const wrapped = markCustomSkinHook(function (game, entity) {
          return resolveCustomSkinModel(game, entity) || original.call(this, game, entity);
        }, original);
        api.modelOf = wrapped;
      }
      if (typeof api.armOf === 'function' && !api.armOf.__erbiumCustomSkin) {
        const original = api.armOf;
        const wrapped = markCustomSkinHook(function (game, left) {
          return resolveCustomSkinArm(game, left) || original.call(this, game, left);
        }, original);
        api.armOf = wrapped;
      }
    }
    const xz = customSkinXZ();
    if (xz && typeof xz.fpArms === 'function' && !xz.fpArms.__erbiumCustomSkin) {
      const original = xz.fpArms;
      const wrapped = markCustomSkinHook(function () {
        if (customSkinActive() || (typeof playerHighlightActive === 'function' && playerHighlightActive())) return null;
        return original.apply(this, arguments);
      }, original);
      xz.fpArms = wrapped;
    }
    return true;
  }

  function updateCustomSkin() {
    installCustomSkinHooks();
  }
