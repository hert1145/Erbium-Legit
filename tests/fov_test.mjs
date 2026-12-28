import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/render/fov.js', import.meta.url), 'utf8');
const context = vm.createContext({ console, cfg: { viewFov: 0 }, window: { game: null } });
vm.runInContext(source + '\nglobalThis.api = { applyViewFov, original: () => viewFovOrig };', context);
const { api } = context;

let checks = 0;
function check(name, run) {
  run(); checks++;
  console.log('PASS ' + name);
}

check('zero leaves the game camera FOV untouched', () => {
  context.window.game = { settings: { fov: 90 } };
  context.cfg.viewFov = 0;
  api.applyViewFov();
  assert.equal(context.window.game.settings.fov, 90);
  assert.equal(api.original(), null);
});

check('positive values override FOV and changing values keeps the original', () => {
  context.window.game = { settings: { fov: 90 } };
  context.cfg.viewFov = 75;
  api.applyViewFov(); api.applyViewFov();
  assert.equal(context.window.game.settings.fov, 75);
  assert.equal(api.original(), 90);
  context.cfg.viewFov = 110;
  api.applyViewFov();
  assert.equal(context.window.game.settings.fov, 110);
  assert.equal(api.original(), 90);
});

check('zero and invalid values restore the original FOV and stop tracking', () => {
  context.window.game = { settings: { fov: 90 } };
  context.cfg.viewFov = 75;
  api.applyViewFov();
  context.cfg.viewFov = 0;
  api.applyViewFov();
  assert.equal(context.window.game.settings.fov, 90);
  assert.equal(api.original(), null);
  context.cfg.viewFov = 120;
  api.applyViewFov();
  context.cfg.viewFov = NaN;
  api.applyViewFov();
  assert.equal(context.window.game.settings.fov, 90);
  assert.equal(api.original(), null);
});

check('missing game or settings fail safely', () => {
  context.window.game = null;
  context.cfg.viewFov = 80;
  api.applyViewFov();
  context.window.game = {};
  api.applyViewFov();
  assert.equal(api.original(), null);
});

console.log('All ' + checks + ' camera FOV adjustment checks passed.');
