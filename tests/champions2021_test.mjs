import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/render/champions2021.js', import.meta.url), 'utf8');

function createHarness() {
  let now = 1000;
  const soundCalls = [];
  const audios = [];
  const canvases = new Map();
  const createdCanvases = [];
  const makeContext = canvas => ({
    canvas,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: '',
    fillStyle: '',
    ops: [],
    setTransform() { },
    clearRect() { this.ops.push({ type: 'clearRect' }); },
    save() { },
    restore() { },
    translate() { },
    scale() { },
    rotate() { },
    beginPath() { },
    moveTo() { },
    lineTo() { },
    closePath() { },
    fill() { },
    createLinearGradient() { return { addColorStop() { } }; },
    drawImage(image) { this.ops.push({ type: 'drawImage', image, alpha: this.globalAlpha, comp: this.globalCompositeOperation }); },
    getImageData(x, y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < data.length; i += 4) { data[i] = 200; data[i + 1] = 100; data[i + 2] = 50; data[i + 3] = 128; }
      return { data, width: w, height: h };
    },
    putImageData() { },
  });
  const makeCanvas = () => {
    const canvas = {
      id: '', style: {}, dataset: {}, width: 0, height: 0, context: null,
      setAttribute() { },
      getContext() { if (!this.context) this.context = makeContext(this); return this.context; },
    };
    createdCanvases.push(canvas);
    return canvas;
  };
  const document = {
    body: { appendChild(node) { if (node.id) canvases.set(node.id, node); } },
    documentElement: { appendChild(node) { if (node.id) canvases.set(node.id, node); } },
    getElementById(id) { return canvases.get(id) || null; },
    createElement(tag) { return tag === 'canvas' ? makeCanvas() : {}; },
  };
  class FakeImage {
    constructor() { this.onload = null; this._src = ''; }
    set src(value) { this._src = value; if (typeof this.onload === 'function') this.onload(); }
    get src() { return this._src; }
  }
  class FakeAudio {
    constructor(src) { this.src = src; this.volume = 1; this.paused = false; this.currentTime = 0; this.events = {}; audios.push(this); }
    addEventListener(type, listener) { (this.events[type] || (this.events[type] = [])).push(listener); }
    play() { this.played = true; return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  const fb = { mark: 0, markKind: 0, bloom: 0, streak: 0, lastKill: 0, shown: 0, pop: 0 };
  const xz = {
    fb,
    sound(name) { soundCalls.push(name); },
    onHitEntity(game, player, target, headshot, damage, killFlag) {
      if (killFlag) {
        fb.mark = now; fb.markKind = 2; fb.shown = now; fb.pop = now;
        fb.streak = fb.lastKill && now - fb.lastKill < 6000 ? fb.streak + 1 : 1;
        fb.lastKill = now;
        xz.sound('kill_' + fb.streak, target.pos, 0.9, 1);
        if (headshot) xz.sound('headshot', target.pos, 0.8, 1);
      } else {
        fb.mark = now; fb.markKind = headshot ? 1 : 0;
        xz.sound(headshot ? 'headshot' : 'hit', target.pos, 0.5, 1);
      }
    },
    vlKillFeedback(game, player, headshot) {
      fb.mark = now; fb.markKind = 2; fb.shown = now; fb.pop = now; fb.streak = 1; fb.lastKill = now;
      xz.sound('kill_1', player.pos, 0.9, 1);
      if (headshot) xz.sound('headshot', player.pos, 0.8, 1);
    },
  };
  const player = { pos: [0, 0, 0], dead: false, deathTime: 0 };
  const game = { state: 'play', player, world: {}, ui: { w: 800, h: 600, screen: null } };
  const context = {
    console,
    document,
    Image: FakeImage,
    Audio: FakeAudio,
    performance: { now: () => now },
    window: { game, XZ: xz, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1 },
    cfg: { champions2021: false },
  };
  vm.runInContext(source + `
    globalThis.api = {
      champions2021GraphicTier, champions2021LayoutAngle, champions2021CenterX, champions2021CenterY,
      champions2021FlashAlpha, champions2021BarTravel, champions2021HaloAngle, champions2021HeroWidth,
      champions2021HeroHeight, champions2021SparksSize, champions2021Sample, champions2021TextureFrameIndex,
      updateChampions2021, champions2021InstallHooks,
      getState: () => ({
        kills: champions2021Kills, lastKill: champions2021LastKill,
        animationStart: champions2021AnimationStart, spin: champions2021SpinDirection,
        overlaySide: champions2021OverlaySide(), effectScale: champions2021Scale(),
        suppressing: champions2021Suppressing, enabled: champions2021WasEnabled,
        textureKeys: Object.keys(CHAMPIONS2021_TEXTURES),
        soundSources: CHAMPIONS2021_SOUND_SOURCES.length,
      }),
      resetState: champions2021ResetState,
    };
  `, vm.createContext(context));
  return {
    api: context.api, context, cfg: context.cfg, window: context.window, game, player, xz, fb,
    document, canvases, createdCanvases, soundCalls, audios,
    setNow(value) { now = value; },
    getNow() { return now; },
    mainCanvas() { return canvases.get('pe-champions2021'); },
  };
}

let checks = 0;
function check(name, run) {
  run();
  checks++;
  console.log('PASS ' + name);
}

check('Champions 2021 timeline matches the source preset timing and layout', () => {
  const h = createHarness();
  const a = h.api;
  assert.equal(a.champions2021GraphicTier(0), 1);
  assert.equal(a.champions2021GraphicTier(4), 4);
  assert.equal(a.champions2021GraphicTier(99), 6);
  assert.equal(a.champions2021LayoutAngle(1, 0), 0);
  assert.equal(a.champions2021LayoutAngle(2, 1), 90);
  assert.deepEqual([a.champions2021LayoutAngle(3, 1), a.champions2021LayoutAngle(3, 2)], [-120, 120]);
  assert.deepEqual([a.champions2021LayoutAngle(4, 3), a.champions2021LayoutAngle(5, 4), a.champions2021LayoutAngle(6, 5)], [180, 144, 180]);
  assert.equal(a.champions2021CenterX(801), 401);
  assert.equal(a.champions2021CenterY(600), 526);
  const start = a.champions2021Sample(0, 1, 1);
  assert.equal(start.visible, true);
  assert.equal(start.alpha, 1);
  assert.equal(start.entryOffsetY, -16);
  assert.equal(start.barScale, 1.6);
  assert.equal(start.barTravel, 0);
  assert.equal(start.barRotation, 0);
  const at100 = a.champions2021Sample(100_000_000, 1, 1);
  assert.equal(at100.entryOffsetY, 0);
  assert(Math.abs(at100.barTravel - 6.975) < 1e-6);
  assert(Math.abs(at100.barScale - (1.6 + (1 - Math.pow(1 - 100 / 180, 3)) * (1 - 1.6))) < 1e-6);
  const at180 = a.champions2021Sample(180_000_000, 1, 1);
  assert.equal(at180.barTravel, 9);
  assert.equal(at180.barScale, 1);
  const tier5Start = a.champions2021Sample(0, 5, 1);
  assert.equal(tier5Start.graphicTier, 5);
  assert.equal(tier5Start.alpha, 0);
  assert.equal(a.champions2021Sample(300_000_000, 5, 1).alpha, 1);
  const spinning = a.champions2021Sample(1_250_000_000, 2, -1);
  assert(spinning.barRotation < 0 && Math.abs(spinning.barRotation) > 90);
  const mirrored = a.champions2021Sample(1_250_000_000, 2, 1);
  assert(Math.abs(spinning.barRotation + mirrored.barRotation) < 1e-6);
  const fade = a.champions2021Sample(2_490_000_000, 1, 1);
  assert(Math.abs(fade.alpha - 0.5) < 1e-6);
  assert.equal(a.champions2021Sample(2_600_000_000, 1, 1).alpha, 0);
  assert.equal(a.champions2021Sample(2_600_000_001, 1, 1).visible, false);
  assert.equal(a.champions2021FlashAlpha(0), 0);
  assert(Math.abs(a.champions2021FlashAlpha(10) - 0.45) < 1e-6);
  assert(Math.abs(a.champions2021FlashAlpha(30) - 0.9) < 1e-6);
  assert.equal(a.champions2021FlashAlpha(80), 0);
  assert.equal(a.champions2021FlashAlpha(500), 0);
  assert.equal(a.champions2021BarTravel(19), 0);
  assert(a.champions2021BarTravel(100) > 0);
  assert.equal(a.champions2021BarTravel(270), 9);
  assert.equal(a.champions2021BarTravel(620), 0);
  assert(Math.abs(a.champions2021HaloAngle(1100) - Math.PI) < 1e-9);
  assert(Math.abs(a.champions2021HeroWidth() - 57.9665) < 0.01);
  assert(Math.abs(a.champions2021HeroHeight() - 64.9224) < 0.01);
  assert(Math.abs(a.champions2021SparksSize() - 138.7485) < 0.01);
  assert.equal(a.champions2021TextureFrameIndex({ interval: 25, frames: 49 }, 1000), 40);
  assert.equal(a.champions2021TextureFrameIndex({ interval: 25, frames: 49 }, 999999), 48);
  assert.equal(a.champions2021TextureFrameIndex({ interval: 25, frames: 49 }, -5), 0);
  assert.equal(h.api.getState().textureKeys.length, 7);
  assert.equal(h.api.getState().soundSources, 5);
});

check('hooks replace original kill feedback and sounds while keeping non-kill hit feedback', () => {
  const h = createHarness();
  const a = h.api;
  h.xz.onHitEntity.__erbiumTargetHud = true;
  h.xz.sound.__erbiumNoFireShake = true;
  h.xz.vlKillFeedback.xze3d = true;
  h.cfg.champions2021 = true;
  h.setNow(2000);
  a.updateChampions2021(2000);
  const hitHook = h.xz.onHitEntity, vlHook = h.xz.vlKillFeedback, soundHook = h.xz.sound;
  assert.equal(hitHook.__erbiumChampions2021, true);
  assert.equal(vlHook.__erbiumChampions2021, true);
  assert.equal(soundHook.__erbiumChampions2021Sound, true);
  assert.equal(hitHook.__erbiumTargetHud, true);
  assert.equal(soundHook.__erbiumNoFireShake, true);
  assert.equal(vlHook.xze3d, true);
  a.updateChampions2021(2000);
  assert.equal(h.xz.onHitEntity, hitHook);
  assert.equal(h.xz.vlKillFeedback, vlHook);
  assert.equal(h.xz.sound, soundHook);
  h.soundCalls.length = 0;
  h.xz.onHitEntity(h.game, h.player, { pos: [1, 0, 1] }, false, 10, true, 'hit');
  assert.deepEqual(h.soundCalls, []);
  assert.equal(h.audios.length, 1);
  assert.equal(h.audios[0].played, true);
  assert(h.audios[0].src.includes('__CHAMPIONS2021_SOUND_1__'));
  assert.equal(h.fb.streak, 0);
  assert.equal(h.fb.shown, 0);
  assert.equal(h.fb.pop, 0);
  assert.equal(h.fb.markKind, 2);
  assert.equal(a.getState().kills, 1);
  assert.equal(a.getState().animationStart, 2000);
  assert(a.getState().spin === 1 || a.getState().spin === -1);
  h.xz.onHitEntity(h.game, h.player, { pos: [1, 0, 1] }, true, 10, false);
  assert.deepEqual(h.soundCalls, ['headshot']);
  assert.equal(a.getState().kills, 1);
  assert.equal(h.audios.length, 1);
  h.setNow(3000);
  h.xz.vlKillFeedback(h.game, h.player, true);
  assert.deepEqual(h.soundCalls, ['headshot']);
  assert.equal(h.audios.length, 2);
  assert(h.audios[1].src.includes('__CHAMPIONS2021_SOUND_2__'));
  assert.equal(a.getState().kills, 2);
  h.setNow(303_002);
  h.xz.onHitEntity(h.game, h.player, { pos: [1, 0, 1] }, false, 10, true, 'hit');
  assert.equal(a.getState().kills, 1);
  assert.equal(h.audios.length, 3);
  assert(h.audios[2].src.includes('__CHAMPIONS2021_SOUND_1__'));
});

check('local death, leaving play and disabling reset the streak, animation and audio', () => {
  const h = createHarness();
  h.cfg.champions2021 = true;
  h.setNow(1000);
  h.api.updateChampions2021(1000);
  h.xz.onHitEntity(h.game, h.player, { pos: [1, 0, 1] }, false, 10, true, 'hit');
  assert.equal(h.api.getState().kills, 1);
  h.player.dead = true;
  h.api.updateChampions2021(1500);
  assert.equal(h.api.getState().kills, 0);
  assert.equal(h.api.getState().animationStart, 0);
  assert.equal(h.audios[0].paused, true);
  h.player.dead = false;
  h.xz.onHitEntity(h.game, h.player, { pos: [1, 0, 1] }, false, 10, true, 'hit');
  assert.equal(h.api.getState().kills, 1);
  h.game.state = 'menu';
  h.api.updateChampions2021(2000);
  assert.equal(h.api.getState().kills, 0);
  h.game.state = 'play';
  h.api.updateChampions2021(2100);
  h.cfg.champions2021 = false;
  h.api.updateChampions2021(2200);
  assert.equal(h.api.getState().enabled, false);
  assert.equal(h.api.getState().kills, 0);
  h.soundCalls.length = 0;
  h.fb.shown = 0;
  h.xz.onHitEntity(h.game, h.player, { pos: [1, 0, 1] }, false, 10, true, 'hit');
  assert.deepEqual(h.soundCalls, ['kill_1']);
  assert(h.fb.shown > 0);
});

check('size slider clamps scale and HUD editor renders a movable preview', () => {
  const h = createHarness();
  assert.equal(h.api.getState().effectScale, 1);
  assert.equal(h.api.getState().overlaySide, 256);
  h.cfg.champions2021Size = 50;
  assert.equal(h.api.getState().effectScale, 0.5);
  assert.equal(h.api.getState().overlaySide, 160);
  h.cfg.champions2021Size = 200;
  assert.equal(h.api.getState().effectScale, 2);
  assert.equal(h.api.getState().overlaySide, 512);
  h.cfg.champions2021Size = 0;
  assert.equal(h.api.getState().effectScale, 0.5);
  h.cfg.champions2021Size = 999;
  assert.equal(h.api.getState().effectScale, 2);
  h.cfg.champions2021Size = 'bad';
  assert.equal(h.api.getState().effectScale, 1);
  h.cfg.champions2021Size = 200;
  h.window.riseHudEditor = { handles: new Map(), selected: 'champions' };
  h.api.updateChampions2021(5000);
  const canvas = h.mainCanvas();
  assert(canvas, 'HUD editor preview canvas was not created');
  assert.equal(canvas.style.display, 'block');
  assert.equal(canvas.style.width, '512px');
  assert(canvas.getContext('2d').ops.some(op => op.type === 'drawImage'), 'preview did not render');
  canvas.style.left = '123px';
  canvas.style.top = '456px';
  h.api.updateChampions2021(5100);
  assert.equal(canvas.style.left, '123px');
  assert.equal(canvas.style.top, '456px');
});

check('rendering draws the layered emblem, bars, particles, halo and top-tier sparks', () => {
  const h = createHarness();
  h.cfg.champions2021 = true;
  h.setNow(5000);
  h.api.updateChampions2021(5000);
  h.xz.onHitEntity(h.game, h.player, { pos: [1, 0, 1] }, false, 10, true, 'hit');
  h.api.updateChampions2021(5000);
  const canvas = h.mainCanvas();
  assert(canvas, 'overlay canvas was not created');
  assert.equal(canvas.style.display, 'block');
  const context = canvas.getContext('2d');
  const firstDraws = context.ops.filter(op => op.type === 'drawImage');
  assert(firstDraws.length >= 6, 'frame, emblem, base particles and hero should draw');
  assert(firstDraws.some(op => op.comp === 'source-over'));
  context.ops.length = 0;
  h.setNow(5001);
  h.xz.onHitEntity(h.game, h.player, { pos: [1, 0, 1] }, false, 10, true, 'hit');
  h.setNow(5002);
  h.xz.onHitEntity(h.game, h.player, { pos: [1, 0, 1] }, false, 10, true, 'hit');
  h.setNow(5003);
  h.xz.onHitEntity(h.game, h.player, { pos: [1, 0, 1] }, false, 10, true, 'hit');
  h.setNow(5004);
  h.xz.onHitEntity(h.game, h.player, { pos: [1, 0, 1] }, false, 10, true, 'hit');
  assert.equal(h.api.getState().kills, 5);
  h.setNow(5304);
  context.ops.length = 0;
  h.api.updateChampions2021(5304);
  const topDraws = context.ops.filter(op => op.type === 'drawImage');
  assert(topDraws.some(op => op.comp === 'lighter'), 'tier five must draw additive sparks');
  assert(topDraws.some(op => op.comp === 'source-over'));
  context.ops.length = 0;
  h.setNow(5304 + 2601);
  h.api.updateChampions2021(5304 + 2601);
  assert.equal(canvas.style.display, 'none');
  assert.equal(h.api.getState().animationStart, 0);
  assert(context.ops.some(op => op.type === 'clearRect'));
});

console.log('All ' + checks + ' Champions 2021 checks passed.');
