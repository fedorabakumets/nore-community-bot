const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const script = fs.readFileSync(path.join(__dirname, "../community_bot/web/card-game-audio.js"), "utf8");

function harness(muted = false) {
  const started = [], fetched = [], stopped = [];
  const storage = new Map(muted ? [["nora.uno.sound", "off"]] : []);
  let trusted = false, contexts = 0;
  class AudioContext {
    state = "suspended";
    constructor() { contexts++; }
    resume() {
      if (trusted) this.state = "running";
      return Promise.resolve();
    }
    decodeAudioData(data) { return Promise.resolve(data); }
    createGain() { return {gain: {}, connect() {}, disconnect() {}}; }
    createBufferSource() {
      return {
        connect(gain) { return gain; }, disconnect() {},
        start() { started.push(this.buffer); },
        stop() { stopped.push(this.buffer); this.onended(); },
      };
    }
  }
  const window = {AudioContext};
  const document = {hidden: false};
  vm.runInNewContext(script, {
    window, document, performance, setTimeout, clearTimeout,
    localStorage: {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
    fetch: async url => {
      const match = /\/(?:game\/sounds\/(?:uno|poker)\/(\w+)\.mp3|chess-v1\/sounds\/(\w+)\.wav)$/.exec(url);
      assert.ok(match);
      const clip = match[1] || "chess/" + match[2];
      fetched.push(clip);
      return {ok: true, arrayBuffer: async () => clip};
    },
  });
  return {audio: window.NoraCardGameAudio, started, fetched, stopped, storage, document,
    contexts: () => contexts, gesture(fn) { trusted = true; try { fn(); } finally { trusted = false; } }};
}

test("navigation unlocks Durak and UNO before game content handles a tap", async () => {
  const h = harness();
  h.gesture(() => h.audio.prime("durak"));
  const durak = h.audio.channel("durak");
  for (const effect of ["deal", "play", "tick", "win"]) await durak.play(effect);
  durak.close();
  assert.deepEqual(h.stopped, ["deal", "play", "tick", "win"]);
  h.gesture(() => h.audio.prime("uno"));
  const uno = h.audio.channel("uno");
  await uno.play("deal");
  assert.deepEqual(h.started, ["deal", "play", "tick", "win", "deal"]);
  assert.equal(h.contexts(), 1);
  assert.equal(h.fetched.filter(effect => effect === "deal").length, 1);
});

test("keeps UNO mute preference and discards hidden or stale sounds", async () => {
  const h = harness(true), uno = h.audio.channel("uno");
  h.gesture(() => h.audio.prime("uno"));
  await uno.play("win");
  assert.deepEqual(h.started, []);
  assert.equal(h.contexts(), 0);
  h.gesture(() => uno.toggle());
  await uno.play("play");
  assert.equal(h.storage.get("nora.uno.sound"), "on");
  assert.deepEqual([...h.started].sort(), ["play", "select"]);
  const pending = uno.play("win");
  uno.stop();
  await pending;
  h.document.hidden = true;
  await uno.play("deal");
  assert.deepEqual([...h.started].sort(), ["play", "select"]);
});

test("direct launch unlocks on the first in-game gesture if autoplay is blocked", async () => {
  const h = harness(), uno = h.audio.channel("uno");
  uno.unlock();
  await uno.play("deal");
  assert.deepEqual(h.started, []);
  h.gesture(uno.unlock);
  await uno.play("deal");
  assert.deepEqual(h.started, ["deal"]);
});

test("Barricade reuses the unlocked context, and Poker preloads the chip recording", async () => {
  const h = harness();
  let context;
  h.gesture(() => { context = h.audio.prime("barricade"); });
  assert.equal(context.state, "running");
  assert.deepEqual(h.fetched, []);
  h.gesture(() => assert.equal(h.audio.prime("poker"), context));
  await h.audio.channel("poker").play("chip");
  assert.deepEqual(h.started, ["chip"]);
  assert.equal(h.contexts(), 1);
  h.storage.set("nora-poker-sound", "off");
  assert.equal(h.audio.prime("poker"), undefined);
  await h.audio.channel("poker").play("chip");
  assert.deepEqual(h.started, ["chip"]);
});

test("chess plays after a gesture, remembers mute and stops stale clips", async () => {
  const h = harness(), chess = h.audio.channel("chess");
  chess.unlock();
  await chess.play("chessMove");
  assert.deepEqual(h.started, []);
  h.gesture(chess.unlock);
  for (const cue of ["chessMove", "chessCapture", "chessCheck", "chessEnd"]) await chess.play(cue);
  assert.deepEqual(h.started, ["chess/move", "chess/capture", "chess/check", "chess/end"]);
  assert.equal(h.fetched.length, 4);
  chess.toggle();
  assert.equal(h.storage.get("nora.chess.sound"), "off");
  assert.equal(h.audio.channel("chess").enabled, false);
  assert.deepEqual(h.stopped, h.started);
  await chess.play("chessMove");
  h.gesture(chess.toggle);
  const stale = chess.play("chessMove");
  chess.close();
  await stale;
  assert.equal(h.started.length, 4);
});
