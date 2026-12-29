import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/ui/raidfeed.js', import.meta.url), 'utf8');

function createHarness() {
  const messages = [];
  const feed = [];
  const game = { ui: { message(text, color) { messages.push([text, color]); } } };
  const context = {
    console,
    cfg: { raidFeedToChat: false },
    window: { game, XZE: { R: { feed } } },
  };
  vm.runInContext(source + `
    globalThis.api = { updateRaidFeedToChat };
  `, vm.createContext(context));
  return { context, api: context.api, messages, feed, game };
}

let checks = 0;
function check(name, run) {
  run(); checks++;
  console.log('PASS ' + name);
}

check('disabled keeps tracking without writing to chat', () => {
  const h = createHarness();
  h.api.updateRaidFeedToChat();
  h.feed.push({ t: 1, s: '你击倒了 守卫' });
  h.api.updateRaidFeedToChat();
  assert.equal(h.messages.length, 0, 'disabled module must not write to chat');
  h.context.cfg.raidFeedToChat = true;
  h.api.updateRaidFeedToChat();
  assert.equal(h.messages.length, 0, 'messages from while disabled must not be replayed');
  h.feed.push({ t: 2, s: 'A 击倒了 B' });
  h.api.updateRaidFeedToChat();
  assert.deepEqual(JSON.parse(JSON.stringify(h.messages)), [['A 击倒了 B', '#F2EFE9']]);
});

check('new elimination feed entries are copied to chat once and in order', () => {
  const h = createHarness();
  h.context.cfg.raidFeedToChat = true;
  h.api.updateRaidFeedToChat();
  h.feed.push({ t: 1, s: '你击倒了 守卫 · 爆头' });
  h.feed.push({ t: 2, s: '队友 击倒了 守卫' });
  h.feed.push({ t: 3, s: '' });
  h.feed.push(null);
  h.api.updateRaidFeedToChat();
  assert.deepEqual(JSON.parse(JSON.stringify(h.messages)), [
    ['你击倒了 守卫 · 爆头', '#F2EFE9'],
    ['队友 击倒了 守卫', '#F2EFE9'],
  ]);
  h.api.updateRaidFeedToChat();
  assert.equal(h.messages.length, 2, 'already processed feed entries must not duplicate');
  h.feed.push({ t: 4, s: 'B 撤离了' });
  h.api.updateRaidFeedToChat();
  assert.equal(h.messages.length, 3);
  assert.equal(h.messages[2][0], 'B 撤离了');
});

check('attaching to a feed skips existing history and handles a new raid feed', () => {
  const h = createHarness();
  h.context.cfg.raidFeedToChat = true;
  h.feed.push({ t: 1, s: '旧消息' });
  h.api.updateRaidFeedToChat();
  assert.equal(h.messages.length, 0, 'existing feed history must not be replayed');
  h.feed.push({ t: 2, s: '新消息' });
  h.api.updateRaidFeedToChat();
  assert.deepEqual(JSON.parse(JSON.stringify(h.messages)), [['新消息', '#F2EFE9']]);
  const nextFeed = [{ t: 1, s: '新对局旧消息' }];
  h.context.window.XZE = { R: { feed: nextFeed } };
  h.api.updateRaidFeedToChat();
  assert.equal(h.messages.length, 1);
  nextFeed.push({ t: 2, s: '新对局消息' });
  h.api.updateRaidFeedToChat();
  assert.deepEqual(JSON.parse(JSON.stringify(h.messages.at(-1))), ['新对局消息', '#F2EFE9']);
});

check('missing feed, game or chat APIs fail safely', () => {
  const h = createHarness();
  h.context.cfg.raidFeedToChat = true;
  h.api.updateRaidFeedToChat();
  h.context.window.game = null;
  h.feed.push({ t: 1, s: '无人接收' });
  assert.doesNotThrow(() => h.api.updateRaidFeedToChat());
  h.context.window.game = { ui: {} };
  h.feed.push({ t: 2, s: '没有 message' });
  assert.doesNotThrow(() => h.api.updateRaidFeedToChat());
  h.context.window.XZE = null;
  assert.doesNotThrow(() => h.api.updateRaidFeedToChat());
  h.context.window.XZE = { R: { feed: null } };
  assert.doesNotThrow(() => h.api.updateRaidFeedToChat());
});

console.log('All ' + checks + ' raid feed chat checks passed.');
