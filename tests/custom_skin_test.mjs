import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/render/customskin.js', import.meta.url), 'utf8');
const RAW_KEY = 'data:image/png;base64,ORIGINAL';
const NORMALIZED = 'data:image/png;base64,NORMALIZED';
const store = new Map();
const normalizedCalls = [];
let imageDims = { width: 64, height: 64, bad: false };
const saveCalls = [];
const ctx = {
  console,
  cfg: { customSkin: false, customSkinSlim: 'Classic' },
  localStorage: {
    getItem: key => store.has(key) ? store.get(key) : null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
  },
  message: value => value,
  localError: error => error.message,
  save: () => { saveCalls.push(1); return true; },
  syncChecks: () => {},
  toast: () => {},
  window: {},
  Image: class {
    constructor() { this.onload = null; this.onerror = null; this._src = ''; }
    set src(value) {
      this._src = value;
      Promise.resolve().then(() => {
        if (imageDims.bad) { if (this.onerror) this.onerror(); return; }
        this.naturalWidth = imageDims.width; this.naturalHeight = imageDims.height;
        if (this.onload) this.onload();
      });
    }
    get src() { return this._src; }
  },
  Skins: {
    normalize(image) {
      normalizedCalls.push([image.naturalWidth, image.naturalHeight]);
      return { width: 64, height: 64, toDataURL: () => NORMALIZED };
    },
    texOf() { return 'orig-tex'; },
    modelOf() { return 'orig-model'; },
    armOf() { return 'orig-arm'; },
  },
};
vm.runInContext(source + `
  globalThis.api = {
    applyCustomSkinData, loadSavedCustomSkin, handleCustomSkinFile, clearCustomSkin, initCustomSkin,
    onCustomSkinToggle, pickCustomSkinFile, resolveCustomSkinTexture, resolveCustomSkinModel, resolveCustomSkinArm,
    ensureCustomSlimModels, installCustomSkinHooks, customSkinActive,
    setCanvas(value) { customSkinCanvas = value; customSkinTextureOwner = null; },
    getCanvas() { return customSkinCanvas; },
  };
`, vm.createContext(ctx));
const api = ctx.api;

let checks = 0;
async function check(name, run) {
  await run(); checks++;
  console.log('PASS ' + name);
}

await check('a 64x64 Minecraft PNG is normalized and stored locally', async () => {
  imageDims = { width: 64, height: 64, bad: false };
  const canvas = await api.applyCustomSkinData(RAW_KEY);
  assert.equal(canvas.width, 64);
  assert.deepEqual(normalizedCalls, [[64, 64]]);
  assert.equal(store.get('erbium_custom_skin_v1'), NORMALIZED);
  ctx.cfg.customSkin = true;
  assert.equal(api.customSkinActive(), true);
});

await check('legacy 64x32 skins are accepted and wrong dimensions are rejected', async () => {
  imageDims = { width: 64, height: 32, bad: false };
  await api.applyCustomSkinData(RAW_KEY);
  assert.deepEqual(normalizedCalls[normalizedCalls.length - 1], [64, 32]);
  imageDims = { width: 32, height: 32, bad: false };
  await assert.rejects(api.applyCustomSkinData(RAW_KEY), /Custom skin image must be 64x64 or 64x32 PNG/);
  imageDims = { width: 64, height: 64, bad: true };
  await assert.rejects(api.applyCustomSkinData(RAW_KEY), /Invalid custom skin image/);
  imageDims = { width: 64, height: 64, bad: false };
});

await check('saved skins reload from storage and invalid saved data is discarded', async () => {
  api.setCanvas(null);
  const loaded = await api.loadSavedCustomSkin();
  assert.equal(loaded, true);
  assert(api.getCanvas());
  api.clearCustomSkin();
  store.set('erbium_custom_skin_v1', 'data:image/png;base64,BAD');
  imageDims = { width: 64, height: 64, bad: true };
  assert.equal(await api.loadSavedCustomSkin(), false);
  assert.equal(store.has('erbium_custom_skin_v1'), false);
  imageDims = { width: 64, height: 64, bad: false };
  await api.applyCustomSkinData(RAW_KEY);
  ctx.cfg.customSkin = true;
});

await check('texture, model and slim arm resolve only for the local player', async () => {
  const created = [];
  const renderer = {
    entityTex: {},
    gl: { deleteTexture() {} },
    tex2D(canvas, flag) { created.push([canvas.width, canvas.height, flag]); return { id: created.length }; },
    models: {
      steve: { parts: [
        { name: 'head', pivot: [0, 0, 0], boxes: [[0, 0, -4, 0, -4, 8, 8, 8]] },
        { name: 'rarm', pivot: [0, 0, 0], boxes: [] },
        { name: 'larm', pivot: [0, 0, 0], boxes: [] },
        { name: 'body', pivot: [0, 0, 0], boxes: [], rotX: 1 },
      ] },
    },
    makeModelPart(boxes, width, height) { return { boxes, width, height }; },
  };
  const game = { renderer, player: { id: 'self' }, other: { id: 'other' } };
  assert.equal(api.resolveCustomSkinTexture(game, game.other), null);
  assert.equal(api.resolveCustomSkinTexture(game, game.player), '@erbium_custom_skin');
  assert.deepEqual(created, [[64, 64, false]]);
  assert.equal(api.resolveCustomSkinTexture(game, game.player), '@erbium_custom_skin');
  assert.equal(created.length, 1);
  assert.equal(api.resolveCustomSkinModel(game, game.other), null);
  assert.equal(api.resolveCustomSkinModel(game, game.player), 'steve');
  assert.equal(api.resolveCustomSkinArm(game, true), 'arm_left');
  assert.equal(api.resolveCustomSkinArm(game, false), 'arm');
  ctx.cfg.customSkinSlim = 'Slim';
  assert.equal(api.resolveCustomSkinModel(game, game.player), 'steve_slim');
  assert.equal(renderer.models.steve_slim.parts.length, 4);
  assert.equal(renderer.models.arm_slim.parts[0].boxes.length, 2);
  assert.equal(renderer.models.arm_left_slim.parts[0].boxes.length, 2);
  assert.equal(api.resolveCustomSkinArm(game, true), 'arm_left_slim');
  assert.equal(api.resolveCustomSkinArm(game, false), 'arm_slim');
  ctx.cfg.customSkin = false;
  assert.equal(api.resolveCustomSkinTexture(game, game.player), null);
  assert.equal(api.resolveCustomSkinModel(game, game.player), null);
  assert.equal(api.resolveCustomSkinArm(game, true), null);
  ctx.cfg.customSkin = true;
  ctx.cfg.customSkinSlim = 'Classic';
});

await check('Skins hooks return the local texture/model/arm while preserving other players', async () => {
  const calls = [];
  const gameSkins = ctx.Skins;
  gameSkins.texOf = function (game, entity) { calls.push(['tex', entity.id]); return 'orig-tex'; };
  gameSkins.modelOf = function (game, entity) { calls.push(['model', entity.id]); return 'orig-model'; };
  gameSkins.armOf = function (game, left) { calls.push(['arm', left]); return 'orig-arm'; };
  ctx.window.XZ = { fpArms() { calls.push(['fp']); return 'potato_fp_arms'; } };
  const renderer = {
    entityTex: {}, gl: { deleteTexture() {} },
    tex2D() { return { id: 1 }; },
    models: { steve: { parts: [{ name: 'head', pivot: [0, 0, 0], boxes: [] }, { name: 'rarm', pivot: [0, 0, 0], boxes: [] }, { name: 'larm', pivot: [0, 0, 0], boxes: [] }] } },
    makeModelPart(boxes) { return { boxes }; },
  };
  const game = { renderer, player: { id: 'self' }, other: { id: 'other' } };
  assert.equal(api.installCustomSkinHooks(), true);
  const installedTex = gameSkins.texOf;
  api.installCustomSkinHooks();
  assert.equal(gameSkins.texOf, installedTex, 'hooks must not wrap twice');
  assert.equal(gameSkins.texOf(game, game.player), '@erbium_custom_skin');
  assert.equal(gameSkins.texOf(game, game.other), 'orig-tex');
  const previous = renderer.entityTex['@erbium_custom_skin'];
  const deleted = [];
  renderer.gl.deleteTexture = texture => deleted.push(texture);
  await api.applyCustomSkinData(RAW_KEY);
  renderer.tex2D = () => null;
  assert.equal(gameSkins.texOf(game, game.player), 'orig-tex', 'an empty texture must fall back to the game skin');
  assert.deepEqual(deleted, [], 'keep the old texture until the replacement is ready');
  renderer.tex2D = () => ({ id: 2 });
  assert.equal(gameSkins.texOf(game, game.player), '@erbium_custom_skin');
  assert.equal(renderer.entityTex['@erbium_custom_skin'].id, 2);
  assert.deepEqual(deleted, [previous]);
  assert.equal(gameSkins.modelOf(game, game.player), 'steve');
  assert.equal(gameSkins.modelOf(game, game.other), 'orig-model');
  assert.equal(gameSkins.armOf(game, true), 'arm_left');
  assert.equal(gameSkins.armOf(game, false), 'arm');
  assert.equal(ctx.window.XZ.fpArms(renderer), null, 'custom skin must bypass the game first-person arm texture');
  ctx.cfg.customSkinSlim = 'Slim';
  assert.equal(gameSkins.modelOf(game, game.player), 'steve_slim');
  assert.equal(gameSkins.armOf(game, true), 'arm_left_slim');
  assert.equal(gameSkins.armOf(game, false), 'arm_slim');
  ctx.cfg.customSkin = false;
  assert.equal(gameSkins.texOf(game, game.player), 'orig-tex');
  assert.equal(ctx.window.XZ.fpArms(renderer), 'potato_fp_arms', 'custom skin off must restore the game first-person arm texture');
  ctx.cfg.customSkin = true;
  api.clearCustomSkin();
  assert.equal(ctx.cfg.customSkin, false);
  assert.equal(store.has('erbium_custom_skin_v1'), false);
  assert.equal(api.getCanvas(), null);
  assert.equal(gameSkins.texOf(game, game.player), 'orig-tex');
  assert.equal(ctx.window.XZ.fpArms(renderer), 'potato_fp_arms');
  assert(saveCalls.length >= 2, 'loading/clearing should sync saved settings');
});

console.log('All ' + checks + ' custom skin checks passed.');
