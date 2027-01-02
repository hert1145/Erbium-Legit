import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const PROJECT = dirname(fileURLToPath(import.meta.url));
const DIST = join(PROJECT, 'dist');
const EXTENSION = join(DIST, 'extension');

const PARTS = [
  'src/core/fonts.js',
  'src/main.js',
  'src/core/config.js',
  'src/core/runtime.js',
  'src/ui/styles.js',
  'src/data/gui-items.js',
  'src/ui/theme.js',
  'src/ui/binds.js',
  'src/ui/settings.js',
  'src/ui/i18n.js',
  'src/ui/dialogs.js',
  'src/ui/panel.js',
  'src/ui/panelbutton.js',
  'src/ui/hud.js',
  'src/ui/raidfeed.js',
  'src/render/fov.js',
  'src/render/renderdistance.js',
  'src/render/performance.js',
  'src/render/customskin.js',
  'src/render/bladeslash.js',
  'src/render/playerhighlight.js',
  'src/render/champions2021.js',
  'src/render/targethud.js',
  'src/render/noshake.js',
  'src/legit/aim.js',
  'src/legit/aimassist.js',
  'src/legit/horsens.js',
  'src/boot/frame.js',
  'src/boot/keys.js',
  'src/boot/init.js',
];

const TOKENS = [
  ['__NAVEN_OPEN_SANS__', 'assets/naven-open-sans.b64'],
  ['__NAVEN_REGULAR__', 'assets/naven-regular.b64'],
  ['__NAVEN_COMFORTAA__', 'assets/naven-comfortaa.b64'],
  ['__FONT_RISE_ICONS__', 'assets/rise-icons.b64'],
];

const BINARY_TOKENS = [
  ['__CHAMPIONS2021_EMBLEM__', 'assets/champions2021/killicon_valorant_champions_2021_emblem_2x.png'],
  ['__CHAMPIONS2021_FRAME__', 'assets/champions2021/killicon_valorant_base_frame_2x.png'],
  ['__CHAMPIONS2021_BAR__', 'assets/champions2021/killicon_valorant_champions_2021_bar_2x.png'],
  ['__CHAMPIONS2021_FLASH__', 'assets/champions2021/killicon_valorant_champions_2021_emblem_flash_2x.png'],
  ['__CHAMPIONS2021_BASE__', 'assets/champions2021/killicon_valorant_particle_base_t1_tinted.png'],
  ['__CHAMPIONS2021_HERO__', 'assets/champions2021/killicon_valorant_particle_hero_flame_2x_tinted.png'],
  ['__CHAMPIONS2021_SPARKS__', 'assets/champions2021/killicon_valorant_particle_large_sparks_tinted.png'],
  ['__CHAMPIONS2021_SOUND_1__', 'assets/champions2021/valorant_champions2021kill_1.ogg'],
  ['__CHAMPIONS2021_SOUND_2__', 'assets/champions2021/valorant_champions2021kill_2.ogg'],
  ['__CHAMPIONS2021_SOUND_3__', 'assets/champions2021/valorant_champions2021kill_3.ogg'],
  ['__CHAMPIONS2021_SOUND_4__', 'assets/champions2021/valorant_champions2021kill_4.ogg'],
  ['__CHAMPIONS2021_SOUND_5__', 'assets/champions2021/valorant_champions2021kill_5.ogg'],
];

const pkg = JSON.parse(readFileSync(join(PROJECT, 'package.json'), 'utf8'));
const read = relative => readFileSync(join(PROJECT, relative), 'utf8');

let bundle = PARTS.filter(relative => existsSync(join(PROJECT, relative))).map(read).join('');
bundle = bundle.replace('__GUI_CSS__', read('src/ui/gui.css'));
for (const [token, asset] of TOKENS) {
  if (!bundle.includes(token)) throw new Error('missing token ' + token);
  bundle = bundle.split(token).join(read(asset));
}
for (const [token, asset] of BINARY_TOKENS) {
  if (!bundle.includes(token)) throw new Error('missing token ' + token);
  bundle = bundle.split(token).join(readFileSync(join(PROJECT, asset)).toString('base64'));
}
bundle = bundle.split('{{version}}').join(pkg.version);

if (bundle.includes('__NAVEN_') || bundle.includes('__FONT_') || bundle.includes('__GUI_CSS__') || bundle.includes('{{version}}')) {
  throw new Error('unresolved build token');
}

const leftovers = bundle.match(/__[A-Z_]+__/g);
if (leftovers) throw new Error('unresolved token: ' + leftovers[0]);

let manifest = read('src/manifest.json').split('{{version}}').join(pkg.version);
if (manifest.includes('{{version}}')) throw new Error('unresolved manifest token');
const manifestJson = JSON.parse(manifest);
if (manifestJson.version !== pkg.version) throw new Error('manifest version mismatch');

mkdirSync(EXTENSION, { recursive: true });
writeFileSync(join(EXTENSION, 'manifest.json'), manifest);
writeFileSync(join(EXTENSION, 'content.js'), bundle);
const legacyOutput = join(DIST, 'Erbium-Legit.user.js');
if (existsSync(legacyOutput)) rmSync(legacyOutput);

const sha = createHash('sha256').update(bundle).digest('hex').toUpperCase();
console.log('built   dist/extension/manifest.json');
console.log('built   dist/extension/content.js');
console.log('version ' + pkg.version);
console.log('size    ' + bundle.length);
console.log('sha256  ' + sha);
