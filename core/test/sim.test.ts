// MVP 3단계: 주민이 욕구에 따라 행동을 고르고 움직인다 (HLD 8절 1·2층). 실행: npm test -w @everwood/core
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTBox, NEED_DIMS, createSim, DT, type Resident } from "../src/index.ts";
import { utility, riseNeeds, temperature, utilityPolicy } from "../src/agent.ts";
import { candidates } from "../src/rules.ts";
import { crowdGrid, inTerritory, onRoad, placeSite, roads, type World } from "../src/world.ts";
import { siteNeeded } from "../src/rules.ts";
import { breedPens, canSlaughter, deliveryHearth, penAccepts } from "../src/livestock.ts";
import { seededRng } from "../src/sim.ts";
import { breakUp, chatted, greetCheck, moveIn, relOf, waitingCouples } from "../src/social.ts";
import type { SimEvent } from "../src/world.ts";

const tbox = loadTBox(JSON.parse(readFileSync(new URL("../tbox/semantic.json", import.meta.url), "utf8")));
const screen = { w: 1920, h: 1080 };
const ix = (d: string) => NEED_DIMS.indexOf(d as never);
const run = (sim: ReturnType<typeof createSim>, sec: number) => { for (let i = 0; i < Math.round(sec / DT); i++) sim.step(); };
const fingerprint = (sim: ReturnType<typeof createSim>) =>
  JSON.stringify([...sim.snapshot().residents.values()].map((r) => [r.x.toFixed(3), r.y.toFixed(3), r.task?.action, r.needs.map((n) => n.toFixed(4))]));

function resident(over: Partial<Resident> = {}): Resident {
  return { id: 1, sex: "M", personality: "Kind", x: 960, y: 540, needs: NEED_DIMS.map(() => 0), task: null, nextEvalAt: 0, held: false, droppedUntil: 0, stunnedUntil: 0, emotion: null, stage: "Adult", bornAt: 0, adultAt: 0, deathAt: 1e9, parents: [], reboundUntil: 0, invitedUntil: 0, greetUntil: 0, ...over };
}
function world(rs: Resident[]): World {
  return {
    screen,
    residents: new Map(rs.map((r) => [r.id, r])),
    buildings: new Map([[100, { id: 100, fn: "MainBuilding", x: 960, y: 540, complete: true, progress: 0 }]]),
    animals: new Map(),
    nextId: 200,
    time: 0,
    relations: new Map(),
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
  run(sim, tbox.tuning.droppedSec - 0.1);
  assert.equal(sim.snapshot().residents.get(id)!.task, null); // 철푸덕(droppedSec) 동안은 행동하지 않는다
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
  const sim = createSim({ seed: 42, tbox, screen, spawnResidents: false }); // 처음 6명만 본다 (막 나타난 주민은 행동이 적다)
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
  assert.deepEqual([Math.round(site.x), Math.round(site.y)], [960, 540 + tbox.tuning.buildingSpacingPx]); // center 가지 = 아래(90°), 가지 간격만큼
  let doneAt = -1;
  for (let i = 0; i < 10 * 60 * 30 && doneAt < 0; i++) { sim.step(); if (site.complete) doneAt = sim.snapshot().time; }
  assert.ok(doneAt > 0, "10분 안에 완공되지 않음");
  assert.ok(site.progress >= tbox.buildings.get("Hearth")!.workRequired);
  // 완공 후에는 먹기가 가능하다
  let ate = false;
  for (let i = 0; i < 15 * 60 * 30 && !ate; i++) { sim.step(); for (const r of sim.snapshot().residents.values()) if (r.task?.action === "Eat") ate = true; }
  assert.ok(ate, "완공 후 15분 동안 아무도 먹지 않음");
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

// 가축 규칙 테스트용: 우리 하나가 있는 세계에 가축을 넣는다
function animal(w: World, id: number, species: string, sex: "M" | "F", pen?: number) {
  w.animals.set(id, { id, species, sex, x: 0, y: 0, pen, state: "graze", tx: 0, ty: 0, until: 0 });
  return w.animals.get(id)!;
}

test("C9 (우리 단위): 우리마다 같은 성별을 pairsKeptPerPen(2)마리씩 남기고 도축한다", () => {
  const w = world([]);
  const m1 = animal(w, 1, "Cow", "M", 50); animal(w, 2, "Cow", "M", 50);
  const f1 = animal(w, 3, "Cow", "F", 50); animal(w, 4, "Cow", "F", 50); animal(w, 5, "Cow", "F", 50);
  assert.deepEqual([canSlaughter(w, tbox, m1), canSlaughter(w, tbox, f1)], [false, true]); // 수2·암3 → 암컷만
  w.animals.delete(5);
  assert.deepEqual([canSlaughter(w, tbox, m1), canSlaughter(w, tbox, f1)], [false, false]); // 수2·암2 → 둘 다 불가 (쌍 2개 유지)
  animal(w, 6, "Cow", "F", 51); animal(w, 7, "Cow", "F", 51);
  assert.equal(canSlaughter(w, tbox, f1), false); // 다른 우리의 암컷은 이 우리 몫으로 세지 않는다
  const v = world([]);
  const g = animal(v, 1, "Pig", "F", 50); animal(v, 2, "Pig", "F", 50); animal(v, 3, "Pig", "F", 50);
  assert.equal(canSlaughter(v, tbox, g), true); // 암3·수0 → 남는 1마리는 잡는다 (한 성별로 찬 우리가 막히지 않게). 2마리는 짝을 기다린다
  assert.equal(canSlaughter(v, tbox, animal(v, 4, "Pig", "F")), false); // 우리 밖 가축은 도축 대상이 아니다
});

const PEN = tbox.buildings.get("Enclosure")!.capacity;
test("C10: 우리는 한 종만, 수용량까지만 받는다", () => {
  const w = world([]);
  const pen = { id: 50, fn: "Enclosure", x: 0, y: 0, complete: true, progress: 90 };
  w.buildings.set(50, pen);
  assert.equal(penAccepts(w, tbox, pen, "Cow"), true);
  animal(w, 1, "Cow", "M", 50);
  assert.equal(penAccepts(w, tbox, pen, "Pig"), false);
  for (let i = 2; i <= PEN; i++) animal(w, i, "Cow", "F", 50);
  assert.equal(penAccepts(w, tbox, pen, "Cow"), false);
});

test("R14: 우리 안 암수가 있으면 번식하고, 쿨다운 동안은 다시 번식하지 않는다", () => {
  const w = world([]);
  w.buildings.set(50, { id: 50, fn: "Enclosure", x: 0, y: 0, complete: true, progress: 90 });
  animal(w, 1, "Chicken", "M", 50); animal(w, 2, "Chicken", "F", 50);
  const always = () => 0; // 확률 판정이 항상 성공하도록
  assert.equal(breedPens(w, tbox, always, 100).length, 1);
  assert.equal([...w.animals.values()].filter((a) => a.pen === 50 && a.species === "Chicken").length, 3);
  const cd = tbox.livestock.breedCooldownSec;
  assert.equal(breedPens(w, tbox, always, 100 + cd - 1).length, 0); // 쿨다운
  assert.equal(breedPens(w, tbox, always, 100 + cd).length, 1);
});

test("R14·C10: 몰고 들어오는 중인 가축으로 자리가 차면 번식하지 않는다 (4× Runner가 잡은 11마리)", () => {
  const w = world([]);
  w.buildings.set(50, { id: 50, fn: "Enclosure", x: 0, y: 0, complete: true, progress: 90 });
  animal(w, 1, "Cow", "M", 50);
  for (let i = 2; i <= PEN - 1; i++) animal(w, i, "Cow", "F", 50);
  const out = animal(w, 100, "Cow", "F");
  const r = resident({ id: 9 });
  r.task = { action: "Herd", x: 0, y: 0, building: 50, animal: out.id, stage: 1, effects: {}, phase: "walk", performLeft: 0 };
  w.residents.set(9, r);
  assert.equal(breedPens(w, tbox, () => 0, 100).length, 0);
});

test("식량 순환: 주민이 늘어 우리를 짓고, 가축을 몰고 도축해 화덕 재고가 생기며 먹는다", () => {
  const sim = createSim({ seed: 42, tbox, screen });
  let herded = false, stocked = false, ate = false;
  for (let i = 0; i < 30 * 60 * 30 && !(herded && stocked && ate); i++) {
    sim.step();
    const s = sim.snapshot();
    if ([...s.animals.values()].some((a) => a.pen !== undefined)) herded = true;
    if ([...s.buildings.values()].some((b) => (b.stock ?? 0) > 0)) stocked = true;
    if ([...s.residents.values()].some((r) => r.task?.action === "Eat" && r.task.phase === "perform")) ate = true;
  }
  assert.deepEqual({ herded, stocked, ate }, { herded: true, stocked: true, ate: true });
});

test("C9 경쟁 조건: 다른 주민이 이미 도축하러 데려가는 가축은 남은 수에서 뺀다", () => {
  const w = world([]);
  const m1 = animal(w, 1, "Cow", "M", 50), m2 = animal(w, 2, "Cow", "M", 50);
  animal(w, 3, "Cow", "M", 50); animal(w, 4, "Cow", "F", 50);
  assert.equal(canSlaughter(w, tbox, m2), true);
  const r = resident({ id: 9 });
  r.task = { action: "Slaughter", x: 0, y: 0, building: 60, animal: m1.id, stage: 0, effects: {}, phase: "walk", performLeft: 0 };
  w.residents.set(9, r);
  assert.equal(canSlaughter(w, tbox, m2), false); // m1이 곧 사라지므로 m2를 잡으면 수컷이 1마리만 남는다
});

test("R14 (12-04): 우리 안 암수 쌍마다 따로 번식 판정한다", () => {
  const w = world([]);
  w.buildings.set(50, { id: 50, fn: "Enclosure", x: 0, y: 0, complete: true, progress: 90 });
  animal(w, 1, "Pig", "M", 50); animal(w, 2, "Pig", "M", 50); animal(w, 3, "Pig", "F", 50); animal(w, 4, "Pig", "F", 50); animal(w, 5, "Pig", "F", 50);
  assert.equal(breedPens(w, tbox, () => 0, 100).length, 2); // 쌍 2개 → 2마리
  for (let i = 6; i <= PEN - 2; i++) animal(w, i, "Pig", "M", 50); // 5 + 새끼 2 + 나머지 = 수용량, 꽉 참
  assert.equal(breedPens(w, tbox, () => 0, 1000).length, 0);
});

test("배치 (12-04): 집은 관청 곁 주거 쪽부터, 그다음 집끼리 housingSpacingPx 간격으로 붙는다", () => {
  const w = world([]);
  const placed: { x: number; y: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const p = placeSite(w, tbox, "Dwelling")!;
    assert.ok(p, `${i}번째 집 자리가 없음`);
    w.buildings.set(200 + i, { id: 200 + i, fn: "Dwelling", x: p.x, y: p.y, complete: true, progress: 60, parent: p.parent });
    placed.push(p);
  }
  const s = tbox.tuning.housingSpacingPx, gap = tbox.tuning.buildingSpacingPx;
  assert.equal(Math.round(Math.hypot(placed[0]!.x - 960, placed[0]!.y - 540)), gap / 2); // 첫 집은 관청 바로 옆
  assert.ok(placed.every((p) => p.x < 960), "관청의 화덕·목축 쪽(오른쪽·아래 축)으로 넘어가지 않는다");
  for (const a of placed) for (const b of placed) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= s - 0.5);
  // 12채가 반경 4칸 안에 모인다 (이전 사슬 배치는 9채에서 멈췄다)
  assert.ok(placed.every((p) => Math.hypot(p.x - 960, p.y - 540) <= gap / 2 + 4 * s));
});

test("우리 추가: 받아 줄 우리가 없는 방목 가축이 있으면 우리 부지를 하나 더 만든다", () => {
  const w = world([]);
  w.buildings.set(40, { id: 40, fn: "Hearth", x: 960, y: 636, complete: true, progress: 30, stock: 0 });
  w.buildings.set(50, { id: 50, fn: "Enclosure", x: 1056, y: 540, complete: true, progress: 90 });
  w.buildings.set(60, { id: 60, fn: "Butchery", x: 1152, y: 540, complete: true, progress: 60 });
  animal(w, 1, "Cow", "M", 50);
  assert.equal(siteNeeded(w, tbox), null); // 방목 가축 없음
  animal(w, 2, "Cow", "F"); // 소 우리가 받아 준다
  assert.equal(siteNeeded(w, tbox), null);
  animal(w, 3, "Pig", "F"); // 돼지를 받을 우리가 없다
  assert.equal(siteNeeded(w, tbox), "Enclosure");
  // 12-05: 소 우리가 꽉 차도 소 우리를 또 짓지 않는다 (종마다 1곳)
  w.animals.delete(3);
  for (let i = 4; i <= PEN + 2; i++) animal(w, i, "Cow", "F", 50);
  animal(w, 99, "Cow", "F");
  assert.equal(siteNeeded(w, tbox), null);
  // 어른이 adultsPerExtraPen명이 되면 종마다 1곳 더 지을 수 있다
  for (let i = 0; i < tbox.livestock.adultsPerExtraPen; i++) w.residents.set(1000 + i, resident({ id: 1000 + i }));
  w.buildings.set(41, { id: 41, fn: "Hearth", x: 900, y: 636, complete: true, progress: 30, stock: 0 }); // 화덕·도축 추가 규칙은 채운 상태
  w.buildings.set(42, { id: 42, fn: "Hearth", x: 1020, y: 636, complete: true, progress: 30, stock: 0 });
  w.buildings.set(61, { id: 61, fn: "Butchery", x: 1248, y: 540, complete: true, progress: 60 });
  assert.equal(siteNeeded(w, noSpare), "Enclosure");
});

test("건축 (12-05): 부지 하나에 buildersPerSite명까지만 Build 후보가 생긴다", () => {
  const w = world([]);
  w.buildings.set(40, { id: 40, fn: "Hearth", x: 960, y: 636, complete: false, progress: 0 });
  const rs = [1, 2, 3, 4].map((id) => resident({ id }));
  for (const r of rs) w.residents.set(r.id, r);
  const build = (r: (typeof rs)[number]) => candidates(w, tbox, r, () => 0.5, new Map()).some((c) => c.action === "Build");
  for (const r of rs.slice(0, tbox.tuning.buildersPerSite)) r.task = { action: "Build", x: 960, y: 636, building: 40, effects: {}, phase: "perform", performLeft: 1 };
  assert.equal(build(rs[3]!), false);
});

test("충돌: 건물을 가로지르다 부딪히면 연출 동안 멈추고, 다혈질만 화난다 (R8)", () => {
  const sim = createSim({ seed: 42, tbox, screen });
  let bumps = 0;
  const seen = new Set<number>();
  for (let i = 0; i < 20 * 60 * 30; i++) {
    sim.step();
    const t = sim.snapshot().time;
    for (const r of sim.snapshot().residents.values()) {
      if (t >= r.stunnedUntil || seen.has(r.id * 100000 + Math.round(r.stunnedUntil))) continue;
      seen.add(r.id * 100000 + Math.round(r.stunnedUntil));
      bumps++;
      assert.equal(r.emotion?.kind, r.personality === "HotTempered" ? "Angry" : "Hurt");
    }
  }
  assert.ok(bumps > 0, "20분 동안 충돌이 없음");
});

test("연애 (C6): 친밀도가 기준을 넘은 성인 이성끼리 대화하면 확률로 연인이 되고, 이벤트는 한 번만 나온다", () => {
  const a = resident({ id: 1, sex: "M" }), b = resident({ id: 2, sex: "F" }), c = resident({ id: 3, sex: "M" });
  const w = world([a, b, c]), ev: SimEvent[] = [];
  const always = () => 0; // 확률 판정 항상 통과
  chatted(w, tbox, a, c, always, 0, ev); // 동성: 친밀도만 오른다
  for (let i = 0; i < 10; i++) chatted(w, tbox, a, b, always, i, ev);
  assert.equal(a.partner, 2); assert.equal(b.partner, 1);
  assert.equal(relOf(w, 1, 2)!.kind, "Romance");
  assert.equal(relOf(w, 1, 3)!.kind, "Acquaintance");
  assert.deepEqual(ev, [{ type: "RomanceStarted", a: 1, b: 2 }]);
});

test("이별: 한 명은 집을 나가고 둘 다 재연애 쿨다운 동안 연애하지 않는다", () => {
  const a = resident({ id: 1, sex: "M", home: 100 }), b = resident({ id: 2, sex: "F", home: 100 });
  const w = world([a, b]), ev: SimEvent[] = [];
  const always = () => 0;
  for (let i = 0; i < 10; i++) chatted(w, tbox, a, b, always, 0, ev);
  breakUp(w, tbox, a, b, "User", always, 0, ev);
  assert.equal(a.partner, undefined); assert.equal(b.partner, undefined);
  assert.equal([a.home, b.home].filter((h) => h === undefined).length, 1);
  chatted(w, tbox, a, b, always, 10, ev);
  assert.equal(a.partner, undefined, "쿨다운 중 재연애");
  chatted(w, tbox, a, b, always, tbox.relationship.rebondCooldownSec + 1, ev);
  assert.equal(a.partner, 2);
});

test("동거: 빈 완공 집에 대기 커플이 들어가고, 부지 주인 커플이 먼저다", () => {
  const rs = [1, 2, 3, 4].map((id) => resident({ id, sex: id % 2 ? "M" : "F" }));
  const w = world(rs), ev: SimEvent[] = [];
  for (let i = 0; i < 10; i++) { chatted(w, tbox, rs[0]!, rs[1]!, () => 0, 0, ev); chatted(w, tbox, rs[2]!, rs[3]!, () => 0, 0, ev); }
  assert.equal(waitingCouples(w).length, 2);
  w.buildings.set(70, { id: 70, fn: "Dwelling", x: 900, y: 540, complete: true, progress: 0, owners: [3, 4] });
  moveIn(w);
  assert.equal(rs[2]!.home, 70); assert.equal(rs[3]!.home, 70); assert.equal(rs[0]!.home, undefined);
  assert.equal(waitingCouples(w).length, 1);
});

test("연인 인사: 가까이 있는 연인이 둘 다 한가하면 멈춰 인사하고, 일하는 중이면 안 한다", () => {
  const a = resident({ id: 1, sex: "M" }), b = resident({ id: 2, sex: "F", x: 980 });
  const w = world([a, b]);
  for (let i = 0; i < 10; i++) chatted(w, tbox, a, b, () => 0, 0, []);
  b.task = { action: "Build", x: 0, y: 0, effects: {}, phase: "walk", performLeft: 0 };
  greetCheck(w, tbox, 0);
  assert.equal(a.greetUntil, 0);
  b.task = null;
  greetCheck(w, tbox, 0);
  assert.equal(a.greetUntil, tbox.relationship.greetDurationSec);
  assert.equal(b.greetUntil, tbox.relationship.greetDurationSec);
});

test("세월 (12-05 배속 없음, 이전 4× 값이 기본): 연애·출생·성장·수명 사망이 일어나고 인구 상한을 지킨다", () => {
  // 흐름 검증만 하려고 출생 확률을 올린다
  const raw = JSON.parse(readFileSync(new URL("../tbox/semantic.json", import.meta.url), "utf8"));
  raw.birth.chancePerAffinity = 1;
  raw.lifeTime.adultLifespanSec = 900; // 기본 1800(±20%)이면 20분 안에 죽지 않는다. 흐름만 본다
  const sim = createSim({ seed: 1, tbox: loadTBox(raw), screen });
  const seen: Record<string, number> = {};
  let grown = 0;
  const babies = new Set<number>();
  for (let i = 0; i < 20 * 60 * 30; i++) {
    sim.step();
    for (const e of sim.takeEvents()) seen[e.type] = (seen[e.type] ?? 0) + 1;
    if (i % 30) continue;
    for (const r of sim.snapshot().residents.values()) {
      if (r.stage === "Baby") babies.add(r.id);
      else if (babies.delete(r.id)) grown++;
    }
    assert.ok(sim.snapshot().residents.size <= tbox.population.max);
  }
  assert.ok(seen.RomanceStarted! > 0, "연애 없음");
  assert.ok(seen.Died! > 0, "수명 사망 없음");
  assert.ok(seen.Born! > 0, "출생 없음");
  assert.ok(grown > 0, "성장 없음");
  assert.equal(sim.takeEvents().length, 0); // 읽으면 비운다
});

// 12-05 빈 집 미리 짓기(adultsPerSpareHome)를 끈 TBox: 건물 수 규칙만 따로 본다
const noSpare = (() => { const raw = JSON.parse(readFileSync(new URL("../tbox/semantic.json", import.meta.url), "utf8")); raw.tuning.adultsPerSpareHome = 1e9; raw.tuning.adultsPerField = 1e9; return loadTBox(raw); })();

test("도축 건물 추가: 성인이 도축 건물 수 × residentsPerButchery를 넘으면 도축 건물 부지", () => {
  const N = tbox.tuning.residentsPerButchery;
  const rs = Array.from({ length: N }, (_, i) => resident({ id: i + 1, sex: i % 2 ? "F" : "M" }));
  const w = world(rs);
  // 화덕은 충분히 있는 상태로 둔다 (화덕 추가가 먼저 걸리지 않게)
  for (let i = 0; i < Math.ceil(N / tbox.tuning.residentsPerHearth) + 1; i++) w.buildings.set(40 + i, { id: 40 + i, fn: "Hearth", x: 960 + 20 * i, y: 636, complete: true, progress: 30, stock: 0 });
  w.buildings.set(50, { id: 50, fn: "Enclosure", x: 1056, y: 540, complete: true, progress: 90 });
  w.buildings.set(60, { id: 60, fn: "Butchery", x: 1152, y: 540, complete: true, progress: 60 });
  assert.equal(siteNeeded(w, noSpare), null); // 정확히 N명은 1곳으로 충분
  w.residents.set(9999, resident({ id: 9999 }));
  assert.equal(siteNeeded(w, noSpare), "Butchery");
});

test("화덕 추가: 성인이 화덕 수 × residentsPerHearth를 넘으면 화덕 부지, 자리가 없으면 다음 필요 건물로 넘어간다", () => {
  const N = tbox.tuning.residentsPerHearth;
  const rs = Array.from({ length: N }, (_, i) => resident({ id: i + 1, sex: i % 2 ? "F" : "M" }));
  const w = world(rs);
  w.buildings.set(40, { id: 40, fn: "Hearth", x: 960, y: 636, complete: true, progress: 30, stock: 0 });
  w.buildings.set(50, { id: 50, fn: "Enclosure", x: 1056, y: 540, complete: true, progress: 90 }); // 목축 가지 규칙은 이미 채운 상태
  w.buildings.set(60, { id: 60, fn: "Butchery", x: 1152, y: 540, complete: true, progress: 60 });
  assert.equal(siteNeeded(w, noSpare), null); // 정확히 N명은 화덕 1곳으로 충분
  w.residents.set(999, resident({ id: 999, stage: "Baby" }));
  assert.equal(siteNeeded(w, noSpare), null); // 아기는 먹지 않으니 세지 않는다
  w.residents.set(998, resident({ id: 998 }));
  assert.equal(siteNeeded(w, noSpare), "Hearth");
  // 화덕 가지에 놓을 자리가 없으면 화덕은 건너뛰고 대기 커플의 집을 짓는다
  const rad = (d: number) => (d * Math.PI) / 180;
  for (const [id, d] of [[41, 120], [42, 60]] as const)
    w.buildings.set(id, { id, fn: "Hearth", x: 960 + 96 * Math.cos(rad(d)), y: 540 + 96 * Math.sin(rad(d)), complete: true, progress: 30, stock: 0 });
  for (let i = 1000; i < 1000 + 2 * N + 1; i++) w.residents.set(i, resident({ id: i }));
  w.buildings.set(61, { id: 61, fn: "Butchery", x: 1248, y: 540, complete: true, progress: 60 }); // 도축 건물 추가 규칙은 채운 상태
  assert.equal(siteNeeded(w, noSpare), "Hearth"); // 12-04: 움막 둘레 세 자리가 차도 기존 화덕에서 아래로 갈라진다
  w.screen = { w: 1920, h: 680 }; // 아래쪽 화면이 끝나 화덕 가지에 더 놓을 곳이 없게 만든다
  assert.equal(siteNeeded(w, noSpare), null); // 화덕이 더 필요하지만 놓을 자리가 없다
  for (let i = 0; i < 10; i++) chatted(w, tbox, rs[0]!, rs[1]!, () => 0, 0, []);
  assert.equal(siteNeeded(w, noSpare), "Dwelling");
});

test("고기 배달: 재고가 가장 적은 화덕, 같으면 가까운 화덕으로 간다", () => {
  const w = world([]);
  w.buildings.set(40, { id: 40, fn: "Hearth", x: 960, y: 636, complete: true, progress: 30, stock: 5 });
  w.buildings.set(41, { id: 41, fn: "Hearth", x: 912, y: 623, complete: true, progress: 30, stock: 0 });
  w.buildings.set(42, { id: 42, fn: "Hearth", x: 1008, y: 623, complete: true, progress: 30, stock: 0 });
  w.buildings.set(43, { id: 43, fn: "Hearth", x: 1100, y: 700, complete: false, progress: 0 }); // 부지는 받지 않는다
  assert.equal(deliveryHearth(w, 1100, 540)!.id, 42);
  w.buildings.get(42)!.stock = 10;
  assert.equal(deliveryHearth(w, 1100, 540)!.id, 41);
});

test("먹기 기준: 식욕이 eatMinAppetite 미만이면 재고가 있어도 Eat 후보가 없다", () => {
  const A = NEED_DIMS.indexOf("appetite");
  const r = resident({ id: 1 });
  const w = world([r]);
  w.buildings.set(40, { id: 40, fn: "Hearth", x: 960, y: 636, complete: true, progress: 30, stock: 10 });
  const eat = () => candidates(w, tbox, r, seededRng(1), crowdGrid(w, tbox.tuning.crowdCellPx)).some((c) => c.action === "Eat");
  r.needs[A] = tbox.tuning.eatMinAppetite - 0.01;
  assert.equal(eat(), false);
  r.needs[A] = tbox.tuning.eatMinAppetite;
  assert.equal(eat(), true);
});

test("겹침 (12-05): 걷지 않는 주민끼리는 personalSpacePx 안으로 포개지지 않는다", () => {
  const sim = createSim({ seed: 42, tbox, screen });
  let worst = Infinity;
  for (let i = 0; i < 10 * 60 * 30; i++) {
    sim.step();
    if (i % 300) continue;
    const still = [...sim.snapshot().residents.values()].filter((r) => !r.held && r.task?.phase !== "walk");
    for (const a of still) for (const b of still) if (a.id < b.id) worst = Math.min(worst, Math.hypot(a.x - b.x, a.y - b.y));
  }
  assert.ok(worst >= tbox.tuning.personalSpacePx * 0.5 - 1e-6, `가장 가까운 두 주민 ${worst.toFixed(1)}px`);
});

test("화덕 재고 (12-05): 재고가 hearthStockMax에 닿으면 도축 후보가 없다", () => {
  const w = world([]);
  const hearth = { id: 40, fn: "Hearth", x: 960, y: 636, complete: true, progress: 30, stock: 0 };
  w.buildings.set(40, hearth);
  w.buildings.set(50, { id: 50, fn: "Enclosure", x: 1056, y: 540, complete: true, progress: 90 });
  w.buildings.set(60, { id: 60, fn: "Butchery", x: 1152, y: 540, complete: true, progress: 60 });
  for (let i = 1; i <= 6; i++) animal(w, i, "Cow", i % 2 ? "M" : "F", 50);
  const r = resident({ id: 9 });
  w.residents.set(9, r);
  const slaughter = () => candidates(w, tbox, r, () => 0.5, new Map()).some((c) => c.action === "Slaughter");
  assert.equal(slaughter(), true);
  hearth.stock = tbox.tuning.hearthStockMax;
  assert.equal(slaughter(), false);
});

test("길 (12-05): 완공 건물과 완공된 부모 사이만 길이다", () => {
  const w = world([]);
  w.buildings.set(40, { id: 40, fn: "Hearth", x: 960, y: 636, complete: false, progress: 0, parent: 100 });
  const W = tbox.tuning.roadWidthPx;
  assert.equal(onRoad(roads(w), W, 960, 590), false); // 짓는 중이면 길이 없다
  w.buildings.get(40)!.complete = true;
  assert.equal(onRoad(roads(w), W, 960, 590), true); // 관청(960,540)–화덕(960,636) 사이
  assert.equal(onRoad(roads(w), W, 960 + W, 590), false); // 길 폭 밖
});

test("빈 집 미리 짓기 (12-05 A안): 대기 커플이 없어도 어른 adultsPerSpareHome명마다 빈 집 1채", () => {
  const N = tbox.tuning.adultsPerSpareHome;
  const w = world(Array.from({ length: N - 1 }, (_, i) => resident({ id: i + 1 })));
  w.buildings.set(40, { id: 40, fn: "Hearth", x: 960, y: 636, complete: true, progress: 30, stock: 0 });
  w.buildings.set(50, { id: 50, fn: "Enclosure", x: 1056, y: 540, complete: true, progress: 90 });
  w.buildings.set(60, { id: 60, fn: "Butchery", x: 1152, y: 540, complete: true, progress: 60 });
  assert.equal(siteNeeded(w, tbox), null);
  w.residents.set(999, resident({ id: 999 }));
  assert.equal(siteNeeded(w, tbox), "Dwelling");
});

test("우리 간격 (12-05): 우리끼리는 울타리 끝 사이를 buildingMarginPx 이상 띄운다", () => {
  const w = world([]);
  const H = tbox.livestock.penRoamPx + 8, need = 2 * H + tbox.tuning.buildingMarginPx;
  for (let i = 0; i < 6; i++) {
    const p = placeSite(w, tbox, "Enclosure");
    if (!p) break;
    w.buildings.set(300 + i, { id: 300 + i, fn: "Enclosure", x: p.x, y: p.y, complete: true, progress: 90, parent: p.parent });
  }
  const pens = [...w.buildings.values()].filter((b) => b.fn === "Enclosure");
  assert.ok(pens.length >= 3, `우리 ${pens.length}곳만 놓임`);
  for (const a of pens) for (const b of pens) if (a.id < b.id) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= need - 0.5);
});

test("상태창 소환: 주민은 바로 1명 늘고, 가축은 완공된 우리가 없으면 무시한다", () => {
  const sim = createSim({ seed: 1, tbox, screen, spawnResidents: false });
  const n = sim.snapshot().residents.size;
  sim.command({ type: "summonResident" });
  assert.equal(sim.snapshot().residents.size, n + 1);
  sim.command({ type: "summonAnimal" });
  assert.equal(sim.snapshot().animals.size, 0); // 시작할 때는 우리가 없다
});

test("TBox: 우리 반폭(penHalfPx)은 가축 배회 반경(penRoamPx)보다 커야 한다", () => {
  const raw = JSON.parse(readFileSync(new URL("../tbox/semantic.json", import.meta.url), "utf8"));
  raw.livestock.penHalfPx = raw.livestock.penRoamPx;
  assert.throws(() => loadTBox(raw), /penHalfPx/);
});

test("배치 (12-07): 우리는 도축 건물(식량고)을 가운데 두고 둘레 8칸에 짓는다", () => {
  const w = world([]);
  const step = 2 * tbox.livestock.penHalfPx + tbox.tuning.buildingMarginPx;
  w.buildings.set(60, { id: 60, fn: "Butchery", x: 1300, y: 540, complete: true, progress: 60 });
  w.buildings.set(50, { id: 50, fn: "Enclosure", x: 1300 - step, y: 540, complete: true, progress: 90 });
  const got: string[] = [];
  for (let k = 0; k < 7; k++) {
    const p = placeSite(w, tbox, "Enclosure")!;
    assert.ok(p, `${k}번째 우리 자리가 없음`);
    w.buildings.set(51 + k, { id: 51 + k, fn: "Enclosure", x: p.x, y: p.y, complete: true, progress: 90 });
    got.push(`${Math.round((p.x - 1300) / step)},${Math.round((p.y - 540) / step)}`);
  }
  // 첫 우리(-1,0)와 합쳐 둘레 8칸이 모두 찬다
  assert.deepEqual(["-1,0", ...got].sort(), ["-1,-1", "-1,0", "-1,1", "0,-1", "0,1", "1,-1", "1,0", "1,1"]);
});

test("가축 들기 (12-07): 같은 종을 받는 우리 안에 놓으면 그 우리 가축, 밖에 놓으면 방목", () => {
  const sim = createSim({ seed: 1, tbox, screen });
  const s = sim.snapshot() as unknown as World;
  s.buildings.set(50, { id: 50, fn: "Enclosure", x: 1200, y: 500, complete: true, progress: 90 });
  const a = animal(s, 900, "Pig", "F");
  a.x = 600; a.y = 600;
  const r = resident({ id: 9 });
  r.task = { action: "Herd", x: 0, y: 0, building: 50, animal: a.id, stage: 0, effects: {}, phase: "walk", performLeft: 0 };
  s.residents.set(9, r);
  sim.command({ type: "pickAnimal", id: a.id });
  assert.equal(a.held, true);
  assert.equal(r.task, null); // 몰러 가던 주민은 다시 고른다
  sim.command({ type: "moveTo", x: 1210, y: 510 });
  sim.command({ type: "drop" });
  assert.deepEqual([a.held, a.pen], [false, 50]);
  sim.command({ type: "pickAnimal", id: a.id });
  assert.equal(a.pen, undefined);
  sim.command({ type: "moveTo", x: 300, y: 300 });
  sim.command({ type: "drop" });
  assert.equal(a.pen, undefined); // 우리 밖 = 방목
});

test("R14 (12-07): 가축 전체 상한(maxTotal)에 닿으면 우리 안에서도 번식하지 않는다", () => {
  const w = world([]);
  w.buildings.set(50, { id: 50, fn: "Enclosure", x: 0, y: 0, complete: true, progress: 90 });
  animal(w, 1, "Pig", "M", 50); animal(w, 2, "Pig", "F", 50); animal(w, 3, "Pig", "M", 50); animal(w, 4, "Pig", "F", 50);
  for (let i = 0; w.animals.size < tbox.livestock.maxTotal - 1; i++) animal(w, 1000 + i, "Cow", "F"); // 방목 가축으로 상한 1마리 전까지 채운다
  assert.equal(breedPens(w, tbox, () => 0, 100).length, 1); // 쌍은 2개지만 1마리만 태어나고 상한에서 멈춘다
  assert.equal(w.animals.size, tbox.livestock.maxTotal);
});

test("벼농사 (12-07): 익은 논밭만 Farm 후보, 곳간 쌀이 한 솥이면 Cook 후보, 밥도 먹을 수 있다", () => {
  const T = tbox.tuning;
  const r = resident({ id: 1 });
  const w = world([r]);
  w.buildings.set(40, { id: 40, fn: "Hearth", x: 960, y: 636, complete: true, progress: 30, stock: 0, rice: 0 });
  w.buildings.set(41, { id: 41, fn: "Field", x: 1100, y: 636, complete: true, progress: 45, level: 1, harvests: 0, ripeAt: w.time + 10 });
  w.buildings.set(42, { id: 42, fn: "Granary", x: 1030, y: 636, complete: true, progress: 60, grain: 0 });
  const acts = () => candidates(w, tbox, r, seededRng(1), crowdGrid(w, T.crowdCellPx)).map((c) => c.action);
  assert.ok(!acts().includes("Farm")); // 아직 안 익었다
  w.buildings.get(41)!.ripeAt = w.time;
  assert.ok(acts().includes("Farm"));
  assert.ok(!acts().includes("Cook"));
  w.buildings.get(42)!.grain = T.cookBatch;
  assert.ok(acts().includes("Cook"));
  r.needs[ix("appetite")] = 1;
  assert.ok(!acts().includes("Eat"));
  w.buildings.get(40)!.rice = 1;
  assert.ok(acts().includes("Eat"));
});

test("벼농사 (12-07): 논밭은 maxFields까지, 첫 논밭 완공 뒤 곳간", () => {
  const raw = JSON.parse(readFileSync(new URL("../tbox/semantic.json", import.meta.url), "utf8"));
  raw.tuning.adultsPerSpareHome = 1e9;
  const tb = loadTBox(raw);
  const N = tb.tuning.adultsPerField * (tb.tuning.maxFields + 3);
  const w = world(Array.from({ length: N }, (_, i) => resident({ id: i + 1, sex: i % 2 ? "F" : "M" })));
  for (let i = 0; i < 12; i++) w.buildings.set(40 + i, { id: 40 + i, fn: "Hearth", x: 300 + 120 * i, y: 900, complete: true, progress: 30, stock: 0 });
  w.buildings.set(70, { id: 70, fn: "Enclosure", x: 1056, y: 300, complete: true, progress: 90 });
  for (let i = 0; i < 4; i++) w.buildings.set(80 + i, { id: 80 + i, fn: "Butchery", x: 1300 + 100 * i, y: 200, complete: true, progress: 60 });
  for (let i = 0; i < tb.tuning.maxFields; i++) w.buildings.set(100 + i, { id: 100 + i, fn: "Field", x: 200 + 150 * i, y: 700, complete: i > 0, progress: 0 });
  w.buildings.set(200, { id: 200, fn: "Granary", x: 200, y: 600, complete: true, progress: 60, grain: 0 });
  w.buildings.set(201, { id: 201, fn: "Granary", x: 500, y: 600, complete: true, progress: 60, grain: 0 });
  assert.notEqual(siteNeeded(w, tb), "Field"); // 상한에 닿았다
});

test("저장·복원 (12-07): JSON으로 저장한 마을을 다른 sim에 불러오면 이후 진행까지 똑같다", () => {
  const a = createSim({ seed: 7, tbox, screen });
  run(a, 120);
  const saved = JSON.parse(JSON.stringify(a.save()));
  const b = createSim({ seed: 999, tbox, screen });
  b.load(saved);
  run(a, 60);
  run(b, 60);
  assert.deepEqual(JSON.parse(JSON.stringify(b.save())), JSON.parse(JSON.stringify(a.save())));
});

test("저장 (12-07): 저장해도 들고 있던 주민은 계속 들려 있고, 저장본에서는 내려져 있다", () => {
  const sim = createSim({ seed: 3, tbox, screen });
  const id = [...sim.snapshot().residents.keys()][0]!;
  sim.command({ type: "pick", id });
  run(sim, 0.1);
  const saved = sim.save();
  assert.equal(sim.snapshot().residents.get(id)!.held, true);
  assert.equal(saved.residents.find((r) => r.id === id)!.held, false);
});

test("저장본 (0.2.0): 깨진 저장본은 거부하고, 지금 마을은 그대로 둔다", () => {
  const sim = createSim({ seed: 1, tbox, screen: { w: 1920, h: 1080 } });
  for (let i = 0; i < 300; i++) sim.step();
  const good = JSON.stringify(sim.save());
  for (const breakIt of [(d: any) => { d.v = 2; }, (d: any) => { delete d.buildings; }, (d: any) => { delete d.timers; }, (d: any) => { delete d.time; }]) {
    const bad = JSON.parse(good);
    breakIt(bad);
    assert.throws(() => sim.load(bad));
    assert.equal(JSON.stringify(sim.save()), good);
  }
});
