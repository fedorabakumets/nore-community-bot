import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../community_bot/web/profile-track.js', import.meta.url), 'utf8');
const effect = source.slice(0, source.indexOf('window.NoraProfileTrack ='));

function harness({own = false} = {}) {
  const handlers = {}, frames = new Map();
  let time = 0, id = 0, allocations = 0, resumed = 0;
  let avatar = {paused: false, ended: false, matches: () => true};
  let viewer = null, intersection, canvas;
  const cover = {prepend: child => {canvas = child;}};
  const dialog = {open:true};
  const section = {querySelector: sel => sel === '.lk-photo-wrap' ? cover : avatar, closest: () => dialog};
  const media = {isConnected: true, closest: key => key === '#person-profile' && own ? null : section};
  const el = tag => ({
    classList: {add() {}, remove() {}},
    style: {removeProperty() {}, setProperty() {}},
    setAttribute() {}, append() {}, prepend() {}, remove() {}, addEventListener() {},
    getContext() { assert.equal(tag, 'canvas'); allocations++; return null; }
  });
  media.style = el().style;
  Object.assign(dialog, el());
  const document = {
    hidden: false, body: el('body'), createElement: el,
    addEventListener(name, callback) { handlers[name] = callback; },
    querySelector(selector) { return selector === '.avatar-viewer[open] video' ? viewer : selector === 'dialog[open]' && !own ? dialog : null; }
  };
  const ctx = vm.createContext({
    document, IntersectionObserver: class {constructor(fn){intersection=fn;} observe(){} disconnect(){}},
    window: {addEventListener() {}}, matchMedia: () => ({matches: false, addEventListener() {}}),
    syncTelegramPalette() {}, MutationObserver: class {observe() {} disconnect() {}}, queueMicrotask, clearTimeout, setTimeout,
    requestAnimationFrame(callback) { frames.set(++id, callback); return id; },
    cancelAnimationFrame(key) { frames.delete(key); }
  });
  const scene = vm.runInContext(effect + '\nNoraProfileWaves', ctx);
  return {
    scene, start: () => scene.sync(media, true, {audio: {currentTime: 0}}, () => resumed++),
    setViewer: value => (viewer = value), avatar: () => avatar,
    async fire(name, target) { handlers[name]({target}); await Promise.resolve(); },
    render() {
      const queued = [...frames.values()];
      frames.clear();
      queued.forEach(callback => callback(time += 50));
    },
    count: () => [allocations, resumed], intersect: visible => intersection([{isIntersecting:visible}]),
    canvas: () => canvas
  };
}

test('music keeps its scene but does not allocate WebGL while another member’s profile video plays', async () => {
  const h = harness();
  h.start();
  h.render();
  assert.equal(h.scene.isVideoPlaying(), true);
  assert.deepEqual(h.count(), [0, 0]);
  // One of the three avatar repeats starts synchronously at the ended event.
  await h.fire('ended', h.avatar());
  h.render();
  assert.deepEqual(h.count(), [0, 0]);
  Object.assign(h.avatar(), {paused: true, ended: true});
  await h.fire('ended', h.avatar());
  h.render();
  assert.equal(h.scene.isVideoPlaying(), false);
  assert.deepEqual(h.count(), [1, 1]);
});

test('the full-screen avatar keeps the effect suspended when the profile clip stops', async () => {
  const h = harness();
  h.start();
  const viewer = {paused: false, ended: false, matches: () => true};
  h.setViewer(viewer);
  h.avatar().paused = true;
  await h.fire('pause', h.avatar());
  h.render();
  assert.deepEqual(h.count(), [0, 0]);
  viewer.paused = true;
  await h.fire('pause', viewer);
  h.render();
  assert.deepEqual(h.count(), [1, 1]);
});

test('the own-profile canvas is attached to the cover and starts only when visible', async () => {
  const h = harness({own:true});
  h.start();
  h.intersect(false);
  h.render();
  assert.equal(h.canvas().className, 'nora-profile-wave-band');
  assert.equal(h.scene.isVideoPlaying(), true);
  assert.deepEqual(h.count(), [0, 0]);
  h.intersect(true);
  h.render();
  assert.deepEqual(h.count(), [1, 0]); // No music analysis yet, even if video and waves both run.
  Object.assign(h.avatar(), {paused: true, ended: true});
  await h.fire('ended', h.avatar());
  assert.deepEqual(h.count(), [1, 1]);
});
