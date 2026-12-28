import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/render/targethud.js', import.meta.url), 'utf8');
const zh = {
  Target: '目标',
  Preview: '预览',
  'Target information': '当前目标信息',
};

function createStyle() {
  return {
    _props: Object.create(null),
    setProperty(name, value) { this._props[name] = String(value); },
    getPropertyValue(name) { return this._props[name] || ''; },
  };
}

function createElement(tag, record) {
  const classes = new Set();
  const attrs = new Map();
  const element = {
    tagName: String(tag).toUpperCase(),
    nodeType: 1,
    id: '',
    lang: '',
    title: '',
    textContent: '',
    width: 0,
    height: 0,
    dataset: {},
    style: createStyle(),
    children: [],
    parentNode: null,
    setAttribute(name, value) {
      attrs.set(name, String(value));
      if (name === 'id') element.id = String(value);
    },
    getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
    appendChild(child) {
      if (child.parentNode) {
        const index = child.parentNode.children.indexOf(child);
        if (index >= 0) child.parentNode.children.splice(index, 1);
      }
      child.parentNode = element;
      element.children.push(child);
      return child;
    },
    append(...nodes) { for (const node of nodes) element.appendChild(node); },
    get isConnected() {
      let node = element;
      while (node) {
        if (node._isBody) return true;
        node = node.parentNode;
      }
      return false;
    },
    get offsetWidth() { return element.id === 'pe-target-hud' ? 248 : 0; },
    get offsetHeight() { return element.id === 'pe-target-hud' ? 48 : 0; },
    getContext(kind) {
      if (element.tagName !== 'CANVAS' || kind !== '2d') return null;
      if (!element._context) {
        element._context = {
          imageSmoothingEnabled: true,
          clearRect(...args) { record.canvas.push(['clearRect', ...args]); },
          drawImage(...args) { record.canvas.push(['drawImage', ...args]); },
        };
      }
      return element._context;
    },
    classList: {
      add(...names) { for (const name of names) classes.add(name); },
      remove(...names) { for (const name of names) classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
  };
  Object.defineProperty(element, 'className', {
    get() { return [...classes].join(' '); },
    set(value) {
      classes.clear();
      for (const name of String(value).split(/\s+/).filter(Boolean)) classes.add(name);
    },
  });
  return element;
}

function createHarness(options = {}) {
  const record = { canvas: [], elements: new Map(), now: 1000, themed: 0 };
  const body = {
    _isBody: true,
    children: [],
    appendChild(node) {
      if (node.parentNode) {
        const index = node.parentNode.children.indexOf(node);
        if (index >= 0) node.parentNode.children.splice(index, 1);
      }
      node.parentNode = body;
      body.children.push(node);
      if (node.id) record.elements.set(node.id, node);
      return node;
    },
  };
  const document = {
    body,
    documentElement: body,
    createElement(tag) { return createElement(tag, record); },
    getElementById(id) { return record.elements.get(id) || null; },
  };
  const cfg = { targetHud: false, chinese: false };
  const window = { innerWidth: 1280, innerHeight: 720, game: null, XZ: null };
  const context = {
    console,
    document,
    window,
    cfg,
    performance: { now: () => record.now },
    matchMedia: () => ({ matches: !!options.reducedMotion }),
    translate: text => (cfg.chinese ? zh[text] || text : text),
    styleTheme(element) {
      if (!element || !element.style) return;
      record.themed++;
      element.style.setProperty('--pe-accent', 'rgb(139,186,255)');
      element.style.setProperty('--pe-accent-rgb', '139,186,255');
    },
    getXZ: () => window.XZ || null,
  };

  class Living {
    constructor(game, name, health = 20, maxHealth = 20) {
      this.game = game;
      this.type = 'player';
      this.name = name;
      this.health = health;
      this.maxHealth = maxHealth;
      this.dead = false;
      this.immune = false;
    }
    hurt(damage, source) {
      if (this.immune) return false;
      this.health = Math.max(0, this.health - damage);
      if (this.health <= 0) this.dead = true;
      return true;
    }
  }
  class Mob extends Living {
    hurt(damage, source) {
      if (this.immune) return false;
      return super.hurt(damage, source);
    }
  }
  context.Living = Living;

  const script = 'let riseHudEditor = null;\n' + source + `
    globalThis.api = {
      updateTargetHud, clearTargetHud, hideTargetHud,
      installTargetHudHooks, installTargetHudLivingHook, installTargetHudXZHook,
      targetHudFormatHealth, targetHudIsLiving,
      setEditor(value) { riseHudEditor = value; },
      getWidget() { return targetHudWidget; },
      getCrosshair() { return targetHudCrosshair; },
      getState() { return targetHudState; },
    };
  `;
  vm.runInContext(script, vm.createContext(context));
  return { context: context, api: context.api, cfg, window, record, document, Living, Mob };
}

function makeGame(h, options = {}) {
  const local = new h.Mob(null, 'Me', options.localHealth ?? 20, 20);
  const game = {
    state: options.state || 'play',
    world: options.world || { id: 'world-1' },
    player: options.local === undefined ? local : options.local,
    renderer: { images: options.images || {} },
  };
  local.game = game;
  if (options.targets) for (const target of options.targets) target.game = game;
  h.window.game = game;
  return game;
}

function makeXZ(h) {
  const calls = [];
  const xz = {
    onHitEntity(game, player, target, headshot, damage, killed, part) {
      calls.push({ game, player, target, headshot, damage, killed, part });
      return 'original-return';
    },
  };
  xz.onHitEntity.customTag = 'keep-me';
  h.window.XZ = xz;
  return { xz, calls };
}

let checks = 0;
async function check(name, run) {
  await run();
  checks++;
  console.log('PASS ' + name);
}

await check('disabled TargetHUD is inert, creates no nodes and leaves hooks untouched', () => {
  const h = createHarness();
  const game = makeGame(h);
  const { xz, calls } = makeXZ(h);
  const originalHurt = h.Living.prototype.hurt;
  const target = new h.Mob(game, 'Target', 20, 20);
  game.player.health = 20;

  h.api.updateTargetHud(1000);
  assert.equal(recordCount(h, 'pe-target-hud'), null);
  assert.equal(recordCount(h, 'pe-crosshair-health'), null);
  assert.equal(h.Living.prototype.hurt, originalHurt, 'disabled module must not wrap Living.hurt');
  assert.equal(h.window.XZ.onHitEntity, xz.onHitEntity, 'disabled module must not wrap XZ.onHitEntity');

  assert.equal(target.hurt(5, { attacker: game.player }), true);
  assert.equal(xz.onHitEntity(game, game.player, target, false, 5, false, 'body'), 'original-return');
  assert.equal(calls.length, 1);
  assert.equal(target.health, 15);
  h.api.updateTargetHud(1010);
  assert.equal(recordCount(h, 'pe-target-hud'), null);
  assert.equal(recordCount(h, 'pe-crosshair-health'), null);
  assert.equal(h.api.getState().target, null);
});

function recordCount(h, id) {
  return h.document.getElementById(id);
}

await check('enabled TargetHUD installs idempotent Living and XZ hooks and preserves original behavior', () => {
  const h = createHarness();
  h.cfg.targetHud = true;
  const game = makeGame(h);
  const { xz, calls } = makeXZ(h);
  const originalXZ = xz.onHitEntity;

  h.api.updateTargetHud(1000);
  const livingHook = h.Living.prototype.hurt;
  const xzHook = h.window.XZ.onHitEntity;
  assert.equal(typeof livingHook, 'function');
  assert.equal(livingHook.__erbiumTargetHud, true);
  assert.equal(xzHook.__erbiumTargetHud, true);
  assert.equal(xzHook.customTag, 'keep-me', 'own properties of the original hook must be preserved');
  assert.notEqual(xzHook, originalXZ);

  h.api.updateTargetHud(1016);
  h.api.updateTargetHud(1032);
  assert.equal(h.Living.prototype.hurt, livingHook, 'Living hook must not be wrapped twice');
  assert.equal(h.window.XZ.onHitEntity, xzHook, 'XZ hook must not be wrapped twice');

  const target = new h.Mob(game, 'Target', 20, 20);
  assert.equal(xz.onHitEntity(game, game.player, target, true, 5, false, 'head'), 'original-return');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].target, target);
  assert.equal(calls[0].headshot, true);
  assert.equal(calls[0].damage, 5);
  assert.equal(calls[0].killed, false);
  assert.equal(calls[0].part, 'head');
});

await check('melee through Mob.super.hurt shows TargetHUD while local crosshair health stays visible', () => {
  const h = createHarness();
  h.cfg.targetHud = true;
  const game = makeGame(h, { localHealth: 17.5, images: { steve: { width: 64, height: 64 } } });
  const target = new h.Mob(game, 'Target', 20, 20);
  h.record.now = 5000;
  h.api.updateTargetHud(5000);
  const earlyCrosshair = h.document.getElementById('pe-crosshair-health');
  assert(earlyCrosshair, 'crosshair health must exist before any hit');
  assert.equal(earlyCrosshair.dataset.visible, '1');
  assert.equal(earlyCrosshair.textContent, '17.5');
  assert.equal(h.document.getElementById('pe-target-hud'), null, 'target panel must wait for a hit');
  assert.equal(target.hurt(4, { type: 'player', attacker: game.player }), true);
  h.api.updateTargetHud(5010);

  const hud = h.document.getElementById('pe-target-hud');
  const crosshair = h.document.getElementById('pe-crosshair-health');
  assert(hud && crosshair);
  assert.equal(hud.dataset.visible, '1');
  assert.equal(hud.dataset.preview, '0');
  assert.equal(hud.dataset.kind, 'player');
  assert.equal(crosshair.dataset.visible, '1');
  assert.equal(crosshair.textContent, '17.5', 'crosshair must show local player health, not target health');
  const widget = h.api.getWidget();
  assert.equal(widget.name.textContent, 'Target');
  assert.equal(widget.label.textContent, 'Target');
  assert.equal(widget.value.textContent, '16');
  assert.equal(widget.fill.style.width, '80%');
  assert.equal(widget.fill.dataset.known, '1');
  assert.equal(widget.fallback.textContent, 'T');
  assert.equal(widget.avatar.dataset.portrait, '1');
  assert.equal(h.record.canvas.filter(entry => entry[0] === 'drawImage').length, 2);
  assert.equal(crosshair.style.getPropertyValue('--pe-accent'), 'rgb(139,186,255)');
  assert.equal(widget.label.textContent, 'Target');
});

await check('XZ ranged hits update the target, format decimals and respect killed/lethal state', () => {
  const h = createHarness();
  h.cfg.targetHud = true;
  const game = makeGame(h);
  const { xz, calls } = makeXZ(h);
  h.api.updateTargetHud(1000);
  const target = new h.Mob(game, 'Alice', 14.5, 20);
  h.record.now = 6000;
  assert.equal(xz.onHitEntity(game, game.player, target, true, 5.5, false, 'head'), 'original-return');
  h.api.updateTargetHud(6010);
  assert.equal(calls.length, 1);
  const widget = h.api.getWidget();
  assert.equal(widget.name.textContent, 'Alice');
  assert.equal(widget.value.textContent, '14.5');
  assert.equal(widget.fill.style.width, '72.5%');
  const crosshair = h.document.getElementById('pe-crosshair-health');
  assert.equal(crosshair.dataset.visible, '1');
  assert.equal(crosshair.textContent, '20', 'crosshair owns local health, not ranged target health');

  assert.equal(xz.onHitEntity(game, game.player, target, false, 0, true, 'body'), 'original-return');
  h.api.updateTargetHud(6020);
  assert.equal(calls.length, 2);
  assert.equal(widget.value.textContent, '0');
  assert.equal(widget.fill.style.width, '0%');
  assert.equal(crosshair.textContent, '20', 'target death must not change local crosshair health');

  game.player.health = 8.25;
  h.api.updateTargetHud(6030);
  assert.equal(crosshair.textContent, '8.3');
  assert.equal(crosshair.dataset.visible, '1');
  assert.equal(widget.value.textContent, '0');
});

await check('non-damaging hits, self damage, other attackers, non-living targets and non-play states are ignored', () => {
  const h = createHarness();
  h.cfg.targetHud = true;
  const game = makeGame(h);
  const { xz } = makeXZ(h);
  h.api.updateTargetHud(1000);
  const target = new h.Mob(game, 'Target', 20, 20);
  const self = game.player;
  const crosshair = h.document.getElementById('pe-crosshair-health');
  assert.equal(crosshair.dataset.visible, '1');
  assert.equal(crosshair.textContent, '20');

  target.immune = true;
  assert.equal(target.hurt(3, { attacker: self }), false);
  h.api.updateTargetHud(1010);
  assert.equal(h.document.getElementById('pe-target-hud'), null, 'no damage means no TargetHUD');

  assert.equal(xz.onHitEntity(game, { name: 'other' }, target, false, 3, false, 'body'), 'original-return');
  assert.equal(xz.onHitEntity(game, self, { type: 'item_frame', hurt() { return false; } }, false, 3, false, 'body'), 'original-return');
  assert.equal(xz.onHitEntity(game, self, self, false, 3, false, 'body'), 'original-return');
  h.api.updateTargetHud(1020);
  assert.equal(h.document.getElementById('pe-target-hud'), null);

  assert.equal(self.hurt(1, { attacker: self }), true);
  h.api.updateTargetHud(1030);
  assert.equal(h.document.getElementById('pe-target-hud'), null, 'local player self-damage must not open TargetHUD');
  assert.equal(crosshair.dataset.visible, '1');
  assert.equal(crosshair.textContent, '19', 'crosshair must follow local self-damage');

  target.immune = false;
  assert.equal(target.hurt(3, { attacker: self }), true);
  h.api.updateTargetHud(1040);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '1');

  h.cfg.targetHud = false;
  h.api.updateTargetHud(1050);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '0');
  assert.equal(h.document.getElementById('pe-crosshair-health').dataset.visible, '0');
  h.cfg.targetHud = true;

  game.state = 'menu';
  h.api.updateTargetHud(1060);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '0');

  game.state = 'play';
  h.api.updateTargetHud(1070);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '0');
  assert.equal(crosshair.dataset.visible, '1');
  assert.equal(crosshair.textContent, '19');
});

await check('invalid, negative, missing and non-finite health values format safely', () => {
  const h = createHarness();
  h.cfg.targetHud = true;
  const game = makeGame(h);
  const { xz } = makeXZ(h);
  h.api.updateTargetHud(1000);

  const target = new h.Mob(game, 'Health', 9.96, 20);
  const crosshair = h.document.getElementById('pe-crosshair-health');
  xz.onHitEntity(game, game.player, target, false, 0, false, 'body');
  h.api.updateTargetHud(1010);
  assert.equal(h.api.getWidget().value.textContent, '10');
  assert.equal(crosshair.textContent, '20', 'target health must not leak into crosshair');

  target.health = -3;
  game.player.health = 9.96;
  h.api.updateTargetHud(1020);
  assert.equal(h.api.getWidget().value.textContent, '0');
  assert.equal(h.api.getWidget().fill.style.width, '0%');
  assert.equal(crosshair.textContent, '10');

  target.health = Number.NaN;
  game.player.health = Number.NaN;
  h.api.updateTargetHud(1030);
  assert.equal(h.api.getWidget().value.textContent, '?');
  assert.equal(crosshair.textContent, '?');
  assert.equal(h.api.getWidget().fill.style.width, '0%');

  target.health = 10;
  target.maxHealth = 0;
  game.player.health = 12.34;
  h.api.updateTargetHud(1040);
  assert.equal(h.api.getWidget().fill.dataset.known, '0');
  assert.equal(h.api.getWidget().fill.style.width, '0%');
  assert.equal(crosshair.textContent, '12.3');
  assert.equal(h.api.targetHudFormatHealth(12.34), '12.3');
  assert.equal(h.api.targetHudFormatHealth(-5), '0');
  assert.equal(h.api.targetHudFormatHealth('nope'), '?');
});

await check('TargetHUD hides after 1000ms, switches targets and reopens on a fresh hit', () => {
  const h = createHarness();
  h.cfg.targetHud = true;
  const game = makeGame(h);
  const { xz } = makeXZ(h);
  h.api.updateTargetHud(1000);
  const first = new h.Mob(game, 'First', 20, 20);
  const second = new h.Mob(game, 'Second', 7.5, 20);
  const widget = () => h.api.getWidget();

  h.record.now = 2000;
  xz.onHitEntity(game, game.player, first, false, 4, false, 'body');
  h.api.updateTargetHud(2000);
  assert.equal(widget().name.textContent, 'First');
  assert.equal(widget().element.dataset.visible, '1');
  h.record.now = 2500;
  xz.onHitEntity(game, game.player, second, false, 4, false, 'body');
  const crosshair = h.document.getElementById('pe-crosshair-health');
  h.api.updateTargetHud(2999);
  assert.equal(widget().name.textContent, 'Second');
  assert.equal(widget().value.textContent, '7.5');
  assert.equal(crosshair.textContent, '20', 'crosshair keeps local health while target switches');
  assert.equal(crosshair.dataset.visible, '1');

  game.player.health = 11.25;
  h.api.updateTargetHud(3000);
  assert.equal(crosshair.textContent, '11.3');
  h.api.updateTargetHud(3501);
  assert.equal(widget().element.dataset.visible, '0');
  assert.equal(crosshair.dataset.visible, '1', 'crosshair health must stay visible after target panel expires');
  assert.equal(crosshair.textContent, '11.3');

  h.record.now = 4000;
  xz.onHitEntity(game, game.player, first, false, 0, false, 'body');
  h.api.updateTargetHud(4000);
  assert.equal(widget().element.dataset.visible, '1');
  assert.equal(widget().name.textContent, 'First');
});

await check('health drops trigger the hurt flash only for the same visible target', () => {
  const h = createHarness();
  h.cfg.targetHud = true;
  const game = makeGame(h);
  const target = new h.Mob(game, 'Target', 20, 20);
  h.record.now = 1000;
  h.api.updateTargetHud(1000);
  target.hurt(4, { attacker: game.player });
  h.api.updateTargetHud(1010);
  const avatar = h.api.getWidget().avatar;
  assert.equal(avatar.classList.contains('pe-target-hurt'), false, 'first display must not flash');
  h.record.now = 1100;
  target.hurt(4, { attacker: game.player });
  h.api.updateTargetHud(1120);
  assert.equal(avatar.classList.contains('pe-target-hurt'), true, 'lower health on the same target must flash');
  assert.equal(h.api.getWidget().value.textContent, '12');
});

await check('game, world, player changes and clock resets clear the TargetHUD state', () => {
  const h = createHarness();
  h.cfg.targetHud = true;
  let game = makeGame(h);
  const { xz } = makeXZ(h);
  const target = new h.Mob(game, 'Target', 20, 20);
  h.record.now = 1000;
  h.api.updateTargetHud(1000);
  assert.equal(xz.onHitEntity(game, game.player, target, false, 4, false, 'body'), 'original-return');
  h.api.updateTargetHud(1000);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '1');

  const crosshair = h.document.getElementById('pe-crosshair-health');
  game.player.health = 14.5;
  game.world = { id: 'world-2' };
  h.api.updateTargetHud(1010);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '0');
  assert.equal(crosshair.dataset.visible, '1');
  assert.equal(crosshair.textContent, '14.5');
  assert.equal(h.api.getState().target, null);

  h.record.now = 2000;
  xz.onHitEntity(game, game.player, target, false, 4, false, 'body');
  h.api.updateTargetHud(2000);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '1');

  const nextGame = makeGame(h, { world: game.world, local: game.player });
  h.api.updateTargetHud(2010);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '0');
  assert.equal(h.api.getState().target, null);

  h.record.now = 3000;
  xz.onHitEntity(nextGame, nextGame.player, target, false, 4, false, 'body');
  h.api.updateTargetHud(3000);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '1');

  h.record.now = 500;
  h.api.updateTargetHud(500);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '0');

  const noPlayer = { state: 'play', world: nextGame.world, player: null };
  h.window.game = noPlayer;
  h.api.updateTargetHud(3100);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '0');
  assert.equal(crosshair.dataset.visible, '0', 'missing local player must hide crosshair health');
});

await check('TargetHUD previews in the HUD editor and uses localized labels', async () => {
  const h = createHarness();
  h.cfg.targetHud = true;
  const game = makeGame(h, { localHealth: 18.5 });
  game.player.name = 'Me';
  h.api.setEditor({});
  h.cfg.chinese = true;
  h.api.updateTargetHud(1000);
  const hud = h.document.getElementById('pe-target-hud');
  const crosshair = h.document.getElementById('pe-crosshair-health');
  assert.equal(hud.dataset.visible, '1');
  assert.equal(hud.dataset.preview, '1');
  assert.equal(hud.lang, 'zh-CN');
  assert.equal(hud.getAttribute('aria-label'), '当前目标信息');
  assert.equal(h.api.getWidget().label.textContent, '预览');
  assert.equal(h.api.getWidget().name.textContent, 'Me');
  assert.equal(h.api.getWidget().value.textContent, '18.5');
  assert.equal(crosshair.dataset.preview, '1');
  assert.equal(crosshair.textContent, '18.5');

  h.api.setEditor({});
  h.window.game = null;
  h.api.updateTargetHud(1010);
  assert.equal(h.api.getWidget().name.textContent, 'Erbium-Legit');
  assert.equal(h.api.getWidget().value.textContent, '20');
  assert.equal(crosshair.textContent, '20');
  assert.equal(crosshair.dataset.preview, '1');

  h.api.setEditor(null);
  h.cfg.chinese = false;
  h.api.clearTargetHud();
  h.api.updateTargetHud(1020);
  assert.equal(hud.dataset.visible, '0');
  assert.equal(crosshair.dataset.visible, '0');
});

await check('Chinese hit labels, portrait loading, name sanitizing and narrow viewports work', async () => {
  const h = createHarness();
  h.cfg.targetHud = true;
  const game = makeGame(h, { localHealth: 11.2, images: { steve: { width: 64, height: 64 } } });
  const { xz } = makeXZ(h);
  h.api.updateTargetHud(1000);
  const target = new h.Mob(game, '\u0000Alice\u001f', 13.25, 20);
  target.look = { skin: 'p:xze_guard' };
  const loaded = [];
  h.window.Skins = {
    load(skin) {
      loaded.push(skin);
      return Promise.resolve({ width: 64, height: 64, skin });
    },
  };
  h.window.innerWidth = 200;
  h.cfg.chinese = true;
  h.record.now = 7000;
  xz.onHitEntity(game, game.player, target, false, 3, false, 'body');
  h.api.updateTargetHud(7010);
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
  const widget = h.api.getWidget();
  assert.equal(widget.label.textContent, '目标');
  assert.equal(widget.element.lang, 'zh-CN');
  assert.equal(widget.element.getAttribute('aria-label'), '当前目标信息');
  assert.equal(widget.name.textContent, 'Alice');
  assert.equal(widget.name.title, 'Alice');
  assert.equal(widget.value.textContent, '13.3');
  const crosshair = h.document.getElementById('pe-crosshair-health');
  assert.equal(crosshair.textContent, '11.2');
  assert.equal(crosshair.lang, 'zh-CN');
  assert.equal(widget.avatar.dataset.portrait, '1');
  assert.deepEqual(loaded, ['p:xze_guard']);
  assert.equal(h.record.canvas.filter(entry => entry[0] === 'drawImage').length, 4, 'steve fallback plus loaded skin face draws');
  const scale = Number(widget.element.style.getPropertyValue('--pe-target-scale'));
  assert(scale > 0.1 && scale < 1, 'narrow viewport must scale the TargetHUD down');
  assert.equal(widget.element.dataset.preview, '0');
});

await check('hook wrappers stay transparent when disabled after being installed', () => {
  const h = createHarness();
  h.cfg.targetHud = true;
  const game = makeGame(h);
  const { xz, calls } = makeXZ(h);
  h.api.updateTargetHud(1000);
  const xzHook = h.window.XZ.onHitEntity;
  const livingHook = h.Living.prototype.hurt;
  const target = new h.Mob(game, 'Target', 20, 20);
  assert.equal(target.hurt(4, { attacker: game.player }), true);
  h.api.updateTargetHud(1005);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '1');
  assert.equal(h.api.getWidget().value.textContent, '16');
  const crosshair = h.document.getElementById('pe-crosshair-health');
  assert.equal(crosshair.dataset.visible, '1');
  assert.equal(crosshair.textContent, '20');

  h.cfg.targetHud = false;
  h.api.updateTargetHud(1010);
  assert.equal(crosshair.dataset.visible, '0');
  assert.equal(target.hurt(4, { attacker: game.player }), true);
  assert.equal(xz.onHitEntity(game, game.player, target, false, 4, false, 'body'), 'original-return');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].target, target);
  assert.equal(h.api.getState().target, null);
  h.api.updateTargetHud(1020);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '0');

  h.cfg.targetHud = true;
  h.api.updateTargetHud(1030);
  assert.equal(h.Living.prototype.hurt, livingHook, 're-enabling must reuse existing hooks');
  assert.equal(h.window.XZ.onHitEntity, xzHook, 're-enabling must reuse existing hooks');
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '0');
  assert.equal(crosshair.dataset.visible, '1');
  assert.equal(crosshair.textContent, '20');
  assert.equal(target.hurt(1, { attacker: game.player }), true);
  h.api.updateTargetHud(1040);
  assert.equal(h.document.getElementById('pe-target-hud').dataset.visible, '1');
  assert.equal(h.api.getWidget().value.textContent, '11');
  assert.equal(crosshair.textContent, '20');
});

console.log('All ' + checks + ' TargetHUD checks passed.');
