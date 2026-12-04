import assert from "node:assert/strict";
import test from "node:test";
import { WalkClock, walkFrame } from "../src/anim.ts";

const walker = () => ({ x: 0, y: 0, task: { phase: "walk" }, held: false, droppedUntil: 0, stunnedUntil: 0, greetUntil: 0 });

test("전체 시계가 정지 자세인 순간에도 첫발부터 네 박자를 밟는다", () => {
  const t = 12, id = 1;
  const oldBeat = Math.floor(t * 8 + (Math.imul(id, 0x85ebca6b) >>> 0) / 4294967296 * 4) % 4;
  assert.equal(oldBeat % 2, 0);
  assert.deepEqual([0, 1, 2, 3].map(i => walkFrame(t + i / 8, t)), [
    { tag: "walk", frame: 0, lift: 1 }, { tag: "idle", frame: 0, lift: 0 },
    { tag: "walk", frame: 1, lift: 1 }, { tag: "idle", frame: 0, lift: 0 },
  ]);
  assert.deepEqual(walkFrame(t, t, true), { tag: "carry", frame: 1, lift: 1 });
});

test("같은 일에서 직각으로 꺾으면 박자를 유지하고 반전하면 첫발을 다시 딛는다", () => {
  const r = walker(), clock = new WalkClock(r);
  r.x = 3;
  clock.update(r, 1);
  r.y = 2;
  clock.update(r, 1.125);
  assert.equal(clock.startedAt, 1);
  r.y = 1;
  clock.update(r, 1.25);
  assert.equal(clock.startedAt, 1.25);
  assert.equal(walkFrame(1.25, clock.startedAt).lift, 1);
});

test("일을 바꾸거나 정지 상태를 마치면 새 박자로 출발한다", () => {
  const r = walker(), clock = new WalkClock(r);
  clock.update(r, 1);
  r.task = { phase: "walk" };
  clock.update(r, 2);
  assert.equal(clock.startedAt, 2);
  r.task.phase = "perform";
  clock.update(r, 3);
  assert.equal(clock.walking, false);
  r.task.phase = "walk";
  r.stunnedUntil = 5;
  clock.update(r, 4);
  assert.equal(clock.walking, false);
  clock.update(r, 5);
  assert.equal(clock.startedAt, 5);
});
