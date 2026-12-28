import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/render/bladeslash.js', import.meta.url), 'utf8');
const highlightSource = readFileSync(new URL('../src/render/playerhighlight.js', import.meta.url), 'utf8');

function createHarness() {
  const calls = { model: [], mesh: [], hand: 0, stack: 0, blendColors: [], blend: [], depthMask: [] };
  const gl = {
    BLEND: 1, DEPTH_TEST: 2, CONSTANT_COLOR: 3, ONE: 4, ZERO: 5,
    DEPTH_WRITEMASK: 6, BLEND_SRC_RGB: 7, BLEND_DST_RGB: 8, BLEND_SRC_ALPHA: 9, BLEND_DST_ALPHA: 10, BLEND_COLOR: 11,
    state: { blend: true, depthTest: true, depthMask: true, srcRgb: 771, dstRgb: 1, srcAlpha: 771, dstAlpha: 1, blendColor: [0, 0, 0, 0] },
    isEnabled(kind) { return kind === this.BLEND ? this.state.blend : this.state.depthTest; },
    getParameter(kind) {
      if (kind === this.DEPTH_WRITEMASK) return this.state.depthMask;
      if (kind === this.BLEND_SRC_RGB) return this.state.srcRgb;
      if (kind === this.BLEND_DST_RGB) return this.state.dstRgb;
      if (kind === this.BLEND_SRC_ALPHA) return this.state.srcAlpha;
      if (kind === this.BLEND_DST_ALPHA) return this.state.dstAlpha;
      if (kind === this.BLEND_COLOR) return this.state.blendColor;
      return null;
    },
    enable(kind) { if (kind === this.BLEND) this.state.blend = true; if (kind === this.DEPTH_TEST) this.state.depthTest = true; },
    disable(kind) { if (kind === this.BLEND) this.state.blend = false; if (kind === this.DEPTH_TEST) this.state.depthTest = false; },
    depthMask(value) { this.state.depthMask = value; calls.depthMask.push(value); },
    blendColor(r, g, b, a) { this.state.blendColor = [r, g, b, a]; calls.blendColors.push([r, g, b, a]); },
    blendFuncSeparate(srcRgb, dstRgb, srcAlpha, dstAlpha) { calls.blend.push([srcRgb, dstRgb, srcAlpha, dstAlpha]); },
    blendFunc(src, dst) { calls.blend.push([src, dst]); },
  };
  const baseVp = new Float32Array([1.2, 0, 0, 0, 0, 1.4, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1]);
  const armMatrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.5, -0.5, -0.7, 1]);
  const meshMatrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.2, 0, -0.8, 1]);
  const unitMesh = {
    n: 8,
    f: new Float32Array([
      0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0,
      1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0,
      0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0,
      0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0,
    ]),
  };
  class FakeRenderer {
    constructor() {
      this.gl = gl;
      this.canvas = { width: 1280, height: 720 };
      this.vp = baseVp;
      this.entityTex = {};
      this.models = {
        arm: { parts: [{ name: 'arm', pivot: [0, 0, 0], boxes: [[0, 0, -2, -10, -2, 4, 12, 4]] }] },
      };
    }
    drawModel(...args) { calls.model.push({ self: this, args, vp: this.vp }); return 'model'; }
    drawMesh(...args) { calls.mesh.push({ self: this, args, vp: this.vp }); return 'mesh'; }
  }
  class FakeGame {
    constructor() {
      this.renderer = new FakeRenderer();
      this.armOptions = { glint: 'item' };
      this.meshOptions = { glint: 'item' };
      this.stackOptions = {};
    }
    drawHand() {
      calls.hand++;
      this.renderer.drawModel('arm', 'skin', armMatrix, {}, [1, 1], {}, this.armOptions);
      this.renderer.drawMesh(unitMesh, meshMatrix, {}, {}, this.meshOptions);
      return 'hand';
    }
    drawHandStack() {
      calls.stack++;
      this.renderer.drawModel('arm', 'skin', armMatrix, {}, [1, 1], {}, this.stackOptions);
      return 'stack';
    }
  }
  const context = {
    console,
    window: { Renderer: FakeRenderer, Game: FakeGame, devicePixelRatio: 1 },
    cfg: { bladeSlash: false, bladeSlashColor: '#FFFFFF' },
  };
  vm.runInContext(source + highlightSource + `
    globalThis.api = {
      bladeOutlineColor, updateBladeSlash, installBladeSlashHooks, updatePlayerHighlight,
      bladeOutlineExpandMatrix, bladeOutlineMeshBoundsFor, bladeOutlineModelBoundsFor,
      getDepth: () => bladeOutlineDepth,
    };
  `, vm.createContext(context));
  return { api: context.api, cfg: context.cfg, calls, gl, baseVp, armMatrix, meshMatrix, unitMesh, FakeRenderer, FakeGame };
}

let checks = 0;
function check(name, run) {
  run(); checks++;
  console.log('PASS ' + name);
}

check('disabled outline never draws extra hand or item passes', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  const game = new h.FakeGame();
  assert.equal(game.drawHand(), 'hand');
  assert.equal(h.calls.model.length, 1);
  assert.equal(h.calls.mesh.length, 1);
  assert.equal(h.calls.model[0].args[2], h.armMatrix);
  assert.equal(h.calls.mesh[0].args[1], h.meshMatrix);
  assert.equal(h.calls.model[0].args[6].glint, 'item');
  assert.equal(h.calls.mesh[0].args[4].glint, 'item');
});

check('drawHand draws one expanded silhouette pass for the arm and item instead of eight shifted passes', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  h.cfg.bladeSlashColor = '#FF8000';
  const game = new h.FakeGame();
  const armOptions = game.armOptions, meshOptions = game.meshOptions;
  game.drawHand();
  assert.equal(h.calls.model.length, 2, 'one outline pass plus the real arm draw');
  assert.equal(h.calls.mesh.length, 2, 'one outline pass plus the real item draw');
  const armOutline = h.calls.model[0], armReal = h.calls.model[1];
  const itemOutline = h.calls.mesh[0], itemReal = h.calls.mesh[1];
  assert.equal(armOutline.args[0], 'arm');
  assert.equal(armOutline.args[6].overlay.join(','), '1,1,1,1');
  assert.equal(armOutline.args[6].bright, true);
  assert.equal(armOutline.args[6].attach, null);
  assert.equal(armOutline.args[6].glint, undefined);
  assert.notEqual(armOutline.args[2], h.armMatrix);
  assert(armOutline.args[2][0] > 1 && armOutline.args[2][5] > 1 && armOutline.args[2][10] > 1, 'arm matrix expands all axes');
  assert(Math.abs(armOutline.args[2][13] - h.armMatrix[13]) > 1e-6, 'arm expands around its bounding-box center');
  assert.equal(armReal.args[2], h.armMatrix);
  assert.equal(armReal.args[6], armOptions);
  assert.equal(armReal.args[6].glint, 'item');
  assert.equal(armReal.args[6].bright, undefined, 'real draw must not be mutated into a bright pass');
  assert.equal(itemOutline.args[4].color.join(','), '255,255,255,1');
  assert.equal(itemOutline.args[4].glint, undefined);
  assert.notEqual(itemOutline.args[1], h.meshMatrix);
  assert(itemOutline.args[1][0] > 1 && itemOutline.args[1][5] > 1 && itemOutline.args[1][10] > 1, 'item mesh expands around its bounds');
  assert(Math.abs(itemOutline.args[1][12] - (h.meshMatrix[12] - 0.003)) < 1e-6, 'item outline keeps the requested world thickness');
  assert.equal(itemReal.args[1], h.meshMatrix);
  assert.equal(itemReal.args[4], meshOptions);
  assert.equal(itemReal.args[4].glint, 'item');
  assert.equal(itemReal.args[4].color, undefined);
  assert.equal(armOutline.vp, h.baseVp);
  assert.equal(itemOutline.vp, h.baseVp);
  assert.equal(itemReal.vp, h.baseVp);
  const blend = h.calls.blendColors[0];
  assert(Math.abs(blend[0] - 0.5) < 1e-6 && Math.abs(blend[1] - 0.25098) < 1e-3 && blend[2] === 0 && blend[3] === 1);
  assert.equal(h.calls.blend[h.calls.blend.length - 1].join(','), '771,1,771,1');
  assert.equal(h.gl.state.blend, true);
  assert.equal(h.gl.state.depthTest, true);
  assert.equal(h.gl.state.depthMask, true);
  assert.equal(game.renderer.vp, h.baseVp);
});

check('drawHandStack is also outlined and empty hands stay covered', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  h.cfg.bladeSlash = true;
  const game = new h.FakeGame();
  assert.equal(game.drawHandStack(), 'stack');
  assert.equal(h.calls.model.length, 2, 'one outline pass plus the real arm draw');
  assert.equal(h.calls.stack, 1);
});

check('outline hooks install once and offhand/death style state is untouched', () => {
  const h = createHarness();
  h.api.updateBladeSlash();
  const modelHook = h.FakeRenderer.prototype.drawModel;
  const handHook = h.FakeGame.prototype.drawHand;
  h.api.updateBladeSlash();
  assert.equal(h.FakeRenderer.prototype.drawModel, modelHook);
  assert.equal(h.FakeGame.prototype.drawHand, handHook);
  h.cfg.bladeSlash = true;
  const game = new h.FakeGame();
  game.drawHand();
  assert.equal(h.api.getDepth(), 0, 'nested outline depth must return to zero');
});

check('hand outline and player highlight share drawModel without stacking across frames', () => {
  for (const highlightFirst of [false, true]) {
    const { api, cfg, FakeGame, calls } = createHarness();
    const game = new FakeGame();
    const update = now => {
      if (highlightFirst) api.updatePlayerHighlight(now);
      api.updateBladeSlash();
      if (!highlightFirst) api.updatePlayerHighlight(now);
    };
    update(0);
    const installed = game.renderer.drawModel;
    for (let i = 1; i <= 10000; i++) {
      if (i === 5000) cfg.bladeSlash = cfg.playerHighlight = cfg.playerHighlightGlow = true;
      update(i);
      assert.equal(game.renderer.drawModel, installed, 'drawModel changed at frame ' + i);
    }
    const options = { attach: {} };
    assert.equal(game.renderer.drawModel('steve', '@erbium_player_highlight', {}, {}, [1, 1], {}, options), 'model');
    assert.equal(calls.model.length, 1, 'one world model draw');
    assert.equal(calls.model[0].args[6].bright, true);
    assert.equal(calls.model[0].args[6].attach, options.attach);
    assert.equal(options.bright, undefined);
    game.drawHand();
    assert.equal(calls.model.length, 3, 'one world model, one outline arm pass and one real arm draw');
    assert.equal(calls.mesh.length, 2, 'one outline item pass and one real item draw');
  }
});

check('invalid outline colors fall back to white and matrix expansion stays bounded', () => {
  const h = createHarness();
  h.cfg.bladeSlashColor = 'red';
  assert.equal(JSON.stringify(h.api.bladeOutlineColor()), JSON.stringify([1, 1, 1]));
  h.cfg.bladeSlashColor = '#123456';
  assert.equal(JSON.stringify(h.api.bladeOutlineColor()), JSON.stringify([0x12 / 255, 0x34 / 255, 0x56 / 255]));
  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1]);
  const expanded = h.api.bladeOutlineExpandMatrix(identity, { min: [0, 0, 0], max: [1, 1, 1] }, 0.003);
  assert.notEqual(expanded, identity);
  assert(Math.abs(expanded[0] - 1.006) < 1e-6 && Math.abs(expanded[5] - 1.006) < 1e-6 && Math.abs(expanded[10] - 1.006) < 1e-6);
  assert(Math.abs(expanded[12] - 9.997) < 1e-6 && Math.abs(expanded[13] - 19.997) < 1e-6 && Math.abs(expanded[14] - 29.997) < 1e-6);
  assert.equal(h.api.bladeOutlineExpandMatrix(null, null, 0.003), null);
  assert.equal(h.api.bladeOutlineModelBoundsFor(h.FakeRenderer.prototype, 'missing'), null);
  const meshBounds = h.api.bladeOutlineMeshBoundsFor(h.unitMesh);
  assert.deepEqual([...meshBounds.min], [0, 0, 0]);
  assert.deepEqual([...meshBounds.max], [1, 1, 1]);
  const modelBounds = h.api.bladeOutlineModelBoundsFor({ models: { arm: { parts: [{ pivot: [0, 0, 0], boxes: [[0, 0, -2, -10, -2, 4, 12, 4]] }] } } }, 'arm');
  assert.deepEqual([...modelBounds.min], [-0.125, -0.625, -0.125]);
  assert.deepEqual([...modelBounds.max], [0.125, 0.125, 0.125]);
});

console.log('All ' + checks + ' blade outline checks passed.');
