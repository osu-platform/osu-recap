import test from "node:test";
import assert from "node:assert/strict";
import { campusFrame, panorama, previewOrder } from "./direction.js";

test("July visits retain the route and summer light from arrival through ambient", () => {
  for (const id of ["shortest", "dawn", "gap", "single"]) {
    for (const elapsed of [0, 3500, 7100]) {
      const frame = campusFrame({ id, durationMs: 7100 }, elapsed, { month: 11 },
        { sceneDate: "2026-07-04", sceneClock: "08:00" });
      assert.equal(frame.month, 6);
      assert.equal(frame.light.v[12], 0);
      assert.ok(frame.light.altitude > 0);
      assert.equal(frame.move, 1);
      assert.equal(typeof frame.camera, "function");
    }
  }
});

test("preview orders only available stories, leaving the input unchanged", () => {
  const ids = ("opening campus-time entrances crossing familiar-gate longest-day shortest weekday " +
    "rhythm dawn early study quiz teachers sport single gap presence subject-presence streak grades year-pass").split(" ");
  const pages = ids.map(id => ({ id })).reverse();
  assert.deepEqual(previewOrder(pages).map(page => page.id), ids);
  assert.equal(pages[0].id, "year-pass");
  assert.deepEqual(previewOrder([pages[0], pages[4]]), [pages[4], pages[0]]);
});

test("camera joins match on wide and narrow screens", () => {
  for (const aspect of [.36, .46, .75]) {
    const pose = (id, elapsed) => campusFrame({ id, durationMs: 5900 }, elapsed, {}).camera([], aspect);
    assert.deepEqual(pose("shortest", 0), panorama);
    assert.deepEqual(pose("presence", 5900), pose("subject-presence", 0));
    assert.deepEqual(pose("grades", 5900), pose("year-pass", 0));
    for (const id of ["shortest", "weekday", "dawn", "study", "quiz", "sport", "single",
      "gap", "presence", "subject-presence", "grades"]) {
      assert.notDeepEqual(pose(id, 0), pose(id, 5900));
      assert.ok(pose(id, 2950).every(Number.isFinite));
    }
  }
});
