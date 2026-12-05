import shutil
import subprocess
from pathlib import Path

import pytest


def test_community_opens_before_game_dependencies_load():
    node = shutil.which('node')
    if node is None:
        pytest.skip('Node.js is required for the frontend regression test')
    root = Path(__file__).resolve().parents[1]
    script = r'''
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const html = fs.readFileSync('community_bot/web/index.html', 'utf8');
const history = {state: null, replaceState(state) { this.state = state; }};
const storage = new Map();
let click, reloads = 0;
const context = {
  Image: class {}, data: {events: [{id: 'test-event', title: 'Встреча'}]}, navIcon: () => '<svg></svg>',
  NoraInteractive: {activityBadge: () => '', screen: () => '<div id="interactive-content">Friends</div>'},
  document: {
    documentElement: {}, body: {querySelectorAll: () => []}, title: 'Нора — свои рядом',
    createTreeWalker: () => ({nextNode: () => null}),
    addEventListener(type, listener) { if (type === 'click' && !click) click = listener; },
    querySelectorAll: () => [],
  },
  NodeFilter: {SHOW_TEXT: 4}, history,
  localStorage: {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
  location: {reload: () => ++reloads},
  setInterval() {}, esc: String,
};
context.window = context;
vm.createContext(context);
// Respect the actual entry point's order, with the game still unopened.
for (const match of html.matchAll(/<script src="\/([^"?]+)(?:\?[^"]*)?" defer><\/script>/g)) {
  if (['i18n-en.js', 'i18n.js', 'nora-game.js', 'nora-records.js', 'community.js'].includes(match[1])) {
    vm.runInContext(fs.readFileSync('community_bot/web/' + match[1], 'utf8'), context);
  }
}
assert.equal(context.NoraVoxel, undefined);
assert.equal(context.NoraWorld, undefined);
assert.equal(context.NoraObservatory, undefined);
assert.equal(context.NoraI18n.language, 'ru');
assert.match(context.NoraI18n.button(), /English/);
for (let visit = 0; visit < 2; visit++) {
  const screen = context.NoraCommunity.screen();
  assert.ok(screen.includes('Коммьюнити'));
  assert.deepEqual([...screen.matchAll(/data-launch="([^"]+)"/g)].map(match => match[1]),
    ['games', 'music', 'shop', 'events', 'anonymous', 'chat']);
  assert.ok(screen.indexOf('id="interactive-content"') < screen.indexOf('data-launch="games"'));
  assert.ok(screen.indexOf('data-home-event="test-event"') < screen.indexOf('data-launch="games"'));
  assert.match(screen, /data-launch="music" data-music-library=""/);
  assert.ok(screen.includes('Музыка'));
  assert.ok(!screen.includes('data-community-jump'));
  assert.match(screen, /data-launch="chat" data-tab="staffchat"/);
  assert.match(screen, /data-launch="anonymous" data-incognito-open/);
  assert.ok(screen.includes('data-record-gift'));
  assert.ok(screen.includes('nora-vinyl-art'));
  assert.ok(screen.includes('<svg'));
}
const button = {};
click({target: {closest: () => button}});
assert.equal(reloads, 1);
assert.equal(storage.get('nora-miniapp-language'), 'en');
vm.runInContext(fs.readFileSync('community_bot/web/i18n.js', 'utf8'), context);
assert.equal(context.document.documentElement.lang, 'en');
assert.match(context.NoraI18n.button(), /Русский/);
assert.ok(context.NoraCommunity.screen().includes('Community'));
assert.ok(context.NoraCommunity.screen().includes('Anonymous chat'));
assert.ok(context.NoraCommunity.screen().includes('Music'));
assert.equal(context.NoraI18n.server('Не хватает печенек на ставку 7 🍪'), 'You need 7 🍪 to place this bet.');
'''
    subprocess.run([node, '-e', script], cwd=root, check=True, capture_output=True, text=True, encoding='utf-8')


def test_contest_shows_rank_and_exact_count_after_membership_sync():
    node = shutil.which('node')
    if node is None:
        pytest.skip('Node.js is required for the frontend regression test')
    root = Path(__file__).resolve().parents[1]
    script = r'''
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const results = {};
const callbacks = {};
const trophy = {dataset: {communityMetric: 'invites'}, setAttribute() {}};
let current = {boards: {invites: []}, referral_contest: {board_available: false}};
const ctx = {
  $: selector => selector === '#community-top-results' ? results : null,
  api: async route => route === 'community' ? current : {},
  NoraI18n: {t: String, html: String},
  NoraPrefix: () => '', number: String, esc: String, tab: 'community',
  setInterval() {}, clearTimeout() {},
  document: {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type, cb) { callbacks[type] = cb; },
  },
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('community_bot/web/community.js', 'utf8'), ctx);
const click = (key, value) => callbacks.click({target: {closest: selector => selector === key ? value : null}});
const tick = () => new Promise(resolve => setImmediate(resolve));
(async () => {
  ctx.NoraCommunity.mount();
  await tick();
  click('[data-community-metric]', trophy);
  assert.match(results.innerHTML, /Загружаем рейтинг/);
  assert.doesNotMatch(results.innerHTML, /Катя|≥|community-rank|community-place-/);

  current = {boards: {invites: [{id: 42, invites: 3, name: 'Катя'}]},
             referral_contest: {board_available: true}};
  click('[data-community-retry]', {});
  await tick();
  click('[data-community-metric]', {dataset: {communityMetric: 'likes'}});
  click('[data-community-metric]', trophy);
  assert.match(results.innerHTML, /community-rank/);
  assert.match(results.innerHTML, /Катя/);
  assert.match(results.innerHTML, /<strong>3 /);
  assert.doesNotMatch(results.innerHTML, /≥|Загружаем рейтинг/);
})().catch(err => { console.error(err); process.exitCode = 1; });
'''
    subprocess.run([node, '-e', script], cwd=root, check=True, capture_output=True, text=True, encoding='utf-8')
