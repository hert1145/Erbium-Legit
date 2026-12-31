import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/render/bladeslash.js', import.meta.url), 'utf8');
const highlightSource = readFileSync(new URL('../src/render/playerhighlight.js', import.meta.url), 'utf8');

function createGl(options = {}) {
  const log = { clears: [], draws: [], framebuffers: [], textures: [], blendCalls: [] };
  const gl = {
    BLEND: 1, DEPTH_TEST: 2, SCISSOR_TEST: 3, CULL_FACE: 4,
    TEXTURE_2D: 10, TEXTURE_2D_ARRAY: 11, TEXTURE0: 20, TEXTURE1: 21,
    TEXTURE_MIN_FILTER: 30, TEXTURE_MAG_FILTER: 31, TEXTURE_WRAP_S: 32, TEXTURE_WRAP_T: 33,
    LINEAR: 40, CLAMP_TO_EDGE: 41,
    RGBA: 50, RGBA8: 51, UNSIGNED_BYTE: 52,
    VERTEX_SHADER: 60, FRAGMENT_SHADER: 61, COMPILE_STATUS: 62, LINK_STATUS: 63,
    FRAMEBUFFER: 70, FRAMEBUFFER_BINDING: 71, COLOR_ATTACHMENT0: 72, FRAMEBUFFER_COMPLETE: 73,
    COLOR_BUFFER_BIT: 80, TRIANGLES: 81,
    VIEWPORT: 90, DEPTH_WRITEMASK: 91, COLOR_WRITEMASK: 92, COLOR_CLEAR_VALUE: 93,
    BLEND_SRC_RGB: 94, BLEND_DST_RGB: 95, BLEND_SRC_ALPHA: 96, BLEND_DST_ALPHA: 97,
    SRC_ALPHA: 100, ONE_MINUS_SRC_ALPHA: 101, ONE: 102, ZERO: 103,
    ACTIVE_TEXTURE: 110, CURRENT_PROGRAM: 111, VERTEX_ARRAY_BINDING: 112,
    TEXTURE_BINDING_2D: 113, TEXTURE_BINDING_2D_ARRAY: 114,
    mainFbo: { id: 'main' },
    gameProgram: { id: 'game-program' },
    gameVao: { id: 'game-vao' },
    gameTex: { id: 'game-tex' },
    gameUnit1Tex: { id: 'game-unit1-tex' },
    gameArrayTex: { id: 'game-array-tex' },
    boundFbo: { id: 'main' },
    viewportState: [10, 20, 1100, 680],
    units: { 20: { '10': null, '11': null }, 21: { '10': null, '11': null } },
    active: 20,
    program: null,
    vao: null,
    flags: { 1: true, 2: true, 3: true, 4: false },
    blend: [100, 101, 100, 101],
    depthMaskState: true,
    colorMaskState: [true, false, true, true],
    clearColorState: [0.1, 0.2, 0.3, 1],
    shaderSources: [],
    uniformValues: new Map(),
    programs: [],
    shaderCompiles: 0,
    programLinks: 0,
    failCompile: !!options.failCompile,
  };
  gl.boundFbo = gl.mainFbo;
  gl.program = gl.gameProgram;
  gl.vao = gl.gameVao;
  gl.units[gl.active]['10'] = gl.gameTex;
  gl.units[gl.active]['11'] = gl.gameArrayTex;
  gl.units[21]['10'] = gl.gameUnit1Tex;
  const unit = () => gl.units[gl.active] || (gl.units[gl.active] = { '10': null, '11': null });
  gl.isEnabled = kind => !!gl.flags[kind];
  gl.enable = kind => { gl.flags[kind] = true; };
  gl.disable = kind => { gl.flags[kind] = false; };
  gl.getParameter = kind => {
    if (kind === gl.FRAMEBUFFER_BINDING) return gl.boundFbo;
    if (kind === gl.VIEWPORT) return gl.viewportState.slice();
    if (kind === gl.DEPTH_WRITEMASK) return gl.depthMaskState;
    if (kind === gl.COLOR_WRITEMASK) return gl.colorMaskState.slice();
    if (kind === gl.COLOR_CLEAR_VALUE) return gl.clearColorState.slice();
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
  gl.createShader = type => ({ type });
  gl.shaderSource = (shader, text) => { shader.source = text; gl.shaderSources.push(text); };
  gl.compileShader = shader => { gl.shaderCompiles++; shader.compiled = !gl.failCompile; };
  gl.getShaderParameter = (shader, kind) => kind === gl.COMPILE_STATUS ? !gl.failCompile : null;
  gl.deleteShader = () => { };
  gl.createProgram = () => ({ id: 'program-' + (gl.programs.length + 1) });
  gl.attachShader = (program, shader) => { (program.shaders || (program.shaders = [])).push(shader); };
  gl.linkProgram = program => { gl.programLinks++; program.linked = true; };
  gl.getProgramParameter = (program, kind) => kind === gl.LINK_STATUS ? true : null;
  gl.getUniformLocation = (program, name) => name;
  gl.useProgram = program => { gl.program = program; };
  gl.createVertexArray = () => ({ id: 'outline-vao' });
  gl.bindVertexArray = vao => { gl.vao = vao; };
  gl.createTexture = () => { const t = { id: 'tex-' + (log.textures.length + 1) }; log.textures.push(t); return t; };
  gl.createFramebuffer = () => { const f = { id: 'fbo-' + (log.framebuffers.length + 1) }; log.framebuffers.push(f); return f; };
  gl.deleteFramebuffer = fbo => { fbo.deleted = true; };
  gl.deleteTexture = tex => { tex.deleted = true; };
  gl.bindFramebuffer = (target, fbo) => { gl.boundFbo = fbo; };
  gl.framebufferTexture2D = (target, attachment, texTarget, tex) => { gl.boundFbo.tex = tex; };
  gl.checkFramebufferStatus = () => gl.FRAMEBUFFER_COMPLETE;
  gl.bindTexture = (target, tex) => { unit()[String(target)] = tex; };
  gl.texParameteri = () => { };
  gl.texImage2D = (target, level, internal, w, h) => { gl.lastTexSize = [w, h]; };
  gl.activeTexture = value => { gl.active = value; };
  gl.viewport = (x, y, w, h) => { gl.viewportState = [x, y, w, h]; };
  gl.colorMask = (r, g, b, a) => { gl.colorMaskState = [r, g, b, a]; };
  gl.depthMask = value => { gl.depthMaskState = value; };
  gl.clearColor = (r, g, b, a) => { gl.clearColorState = [r, g, b, a]; };
  gl.clear = bits => { log.clears.push({ fb: gl.boundFbo, bits, clearColor: gl.clearColorState.slice() }); };
  gl.blendFunc = (src, dst) => { gl.blend = [src, dst, src, dst]; log.blendCalls.push([src, dst]); };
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
      fb: gl.boundFbo,
      program: gl.program,
      vao: gl.vao,
      mode,
      first,
      count,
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
    fbo: gl.boundFbo ? gl.boundFbo.id : null,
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
  const calls = { model: [], mesh: [], hand: 0, stack: 0 };
  const worldVp = new Float32Array([1.2, 0, 0, 0, 0, 1.4, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1]);
  const handVp = new Float32Array([0.9, 0, 0, 0, 0, 0.9, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const armMatrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.5, -0.5, -0.7, 1]);
  const meshMatrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.2, 0, -0.8, 1]);
  const mesh = { n: 4, f: new Float32Array(32) };
  const armOptions = { glint: 'item' };
  const meshOptions = { glint: 'item' };
  class FakeRenderer {
    constructor() {
      this.gl = gl;
      this.canvas = { width: 1280, height: 720 };
      this.vp = worldVp;
      this.camPos = [1, 2, 3];
      this.fxOn = true;
      this.shRec = { shadow: true };
      this.shRecOnly = false;
      this.models = { arm: { parts: [] } };
    }
    drawModel(...args) {
      calls.model.push({ args, vp: this.vp, camPos: this.camPos, fxOn: this.fxOn, shRec: this.shRec, shRecOnly: this.shRecOnly, fb: gl.boundFbo });
      return 'model';
    }
    drawMesh(...args) {
      calls.mesh.push({ args, vp: this.vp, camPos: this.camPos, fxOn: this.fxOn, shRec: this.shRec, shRecOnly: this.shRecOnly, fb: gl.boundFbo });
      return 'mesh';
    }
  }
  class FakeGame {
    constructor(empty = false) {
      this.renderer = new FakeRenderer();
      this.empty = empty;
      this.armOptions = armOptions;
      this.meshOptions = meshOptions;
    }
    drawHand() {
      calls.hand++;
      if (this.empty) return 'empty';
      const renderer = this.renderer;
      renderer.vp = handVp;
      renderer.camPos = [0, 0, 0];
      renderer.drawModel('arm', 'skin', armMatrix, {}, [1, 1], {}, this.armOptions);
      renderer.drawMesh(mesh, meshMatrix, {}, {}, this.meshOptions);
      renderer.vp = worldVp;
      renderer.camPos = [1, 2, 3];
      return 'hand';
    }
    drawHandStack() {
      calls.stack++;
      const renderer = this.renderer;
      renderer.vp = handVp;
      renderer.camPos = [0, 0, 0];
      renderer.drawModel('arm', 'skin', armMatrix, {}, [1, 1], {}, {});
      renderer.vp = worldVp;
      renderer.camPos = [1, 2, 3];
      return 'stack';
    }
  }
  const context = {
    console,
    document: { hidden: false },
    performance: { now: () => 1000 },
    window: { Renderer: FakeRenderer, Game: FakeGame, devicePixelRatio: 1, game: null },
    cfg: { bladeSlash: false, bladeSlashColor: '#FFFFFF', bladeSlashGlow: false, bladeSlashGlowSize: 8, playerHighlight: false, playerHighlightGlow: false },
  };
  vm.runInContext(source + highlightSource + `
    globalThis.api = {
      bladeOutlineColor, updateBladeSlash, installBladeSlashHooks, updatePlayerHighlight,
      bladeOutlineRadius, bladeOutlineGlowSize, bladeOutlineGlowRadius,
    };
  `, vm.createContext(context));
  return {
    api: context.api, cfg: context.cfg, window: context.window, calls, gl, log: gl.log,
    FakeRenderer, FakeGame, worldVp, handVp, armMatrix, meshMatrix, mesh, armOptions, meshOptions,
  };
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
  const game = new h.FakeGame();
  assert.equal(game.drawHand(), 'hand');
  assert.equal(h.calls.model.length, 1);
  assert.equal(h.calls.mesh.length, 1);
  assert.equal(h.calls.model[0].args[2], h.armMatrix);
  assert.equal(h.calls.mesh[0].args[1], h.meshMatrix);
  assert.equal(h.calls.model[0].args[6], h.armOptions);
  assert.equal(h.calls.mesh[0].args[4], h.meshOptions);
  assert.equal(h.log.framebuffers.length, 0);
  assert.equal(h.log.draws.length, 0);
  assert.equal(h.gl.snapshot(), before);
});

check('enabled outline renders one mask pass and one 2D silhouette outline outside the hand', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  h.cfg.bladeSlashColor = '#FF8000';
  const before = h.gl.snapshot();
  const game = new h.FakeGame();
  const renderer = game.renderer;
  assert.equal(game.drawHand(), 'hand');
  assert.equal(h.calls.model.length, 2);
  assert.equal(h.calls.mesh.length, 2);
  const armReal = h.calls.model[0], armMask = h.calls.model[1];
  const meshReal = h.calls.mesh[0], meshMask = h.calls.mesh[1];
  assert.equal(armReal.fb, h.gl.mainFbo);
  assert.equal(meshReal.fb, h.gl.mainFbo);
  assert.equal(armReal.args[6], h.armOptions);
  assert.equal(meshReal.args[4], h.meshOptions);
  assert.equal(armReal.args[2], h.armMatrix);
  assert.equal(meshReal.args[1], h.meshMatrix);
  assert.equal(armMask.fb, meshMask.fb);
  assert.notEqual(armMask.fb, h.gl.mainFbo);
  assert.equal(armMask.fb.tex, h.log.textures[0]);
  assert.notEqual(armMask.args[2], h.armMatrix);
  assert.deepEqual([...armMask.args[2]], [...h.armMatrix]);
  assert.equal(armMask.args[6].overlay.join(','), '1,1,1,1');
  assert.equal(armMask.args[6].bright, true);
  assert.equal(armMask.args[6].attach, null);
  assert.equal(armMask.args[6].glint, undefined);
  assert.equal(meshMask.args[4].color.join(','), '1,1,1,1');
  assert.equal(meshMask.args[4].glint, undefined);
  assert.notEqual(meshMask.args[1], h.meshMatrix);
  assert.deepEqual([...meshMask.args[1]], [...h.meshMatrix]);
  assert.deepEqual([...armMask.vp], [...h.handVp]);
  assert.deepEqual([...meshMask.vp], [...h.handVp]);
  assert.deepEqual([...armMask.camPos], [0, 0, 0]);
  assert.equal(armMask.fxOn, false);
  assert.equal(meshMask.fxOn, false);
  assert.equal(armMask.shRec, null);
  assert.equal(armMask.shRecOnly, false);
  assert.equal(h.log.clears.length, 1);
  assert.equal(h.log.clears[0].fb, armMask.fb);
  assert.deepEqual(h.log.clears[0].clearColor, [0, 0, 0, 0]);
  assert.equal(h.log.draws.length, 1);
  const pass = h.log.draws[0];
  assert.equal(pass.mode, h.gl.TRIANGLES);
  assert.equal(pass.first, 0);
  assert.equal(pass.count, 3);
  assert.equal(pass.fb, h.gl.mainFbo);
  assert.equal(pass.vao.id, 'outline-vao');
  assert.equal(pass.program.id, 'program-1');
  assert.equal(pass.texture, h.log.textures[0]);
  assert.equal(pass.uniforms.u_mask[0], 0);
  assert.equal(pass.uniforms.u_texel[0], 1 / 1280);
  assert.equal(pass.uniforms.u_texel[1], 1 / 720);
  assert.equal(pass.uniforms.u_radius[0], 3);
  assert(Math.abs(pass.uniforms.u_color[0] - 1) < 1e-6);
  assert(Math.abs(pass.uniforms.u_color[1] - 0x80 / 255) < 1e-6);
  assert.equal(pass.uniforms.u_color[2], 0);
  assert.equal(pass.uniforms.u_opacity[0], 0.85);
  assert.equal(pass.uniforms.u_glow[0], 0);
  assert.equal(pass.uniforms.u_glowOpacity[0], 0.9);
  assert.equal(pass.texture1, h.log.textures[0]);
  assert.equal(pass.blendEnabled, true);
  assert.equal(pass.blend.join(','), [h.gl.SRC_ALPHA, h.gl.ONE_MINUS_SRC_ALPHA, h.gl.SRC_ALPHA, h.gl.ONE_MINUS_SRC_ALPHA].join(','));
  assert.equal(pass.depthTest, false);
  assert.equal(pass.depthMask, false);
  assert(h.gl.shaderSources.some(text => text.includes('uniform sampler2D u_mask') && text.includes('texture(u_mask')));
  assert(h.gl.shaderSources.every(text => !text.includes('drawElements')));
  assert.equal(h.gl.snapshot(), before);
  assert.equal(renderer.vp, h.worldVp);
  assert.deepEqual(renderer.camPos, [1, 2, 3]);
  assert.equal(renderer.fxOn, true);
  assert.deepEqual(renderer.shRec, { shadow: true });
  assert.equal(renderer.shRecOnly, false);
});

check('mask framebuffer and outline program are cached across frames and resized with the canvas', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  const game = new h.FakeGame();
  game.drawHand();
  assert.equal(h.log.framebuffers.length, 1);
  assert.equal(h.log.textures.length, 1);
  assert.equal(h.gl.programLinks, 1);
  const maskFbo = h.log.framebuffers[0];
  const maskTex = h.log.textures[0];
  game.drawHand();
  assert.equal(h.log.framebuffers.length, 1);
  assert.equal(h.log.textures.length, 1);
  assert.equal(h.gl.programLinks, 1);
  assert.equal(h.log.draws.length, 2);
  assert.equal(h.log.draws[1].texture, maskTex);
  game.renderer.canvas.width = 640;
  game.renderer.canvas.height = 360;
  game.drawHand();
  assert.equal(h.log.framebuffers.length, 2);
  assert.equal(h.log.textures.length, 2);
  assert.equal(maskFbo.deleted, true);
  assert.equal(maskTex.deleted, true);
  assert.equal(h.log.framebuffers[1].tex, h.log.textures[1]);
  const pass = h.log.draws[2];
  assert.equal(pass.uniforms.u_texel[0], 1 / 640);
  assert.equal(pass.uniforms.u_texel[1], 1 / 360);
  assert.equal(pass.uniforms.u_radius[0], 2);
});

check('drawHandStack is outlined and empty hands skip the outline pass', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  const game = new h.FakeGame();
  assert.equal(game.drawHandStack(), 'stack');
  assert.equal(h.calls.model.length, 2);
  assert.equal(h.log.draws.length, 1);
  const empty = new h.FakeGame(true);
  const modelCount = h.calls.model.length;
  assert.equal(empty.drawHand(), 'empty');
  assert.equal(h.calls.model.length, modelCount);
  assert.equal(h.log.draws.length, 1);
});

check('hooks install once and share drawModel with player highlight without stacking', () => {
  for (const highlightFirst of [false, true]) {
    const h = createHarness();
    const game = new h.FakeGame();
    const update = () => {
      if (highlightFirst) h.api.updatePlayerHighlight(0);
      h.api.updateBladeSlash();
      if (!highlightFirst) h.api.updatePlayerHighlight(0);
    };
    update();
    const modelHook = h.FakeRenderer.prototype.drawModel;
    const meshHook = h.FakeRenderer.prototype.drawMesh;
    const handHook = h.FakeGame.prototype.drawHand;
    for (let i = 1; i <= 2000; i++) {
      if (i === 1000) h.cfg.bladeSlash = h.cfg.playerHighlight = h.cfg.playerHighlightGlow = true;
      update();
      assert.equal(h.FakeRenderer.prototype.drawModel, modelHook);
      assert.equal(h.FakeRenderer.prototype.drawMesh, meshHook);
      assert.equal(h.FakeGame.prototype.drawHand, handHook);
    }
    const options = { attach: { arm: () => { } } };
    game.renderer.drawModel('steve', '@erbium_player_highlight', {}, {}, [1, 1], {}, options);
    const world = h.calls.model[0];
    assert.equal(world.args[6].bright, true);
    assert.equal(world.args[6].attach, options.attach);
    assert.equal(options.bright, undefined);
    game.drawHand();
    assert.equal(h.calls.model.length, 3);
    assert.equal(h.calls.mesh.length, 2);
    assert.equal(h.log.draws.length, 1);
  }
});

check('invalid colors fall back to white and shader or GL failures stay harmless', () => {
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
  const failGame = new failing.FakeGame();
  const before = failing.gl.snapshot();
  assert.equal(failGame.drawHand(), 'hand');
  assert.equal(failing.calls.model.length, 1);
  assert.equal(failing.calls.mesh.length, 1);
  assert.equal(failing.log.draws.length, 0);
  assert.equal(failing.log.framebuffers.length, 0);
  assert.equal(failing.gl.snapshot(), before);

  const noGl = createHarness();
  noGl.api.updateBladeSlash();
  noGl.cfg.bladeSlash = true;
  const plainRenderer = {
    drawModel(...args) { noGl.calls.model.push({ args }); return 'model'; },
    drawMesh(...args) { noGl.calls.mesh.push({ args }); return 'mesh'; },
  };
  const plainGame = {
    renderer: plainRenderer,
    drawHand() {
      plainRenderer.drawModel('arm', 'skin', noGl.armMatrix, {}, [1, 1], {}, {});
      plainRenderer.drawMesh(noGl.mesh, noGl.meshMatrix, {}, {}, {});
      return 'hand';
    },
  };
  noGl.FakeGame.prototype.drawHand.call(plainGame);
  assert.equal(noGl.calls.model.length, 1);
  assert.equal(noGl.calls.mesh.length, 1);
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
  assert.equal(h.log.framebuffers.length, 3);
  assert.equal(h.log.textures.length, 3);
  assert.equal(h.gl.programLinks, 2);
  assert.equal(h.log.draws.length, 3);
  const horizontal = h.log.draws[0], vertical = h.log.draws[1], composite = h.log.draws[2];
  assert.equal(horizontal.mode, h.gl.TRIANGLES);
  assert.notEqual(horizontal.fb, h.gl.mainFbo);
  assert.notEqual(vertical.fb, h.gl.mainFbo);
  assert.notEqual(horizontal.fb, vertical.fb);
  assert.equal(horizontal.texture, h.log.textures[0]);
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
  assert.equal(composite.fb, h.gl.mainFbo);
  assert.equal(composite.texture, h.log.textures[0]);
  assert.equal(composite.uniforms.u_glow[0], 1);
  assert.equal(composite.uniforms.u_glowOpacity[0], 0.9);
  assert.equal(composite.texture1, vertical.fb.tex);
  assert.equal(h.gl.snapshot(), before);
  assert.equal(game.renderer.vp, h.worldVp);
  assert.deepEqual(game.renderer.camPos, [1, 2, 3]);
  assert.equal(game.renderer.fxOn, true);
  game.drawHand();
  assert.equal(h.log.framebuffers.length, 3);
  assert.equal(h.log.textures.length, 3);
  assert.equal(h.gl.programLinks, 2);
  assert.equal(h.log.draws.length, 6);
  assert.equal(h.log.draws[3].uniforms.u_step[0], (8 / 6) / 1280);
  h.cfg.bladeSlashGlowSize = 16;
  game.drawHand();
  assert.equal(h.log.draws.length, 9);
  assert.equal(h.log.draws[6].uniforms.u_step[0], (16 / 6) / 1280);
  assert.equal(h.log.draws[7].uniforms.u_step[1], (16 / 6) / 720);
  h.cfg.bladeSlashGlow = false;
  game.drawHand();
  assert.equal(h.log.draws.length, 10);
  assert.equal(h.log.draws[9].uniforms.u_glow[0], 0);
  assert.equal(h.log.draws[9].texture1, h.log.textures[0]);
  assert.equal(h.log.framebuffers.length, 3);
  assert.equal(h.gl.snapshot(), before);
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
  assert.equal(h.log.framebuffers.length, 3);
  assert.equal(h.log.textures.length, 3);
  game.renderer.canvas.width = 640;
  game.renderer.canvas.height = 360;
  game.drawHand();
  assert.equal(h.log.framebuffers.length, 6);
  assert.equal(h.log.textures.length, 6);
  for (const old of h.log.framebuffers.slice(0, 3)) assert.equal(old.deleted, true);
  for (const old of h.log.textures.slice(0, 3)) assert.equal(old.deleted, true);
  const horizontal = h.log.draws[3], vertical = h.log.draws[4], composite = h.log.draws[5];
  assert.equal(horizontal.uniforms.u_uvScale[0], 1 / 320);
  assert.equal(horizontal.uniforms.u_uvScale[1], 1 / 180);
  assert.equal(horizontal.uniforms.u_step[0], (4 / 6) / 640);
  assert.equal(vertical.uniforms.u_step[1], (4 / 6) / 360);
  assert.equal(composite.fb, h.gl.mainFbo);
  assert.equal(composite.texture1, vertical.fb.tex);
});

console.log('All ' + checks + ' blade outline checks passed.');
