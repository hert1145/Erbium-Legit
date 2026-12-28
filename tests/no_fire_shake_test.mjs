import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/render/noshake.js', import.meta.url), 'utf8');

function createHarness(withOnFired = true) {
  const calls = { fireSound: [], kick: [], shake: [], onFired: [] };
  const xz = {
    fireSoundOf(item) { calls.fireSound.push(item); return { name: 'fire_rifle', item }; },
    kick(value) { calls.kick.push(value); return 'kick-result'; },
    shake(value) { calls.shake.push(value); return 'shake-result'; },
  };
  if (withOnFired) xz.onFired = function (game, player, item) { calls.onFired.push([game, player, item]); return 'fired-result'; };
  const context = {
    console,
    cfg: { noFireShake: false },
    window: { XZ: xz },
    performance: { now: () => 1000 },
  };
  vm.runInContext(source + `
    globalThis.api = { updateNoFireShake, installNoFireShakeHooks, noFireShakeMark, noFireShakeSuppress };
  `, vm.createContext(context));
  return { context, api: context.api, calls, xz };
}

function fire(h, item = { id: 'gun' }, game = { state: 'play' }, player = { name: 'self' }) {
  const sound = h.context.window.XZ.fireSoundOf(item);
  const kick = h.context.window.XZ.kick(6);
  const shake = h.context.window.XZ.shake(2);
  const fired = h.context.window.XZ.onFired ? h.context.window.XZ.onFired(game, player, item) : undefined;
  return { sound, kick, shake, fired };
}

let checks = 0;
async function check(name, run) {
  await run(); checks++;
  console.log('PASS ' + name);
}

await check('disabled hooks remain transparent and preserve return values', () => {
  const h = createHarness();
  const original = { fireSoundOf: h.xz.fireSoundOf, kick: h.xz.kick, shake: h.xz.shake, onFired: h.xz.onFired };
  h.xz.kick.__modFlag = 'keep';
  h.api.updateNoFireShake();
  assert.notEqual(h.xz.fireSoundOf, original.fireSoundOf);
  assert.notEqual(h.xz.kick, original.kick);
  assert.notEqual(h.xz.shake, original.shake);
  assert.notEqual(h.xz.onFired, original.onFired);
  assert.equal(h.xz.kick.__modFlag, 'keep', 'mod markers must be preserved');
  assert.equal(h.xz.kick.__erbiumNoFireShake, true);
  const installed = h.xz.kick;
  h.api.updateNoFireShake();
  assert.equal(h.xz.kick, installed, 'hooks must not wrap twice');
  const result = fire(h);
  assert.equal(result.sound.name, 'fire_rifle');
  assert.equal(result.kick, 'kick-result');
  assert.equal(result.shake, 'shake-result');
  assert.equal(result.fired, 'fired-result');
  assert.deepEqual(h.calls.kick, [6]);
  assert.deepEqual(h.calls.shake, [2]);
  assert.equal(h.calls.onFired.length, 1);
});

await check('enabled removes firing shake while keeping recoil kick and other shakes', () => {
  const h = createHarness();
  h.api.updateNoFireShake();
  h.context.cfg.noFireShake = true;
  const result = fire(h);
  assert.equal(result.sound.name, 'fire_rifle');
  assert.equal(result.kick, 'kick-result');
  assert.equal(result.fired, 'fired-result');
  assert.deepEqual(h.calls.kick, [6], 'recoil kick must still be applied unchanged');
  assert.deepEqual(h.calls.shake, [], 'firing shake must be suppressed');
  assert.equal(h.calls.onFired.length, 1);
  h.xz.shake(0.35);
  assert.deepEqual(h.calls.shake, [0.35], 'non-firing shake such as knife or explosion still works');
});

await check('multiple synchronous shots are all covered and recoil is preserved', () => {
  const h = createHarness();
  h.api.updateNoFireShake();
  h.context.cfg.noFireShake = true;
  fire(h, { id: 'gun1' });
  fire(h, { id: 'gun2' });
  fire(h, { id: 'gun3' });
  assert.deepEqual(h.calls.kick, [6, 6, 6]);
  assert.deepEqual(h.calls.shake, []);
  assert.deepEqual(h.calls.fireSound.map(item => item.id), ['gun1', 'gun2', 'gun3']);
  assert.equal(h.calls.onFired.length, 3);
});

await check('weapons without firing shake do not suppress the next unrelated shake', () => {
  const h = createHarness();
  h.api.updateNoFireShake();
  h.context.cfg.noFireShake = true;
  h.xz.fireSoundOf({ id: 'shotgun' });
  h.xz.kick(8);
  assert.deepEqual(h.calls.kick, [8]);
  h.xz.onFired({ state: 'play' }, { name: 'self' }, { id: 'shotgun' });
  h.xz.shake(0.7);
  assert.deepEqual(h.calls.shake, [0.7], 'pending suppression must clear at the end of the shot');
});

await check('microtask fallback clears pending suppression when onFired is unavailable', async () => {
  const h = createHarness(false);
  h.api.updateNoFireShake();
  h.context.cfg.noFireShake = true;
  h.xz.fireSoundOf({ id: 'gun' });
  h.xz.kick(6);
  await Promise.resolve();
  h.xz.shake(0.8);
  assert.deepEqual(h.calls.kick, [6]);
  assert.deepEqual(h.calls.shake, [0.8]);
});

await check('a replaced XZ object is hooked on the next frame and disabling restores shaking', () => {
  const h = createHarness();
  h.api.updateNoFireShake();
  const nextCalls = { fireSound: [], kick: [], shake: [], onFired: [] };
  const next = {
    fireSoundOf() { nextCalls.fireSound.push(1); return { name: 'fire_pistol' }; },
    kick(value) { nextCalls.kick.push(value); return value; },
    shake(value) { nextCalls.shake.push(value); return value; },
    onFired() { nextCalls.onFired.push(1); },
  };
  h.context.window.XZ = next;
  h.context.cfg.noFireShake = true;
  h.api.updateNoFireShake();
  fire(h);
  assert.deepEqual(nextCalls.kick, [6]);
  assert.deepEqual(nextCalls.shake, []);
  assert.equal(nextCalls.onFired.length, 1);
  h.context.cfg.noFireShake = false;
  next.fireSoundOf();
  next.kick(4);
  next.shake(1.5);
  next.onFired();
  assert.deepEqual(nextCalls.kick, [6, 4]);
  assert.deepEqual(nextCalls.shake, [1.5]);
});

console.log('All ' + checks + ' no-fire-shake checks passed.');
