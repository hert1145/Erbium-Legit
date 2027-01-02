import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/render/bladeslash.js', import.meta.url), 'utf8');
const highlightSource = readFileSync(new URL('../src/render/playerhighlight.js', import.meta.url), 'utf8');

function createGl(options = {}) {
  const log = { blits: [], draws: [], framebuffers: [], textures: [], clears: 0 };
  let nextFbo = 0, nextTex = 0, nextProgram = 0;
  const gl = {
    BLEND: 1, DEPTH_TEST: 2, SCISSOR_TEST: 3, CULL_FACE: 4,
    TEXTURE_2D: 10, TEXTURE_2D_ARRAY: 11, TEXTURE0: 20, TEXTURE1: 21,
    TEXTURE_MIN_FILTER: 30, TEXTURE_MAG_FILTER: 31, TEXTURE_WRAP_S: 32, TEXTURE_WRAP_T: 33,
    LINEAR: 40, NEAREST: 41, CLAMP_TO_EDGE: 42,
    RGBA: 50, RGBA8: 51, UNSIGNED_BYTE: 52, UNSIGNED_INT: 53,
    DEPTH_COMPONENT: 54, DEPTH_COMPONENT24: 55, DEPTH_STENCIL: 56, DEPTH24_STENCIL8: 57, UNSIGNED_INT_24_8: 58,
    VERTEX_SHADER: 60, FRAGMENT_SHADER: 61, COMPILE_STATUS: 62, LINK_STATUS: 63,
    FRAMEBUFFER: 70, FRAMEBUFFER_BINDING: 71, COLOR_ATTACHMENT0: 72, FRAMEBUFFER_COMPLETE: 73,
    DEPTH_ATTACHMENT: 74, DRAW_FRAMEBUFFER: 75, READ_FRAMEBUFFER: 76,
    DRAW_FRAMEBUFFER_BINDING: 77, READ_FRAMEBUFFER_BINDING: 78,
    COLOR_BUFFER_BIT: 80, DEPTH_BUFFER_BIT: 81, TRIANGLES: 82,
    VIEWPORT: 90, DEPTH_WRITEMASK: 91, COLOR_WRITEMASK: 92, COLOR_CLEAR_VALUE: 93,
    BLEND_SRC_RGB: 94, BLEND_DST_RGB: 95, BLEND_SRC_ALPHA: 96, BLEND_DST_ALPHA: 97,
    SRC_ALPHA: 100, ONE_MINUS_SRC_ALPHA: 101, ONE: 102, ZERO: 103,
    ACTIVE_TEXTURE: 110, CURRENT_PROGRAM: 111, VERTEX_ARRAY_BINDING: 112,
    TEXTURE_BINDING_2D: 113, TEXTURE_BINDING_2D_ARRAY: 114,
    NONE: 0, NO_ERROR: 0,
    gameProgram: { id: 'game-program' },
    gameVao: { id: 'game-vao' },
    gameTex: { id: 'game-tex' },
    gameUnit1Tex: { id: 'game-unit1-tex' },
    gameArrayTex: { id: 'game-array-tex' },
    defaultSourceFormat: options.defaultSourceFormat || 57,
    drawFbo: options.drawFbo !== undefined ? options.drawFbo : null,
    readFbo: options.drawFbo !== undefined ? options.drawFbo : null,
    viewportState: [10, 20, 1100, 680],
    units: { 20: { '10': null, '11': null }, 21: { '10': null, '11': null } },
    active: 20,
    program: null,
    vao: null,
    flags: { 1: true, 2: true, 3: true, 4: false },
    blend: [100, 101, 100, 101],
    depthMaskState: true,
    colorMaskState: [true, false, true, true],
    clearColorState: [Math.fround(0.1), Math.fround(0.2), Math.fround(0.3), 1],
    shaderSources: [],
    uniformValues: new Map(),
    programs: [],
    shaderCompiles: 0,
    programLinks: 0,
    failCompile: !!options.failCompile,
    errorQueue: 0,
  };
  gl.syncFbo = { id: 'sync' };
  gl.program = gl.gameProgram;
  gl.vao = gl.gameVao;
  gl.units[20]['10'] = gl.gameTex;
  gl.units[20]['11'] = gl.gameArrayTex;
  gl.units[21]['10'] = gl.gameUnit1Tex;
  const unit = () => gl.units[gl.active] || (gl.units[gl.active] = { '10': null, '11': null });
  gl.isEnabled = kind => !!gl.flags[kind];
  gl.enable = kind => { gl.flags[kind] = true; };
  gl.disable = kind => { gl.flags[kind] = false; };
  gl.getParameter = kind => {
    if (kind === gl.FRAMEBUFFER_BINDING || kind === gl.DRAW_FRAMEBUFFER_BINDING) return gl.drawFbo;
    if (kind === gl.READ_FRAMEBUFFER_BINDING) return gl.readFbo;
    if (kind === gl.VIEWPORT) return new Int32Array(gl.viewportState);
    if (kind === gl.DEPTH_WRITEMASK) return gl.depthMaskState;
    if (kind === gl.COLOR_WRITEMASK) return gl.colorMaskState.slice();
    if (kind === gl.COLOR_CLEAR_VALUE) return new Float32Array(gl.clearColorState);
    if (kind === gl.BLEND_SRC_RGB) return gl.blend[0];
    if (kind === gl.BLEND_DST_RGB) return gl.blend[1];
    if (kind === gl.BLEND_SRC_ALPHA) return gl.blend[2];
    if (kind === gl.BLEND_DST_ALPHA) return gl.blend[3];
    if (kind === gl.ACTIVE_TEXTURE) return gl.active;
    if (kind === gl.CURRENT_PROGRAM) return gl.program;
    if (kind === gl.VERTEX_ARRAY_BINDING) return gl.vao;
    if (kind === gl.TEXTURE_BINDING_2D) return unit()['10'];
    if (kind === gl.TEXTURE_BINDING_2D_ARRAY) return unit()['11'];
    return null;
  };
  gl.getError = () => { const value = gl.errorQueue || 0; gl.errorQueue = 0; return value; };
  gl.createShader = type => ({ type });
  gl.shaderSource = (shader, text) => { shader.source = text; gl.shaderSources.push(text); };
  gl.compileShader = shader => { gl.shaderCompiles++; shader.compiled = !gl.failCompile; };
  gl.getShaderParameter = (shader, kind) => kind === gl.COMPILE_STATUS ? !gl.failCompile : null;
  gl.deleteShader = () => { };
  gl.createProgram = () => { nextProgram++; const p = { id: 'program-' + nextProgram }; gl.programs.push(p); return p; };
  gl.attachShader = (program, shader) => { (program.shaders || (program.shaders = [])).push(shader); };
  gl.linkProgram = program => { gl.programLinks++; program.linked = true; };
  gl.getProgramParameter = (program, kind) => kind === gl.LINK_STATUS ? true : null;
  gl.getUniformLocation = (program, name) => name;
  gl.useProgram = program => { gl.program = program; };
  gl.createVertexArray = () => ({ id: 'outline-vao' });
  gl.bindVertexArray = vao => { gl.vao = vao; };
  gl.createTexture = () => { const t = { id: 'tex-' + (++nextTex) }; log.textures.push(t); return t; };
  gl.createFramebuffer = () => { const f = { id: 'fbo-' + (++nextFbo) }; log.framebuffers.push(f); return f; };
  gl.deleteFramebuffer = fbo => { fbo.deleted = true; };
  gl.deleteTexture = tex => { tex.deleted = true; };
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
    const sourceFormat = gl.readFbo === null ? gl.defaultSourceFormat : (gl.readFbo.depthTex ? gl.readFbo.depthTex.internalFormat : null);
    const destFormat = gl.drawFbo && gl.drawFbo.depthTex ? gl.drawFbo.depthTex.internalFormat : null;
    const ok = mask === gl.DEPTH_BUFFER_BIT && sourceFormat !== null && sourceFormat === destFormat;
    log.blits.push({ sourceFbo: gl.readFbo, destFbo: gl.drawFbo, sourceFormat, destFormat, mask, success: ok });
    if (!ok) gl.errorQueue = 1282;
  };
  gl.checkFramebufferStatus = () => gl.FRAMEBUFFER_COMPLETE;
  gl.drawBuffers = () => { };
  gl.readBuffer = () => { };
  gl.bindTexture = (target, tex) => { unit()[String(target)] = tex; };
  gl.texParameteri = () => { };
  gl.texImage2D = (target, level, internal, w, h) => { if (internal !== gl.RGBA8) { const tex = unit()['10']; if (tex) { tex.internalFormat = internal; tex.width = w; tex.height = h; } } };
  gl.activeTexture = value => { gl.active = value; };
  gl.viewport = (x, y, w, h) => { gl.viewportState = [x, y, w, h]; };
  gl.colorMask = (r, g, b, a) => { gl.colorMaskState = [r, g, b, a]; };
  gl.depthMask = value => { gl.depthMaskState = value; };
  gl.clearColor = (r, g, b, a) => { gl.clearColorState = [Math.fround(r), Math.fround(g), Math.fround(b), Math.fround(a)]; };
  gl.clear = bits => { log.clears++; if (bits & gl.DEPTH_BUFFER_BIT) gl.depthClears = (gl.depthClears || 0) + 1; };
  gl.blendFunc = (src, dst) => { gl.blend = [src, dst, src, dst]; };
  gl.blendFuncSeparate = (sr, dr, sa, da) => { gl.blend = [sr, dr, sa, da]; };
  const setUniform = (name, values) => {
    if (!gl.uniformValues.has(gl.program)) gl.uniformValues.set(gl.program, {});
    gl.uniformValues.get(gl.program)[name] = values;
  };
  gl.uniform1i = (name, value) => setUniform(name, [value]);
  gl.uniform1f = (name, value) => setUniform(name, [value]);
  gl.uniform2f = (name, a, b) => setUniform(name, [a, b]);
  gl.uniform3f = (name, a, b, c) => setUniform(name, [a, b, c]);
  gl.drawArrays = (mode, first, count) => {
    log.draws.push({
      fb: gl.drawFbo,
      program: gl.program,
      vao: gl.vao,
      mode, first, count,
      viewport: gl.viewportState.slice(),
      uniforms: Object.assign({}, gl.uniformValues.get(gl.program) || {}),
      texture: unit()['10'],
      texture1: gl.units[21] ? gl.units[21]['10'] : null,
      blend: gl.blend.slice(),
      blendEnabled: gl.flags[gl.BLEND],
      depthTest: gl.flags[gl.DEPTH_TEST],
      depthMask: gl.depthMaskState,
    });
  };
  gl.log = log;
  gl.snapshot = () => JSON.stringify({
    drawFbo: gl.drawFbo ? gl.drawFbo.id : null,
    readFbo: gl.readFbo ? gl.readFbo.id : null,
    viewport: gl.viewportState,
    flags: gl.flags,
    blend: gl.blend,
    depthMask: gl.depthMaskState,
    colorMask: gl.colorMaskState,
    clearColor: gl.clearColorState,
    active: gl.active,
    program: gl.program ? gl.program.id : null,
    vao: gl.vao ? gl.vao.id : null,
    tex2d: gl.units[20]['10'] ? gl.units[20]['10'].id : null,
    texArray: gl.units[20]['11'] ? gl.units[20]['11'].id : null,
    tex2d1: gl.units[21]['10'] ? gl.units[21]['10'].id : null,
  });
  return gl;
}

function createHarness(options = {}) {
  const gl = createGl(options);
  const renderer = { gl, canvas: { width: 1280, height: 720 }, fxOn: !!options.fxOn };
  class FakeGame {
    constructor() {
      this.renderer = renderer;
      this.skipClear = false;
      this.throwError = false;
    }
    drawHand() {
      if (this.throwError) throw new Error('draw failed');
      if (!this.skipClear && !this.renderer.fxOn) this.renderer.gl.clear(this.renderer.gl.DEPTH_BUFFER_BIT);
      return 'hand';
    }
  }
  renderer.drawModel = function () { return 'model'; };
  const context = {
    console,
    document: { hidden: false },
    performance: { now: () => 1000 },
    window: { Game: FakeGame, Renderer: function Renderer() { }, devicePixelRatio: 1, game: null },
    cfg: { bladeSlash: false, bladeSlashColor: '#FFFFFF', bladeSlashGlow: false, bladeSlashGlowSize: 8, playerHighlight: false, playerHighlightGlow: false },
  };
  vm.runInContext(source + highlightSource + `
    globalThis.api = {
      bladeOutlineColor, updateBladeSlash, installBladeSlashHooks, updatePlayerHighlight,
      bladeOutlineRadius, bladeOutlineGlowSize, bladeOutlineGlowRadius,
    };
  `, vm.createContext(context));
  return { api: context.api, cfg: context.cfg, window: context.window, FakeGame, renderer, gl, log: gl.log };
}

let checks = 0;
function check(name, run) {
  run();
  checks++;
  console.log('PASS ' + name);
}

check('disabled outline leaves hand draws and GL state untouched', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  const before = h.gl.snapshot();
  const originalClear = h.gl.clear;
  const game = new h.FakeGame();
  assert.equal(game.drawHand(), 'hand');
  assert.equal(h.log.blits.length, 0);
  assert.equal(h.log.draws.length, 0);
  assert.equal(h.log.framebuffers.length, 0);
  assert.equal(h.log.textures.length, 0);
  assert.equal(h.log.clears, 1);
  assert.equal(h.gl.clear, originalClear);
  assert.equal(h.gl.snapshot(), before);
});

check('enabled outline builds a mask from rendered depth and draws one 2D silhouette outline', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  h.cfg.bladeSlashColor = '#FF8000';
  const before = h.gl.snapshot();
  const originalClear = h.gl.clear;
  const game = new h.FakeGame();
  assert.equal(game.drawHand(), 'hand');
  assert.equal(h.gl.clear, originalClear, 'clear patch must be restored');
  assert.equal(h.log.blits.length, 1);
  assert.equal(h.log.blits[0].success, true);
  assert.equal(h.log.blits[0].sourceFbo, null);
  assert.equal(h.log.blits[0].destFormat, h.gl.DEPTH24_STENCIL8);
  assert.equal(h.log.framebuffers.length, 2, 'mask target and depth blit target');
  assert.equal(h.log.textures.length, 2, 'mask texture and depth texture');
  assert.equal(h.gl.programLinks, 2, 'outline and depth mask programs');
  assert.equal(h.log.draws.length, 2, 'one mask conversion pass plus one outline pass');
  const maskPass = h.log.draws[0], outlinePass = h.log.draws[1];
  assert.equal(maskPass.fb, h.log.framebuffers[0]);
  assert.equal(maskPass.program.id, 'program-2');
  assert.equal(maskPass.texture.internalFormat, h.gl.DEPTH24_STENCIL8);
  assert.equal(maskPass.uniforms.u_depth[0], 0);
  assert.equal(maskPass.uniforms.u_texel[0], 1 / 1280);
  assert.equal(maskPass.uniforms.u_texel[1], 1 / 720);
  assert.equal(maskPass.uniforms.u_threshold[0], 0.999999);
  assert.equal(outlinePass.fb, null);
  assert.equal(outlinePass.program.id, 'program-1');
  assert.equal(outlinePass.mode, h.gl.TRIANGLES);
  assert.equal(outlinePass.first, 0);
  assert.equal(outlinePass.count, 3);
  assert.equal(outlinePass.texture, h.log.framebuffers[0].tex);
  assert.equal(outlinePass.texture1, h.log.framebuffers[0].tex);
  assert.equal(outlinePass.uniforms.u_mask[0], 0);
  assert.equal(outlinePass.uniforms.u_glowTex[0], 1);
  assert.equal(outlinePass.uniforms.u_texel[0], 1 / 1280);
  assert.equal(outlinePass.uniforms.u_texel[1], 1 / 720);
  assert.equal(outlinePass.uniforms.u_radius[0], 3);
  assert(Math.abs(outlinePass.uniforms.u_color[0] - 1) < 1e-6);
  assert(Math.abs(outlinePass.uniforms.u_color[1] - 0x80 / 255) < 1e-6);
  assert.equal(outlinePass.uniforms.u_color[2], 0);
  assert.equal(outlinePass.uniforms.u_opacity[0], 0.85);
  assert.equal(outlinePass.uniforms.u_glow[0], 0);
  assert.equal(outlinePass.uniforms.u_glowOpacity[0], 0.9);
  assert.equal(outlinePass.blendEnabled, true);
  assert.equal(outlinePass.blend.join(','), [h.gl.SRC_ALPHA, h.gl.ONE_MINUS_SRC_ALPHA, h.gl.SRC_ALPHA, h.gl.ONE_MINUS_SRC_ALPHA].join(','));
  assert.equal(outlinePass.depthTest, false);
  assert.equal(outlinePass.depthMask, false);
  assert.equal(h.gl.snapshot(), before);
});

check('fx hand depth uses the scene framebuffer depth and compressed depth threshold', () => {
  const sceneFbo = { id: 'scene', depthTex: { internalFormat: 55 } };
  const h = createHarness({ fxOn: true, drawFbo: sceneFbo });
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  const originalClear = h.gl.clear;
  const before = h.gl.snapshot();
  const game = new h.FakeGame();
  assert.equal(game.drawHand(), 'hand');
  assert.equal(h.gl.clear, originalClear);
  assert.equal(h.log.blits.length, 1);
  assert.equal(h.log.blits[0].sourceFbo, sceneFbo);
  assert.equal(h.log.blits[0].success, true);
  assert.equal(h.log.blits[0].destFormat, h.gl.DEPTH_COMPONENT24);
  assert.equal(h.log.draws.length, 2);
  assert.equal(h.log.draws[0].uniforms.u_threshold[0], 0.02);
  assert.equal(h.log.draws[1].fb, sceneFbo);
  assert.equal(h.gl.snapshot(), before);
});

check('non-fx hand draws that never clear depth skip the outline entirely', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  const before = h.gl.snapshot();
  const originalClear = h.gl.clear;
  const game = new h.FakeGame();
  game.skipClear = true;
  assert.equal(game.drawHand(), 'hand');
  assert.equal(h.log.blits.length, 0);
  assert.equal(h.log.draws.length, 0);
  assert.equal(h.log.framebuffers.length, 0);
  assert.equal(h.gl.clear, originalClear);
  assert.equal(h.gl.snapshot(), before);
});

check('a throwing hand draw restores the clear hook and skips polling', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  const originalClear = h.gl.clear;
  const game = new h.FakeGame();
  game.throwError = true;
  assert.throws(() => game.drawHand(), /draw failed/);
  assert.equal(h.gl.clear, originalClear);
  assert.equal(h.log.blits.length, 0);
  assert.equal(h.log.draws.length, 0);
});

check('depth blit falls back to a matching default framebuffer depth format', () => {
  const h = createHarness({ defaultSourceFormat: 55 });
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  const game = new h.FakeGame();
  game.drawHand();
  assert.equal(h.log.blits.length, 2);
  assert.equal(h.log.blits[0].destFormat, h.gl.DEPTH24_STENCIL8);
  assert.equal(h.log.blits[0].success, false);
  assert.equal(h.log.blits[1].destFormat, h.gl.DEPTH_COMPONENT24);
  assert.equal(h.log.blits[1].success, true);
  assert.equal(h.log.framebuffers[1].deleted, true);
  assert.equal(h.log.textures[1].deleted, true);
  assert.equal(h.log.draws.length, 2);
  assert.equal(h.log.draws[0].texture.internalFormat, h.gl.DEPTH_COMPONENT24);
});

check('mask, depth and glow targets and shader programs are cached and resized with the canvas', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  const game = new h.FakeGame();
  game.drawHand();
  assert.equal(h.log.framebuffers.length, 2);
  assert.equal(h.log.textures.length, 2);
  assert.equal(h.gl.programLinks, 2);
  game.drawHand();
  assert.equal(h.log.blits.length, 2);
  assert.equal(h.log.framebuffers.length, 2);
  assert.equal(h.log.textures.length, 2);
  assert.equal(h.log.draws.length, 4);
  h.renderer.canvas.width = 640;
  h.renderer.canvas.height = 360;
  game.drawHand();
  assert.equal(h.log.framebuffers.length, 4);
  assert.equal(h.log.textures.length, 4);
  assert.equal(h.log.framebuffers[0].deleted, true);
  assert.equal(h.log.textures[0].deleted, true);
  assert.equal(h.log.framebuffers[1].deleted, true);
  assert.equal(h.log.textures[1].deleted, true);
  const maskPass = h.log.draws[4];
  assert.equal(maskPass.uniforms.u_texel[0], 1 / 640);
  assert.equal(maskPass.uniforms.u_texel[1], 1 / 360);
  const outlinePass = h.log.draws[5];
  assert.equal(outlinePass.uniforms.u_texel[0], 1 / 640);
  assert.equal(outlinePass.uniforms.u_radius[0], 2);
});

check('glow option adds separable blur passes and size controls blur spread', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  h.cfg.bladeSlashGlow = true;
  h.cfg.bladeSlashGlowSize = 8;
  const before = h.gl.snapshot();
  const game = new h.FakeGame();
  game.drawHand();
  assert.equal(h.log.framebuffers.length, 4);
  assert.equal(h.log.textures.length, 4);
  assert.equal(h.gl.programLinks, 3);
  assert.equal(h.log.draws.length, 4);
  const maskPass = h.log.draws[0], horizontal = h.log.draws[1], vertical = h.log.draws[2], composite = h.log.draws[3];
  assert.equal(maskPass.program.id, 'program-2');
  assert.equal(maskPass.viewport.join(','), [0, 0, 1280, 720].join(','));
  assert.equal(horizontal.mode, h.gl.TRIANGLES);
  assert.equal(horizontal.program.id, 'program-3');
  assert.notEqual(horizontal.fb, null);
  assert.notEqual(vertical.fb, null);
  assert.notEqual(horizontal.fb, vertical.fb);
  assert.equal(horizontal.viewport.join(','), [0, 0, 640, 360].join(','));
  assert.equal(vertical.viewport.join(','), [0, 0, 640, 360].join(','));
  assert.equal(horizontal.texture, h.log.framebuffers[0].tex);
  assert.equal(vertical.texture, horizontal.fb.tex);
  assert.equal(horizontal.uniforms.u_tex[0], 0);
  assert.equal(horizontal.uniforms.u_uvScale[0], 1 / 640);
  assert.equal(horizontal.uniforms.u_uvScale[1], 1 / 360);
  assert.equal(horizontal.uniforms.u_step[0], (8 / 6) / 1280);
  assert.equal(horizontal.uniforms.u_step[1], 0);
  assert.equal(vertical.uniforms.u_uvScale[0], 1 / 640);
  assert.equal(vertical.uniforms.u_uvScale[1], 1 / 360);
  assert.equal(vertical.uniforms.u_step[0], 0);
  assert.equal(vertical.uniforms.u_step[1], (8 / 6) / 720);
  assert.equal(composite.fb, null);
  assert.equal(composite.viewport.join(','), [10, 20, 1100, 680].join(','));
  assert.equal(composite.texture, h.log.framebuffers[0].tex);
  assert.equal(composite.uniforms.u_glow[0], 1);
  assert.equal(composite.uniforms.u_glowOpacity[0], 0.9);
  assert.equal(composite.texture1, vertical.fb.tex);
  assert.equal(h.gl.snapshot(), before);
  game.drawHand();
  assert.equal(h.log.draws.length, 8);
  assert.equal(h.log.draws[5].uniforms.u_step[0], (8 / 6) / 1280);
  h.cfg.bladeSlashGlowSize = 16;
  game.drawHand();
  assert.equal(h.log.draws.length, 12);
  assert.equal(h.log.draws[9].uniforms.u_step[0], (16 / 6) / 1280);
  assert.equal(h.log.draws[10].uniforms.u_step[1], (16 / 6) / 720);
  h.cfg.bladeSlashGlow = false;
  game.drawHand();
  assert.equal(h.log.draws.length, 14);
  assert.equal(h.log.draws[13].uniforms.u_glow[0], 0);
  assert.equal(h.log.draws[13].texture1, h.log.framebuffers[0].tex);
  assert.equal(h.log.framebuffers.length, 4);
  assert.equal(h.log.textures.length, 4);
  assert.equal(h.gl.snapshot(), before);
});

check('glow composite keeps the full framebuffer viewport and restores typed GL query state', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  h.cfg.bladeSlashGlow = true;
  h.gl.viewportState = [0, 0, 1280, 720];
  const before = h.gl.snapshot();
  const game = new h.FakeGame();
  game.drawHand();
  const composite = h.log.draws[3];
  assert.equal(composite.viewport.join(','), [0, 0, 1280, 720].join(','));
  assert.equal(composite.uniforms.u_texel[0], 1 / 1280);
  assert.equal(composite.uniforms.u_texel[1], 1 / 720);
  assert.equal(h.gl.snapshot(), before);
  h.gl.viewportState = [12, 24, 900, 500];
  h.gl.clearColorState = [0.5, 0.25, 0.75, 1];
  const customBefore = h.gl.snapshot();
  game.drawHand();
  const customComposite = h.log.draws[7];
  assert.equal(customComposite.viewport.join(','), [12, 24, 900, 500].join(','));
  assert.equal(customComposite.uniforms.u_texel[0], 1 / 1280);
  assert.equal(customComposite.uniforms.u_texel[1], 1 / 720);
  assert.equal(h.gl.snapshot(), customBefore);
  assert.equal(h.gl.clearColorState.join(','), [0.5, 0.25, 0.75, 1].join(','));
});

check('glow buffers resize with the canvas and glow size stays in range', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  h.cfg.bladeSlashGlow = true;
  h.cfg.bladeSlashGlowSize = 12.6;
  assert.equal(h.api.bladeOutlineGlowSize(), 13);
  h.cfg.bladeSlashGlowSize = 99;
  assert.equal(h.api.bladeOutlineGlowSize(), 24);
  h.cfg.bladeSlashGlowSize = -3;
  assert.equal(h.api.bladeOutlineGlowSize(), 1);
  h.cfg.bladeSlashGlowSize = 'bad';
  assert.equal(h.api.bladeOutlineGlowSize(), 8);
  assert.equal(h.api.bladeOutlineGlowRadius(720), 8);
  assert.equal(h.api.bladeOutlineGlowRadius(1440), 16);
  assert.equal(h.api.bladeOutlineGlowRadius(360), 4);
  h.cfg.bladeSlashGlowSize = 8;
  const game = new h.FakeGame();
  game.drawHand();
  assert.equal(h.log.framebuffers.length, 4);
  assert.equal(h.log.textures.length, 4);
  game.renderer.canvas.width = 640;
  game.renderer.canvas.height = 360;
  game.drawHand();
  assert.equal(h.log.framebuffers.length, 8);
  assert.equal(h.log.textures.length, 8);
  for (const old of h.log.framebuffers.slice(0, 4)) assert.equal(old.deleted, true);
  for (const old of h.log.textures.slice(0, 4)) assert.equal(old.deleted, true);
  const maskPass = h.log.draws[4], horizontal = h.log.draws[5], vertical = h.log.draws[6], composite = h.log.draws[7];
  assert.equal(maskPass.uniforms.u_texel[0], 1 / 640);
  assert.equal(maskPass.uniforms.u_texel[1], 1 / 360);
  assert.equal(horizontal.uniforms.u_uvScale[0], 1 / 320);
  assert.equal(horizontal.uniforms.u_uvScale[1], 1 / 180);
  assert.equal(horizontal.uniforms.u_step[0], (4 / 6) / 640);
  assert.equal(vertical.uniforms.u_step[1], (4 / 6) / 360);
  assert.equal(composite.fb, null);
  assert.equal(composite.texture1, vertical.fb.tex);
});

check('glow shader uses a wide kernel and full halo strength outside the silhouette', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  h.cfg.bladeSlashGlow = true;
  const game = new h.FakeGame();
  game.drawHand();
  assert(h.gl.shaderSources.some(text => text.includes('uniform sampler2D u_mask') && text.includes('texture(u_mask')));
  assert(h.gl.shaderSources.some(text => text.includes('uniform sampler2D u_glowTex') && text.includes('* 2.0')));
  assert(h.gl.shaderSources.some(text => text.includes('for (int i = -10; i <= 10; i++)')));
  assert(h.gl.shaderSources.some(text => text.includes('uniform sampler2D u_depth')));
  assert(h.gl.shaderSources.every(text => !text.includes('drawElements')));
});

check('invalid colors and GL or shader failures stay harmless', () => {
  const h = createHarness();
  h.cfg.bladeSlashColor = 'red';
  assert.equal(JSON.stringify(h.api.bladeOutlineColor()), JSON.stringify([1, 1, 1]));
  h.cfg.bladeSlashColor = '#123456';
  assert.equal(JSON.stringify(h.api.bladeOutlineColor()), JSON.stringify([0x12 / 255, 0x34 / 255, 0x56 / 255]));
  assert.equal(h.api.bladeOutlineRadius(720), 3);
  assert.equal(h.api.bladeOutlineRadius(100), 2);
  assert.equal(h.api.bladeOutlineRadius(4000), 8);
  const failing = createHarness({ failCompile: true });
  failing.api.updateBladeSlash();
  failing.cfg.bladeSlash = true;
  const before = failing.gl.snapshot();
  const failGame = new failing.FakeGame();
  assert.equal(failGame.drawHand(), 'hand');
  assert.equal(failing.log.blits.length, 0);
  assert.equal(failing.log.draws.length, 0);
  assert.equal(failing.log.framebuffers.length, 0);
  assert.equal(failing.gl.snapshot(), before);
  const noGl = createHarness();
  noGl.renderer.gl = null;
  noGl.api.updateBladeSlash();
  noGl.cfg.bladeSlash = true;
  const plainGame = new noGl.FakeGame();
  plainGame.skipClear = true;
  assert.equal(plainGame.drawHand(), 'hand');
});

check('hooks install once, preserve wrapper markers and coexist with player highlight', () => {
  const h = createHarness();
  h.FakeGame.prototype.drawHand.xze3d = true;
  h.api.updateBladeSlash();
  const installed = h.FakeGame.prototype.drawHand;
  assert.equal(installed.__erbiumBladeOutline, true);
  assert.equal(installed.xze3d, true);
  const modelHook = h.window.Renderer.prototype.drawModel;
  for (let i = 0; i < 100; i++) {
    h.api.updateBladeSlash();
    h.api.updatePlayerHighlight(0);
    assert.equal(h.FakeGame.prototype.drawHand, installed);
    assert.equal(h.window.Renderer.prototype.drawModel, modelHook);
  }
  h.cfg.bladeSlash = true;
  h.cfg.playerHighlight = true;
  h.cfg.playerHighlightGlow = true;
  const game = new h.FakeGame();
  game.drawHand();
  assert.equal(h.log.blits.length, 1);
  assert.equal(h.log.draws.length, 2);
});

console.log('All ' + checks + ' blade outline checks passed.');
