import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/legit/horsens.js', import.meta.url), 'utf8');
const aimSource = readFileSync(new URL('../src/legit/aimassist.js', import.meta.url), 'utf8');

function createHarness(extraSource = '') {
  const calls = [];
  const sens = {
    turn(game, source, dx, dy, invertX, invertY) {
      calls.push([game, source, dx, dy, invertX, invertY]);
      return 'turned';
    },
  };
  sens.turn.__modFlag = 'keep';
  const context = {
    console,
    document: { hidden: false },
    performance: { now: () => 1000 },
    cfg: { horizontalSensitivity: 100, aimAssist: false },
    window: { game: null, Sens: sens },
  };
  vm.runInContext(source + extraSource + `
    globalThis.api = {
      updateHorizontalSensitivity, installHorizontalSensitivityHooks, horizontalSensitivityValue,
      updateAimAssist: typeof updateAimAssist === 'function' ? updateAimAssist : null,
    };
  `, vm.createContext(context));
  return { context, api: context.api, calls, sens };
}

function makeGame() {
  const player = { pos: [0, 0, 0], yaw: 0, pitch: 0, dead: false, deathTime: 0, eye: () => 1.62 };
  return {
    state: 'play', player, ui: {},
    entities: [{ id: 'enemy', type: 'player', pos: [0, 0.324, -5], h: 1.8, w: 0.6 }],
    lookDir() { return [0, 0, -1]; },
    raycast: null,
  };
}

let checks = 0;
function check(name, run) {
  run(); checks++;
  console.log('PASS ' + name);
}

check('default 100 leaves horizontal and vertical input unchanged and installs once', () => {
  const h = createHarness();
  const original = h.sens.turn;
  h.api.updateHorizontalSensitivity();
  assert.notEqual(h.sens.turn, original);
  assert.equal(h.sens.turn.__erbiumHorizontalSensitivity, true);
  assert.equal(h.sens.turn.__modFlag, 'keep');
  const installed = h.sens.turn;
  h.api.updateHorizontalSensitivity();
  assert.equal(h.sens.turn, installed, 'hooks must not wrap twice');
  const result = h.sens.turn({}, 'mouse', 100, 40, false, true);
  assert.equal(result, 'turned');
  assert.deepEqual(h.calls.at(-1).slice(1), ['mouse', 100, 40, false, true]);
});

check('changes only horizontal input across mouse, touch and pad sources', () => {
  const h = createHarness();
  h.api.updateHorizontalSensitivity();
  h.context.cfg.horizontalSensitivity = 50;
  for (const source of ['mouse', 'touch', 'pad']) {
    h.sens.turn({}, source, 100, 40, true, false);
    const call = h.calls.at(-1);
    assert.equal(call[1], source);
    assert.equal(call[2], 50, source + ' horizontal input was not scaled');
    assert.equal(call[3], 40, source + ' vertical input must not change');
    assert.equal(call[4], true);
    assert.equal(call[5], false);
  }
  h.context.cfg.horizontalSensitivity = 75;
  h.sens.turn({}, 'mouse', 100, 40, false, false);
  assert.equal(h.calls.at(-1)[2], 75);
  assert.equal(h.calls.at(-1)[3], 40);
});

check('values are clamped to 0..100 percent and invalid values fall back to 100', () => {
  const h = createHarness();
  h.context.cfg.horizontalSensitivity = -5;
  assert.equal(h.api.horizontalSensitivityValue(), 0);
  h.context.cfg.horizontalSensitivity = 500;
  assert.equal(h.api.horizontalSensitivityValue(), 1);
  h.context.cfg.horizontalSensitivity = 0;
  assert.equal(h.api.horizontalSensitivityValue(), 0);
  h.context.cfg.horizontalSensitivity = 'bad';
  assert.equal(h.api.horizontalSensitivityValue(), 1);
  h.context.cfg.horizontalSensitivity = 75.4;
  assert.equal(h.api.horizontalSensitivityValue(), 0.75);
});

check('coexists with the aim damping hook without stacking or losing markers', () => {
  const h = createHarness(aimSource);
  const game = makeGame();
  h.context.window.game = game;
  h.context.cfg.horizontalSensitivity = 50;
  h.context.cfg.aimAssist = true;
  h.api.updateHorizontalSensitivity();
  h.api.updateAimAssist();
  const installed = h.sens.turn;
  h.api.updateHorizontalSensitivity();
  h.api.updateAimAssist();
  assert.equal(h.sens.turn, installed, 'hooks must share Sens.turn without stacking');
  h.api.updateAimAssist();
  h.sens.turn(game, 'mouse', 100, 50, false, false);
  const call = h.calls.at(-1);
  const verticalScale = call[3] / 50;
  assert(verticalScale > 0.9 && verticalScale < 1, 'aim damping should slightly reduce both axes');
  assert(Math.abs(call[2] - 100 * verticalScale * 0.5) < 1e-6, 'horizontal sensitivity must apply on top of damping');
});

console.log('All ' + checks + ' horizontal sensitivity checks passed.');
