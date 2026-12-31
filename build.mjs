import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const PROJECT = dirname(fileURLToPath(import.meta.url));
const DIST = join(PROJECT, 'dist');

const PARTS = [
  'src/userscript.header.txt',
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
  'src/ui/hud.js',
  'src/ui/raidfeed.js',
  'src/render/fov.js',
  'src/render/renderdistance.js',
  'src/render/performance.js',
  'src/render/customskin.js',
  'src/render/bladeslash.js',
  'src/render/playerhighlight.js',
  'src/render/targethud.js',
  'src/render/noshake.js',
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

const pkg = JSON.parse(readFileSync(join(PROJECT, 'package.json'), 'utf8'));
const read = relative => readFileSync(join(PROJECT, relative), 'utf8');

let bundle = PARTS.map(read).join('');
bundle = bundle.replace('__GUI_CSS__', read('src/ui/gui.css'));
for (const [token, asset] of TOKENS) {
  if (!bundle.includes(token)) throw new Error('missing token ' + token);
  bundle = bundle.split(token).join(read(asset));
}
bundle = bundle.split('{{version}}').join(pkg.version);

if (bundle.includes('__NAVEN_') || bundle.includes('__FONT_') || bundle.includes('__GUI_CSS__') || bundle.includes('{{version}}')) {
  throw new Error('unresolved build token');
}

const leftovers = bundle.match(/__[A-Z_]+__/g);
if (leftovers) throw new Error('unresolved token: ' + leftovers[0]);

mkdirSync(DIST, { recursive: true });
writeFileSync(join(DIST, 'Erbium-Legit.user.js'), bundle);

const sha = createHash('sha256').update(bundle).digest('hex').toUpperCase();
console.log('built   dist/Erbium-Legit.user.js');
console.log('version ' + pkg.version);
console.log('size    ' + bundle.length);
console.log('sha256  ' + sha);
