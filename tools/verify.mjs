import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist', 'Erbium-Legit.user.js');
const INCLUDE_BROWSER = process.argv.includes('--browser');
const FORMAL_TESTS = [
  ['ui', 'tests/ui_test.mjs'],
  ['custom-skin', 'tests/custom_skin_test.mjs'],
  ['blade-slash', 'tests/blade_slash_test.mjs'],
  ['player-highlight', 'tests/player_highlight_test.mjs'],
  ['target-hud', 'tests/target_hud_test.mjs'],
  ['no-fire-shake', 'tests/no_fire_shake_test.mjs'],
  ['aim-assist', 'tests/aim_assist_test.mjs'],
  ['horizontal-sensitivity', 'tests/horizontal_sensitivity_test.mjs'],
  ['champions2021', 'tests/champions2021_test.mjs'],
  ['render-distance', 'tests/render_distance_test.mjs'],
  ['performance-boost', 'tests/performance_boost_test.mjs'],
  ['raid-feed', 'tests/raid_feed_chat_test.mjs'],
  ['fov', 'tests/fov_test.mjs'],
  ['localization', 'tests/localization_test.mjs'],
];

function run(label, executable, args) {
  const result = spawnSync(executable, args, { cwd: ROOT, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (result.error) throw new Error(label + ' could not start: ' + result.error.message);
  if (result.status !== 0) {
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    throw new Error(label + ' failed with exit code ' + result.status);
  }
  return result.stdout || '';
}

function digest(buffer) {
  return createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

const builds = [];
for (let index = 1; index <= 2; index++) {
  const output = run('build ' + index, process.execPath, [join(ROOT, 'build.mjs')]);
  const bundle = readFileSync(DIST);
  builds.push({ bytes: bundle.length, sha256: digest(bundle), output: output.trim() });
}
assert.ok(builds[0].bytes === builds[1].bytes && builds[0].sha256 === builds[1].sha256, 'consecutive builds must be byte-stable');
const finalBundle = readFileSync(DIST);
run('node --check', process.execPath, ['--check', DIST]);

for (const [name, relative] of FORMAL_TESTS) {
  const path = join(ROOT, relative);
  assert.ok(existsSync(path), 'missing regression suite: ' + path);
  process.stdout.write(run(name, process.execPath, [path]));
}

if (INCLUDE_BROWSER) {
  const browserTest = join(ROOT, 'tests', 'ui_browser_test.cjs');
  assert.ok(existsSync(browserTest), 'missing UI browser test');
  process.stdout.write(run('ui-browser', process.execPath, [browserTest]));
}

console.log('verify passed');
console.log('versioned bundle: ' + finalBundle.length + ' bytes');
console.log('build 1 sha256: ' + builds[0].sha256);
console.log('build 2 sha256: ' + builds[1].sha256);
console.log('byte stable: yes');
console.log('syntax: passed');
console.log('formal suites: ' + FORMAL_TESTS.map(test => test[0]).join(', ') + ' passed');
console.log('ui browser: ' + (INCLUDE_BROWSER ? 'passed' : 'run node tools/verify.mjs --browser or npm run test:ui:browser'));
