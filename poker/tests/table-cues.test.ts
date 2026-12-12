import assert from "node:assert/strict";
import { test } from "node:test";
import { tableCues, type SoundState } from "../src/lib/client/table-cues";

const base: SoundState = { hand: "1", board: 0, pot: 15, actor: "alice", winner: false };

test("starts with the deal, but does not replay a hand on reconnect after the flop", () => {
  assert.deepEqual(tableCues(null, base, "alice"), ["card"]);
  assert.deepEqual(tableCues(null, { ...base, board: 3 }, "alice"), []);
});

test("plays real chips only for accepted increases to the same pot", () => {
  assert.deepEqual(tableCues(base, { ...base, pot: 20, actor: "bob" }, "bob"), ["chip"]);
  assert.deepEqual(tableCues(base, { ...base, pot: 20, board: 3 }, "bob"), ["chip", "card"]);
  assert.deepEqual(tableCues(base, { ...base, pot: 100, hand: "2" }, "alice"), ["card"]);
  assert.deepEqual(tableCues(base, base, "alice"), []);
  assert.deepEqual(tableCues(base, { ...base, actor: "bob" }, "bob"), ["turn"]);
  assert.deepEqual(tableCues(base, { ...base, winner: true, actor: null }, "alice"), ["win"]);
});
