import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const gui = read('src/data/gui-items.js');
const context = vm.createContext({
  console,
  cfg: {},
  KEY: 'localization-test',
  localStorage: { setItem() {} },
  setChineseEnabled() {},
  onCustomSkinToggle() {},
  pickCustomSkinFile() {},
  clearCustomSkin() {},
});
vm.runInContext(gui + '\n' + read('src/ui/i18n.js') + `
  globalThis.exposed = {
    GUI_ITEMS, GUI_CATS, MODULE_NAMES, MODULE_DESCRIPTIONS,
    translate, bilingualSearch, message, localError,
  };
`, context);

const { GUI_ITEMS, GUI_CATS, MODULE_NAMES, MODULE_DESCRIPTIONS, translate, bilingualSearch } = context.exposed;
const items = [...GUI_ITEMS];

assert.deepEqual(Object.keys(MODULE_NAMES).sort(), items.map(item => item.key).sort(), 'MODULE_NAMES must describe only existing menu entries');
assert.deepEqual(Object.keys(MODULE_DESCRIPTIONS).sort(), items.map(item => item.key).sort(), 'MODULE_DESCRIPTIONS must describe only existing menu entries');
assert.deepEqual([...GUI_CATS], ['Render', 'Legit', 'Misc']);

for (const item of items) {
  const name = MODULE_NAMES[item.key];
  const description = MODULE_DESCRIPTIONS[item.key];
  assert(Array.isArray(name) && name.length === 2, 'Missing bilingual name: ' + item.key);
  assert(Array.isArray(description) && description.length === 2, 'Missing bilingual description: ' + item.key);
  assert(name[0].length > 0 && /[\u4e00-\u9fff]/.test(name[1]), item.key + ' bilingual name');
  assert(description[0].length > 20 && /[\u4e00-\u9fff]/.test(description[1]), item.key + ' bilingual description');
  assert.notEqual(description[0], item.key, item.key + ' description must not just repeat the key');
  assert.equal(translate(name[0], false), name[0], item.key + ' English name');
  assert.equal(translate(name[0], true), name[1], item.key + ' Chinese name');
  assert.equal(translate(description[0], true), description[1], item.key + ' Chinese description');
  assert(bilingualSearch(name[0]).includes(name[0]) && bilingualSearch(name[0]).includes(name[1]), item.key + ' bilingual search');
}

assert.equal(translate('ClickGUI', true), '功能菜单');
assert.equal(translate('Open ClickGUI', true), '打开功能菜单');
assert.equal(translate('Render', true), '渲染');
assert.equal(translate('Legit', true), '合法');
assert.equal(translate('Misc', true), '杂项');
assert.equal(translate('View FOV', true), '镜头视野');
assert.equal(translate('Custom Skin', true), '自定义皮肤');
assert.equal(translate('Hand Outline', true), '刀光');
assert.equal(translate('Outline Color', true), '描边颜色');
assert.equal(translate('Player Highlight', true), '人物高亮');
assert.equal(translate('Player Color', true), '玩家颜色');
assert.equal(translate('Teammate Color', true), '队友颜色');
assert.equal(translate('Bot Color', true), '人机颜色');
assert.equal(translate('Exclude Self', true), '排除自己');
assert.equal(translate('Glow', true), '发光');
assert.equal(translate('Glow Size', true), '发光大小');
assert.equal(translate('Size', true), '大小');
assert.equal(translate('TargetHUD', true), '目标信息');
assert.equal(translate('No Fire Shake', true), '开枪无抖动');
assert.equal(translate('Render Distance', true), '渲染距离');
assert.equal(translate('Kill Feed to Chat', true), '淘汰信息进聊天栏');
assert.equal(translate('Performance Boost', true), '性能优化');
assert.equal(translate('Horizontal Sensitivity', true), '水平灵敏度');
assert.equal(translate('Champions 2021', true), '21冠军击杀反馈');
assert.equal(translate('Target Assist', true), '辅助瞄准');
assert.equal(translate('Target', true), '目标');
assert.equal(translate('Preview', true), '预览');
assert.equal(translate('Target information', true), '当前目标信息');
assert.equal(translate('Risk', true), '危险');
assert.equal(translate('Risk', false), 'Risk');

for (const removed of ['Noise Aim', 'Legit Recoil', 'Legit Ballistics', 'Move Fix', 'Bhop', 'Name Tags', 'Disabler', 'Container ESP', 'Fly', 'Trigger Bot']) {
  assert.equal(translate(removed, true), removed, 'Removed feature must not retain a translation: ' + removed);
}

console.log('PASS bilingual names and descriptions for ' + items.length + ' menu/configuration entries; search, terminology and risk translations');
