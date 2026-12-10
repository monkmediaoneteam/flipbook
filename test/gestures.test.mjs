import { test } from "node:test";
import assert from "node:assert/strict";
import { actionForDrag, actionForKey, createGestureGate } from "../src/lib/gestures.ts";

test("left goes back, right goes forward, hold closes", () => {
  assert.equal(actionForKey("ArrowLeft"), "prev");
  assert.equal(actionForKey("ArrowRight"), "next");
  assert.equal(actionForKey("Escape"), "close");
  assert.equal(actionForKey("a"), null);
});

test("repeat signals during a turn are dropped, a close waits its turn", () => {
  const gate = createGestureGate(1000);
  assert.equal(gate("next", 0), 0);
  assert.equal(gate("next", 200), null);
  assert.equal(gate("prev", 999), null);
  assert.equal(gate("close", 400), 600);
  assert.equal(gate("next", 1500), null); // the delayed close is still turning
  assert.equal(gate("next", 2000), 0);
});

test("the page follows the mouse drag; clicks and vertical drags do nothing", () => {
  assert.equal(actionForDrag(-200, 10), "next");
  assert.equal(actionForDrag(200, -30), "prev");
  assert.equal(actionForDrag(0, 0), null);
  assert.equal(actionForDrag(59, 0), null);
  assert.equal(actionForDrag(80, 200), null);
});
