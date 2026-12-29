import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/render/performance.js', import.meta.url), 'utf8');

function makeGame(overrides = {}) {
  const game = {
    settings: { renderDist: 8, shaders: 2, clouds: true, graphics: 'fancy', ...(overrides.settings || {}) },
    renderer: { renderDist: 8, resScale: 1, showClouds: true, ...(overrides.renderer || {}) },
    sizeCalls: 0,
    graphicsCalls: 0,
    sizeCanvas() { this.sizeCalls++; },
    graphicsChanged() { this.graphicsCalls++; },
  };
  return game;
}

function createHarness(game = makeGame()) {
  const context = {
    console,
    cfg: { performanceBoost: false },
    window: { game },
  };
  vm.runInContext(source + `
    globalThis.api = { applyPerformanceBoost };
  `, vm.createContext(context));
  return { context, api: context.api, game };
}

let checks = 0;
function check(name, run) {
  run(); checks++;
  console.log('PASS ' + name);
}

check('disabled performs no optimization and does not resize the canvas', () => {
  const h = createHarness();
  h.api.applyPerformanceBoost();
  assert.equal(h.game.settings.renderDist, 8);
  assert.equal(h.game.renderer.renderDist, 8);
  assert.equal(h.game.renderer.resScale, 1);
  assert.equal(h.game.renderer.showClouds, true);
  assert.equal(h.game.settings.shaders, 2);
  assert.equal(h.game.settings.graphics, 'fancy');
  assert.equal(h.game.sizeCalls, 0);
});

check('enabled aggressively optimizes game rendering settings', () => {
  const h = createHarness();
  h.context.cfg.performanceBoost = true;
  h.api.applyPerformanceBoost();
  assert.equal(h.game.settings.renderDist, 3);
  assert.equal(h.game.renderer.renderDist, 3);
  assert.equal(h.game.settings.shaders, 0);
  assert.equal(h.game.settings.clouds, false);
  assert.equal(h.game.settings.graphics, 'fast');
  assert.equal(h.game.renderer.showClouds, false);
  assert.equal(h.game.renderer.resScale, 0.5);
  assert.equal(h.game.sizeCalls, 1, 'halving resolution should resize the canvas');
  assert.equal(h.game.graphicsCalls, 1, 'fast graphics should notify the game');
});

check('optimization is kept active when game values change', () => {
  const h = createHarness();
  h.context.cfg.performanceBoost = true;
  h.api.applyPerformanceBoost();
  h.game.settings.renderDist = 10;
  h.game.renderer.renderDist = 10;
  h.game.settings.shaders = 3;
  h.game.settings.graphics = 'fancy';
  h.game.settings.clouds = true;
  h.game.renderer.showClouds = true;
  h.game.renderer.resScale = 1;
  h.api.applyPerformanceBoost();
  assert.equal(h.game.settings.renderDist, 3);
  assert.equal(h.game.renderer.renderDist, 3);
  assert.equal(h.game.settings.shaders, 0);
  assert.equal(h.game.settings.graphics, 'fast');
  assert.equal(h.game.settings.clouds, false);
  assert.equal(h.game.renderer.showClouds, false);
  assert.equal(h.game.renderer.resScale, 0.5);
  assert(h.game.sizeCalls >= 2);
});

check('disabling restores original game settings and canvas resolution', () => {
  const h = createHarness();
  h.context.cfg.performanceBoost = true;
  h.api.applyPerformanceBoost();
  const sizes = h.game.sizeCalls, graphics = h.game.graphicsCalls;
  h.context.cfg.performanceBoost = false;
  h.api.applyPerformanceBoost();
  assert.equal(h.game.settings.renderDist, 8);
  assert.equal(h.game.renderer.renderDist, 8);
  assert.equal(h.game.settings.shaders, 2);
  assert.equal(h.game.settings.clouds, true);
  assert.equal(h.game.settings.graphics, 'fancy');
  assert.equal(h.game.renderer.showClouds, true);
  assert.equal(h.game.renderer.resScale, 1);
  assert.equal(h.game.sizeCalls, sizes + 1);
  assert.equal(h.game.graphicsCalls, graphics + 1);
});

check('lower original settings are preserved and never increased', () => {
  const game = makeGame({
    settings: { renderDist: 2, shaders: 0, clouds: false, graphics: 'fast' },
    renderer: { renderDist: 2, resScale: 0.4, showClouds: false },
  });
  const h = createHarness(game);
  h.context.cfg.performanceBoost = true;
  h.api.applyPerformanceBoost();
  assert.equal(h.game.settings.renderDist, 2);
  assert.equal(h.game.renderer.renderDist, 2);
  assert.equal(h.game.renderer.resScale, 0.4);
  assert.equal(h.game.sizeCalls, 0);
  assert.equal(h.game.graphicsCalls, 0);
  h.context.cfg.performanceBoost = false;
  h.api.applyPerformanceBoost();
  assert.equal(h.game.settings.renderDist, 2);
  assert.equal(h.game.renderer.resScale, 0.4);
  assert.equal(h.game.settings.graphics, 'fast');
  assert.equal(h.game.sizeCalls, 0);
});

check('a new game captures its own original settings and missing fields fail safely', () => {
  const h = createHarness();
  h.context.cfg.performanceBoost = true;
  h.api.applyPerformanceBoost();
  const next = makeGame({ settings: { renderDist: 12, shaders: 1 }, renderer: { renderDist: 12, resScale: 0.75 } });
  h.context.window.game = next;
  h.api.applyPerformanceBoost();
  assert.equal(next.settings.renderDist, 3);
  assert.equal(next.renderer.renderDist, 3);
  assert.equal(next.renderer.resScale, 0.5);
  h.context.cfg.performanceBoost = false;
  h.api.applyPerformanceBoost();
  assert.equal(next.settings.renderDist, 12);
  assert.equal(next.renderer.renderDist, 12);
  assert.equal(next.renderer.resScale, 0.75);
  h.context.window.game = null;
  assert.doesNotThrow(() => h.api.applyPerformanceBoost());
  h.context.window.game = { settings: {} };
  assert.doesNotThrow(() => h.api.applyPerformanceBoost());
});

console.log('All ' + checks + ' performance boost checks passed.');
