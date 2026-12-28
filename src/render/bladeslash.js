  const BLADE_OUTLINE_DEFAULT_COLOR = '#FFFFFF';
  const BLADE_OUTLINE_STRENGTH = 0.5;
  const BLADE_OUTLINE_WORLD_THICKNESS = 0.003;
  let bladeOutlineDepth = 0;
  let bladeOutlineColorKey = '';
  let bladeOutlineColorValue = [1, 1, 1];
  const bladeOutlineMeshBounds = typeof WeakMap === 'function' ? new WeakMap() : null;
  const bladeOutlineModelBounds = typeof WeakMap === 'function' ? new WeakMap() : null;

  function bladeOutlineColor() {
    const raw = String(cfg.bladeSlashColor || '');
    if (raw === bladeOutlineColorKey) return bladeOutlineColorValue;
    const match = /^#([0-9a-f]{6})$/i.exec(raw);
    const value = match ? parseInt(match[1], 16) : parseInt(BLADE_OUTLINE_DEFAULT_COLOR.slice(1), 16);
    bladeOutlineColorKey = raw;
    bladeOutlineColorValue = [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
    return bladeOutlineColorValue;
  }

  function bladeOutlineCtor(name) {
    try { if (name === 'Renderer' && typeof Renderer !== 'undefined') return Renderer; } catch (error) { }
    try { if (name === 'Game' && typeof Game !== 'undefined') return Game; } catch (error) { }
    try { return window[name] || null; } catch (error) { return null; }
  }

  function bladeOutlineMeshBoundsFor(mesh) {
    if (!mesh || typeof mesh !== 'object') return null;
    if (bladeOutlineMeshBounds && bladeOutlineMeshBounds.has(mesh)) return bladeOutlineMeshBounds.get(mesh);
    let bounds = null;
    try {
      const f = mesh.f, n = Number(mesh.n);
      if (f && Number.isFinite(n) && n > 0 && f.length >= n * 8) {
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < n; i++) {
          const o = i * 8;
          const x = f[o], y = f[o + 1], z = f[o + 2];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
        if (Number.isFinite(minX)) bounds = { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
      }
    } catch (error) { bounds = null; }
    if (bladeOutlineMeshBounds) bladeOutlineMeshBounds.set(mesh, bounds);
    return bounds;
  }

  function bladeOutlineModelBoundsFor(renderer, model) {
    const models = renderer && renderer.models;
    const def = models && models[model];
    if (!def || !Array.isArray(def.parts)) return null;
    if (bladeOutlineModelBounds && bladeOutlineModelBounds.has(def)) return bladeOutlineModelBounds.get(def);
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    try {
      for (const part of def.parts) {
        const boxes = part && Array.isArray(part.boxes) ? part.boxes : [];
        const pivot = part && Array.isArray(part.pivot) ? part.pivot : [0, 0, 0];
        const px = Number(pivot[0]) || 0, py = Number(pivot[1]) || 0, pz = Number(pivot[2]) || 0;
        for (const box of boxes) {
          if (!Array.isArray(box) || box.length < 8) continue;
          const inflate = Number(box[8]) || 0;
          const x0 = (Number(box[2]) - inflate + px) / 16;
          const y0 = (Number(box[3]) - inflate + py) / 16;
          const z0 = (Number(box[4]) - inflate + pz) / 16;
          const x1 = (Number(box[2]) + Number(box[5]) + inflate + px) / 16;
          const y1 = (Number(box[3]) + Number(box[6]) + inflate + py) / 16;
          const z1 = (Number(box[4]) + Number(box[7]) + inflate + pz) / 16;
          if (![x0, y0, z0, x1, y1, z1].every(Number.isFinite)) continue;
          if (x0 < minX) minX = x0; if (x1 > maxX) maxX = x1;
          if (y0 < minY) minY = y0; if (y1 > maxY) maxY = y1;
          if (z0 < minZ) minZ = z0; if (z1 > maxZ) maxZ = z1;
        }
      }
    } catch (error) { minX = Infinity; }
    const bounds = Number.isFinite(minX) ? { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] } : null;
    if (bladeOutlineModelBounds) bladeOutlineModelBounds.set(def, bounds);
    return bounds;
  }

  function bladeOutlineExpandMatrix(matrix, bounds, thickness) {
    if (!matrix || typeof matrix.length !== 'number' || matrix.length < 16) return null;
    const out = new Float32Array(16);
    for (let i = 0; i < 16; i++) out[i] = Number(matrix[i]) || 0;
    if (!bounds) {
      out[0] *= 1.03; out[1] *= 1.03; out[2] *= 1.03;
      out[4] *= 1.03; out[5] *= 1.03; out[6] *= 1.03;
      out[8] *= 1.03; out[9] *= 1.03; out[10] *= 1.03;
      return out;
    }
    const columns = [
      Math.hypot(matrix[0], matrix[1], matrix[2]) || 1,
      Math.hypot(matrix[4], matrix[5], matrix[6]) || 1,
      Math.hypot(matrix[8], matrix[9], matrix[10]) || 1,
    ];
    const scales = [1, 1, 1], centers = [0, 0, 0];
    for (let axis = 0; axis < 3; axis++) {
      const size = bounds.max[axis] - bounds.min[axis];
      if (!(size > 1e-5)) continue;
      centers[axis] = (bounds.max[axis] + bounds.min[axis]) / 2;
      const localThickness = thickness / columns[axis];
      scales[axis] = (size + localThickness * 2) / size;
    }
    for (let row = 0; row < 4; row++) {
      out[row] = matrix[row] * scales[0];
      out[4 + row] = matrix[4 + row] * scales[1];
      out[8 + row] = matrix[8 + row] * scales[2];
    }
    const dx = centers[0] * (1 - scales[0]);
    const dy = centers[1] * (1 - scales[1]);
    const dz = centers[2] * (1 - scales[2]);
    for (let row = 0; row < 3; row++) {
      out[12 + row] = matrix[12 + row] + matrix[row] * dx + matrix[4 + row] * dy + matrix[8 + row] * dz;
    }
    return out;
  }

  function bladeOutlineGlState(gl) {
    const state = {
      blend: gl.isEnabled(gl.BLEND),
      depthMask: gl.getParameter(gl.DEPTH_WRITEMASK),
      depthTest: gl.isEnabled(gl.DEPTH_TEST),
      srcRgb: gl.getParameter(gl.BLEND_SRC_RGB),
      dstRgb: gl.getParameter(gl.BLEND_DST_RGB),
      srcAlpha: gl.getParameter(gl.BLEND_SRC_ALPHA),
      dstAlpha: gl.getParameter(gl.BLEND_DST_ALPHA),
      blendColor: gl.getParameter(gl.BLEND_COLOR) || [0, 0, 0, 0],
    };
    return state;
  }

  function bladeOutlineRestoreGl(gl, state) {
    if (!state) return;
    try {
      if (typeof gl.blendColor === 'function') gl.blendColor(state.blendColor[0], state.blendColor[1], state.blendColor[2], state.blendColor[3]);
      if (typeof gl.blendFuncSeparate === 'function') gl.blendFuncSeparate(state.srcRgb, state.dstRgb, state.srcAlpha, state.dstAlpha);
      else gl.blendFunc(state.srcRgb, state.dstRgb);
      if (state.blend) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
      gl.depthMask(state.depthMask);
      if (state.depthTest) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
    } catch (error) { }
  }

  function bladeOutlinePrepareGl(gl, color) {
    gl.enable(gl.BLEND);
    if (typeof gl.blendColor === 'function') {
      gl.blendColor(color[0] * BLADE_OUTLINE_STRENGTH, color[1] * BLADE_OUTLINE_STRENGTH, color[2] * BLADE_OUTLINE_STRENGTH, 1);
    }
    if (typeof gl.blendFuncSeparate === 'function') gl.blendFuncSeparate(gl.CONSTANT_COLOR, gl.ONE, gl.ZERO, gl.ONE);
    else gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE);
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
  }

  function bladeOutlineModel(renderer, original, args) {
    const gl = renderer && renderer.gl;
    if (!gl) return;
    const list = Array.prototype.slice.call(args);
    const bounds = bladeOutlineModelBoundsFor(renderer, list[0]);
    const outlineMatrix = bladeOutlineExpandMatrix(list[2], bounds, BLADE_OUTLINE_WORLD_THICKNESS);
    if (!outlineMatrix) return;
    const color = bladeOutlineColor();
    const baseOptions = list[6] && typeof list[6] === 'object' ? list[6] : {};
    const options = Object.assign({}, baseOptions, {
      overlay: [1, 1, 1, 1],
      bright: true,
      attach: null,
    });
    delete options.glint;
    list[2] = outlineMatrix;
    list[6] = options;
    const state = bladeOutlineGlState(gl);
    try {
      bladeOutlinePrepareGl(gl, color);
      original.apply(renderer, list);
    } catch (error) {
    } finally {
      bladeOutlineRestoreGl(gl, state);
    }
  }

  function bladeOutlineMesh(renderer, original, args) {
    const gl = renderer && renderer.gl;
    if (!gl) return;
    const list = Array.prototype.slice.call(args);
    const bounds = bladeOutlineMeshBoundsFor(list[0]);
    const outlineMatrix = bladeOutlineExpandMatrix(list[1], bounds, BLADE_OUTLINE_WORLD_THICKNESS);
    if (!outlineMatrix) return;
    const color = bladeOutlineColor();
    const baseOptions = list[4] && typeof list[4] === 'object' ? list[4] : {};
    const options = Object.assign({}, baseOptions, { color: [255, 255, 255, 1] });
    delete options.glint;
    list[1] = outlineMatrix;
    list[4] = options;
    const state = bladeOutlineGlState(gl);
    try {
      bladeOutlinePrepareGl(gl, color);
      original.apply(renderer, list);
    } catch (error) {
    } finally {
      bladeOutlineRestoreGl(gl, state);
    }
  }

  function bladeOutlineMark(wrapped, original) {
    wrapped.__erbiumBladeOutline = true;
    for (const key of ['xzo', 'vlw', 'xze3d', 'vlwl']) if (original && original[key]) wrapped[key] = original[key];
    return wrapped;
  }

  function installBladeSlashHooks() {
    const rendererCtor = bladeOutlineCtor('Renderer');
    const rendererProto = rendererCtor && rendererCtor.prototype;
    if (rendererProto) {
      if (typeof rendererProto.drawModel === 'function' && !rendererProto.drawModel.__erbiumBladeOutline) {
        const original = rendererProto.drawModel;
        const wrapped = bladeOutlineMark(function () {
          if (cfg.bladeSlash && bladeOutlineDepth > 0) bladeOutlineModel(this, original, arguments);
          return original.apply(this, arguments);
        }, original);
        // Both effects check drawModel every frame. Keep the inner hook's installation marker.
        if (original.__erbiumPlayerHighlight) wrapped.__erbiumPlayerHighlight = true;
        rendererProto.drawModel = wrapped;
      }
      if (typeof rendererProto.drawMesh === 'function' && !rendererProto.drawMesh.__erbiumBladeOutline) {
        const original = rendererProto.drawMesh;
        const wrapped = bladeOutlineMark(function () {
          if (cfg.bladeSlash && bladeOutlineDepth > 0) bladeOutlineMesh(this, original, arguments);
          return original.apply(this, arguments);
        }, original);
        rendererProto.drawMesh = wrapped;
      }
    }
    const gameCtor = bladeOutlineCtor('Game');
    const gameProto = gameCtor && gameCtor.prototype;
    if (gameProto) {
      for (const method of ['drawHand', 'drawHandStack']) {
        if (typeof gameProto[method] !== 'function' || gameProto[method].__erbiumBladeOutline) continue;
        const original = gameProto[method];
        const wrapped = bladeOutlineMark(function () {
          if (!cfg.bladeSlash) return original.apply(this, arguments);
          bladeOutlineDepth++;
          try { return original.apply(this, arguments); }
          finally { bladeOutlineDepth--; }
        }, original);
        gameProto[method] = wrapped;
      }
    }
    return true;
  }

  function updateBladeSlash() {
    installBladeSlashHooks();
  }
