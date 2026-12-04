// MVP 3단계: 주민이 욕구에 따라 행동을 고르고 움직인다 (HLD 8절 1·2층). 실행: npm test -w @everwood/core
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTBox, NEED_DIMS, createSim, DT, type Resident } from "../src/index.ts";
import { utility, riseNeeds, temperature, utilityPolicy } from "../src/agent.ts";
import { candidates } from "../src/rules.ts";
import { crowdGrid, inTerritory, placeSite, type World } from "../src/world.ts";
import { siteNeeded } from "../src/rules.ts";
import { seededRng } from "../src/sim.ts";

const tbox = loadTBox(JSON.parse(readFileSync(new URL("../tbox/semantic.json", import.meta.url), "utf8")));
const screen = { w: 1920, h: 1080 };
const ix = (d: string) => NEED_DIMS.indexOf(d as never);
const run = (sim: ReturnType<typeof createSim>, sec: number) => { for (let i = 0; i < Math.round(sec / DT); i++) sim.step(); };
const fingerprint = (sim: ReturnType<typeof createSim>) =>
  JSON.stringify([...sim.snapshot().residents.values()].map((r) => [r.x.toFixed(3), r.y.toFixed(3), r.task?.action, r.needs.map((n) => n.toFixed(4))]));

function resident(over: Partial<Resident> = {}): Resident {
  return { id: 1, sex: "M", personality: "Kind", x: 960, y: 540, needs: NEED_DIMS.map(() => 0), task: null, nextEvalAt: 0, held: false, droppedUntil: 0, ...over };
}
function world(rs: Resident[]): World {
  return {
    screen,
    residents: new Map(rs.map((r) => [r.id, r])),
    buildings: new Map([[100, { id: 100, fn: "MainBuilding", x: 960, y: 540, complete: true, progress: 0 }]]),
    nextId: 200,
  };
}

test("시드 회귀: 같은 시드는 같은 상태, 다른 시드는 다른 상태", () => {
  const a = createSim({ seed: 42, tbox, screen }), b = createSim({ seed: 42, tbox, screen }), c = createSim({ seed: 7, tbox, screen });
  run(a, 120); run(b, 120); run(c, 120);
  assert.equal(fingerprint(a), fingerprint(b));
  assert.notEqual(fingerprint(a), fingerprint(c));
});

test("욕구 상승: 기본 속도 × 성격 배율, 안전은 오르지 않고 진정만 한다", () => {
  const r = resident({ personality: "Kind" }); // 다정함: 사교·가정 ×1.5
  r.needs[ix("safety")] = 0.5;
  for (let i = 0; i < 60 * 30; i++) riseNeeds(tbox, r, DT, 0);
  assert.ok(Math.abs(r.needs[ix("appetite")]! - 0.001667 * 60) < 1e-3);
  assert.ok(Math.abs(r.needs[ix("social")]! - 0.004167 * 1.5 * 60) < 1e-3);
  assert.equal(r.needs[ix("safety")], 0); // 30초면 0.5에서 0까지 진정
});

test("이동 drain: 100px 걸으면 식욕 +0.01, 휴식 +0.015", () => {
  const r = resident();
  riseNeeds(tbox, r, 0, 100);
  assert.ok(Math.abs(r.needs[ix("appetite")]! - 0.01) < 1e-9);
  assert.ok(Math.abs(r.needs[ix("rest")]! - 0.015) < 1e-9);
});

test("Utility 식: s·a − 거리 비용 × 피로 항 + 유지 보너스 (손 계산과 일치)", () => {
  const r = resident({ personality: "Timid" }); // 거리 ×1.5, 유지 ×1
  r.needs[ix("rest")] = 0.5; // s = 0.25
  const w = world([r]);
  const diag = Math.hypot(screen.w, screen.h);
  const c = { action: "Rest", x: r.x + 300, y: r.y, effects: { rest: 0.6 } };
  const expected = 0.25 * 0.6 - 0.3 * 1.5 * (1 + 0.25) * (300 / diag);
  assert.ok(Math.abs(utility(tbox, w, r, c, false) - expected) < 1e-12);
  assert.ok(Math.abs(utility(tbox, w, r, c, true) - (expected + 0.1)) < 1e-12);
});

test("softmax: 온도 0이면 최댓값, 겁 많음 ∧ 안전 > 0.8이면 온도 0", () => {
  assert.equal(utilityPolicy.choose([0.1, 0.5, 0.3], 0, seededRng(1)), 1);
  const r = resident({ personality: "Timid" });
  assert.equal(temperature(tbox, r), 0.05);
  r.needs[ix("safety")] = 0.9;
  assert.equal(temperature(tbox, r), 0);
});

test("급한 욕구가 행동을 정한다: 휴식이 급하면 움막에서 쉬기가 최고점", () => {
  const r = resident({ x: 700, y: 400 }), o = resident({ id: 2, x: 1200, y: 700 });
  r.needs[ix("rest")] = 1;
  const w = world([r, o]);
  const cs = candidates(w, tbox, r, seededRng(3), crowdGrid(w, 64));
  const us = cs.map((c) => utility(tbox, w, r, c, false));
  assert.equal(cs[us.indexOf(Math.max(...us))]!.action, "Rest");
});

test("Idle 점수보다 낮은 후보는 뽑지 않는다 (욕구 0인 행동을 고르지 않음)", () => {
  const sim = createSim({ seed: 5, tbox, screen, residents: 60 });
  for (const r of sim.snapshot().residents.values()) (r as Resident).needs = NEED_DIMS.map((d) => (d === "rest" ? 1 : 0));
  sim.step();
  for (const r of sim.snapshot().residents.values()) assert.equal(r.task?.action, "Rest", `주민 ${r.id}(${r.personality})`);
});

test("C1: 들린 주민은 후보가 없고, pick하면 안전이 오르며, drop 후 다시 행동한다", () => {
  const r = resident();
  r.held = true;
  const w = world([r]);
  assert.deepEqual(candidates(w, tbox, r, seededRng(1), crowdGrid(w, 64)), []);

  const sim = createSim({ seed: 1, tbox, screen });
  const id = [...sim.snapshot().residents.keys()][0]!;
  sim.command({ type: "pick", id });
  sim.command({ type: "moveTo", x: 5000, y: -10 });
  run(sim, 3);
  const held = sim.snapshot().residents.get(id)!;
  assert.equal(held.task, null);
  assert.deepEqual([held.x, held.y], [screen.w, 0]); // 화면 밖으로는 못 끈다
  assert.ok(held.needs[ix("safety")]! > 0.5);
  sim.command({ type: "drop" });
  run(sim, 0.5);
  assert.equal(sim.snapshot().residents.get(id)!.task, null); // 철푸덕(0.6초) 동안은 행동하지 않는다
  run(sim, 0.5);
  assert.notEqual(sim.snapshot().residents.get(id)!.task, null);
});

test("C3: 목적지는 문명 영역 안이고, 붐비는 칸(6명 이상)은 고르지 않는다", () => {
  const crowd = Array.from({ length: 6 }, (_, i) => resident({ id: 10 + i, x: 970, y: 550 })); // 같은 64px 칸
  const r = resident({ x: 400, y: 300 });
  const w = world([r, ...crowd]);
  const grid = crowdGrid(w, 64);
  const rng = seededRng(9);
  for (let i = 0; i < 300; i++) {
    for (const c of candidates(w, tbox, r, rng, grid)) {
      if (c.building !== undefined) continue;
      assert.ok(inTerritory(w, tbox, c.x, c.y), `${c.action} 목적지가 영역 밖`);
      assert.ok(!(Math.floor(c.x / 64) === 15 && Math.floor(c.y / 64) === 8), `${c.action}이 붐비는 칸을 골랐다`);
    }
  }
});

test("10분 실행: 모두 화면 안에 있고, 각자 여러 행동을 하며, 욕구가 무한히 쌓이지 않는다", () => {
  const sim = createSim({ seed: 42, tbox, screen });
  const seen = new Map<number, Set<string>>();
  for (let i = 0; i < 10 * 60 * 30; i++) {
    sim.step();
    for (const r of sim.snapshot().residents.values()) {
      assert.ok(r.x >= 0 && r.x <= screen.w && r.y >= 0 && r.y <= screen.h);
      if (r.task) (seen.get(r.id) ?? seen.set(r.id, new Set()).get(r.id)!).add(r.task.action);
    }
  }
  for (const [id, acts] of seen) assert.ok(acts.size >= 3, `주민 ${id}의 행동 종류 ${[...acts]}`);
  // 움막에서 쉬기·탐색이 채워지므로 휴식·탐색은 10분 뒤에도 바닥에 붙지 않는다. 식욕은 화덕이 없어 오르기만 한다 (6단계)
  for (const r of sim.snapshot().residents.values()) {
    assert.ok(r.needs[ix("rest")]! < 0.95 && r.needs[ix("explore")]! < 0.95, `주민 ${r.id} 욕구 ${r.needs.map((n) => n.toFixed(2))}`);
  }
});

test("건축: 화덕이 없으면 1초 안에 움막 아래 가지에 부지가 생기고, 주민이 지어 완공한다", () => {
  const sim = createSim({ seed: 42, tbox, screen });
  run(sim, 1.1);
  const site = [...sim.snapshot().buildings.values()].find((b) => b.fn === "Hearth")!;
  assert.ok(site && !site.complete);
  assert.deepEqual([Math.round(site.x), Math.round(site.y)], [960, 540 + 96]); // center 가지 = 아래(90°), 간격 96
  let doneAt = -1;
  for (let i = 0; i < 10 * 60 * 30 && doneAt < 0; i++) { sim.step(); if (site.complete) doneAt = sim.snapshot().time; }
  assert.ok(doneAt > 0, "10분 안에 완공되지 않음");
  assert.ok(site.progress >= tbox.buildings.get("Hearth")!.workRequired);
  // 완공 후에는 먹기가 가능하다
  let ate = false;
  for (let i = 0; i < 10 * 60 * 30 && !ate; i++) { sim.step(); for (const r of sim.snapshot().residents.values()) if (r.task?.action === "Eat") ate = true; }
  assert.ok(ate, "완공 후 10분 동안 아무도 먹지 않음");
});

test("건축: 동시 부지는 최대 2곳, 가지 끝이 막히면 ±30°로 갈라진다", () => {
  const w = world([]);
  w.buildings.set(1, { id: 1, fn: "Hearth", x: 0, y: 0, complete: false, progress: 0 });
  w.buildings.set(2, { id: 2, fn: "Enclosure", x: 0, y: 0, complete: false, progress: 0 });
  assert.equal(siteNeeded(w, tbox), null);

  const v = world([]);
  v.buildings.set(5, { id: 5, fn: "Dwelling", x: 960, y: 540 + 96, complete: true, progress: 60 });
  const p = placeSite(v, tbox, "Hearth")!; // center 가지는 움막에서 바로 뻗는다: 90°가 막혀 120° 또는 60°
  const deg = Math.round((Math.atan2(p.y - 540, p.x - 960) * 180) / Math.PI);
  assert.equal(deg, 120);
  assert.equal(p.parent, 100);
});
