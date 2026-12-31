import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/render/playerhighlight.js', import.meta.url), 'utf8');

function createHarness() {
  const calls = { fills: 0, fillColors: [], clears: 0, draws: 0, images: 0, modelCalls: [], gradients: [] };
  const makeContext = () => ({
    imageSmoothingEnabled: true, globalAlpha: 1, fillStyle: '', globalCompositeOperation: '',
    fillRect() { calls.fills++; calls.fillColors.push(String(this.fillStyle).toUpperCase()); },
    setTransform() {}, clearRect() { calls.clears++; },
    save() {}, restore() {}, translate() {}, scale() {},
    beginPath() {}, arc() {}, fill() { calls.draws++; },
    drawImage() { calls.images++; },
    createRadialGradient() {
      const stops = [];
      calls.gradients.push(stops);
      return { addColorStop(offset, color) { stops.push([offset, color]); } };
    },
  });
  const canvases = new Map();
  let created = 0;
  const makeCanvas = id => {
    const context = makeContext();
    return {
      id: id || '', style: {}, dataset: {}, width: 0, height: 0,
      setAttribute() {},
      getContext(kind) { return kind === '2d' ? context : null; },
    };
  };
  const document = {
    hidden: false,
    body: { appendChild(node) { if (node.id) canvases.set(node.id, node); } },
    documentElement: { appendChild(node) { if (node.id) canvases.set(node.id, node); } },
    getElementById(id) { return canvases.get(id) || null; },
    createElement(tag) { assert.equal(tag, 'canvas'); created++; return makeCanvas(); },
  };
  class FakeRenderer {
    drawModel(model, texture, matrix, poses, light, env, options) {
      calls.modelCalls.push({ texture, options });
      return 'drawn';
    }
  }
  const context = {
    console, document,
    window: { game: null, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, Renderer: FakeRenderer },
    cfg: {
      playerHighlight: false,
      playerHighlightPlayerColor: '#FFFFFF',
      playerHighlightTeammateColor: '#55FF55',
      playerHighlightBotColor: '#FFFFFF',
      playerHighlightExcludeSelf: false,
      playerHighlightGlow: false,
    },
    performance: { now: () => 1000 },
  };
  vm.runInContext(source + `
    globalThis.api = {
      playerHighlightActive, playerHighlightGlowActive, playerHighlightTarget, playerHighlightCategory,
      playerHighlightIsBot, playerHighlightIsTeammate, playerHighlightColor, playerHighlightEntityInSight,
      playerHighlightTextureFor, resolvePlayerHighlightTexture, playerHighlightCanvasForSkin,
      installPlayerHighlightHooks, updatePlayerHighlight, drawPlayerHighlightGlows,
      playerHighlightProject, clearPlayerHighlightGlow,
      getGlowCanvas() { return playerHighlightGlowCanvas; },
      reset() {
        playerHighlightCanvasState.player = null; playerHighlightCanvasState.bot = null; playerHighlightCanvasState.teammate = null;
        playerHighlightTextureState.player.owner = null; playerHighlightTextureState.player.color = '';
        playerHighlightTextureState.bot.owner = null; playerHighlightTextureState.bot.color = '';
        playerHighlightTextureState.teammate.owner = null; playerHighlightTextureState.teammate.color = '';
        playerHighlightGlowCanvas = null; playerHighlightGlowCtx = null;
      },
    };
  `, vm.createContext(context));
  return { context, api: context.api, calls, canvases, document, created: () => created };
}

function renderer(created) {
  return {
    entityTex: {},
    gl: { deleteTexture() { created.deleted = (created.deleted || 0) + 1; } },
    tex2D(canvas, flag) {
      created.push({ canvas, flag });
      return { textureId: created.length };
    },
  };
}

let checks = 0;
function check(name, run) {
  run(); checks++;
  console.log('PASS ' + name);
}

check('disabled highlight is inert and does not create a texture', () => {
  const h = createHarness();
  const game = { player: {}, renderer: renderer([]) };
  assert.equal(h.api.playerHighlightActive(), false);
  assert.equal(h.api.resolvePlayerHighlightTexture(game, game.player), null);
  assert.equal(h.api.playerHighlightTextureFor(game), null);
  assert.equal(h.calls.fills, 0);
});

check('enabled highlight builds one full 64x64 white texture for the renderer', () => {
  const h = createHarness();
  h.context.cfg.playerHighlight = true;
  const created = [];
  const game = { player: {}, renderer: renderer(created) };
  const key = h.api.resolvePlayerHighlightTexture(game, game.player);
  assert.equal(key, '@erbium_player_highlight');
  assert.equal(created.length, 1);
  assert.equal(created[0].flag, false);
  assert.deepEqual([created[0].canvas.width, created[0].canvas.height], [64, 64]);
  assert.equal(h.calls.fills, 1);
  assert.deepEqual(h.calls.fillColors, ['#FFFFFF']);
  assert.equal(game.renderer.entityTex[key].textureId, 1);
  assert.equal(h.api.resolvePlayerHighlightTexture(game, game.player), key);
  assert.equal(created.length, 1, 'texture must be reused');
});

check('failed highlight uploads fall back to the normal skin and retry on the next draw', () => {
  const h = createHarness();
  h.context.cfg.playerHighlight = true;
  const game = { player: {}, renderer: renderer([]) };
  const upload = game.renderer.tex2D;
  game.renderer.tex2D = () => null;
  assert.equal(h.api.resolvePlayerHighlightTexture(game, game.player), null);
  game.renderer.tex2D = upload;
  const key = h.api.resolvePlayerHighlightTexture(game, game.player);
  assert.equal(key, '@erbium_player_highlight');
  assert.ok(game.renderer.entityTex[key]);
});

check('players, teammates and bots receive separate customizable colors and textures', () => {
  const h = createHarness();
  h.context.cfg.playerHighlight = true;
  h.context.cfg.playerHighlightPlayerColor = '#12ab34';
  h.context.cfg.playerHighlightTeammateColor = '#00aaff';
  h.context.cfg.playerHighlightBotColor = '#ff8800';
  const created = [];
  const local = { id: 'self' };
  const remote = { id: 'remote', type: 'player' };
  const teammate = { id: 'mate', type: 'player', xzMate: true };
  const teammateBot = { id: 'botmate', type: 'player', xzeBot: {}, xzMate: true };
  const bot = { id: 'bot', type: 'player', xzeBot: { name: 'AI' } };
  const zombie = { id: 'zombie', type: 'zombie' };
  const game = { player: local, renderer: renderer(created) };
  assert.equal(h.api.playerHighlightCategory(game, local), 'player');
  assert.equal(h.api.playerHighlightCategory(game, remote), 'player');
  assert.equal(h.api.playerHighlightCategory(game, teammate), 'teammate');
  assert.equal(h.api.playerHighlightCategory(game, teammateBot), 'teammate');
  assert.equal(h.api.playerHighlightCategory(game, bot), 'bot');
  assert.equal(h.api.playerHighlightIsTeammate(teammate), true);
  assert.equal(h.api.playerHighlightIsBot(teammateBot), true);
  assert.equal(h.api.playerHighlightColor('player'), '#12AB34');
  assert.equal(h.api.playerHighlightColor('teammate'), '#00AAFF');
  assert.equal(h.api.playerHighlightColor('bot'), '#FF8800');
  assert.equal(h.api.resolvePlayerHighlightTexture(game, local), '@erbium_player_highlight');
  assert.equal(h.api.resolvePlayerHighlightTexture(game, remote), '@erbium_player_highlight');
  assert.equal(h.api.resolvePlayerHighlightTexture(game, teammate), '@erbium_player_highlight_teammate');
  assert.equal(h.api.resolvePlayerHighlightTexture(game, teammateBot), '@erbium_player_highlight_teammate');
  assert.equal(h.api.resolvePlayerHighlightTexture(game, bot), '@erbium_player_highlight_bot');
  assert.equal(h.api.resolvePlayerHighlightTexture(game, zombie), null);
  assert.equal(created.length, 3, 'one texture per category, shared across entities of that category');
  assert.ok(game.renderer.entityTex['@erbium_player_highlight']);
  assert.ok(game.renderer.entityTex['@erbium_player_highlight_teammate']);
  assert.ok(game.renderer.entityTex['@erbium_player_highlight_bot']);
  assert.deepEqual(h.calls.fillColors, ['#12AB34', '#00AAFF', '#FF8800']);
});

check('changing a highlight color re-uploads only that category texture and deletes the old one', () => {
  const h = createHarness();
  h.context.cfg.playerHighlight = true;
  const created = [];
  const game = { player: { id: 'self' }, renderer: renderer(created) };
  const bot = { id: 'bot', type: 'player', xzeBot: {} };
  const playerKey = h.api.resolvePlayerHighlightTexture(game, game.player);
  const botKey = h.api.resolvePlayerHighlightTexture(game, bot);
  const firstPlayerTexture = game.renderer.entityTex[playerKey];
  const firstBotTexture = game.renderer.entityTex[botKey];
  h.context.cfg.playerHighlightPlayerColor = '#000000';
  assert.equal(h.api.resolvePlayerHighlightTexture(game, game.player), playerKey);
  assert.equal(created.length, 3);
  assert.notEqual(game.renderer.entityTex[playerKey], firstPlayerTexture);
  assert.equal(game.renderer.entityTex[botKey], firstBotTexture, 'bot texture must stay cached');
  assert.equal(created.deleted, 1);
  h.context.cfg.playerHighlightBotColor = '#ff0000';
  assert.equal(h.api.resolvePlayerHighlightTexture(game, bot), botKey);
  assert.equal(created.length, 4);
  assert.notEqual(game.renderer.entityTex[botKey], firstBotTexture);
  assert.equal(created.deleted, 2);
  assert(h.calls.fillColors.includes('#000000'));
  assert(h.calls.fillColors.includes('#FF0000'));
});

check('exclude self leaves only the local player unhighlighted', () => {
  const h = createHarness();
  h.context.cfg.playerHighlight = true;
  h.context.cfg.playerHighlightExcludeSelf = true;
  const created = [];
  const local = { id: 'self' };
  const remote = { id: 'remote', type: 'player' };
  const bot = { id: 'bot', type: 'player', xzeBot: {} };
  const teammate = { id: 'mate', type: 'player', xzMate: true };
  const game = { player: local, renderer: renderer(created) };
  assert.equal(h.api.playerHighlightTarget(game, local), false);
  assert.equal(h.api.playerHighlightTarget(game, remote), true);
  assert.equal(h.api.playerHighlightTarget(game, teammate), true);
  assert.equal(h.api.playerHighlightTarget(game, bot), true);
  assert.equal(h.api.resolvePlayerHighlightTexture(game, local), null);
  assert.equal(h.api.resolvePlayerHighlightTexture(game, remote), '@erbium_player_highlight');
  assert.equal(h.api.resolvePlayerHighlightTexture(game, teammate), '@erbium_player_highlight_teammate');
  assert.equal(h.api.resolvePlayerHighlightTexture(game, bot), '@erbium_player_highlight_bot');
});

check('new renderer uploads again and the player canvas is shared', () => {
  const h = createHarness();
  h.context.cfg.playerHighlight = true;
  const first = [], second = [];
  const game = { player: {}, renderer: renderer(first) };
  assert.equal(h.api.resolvePlayerHighlightTexture(game, game.player), '@erbium_player_highlight');
  game.renderer = renderer(second);
  assert.equal(h.api.resolvePlayerHighlightTexture(game, game.player), '@erbium_player_highlight');
  assert.equal(first.length, 1);
  assert.equal(second.length, 1);
  assert.equal(h.calls.fills, 1);
});

check('glow overlay uses custom colors, skips excluded self, and hides behind walls', () => {
  const h = createHarness();
  const vp = [0.15, 0, 0, 0, 0, 0.15, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1];
  const local = { id: 'self', pos: [0, 0, 0], h: 1.8 };
  const remote = { id: 'remote', type: 'player', pos: [0, 0, 0], h: 1.8, alive: true };
  const teammate = { id: 'mate', type: 'player', xzMate: true, pos: [0, 0, 0], h: 1.8 };
  const bot = { id: 'bot', type: 'player', xzeBot: {}, pos: [0, 0, 0], h: 1.8 };
  const zombie = { id: 'zombie', type: 'zombie', pos: [0, 0, 0], h: 1.8 };
  const game = { state: 'play', player: local, perspective: 1, renderer: { vp }, entities: [remote, teammate, bot, zombie], ui: {} };
  h.context.window.game = game;
  h.context.cfg.playerHighlight = true;
  h.context.cfg.playerHighlightGlow = true;
  h.context.cfg.playerHighlightExcludeSelf = true;
  h.context.cfg.playerHighlightPlayerColor = '#FF0000';
  h.context.cfg.playerHighlightTeammateColor = '#0000FF';
  h.context.cfg.playerHighlightBotColor = '#00FF00';
  h.api.updatePlayerHighlight(1000);
  let canvas = h.api.getGlowCanvas();
  assert(canvas && canvas.id === 'pe-highlight-glow');
  assert.equal(canvas.style.display, 'block');
  assert.equal(h.calls.draws, 3, 'one cached glow sprite should be built per color');
  assert.equal(h.calls.images, 3, 'remote player, teammate and bot should each receive a glow, not the zombie or excluded self');
  assert.strictEqual(h.calls.gradients[0].some(([, color]) => color.startsWith('rgba(255,0,0,')), true);
  assert.strictEqual(h.calls.gradients[1].some(([, color]) => color.startsWith('rgba(0,0,255,')), true);
  assert.strictEqual(h.calls.gradients[2].some(([, color]) => color.startsWith('rgba(0,255,0,')), true);
  game.raycast = (eye, dir, dist) => ({ t: dist - 1, point: [0, 0, 0] });
  h.api.updatePlayerHighlight(1016);
  assert.equal(canvas.style.display, 'none', 'blocked targets must not glow through walls');
  assert.equal(h.calls.images, 3);
  assert(h.calls.clears > 0);
  assert.equal(h.calls.gradients.length, 3, 'glow sprites must stay cached across frames');
  game.raycast = () => null;
  h.api.updatePlayerHighlight(1032);
  assert.equal(canvas.style.display, 'block', 'visible targets glow again');
  assert.equal(h.calls.images, 6);
  assert.equal(h.calls.draws, 3, 'glow sprites must not be rebuilt');
  h.context.cfg.playerHighlightGlow = false;
  h.api.updatePlayerHighlight(1048);
  assert.equal(canvas.style.display, 'none');
  h.context.cfg.playerHighlightGlow = true;
  h.context.cfg.playerHighlight = false;
  h.api.updatePlayerHighlight(1064);
  assert.equal(canvas.style.display, 'none');
  h.context.cfg.playerHighlight = true;
  h.context.document.hidden = true;
  h.api.updatePlayerHighlight(1080);
  assert.equal(canvas.style.display, 'none');
});

check('line-of-sight test keeps a visible head when the chest is covered', () => {
  const h = createHarness();
  const local = { pos: [0, 0, 0], eye: () => 1.62 };
  const target = { pos: [0, 0, -3], h: 1.8 };
  const game = { player: local, renderer: { camPos: [0, 1.62, 0] }, raycast(eye, dir, dist) { return dir[1] < -0.1 ? { t: dist - 0.2 } : null; } };
  assert.equal(h.api.playerHighlightEntityInSight(game, target), true);
  game.raycast = (eye, dir, dist) => ({ t: dist - 0.2 });
  assert.equal(h.api.playerHighlightEntityInSight(game, target), false);
});

check('drawModel glow hook marks player, teammate and bot textures bright only when enabled', () => {
  const h = createHarness();
  const rendererInstance = new h.context.window.Renderer();
  h.api.installPlayerHighlightHooks();
  const wrapped = h.context.window.Renderer.prototype.drawModel;
  assert.equal(typeof wrapped, 'function');
  const args = ['steve', '@erbium_player_highlight', {}, {}, [1, 1], {}, { attach: {} }];
  h.context.cfg.playerHighlight = true;
  h.context.cfg.playerHighlightGlow = true;
  wrapped.apply(rendererInstance, args);
  assert.equal(h.calls.modelCalls[0].options.bright, true);
  assert.equal(h.calls.modelCalls[0].options.attach, args[6].attach);
  args[1] = '@erbium_player_highlight_teammate';
  wrapped.apply(rendererInstance, args);
  assert.equal(h.calls.modelCalls[1].options.bright, true);
  args[1] = '@erbium_player_highlight_bot';
  wrapped.apply(rendererInstance, args);
  assert.equal(h.calls.modelCalls[2].options.bright, true);
  h.context.cfg.playerHighlightGlow = false;
  wrapped.apply(rendererInstance, args);
  assert.equal(h.calls.modelCalls[3].options.bright, undefined);
  args[1] = '@erbium_player_highlight_teammate';
  wrapped.apply(rendererInstance, args);
  assert.equal(h.calls.modelCalls[4].options.bright, undefined);
  args[1] = '@erbium_player_highlight';
  wrapped.apply(rendererInstance, args);
  assert.equal(h.calls.modelCalls[5].options.bright, undefined);
  h.api.installPlayerHighlightHooks();
  assert.equal(h.context.window.Renderer.prototype.drawModel, wrapped, 'hook must not wrap twice');
});

console.log('All ' + checks + ' player highlight checks passed.');
