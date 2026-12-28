import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/render/renderdistance.js', import.meta.url), 'utf8');

function createHarness() {
  const context = {
    console,
    cfg: { renderDistance: 0 },
    window: { game: null },
  };
  vm.runInContext(source + `
    globalThis.api = { applyRenderDistance, renderDistanceValue };
  `, vm.createContext(context));
  return { context, api: context.api };
}

let checks = 0;
function check(name, run) {
  run(); checks++;
  console.log('PASS ' + name);
}

check('zero leaves the game render distance untouched', () => {
  const h = createHarness();
  assert.doesNotThrow(() => h.api.applyRenderDistance());
  const game = { settings: { renderDist: 8 }, renderer: { renderDist: 8 } };
  h.context.window.game = game;
  h.api.applyRenderDistance();
  assert.equal(game.settings.renderDist, 8);
  assert.equal(game.renderer.renderDist, 8);
});

check('positive value overrides settings and renderer distance and keeps applying it', () => {
  const h = createHarness();
  const game = { settings: { renderDist: 8 }, renderer: { renderDist: 8 } };
  h.context.window.game = game;
  h.context.cfg.renderDistance = 12;
  h.api.applyRenderDistance();
  assert.equal(game.settings.renderDist, 12);
  assert.equal(game.renderer.renderDist, 12);
  game.settings.renderDist = 7;
  game.renderer.renderDist = 7;
  h.api.applyRenderDistance();
  assert.equal(game.settings.renderDist, 12, 'override must win over game auto changes');
  assert.equal(game.renderer.renderDist, 12);
});

check('changing or clearing the value updates and restores the original render distance', () => {
  const h = createHarness();
  const game = { settings: { renderDist: 9 }, renderer: { renderDist: 9 } };
  h.context.window.game = game;
  h.context.cfg.renderDistance = 5;
  h.api.applyRenderDistance();
  assert.equal(game.settings.renderDist, 5);
  h.context.cfg.renderDistance = 14;
  h.api.applyRenderDistance();
  assert.equal(game.settings.renderDist, 14);
  assert.equal(game.renderer.renderDist, 14);
  h.context.cfg.renderDistance = 0;
  h.api.applyRenderDistance();
  assert.equal(game.settings.renderDist, 9, 'zero must restore the original setting');
  assert.equal(game.renderer.renderDist, 9, 'zero must restore the original renderer distance');
});

check('values are rounded and clamped to 1..16, while invalid values restore the default', () => {
  const h = createHarness();
  assert.equal(h.api.renderDistanceValue(), 0);
  h.context.cfg.renderDistance = 99;
  assert.equal(h.api.renderDistanceValue(), 16);
  h.context.cfg.renderDistance = -5;
  assert.equal(h.api.renderDistanceValue(), 0);
  h.context.cfg.renderDistance = 'bad';
  assert.equal(h.api.renderDistanceValue(), 0);
  h.context.cfg.renderDistance = 10.6;
  assert.equal(h.api.renderDistanceValue(), 11);
});

check('a new game captures its own original render distance', () => {
  const h = createHarness();
  const first = { settings: { renderDist: 8 }, renderer: { renderDist: 8 } };
  const second = { settings: { renderDist: 12 }, renderer: { renderDist: 12 } };
  h.context.window.game = first;
  h.context.cfg.renderDistance = 4;
  h.api.applyRenderDistance();
  assert.equal(first.settings.renderDist, 4);
  h.context.window.game = second;
  h.api.applyRenderDistance();
  assert.equal(second.settings.renderDist, 4);
  h.context.cfg.renderDistance = 0;
  h.api.applyRenderDistance();
  assert.equal(second.settings.renderDist, 12);
  assert.equal(second.renderer.renderDist, 12);
});

check('missing game, settings or renderer fail safely', () => {
  const h = createHarness();
  h.context.cfg.renderDistance = 10;
  assert.doesNotThrow(() => h.api.applyRenderDistance());
  h.context.window.game = { settings: { renderDist: 6 } };
  assert.doesNotThrow(() => h.api.applyRenderDistance());
  assert.equal(h.context.window.game.settings.renderDist, 10);
  h.context.window.game = { renderer: { renderDist: 6 } };
  assert.doesNotThrow(() => h.api.applyRenderDistance());
});

console.log('All ' + checks + ' render distance checks passed.');
