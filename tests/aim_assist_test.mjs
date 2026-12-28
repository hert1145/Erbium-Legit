import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/legit/aimassist.js', import.meta.url), 'utf8');

function createHarness() {
  const calls = { turn: [] };
  const sens = {
    turn(game, source, dx, dy, invertX, invertY) {
      calls.turn.push([game, source, dx, dy, invertX, invertY]);
      return 'turned';
    },
  };
  sens.turn.__modFlag = 'keep';
  const context = {
    console,
    performance: { now: () => 1000 },
    document: { hidden: false },
    cfg: { aimAssist: false },
    window: { game: null, Sens: sens },
  };
  vm.runInContext(source + `
    globalThis.api = {
      updateAimAssist, installAimAssistHooks, aimAssistTargetWeight, aimAssistReady,
    };
  `, vm.createContext(context));
  return { context, api: context.api, calls, sens };
}

function makeGame(entities = []) {
  const player = { pos: [0, 0, 0], yaw: 0, pitch: 0, dead: false, deathTime: 0, eye: () => 1.62 };
  return {
    state: 'play',
    player,
    ui: {},
    entities,
    lookDir() {
      const cos = Math.cos(player.pitch);
      return [-Math.sin(player.yaw) * cos, Math.sin(player.pitch), -Math.cos(player.yaw) * cos];
    },
    raycast: null,
  };
}

let checks = 0;
function check(name, run) {
  run(); checks++;
  console.log('PASS ' + name);
}

check('disabled aim assist keeps input transparent and installs once', () => {
  const h = createHarness();
  const original = h.sens.turn;
  h.api.updateAimAssist();
  assert.notEqual(h.sens.turn, original);
  assert.equal(h.sens.turn.__erbiumAimAssist, true);
  assert.equal(h.sens.turn.__modFlag, 'keep');
  const installed = h.sens.turn;
  h.api.updateAimAssist();
  assert.equal(h.sens.turn, installed, 'hooks must not wrap twice');
  const game = makeGame([{ id: 'enemy', type: 'player', pos: [0, 0.324, -5], h: 1.8 }]);
  h.context.window.game = game;
  h.api.updateAimAssist();
  const result = h.sens.turn(game, 'mouse', 100, 50, false, false);
  assert.equal(result, 'turned');
  assert.deepEqual(h.calls.turn.at(-1).slice(2, 4), [100, 50]);
});

check('nearby enemy slows mouse movement by a small damping factor', () => {
  const h = createHarness();
  h.context.cfg.aimAssist = true;
  h.api.updateAimAssist();
  const enemy = { id: 'enemy', type: 'player', pos: [0, 0.324, -5], h: 1.8, w: 0.6 };
  const game = makeGame([enemy]);
  h.context.window.game = game;
  const weight = h.api.updateAimAssist();
  assert(weight > 0.95, 'crosshair on target should have near-full damping weight');
  h.sens.turn(game, 'mouse', 100, 50, false, true);
  const args = h.calls.turn.at(-1);
  assert.equal(args[0], game);
  assert.equal(args[1], 'mouse');
  assert.equal(args[4], false);
  assert.equal(args[5], true);
  const scaleX = args[2] / 100, scaleY = args[3] / 50;
  assert.equal(scaleX, scaleY, 'horizontal and vertical damping must match');
  assert(scaleX < 1 && scaleX >= 0.92 - 1e-6, 'damping must be present but small');
  assert.equal(game.player.yaw, 0, 'aim assist must not snap yaw automatically');
  assert.equal(game.player.pitch, 0, 'aim assist must not snap pitch automatically');
});

check('bots are assisted and teammates, dead, invisible and out-of-cone targets are ignored', () => {
  const h = createHarness();
  h.context.cfg.aimAssist = true;
  h.api.updateAimAssist();
  const cases = [
    [{ id: 'bot', type: 'player', xzeBot: {}, pos: [0, 0.324, -5], h: 1.8 }, true],
    [{ id: 'mate', type: 'player', xzMate: true, pos: [0, 0.324, -5], h: 1.8 }, false],
    [{ id: 'dead', type: 'player', dead: true, pos: [0, 0.324, -5], h: 1.8 }, false],
    [{ id: 'hidden', type: 'player', invisible: true, pos: [0, 0.324, -5], h: 1.8 }, false],
    [{ id: 'far-x', type: 'player', pos: [6, 0.324, -5], h: 1.8 }, false],
    [{ id: 'distant', type: 'player', pos: [0, 0.324, -80], h: 1.8 }, false],
  ];
  for (const [entity, expected] of cases) {
    const game = makeGame([entity]);
    h.context.window.game = game;
    const weight = h.api.updateAimAssist();
    assert.equal(weight > 0, expected, entity.id + ' damping expectation');
    h.sens.turn(game, 'mouse', 100, 100, false, false);
    const dx = h.calls.turn.at(-1)[2];
    assert.equal(dx < 100, expected, entity.id + ' input scaling');
  }
});

check('wall occlusion hides target damping and removing target clears weight', () => {
  const h = createHarness();
  h.context.cfg.aimAssist = true;
  h.api.updateAimAssist();
  const enemy = { id: 'enemy', type: 'player', pos: [0, 0.324, -5], h: 1.8 };
  const game = makeGame([enemy]);
  game.raycast = (eye, dir, dist) => ({ t: 1, point: [eye[0], eye[1], eye[2] - 1] });
  h.context.window.game = game;
  assert.equal(h.api.updateAimAssist(), 0, 'target behind a wall must not damp');
  h.sens.turn(game, 'mouse', 100, 50, false, false);
  assert.deepEqual(h.calls.turn.at(-1).slice(2, 4), [100, 50]);
  game.raycast = () => null;
  assert(h.api.updateAimAssist() > 0, 'visible target should damp');
  game.entities.length = 0;
  assert.equal(h.api.updateAimAssist(), 0, 'removing target clears damping');
  h.sens.turn(game, 'mouse', 100, 50, false, false);
  assert.deepEqual(h.calls.turn.at(-1).slice(2, 4), [100, 50]);
});

check('paused, menu, hidden and dead states never damp input', () => {
  const h = createHarness();
  h.context.cfg.aimAssist = true;
  h.api.updateAimAssist();
  const enemy = { id: 'enemy', type: 'player', pos: [0, 0.324, -5], h: 1.8 };
  const game = makeGame([enemy]);
  h.context.window.game = game;
  for (const mutate of [
    g => { g.state = 'title'; },
    g => { g.state = 'play'; g.ui.screen = {}; },
    g => { g.ui.screen = null; g.player.dead = true; },
    g => { g.player.dead = false; h.context.document.hidden = true; },
  ]) {
    mutate(game);
    assert.equal(h.api.updateAimAssist(), 0);
  }
});

console.log('All ' + checks + ' aim assist checks passed.');
