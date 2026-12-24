// 저장본 무결성 (0.2.0). 원칙: 깨진 것은 바꾸기 전에 거부하고, 정상인 것은 절대 거부하지 않는다
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { createSim, loadTBox } from "../src/index.ts";

const tbox = loadTBox(JSON.parse(readFileSync(new URL("../tbox/semantic.json", import.meta.url), "utf8")));
const newSim = (seed = 1, screen = { w: 1920, h: 1040 }) => createSim({ seed, tbox, screen });
// 배포된 0.1.0의 코드로 20분 돌려 만든 저장본. 다시 만들지 않는다 (옛 형식 그대로여야 뜻이 있다)
const old = gunzipSync(readFileSync(new URL("./fixtures/save-v0.1.0.json.gz", import.meta.url))).toString();
const fresh = (): any => JSON.parse(old);

test("0.1.0 저장본을 하나도 잃지 않고 불러와 이어 간다", () => {
  const sim = newSim();
  sim.load(fresh());
  assert.equal(JSON.stringify(sim.save()), old);
  for (let i = 0; i < 300; i++) sim.step();
  assert.ok(sim.snapshot().residents.size > 150);
});

const romance = (d: any) => d.relations.find((x: any) => x[1].kind === "Romance")[1];
const broken: Record<string, (d: any) => void> = {
  // Codex가 재현한 네 가지
  "주민 ID 중복": (d) => { d.residents[1].id = d.residents[0].id; },
  "nextId가 기존 ID와 충돌": (d) => { d.nextId = d.residents[0].id; },
  "relations 누락": (d) => { delete d.relations; },
  "timers가 문자열 7개": (d) => { d.timers = Array(7).fill("x"); },
  // ID
  "건물 ID 중복": (d) => { d.buildings[1].id = d.buildings[0].id; },
  "가축 ID 중복": (d) => { d.animals[1].id = d.animals[0].id; },
  "주민과 건물의 ID가 같음": (d) => { d.residents[0].id = d.buildings[0].id; },
  "ID가 문자열": (d) => { d.residents[0].id = String(d.residents[0].id); },
  "ID가 소수": (d) => { d.animals[0].id += 0.5; },
  "ID가 0": (d) => { d.buildings.at(-1).id = 0; },
  "nextId가 가장 큰 ID와 같음": (d) => { d.nextId = Math.max(...[...d.residents, ...d.buildings, ...d.animals].map((x: any) => x.id)); },
  // 관계
  "관계 키 중복": (d) => { d.relations.push(d.relations[0]); },
  "관계 키와 내용이 다름": (d) => { d.relations[0][0] = "1:2:3"; },
  "관계가 배열이 아님": (d) => { d.relations = {}; },
  "관계 내용이 없음": (d) => { d.relations[0] = [d.relations[0][0]]; },
  "관계 친밀도가 null": (d) => { d.relations[0][1].affinity = null; },
  "없는 주민과의 관계": (d) => { const r = romance(d); d.residents = d.residents.filter((x: any) => x.id !== r.a); },
  // 타이머와 시계
  "timers 6개": (d) => { d.timers.pop(); },
  "timers에 null (NaN·Infinity가 JSON에서 이렇게 된다)": (d) => { d.timers[3] = null; },
  "timers가 너무 먼 미래": (d) => { d.timers[2] = 1e12; },
  "time이 문자열": (d) => { d.time = String(d.time); },
  "rng 누락": (d) => { delete d.rng; },
  // 필수 필드와 자료형
  "저장본이 null": () => {},
  "주민 욕구가 6개": (d) => { d.residents[0].needs.pop(); },
  "주민 욕구가 null": (d) => { d.residents[0].needs[0] = null; },
  "주민 좌표 누락": (d) => { delete d.residents[0].x; },
  "모르는 성격": (d) => { d.residents[0].personality = "Nope"; },
  "모르는 성별": (d) => { d.residents[0].sex = "X"; },
  "deathAt 누락 (영원히 죽지 않는다)": (d) => { delete d.residents[0].deathAt; },
  "주민이 null": (d) => { d.residents[0] = null; },
  "모르는 행동": (d) => { d.residents.find((r: any) => r.task).task.action = "Nope"; },
  "모르는 건물": (d) => { d.buildings[0].fn = "Nope"; },
  "완공 여부 누락": (d) => { delete d.buildings[0].complete; },
  "화덕 재고가 문자열": (d) => { d.buildings.find((b: any) => b.stock !== undefined).stock = "5"; },
  "모르는 가축": (d) => { d.animals[0].species = "Nope"; },
  "없는 집에 삶": (d) => { d.residents[0].home = 999999; },
  "없는 우리에 있음": (d) => { d.animals[0].pen = 999999; },
  "건물이 하나도 없음": (d) => { d.buildings = []; },
};
for (const [name, breakIt] of Object.entries(broken)) {
  test(`깨진 저장본을 거부하고 지금 마을은 그대로 둔다: ${name}`, () => {
    let bad = fresh();
    if (name === "저장본이 null") bad = null; else breakIt(bad);
    const sim = newSim();
    for (let i = 0; i < 30; i++) sim.step();
    const before = JSON.stringify(sim.save());
    assert.throws(() => sim.load(bad));
    assert.equal(JSON.stringify(sim.save()), before);
  });
}

// 정상 마을에서도 실제로 생기는 모양 (0.1.0 코드로 만든 저장본 875개 조사). 거부하면 멀쩡한 마을을 잃는다
const normal: Record<string, (d: any) => void> = {
  "부모가 이미 죽음": (d) => { d.residents[0].parents = [999998, 999999]; },
  "집 예정자가 이미 죽음": (d) => { d.buildings.find((b: any) => b.owners).owners = [999998, 999999]; },
  "대화 상대가 방금 사라짐": (d) => { d.residents.find((r: any) => r.task).task.targetResident = 999999; },
  "데려가던 주민이 방금 죽음": (d) => { d.animals[0].ledBy = 999999; },
  "모르는 필드가 더 있음": (d) => { d.extra = 1; d.residents[0].nickname = "x"; },
  "관계와 가축이 아직 없음": (d) => { d.relations = []; d.animals = []; for (const r of d.residents) { delete r.partner; r.task = null; } },
};
for (const [name, change] of Object.entries(normal)) {
  test(`정상 저장본을 거부하지 않는다: ${name}`, () => {
    const d = fresh();
    change(d);
    const sim = newSim();
    sim.load(d);
    for (let i = 0; i < 90; i++) sim.step();
  });
}

test("여러 시드와 시간의 저장본을 모두 받아들이고, 이후 진행까지 같다", () => {
  for (const [seed, screen] of [[3, { w: 1920, h: 1040 }], [11, { w: 1280, h: 680 }], [2026, { w: 2560, h: 1400 }]] as const) {
    const a = newSim(seed, screen);
    for (let i = 1; i <= 30 * 60 * 4; i++) {
      a.step();
      if (i % 700 === 0) { const r = [...a.snapshot().residents.values()][i % a.snapshot().residents.size]!; a.command({ type: "pick", id: r.id }); } // 든 채로도 저장한다
      if (i % 700 === 45) a.command({ type: "drop" });
      if (i % 900 !== 0 && i % 700 !== 10) continue;
      const saved = JSON.stringify(a.save());
      const b = newSim(99, screen);
      b.load(JSON.parse(saved));
      assert.equal(JSON.stringify(b.save()), saved);
    }
    a.command({ type: "drop" });
    const b = newSim(99, screen);
    b.load(JSON.parse(JSON.stringify(a.save())));
    for (let i = 0; i < 30; i++) { a.step(); b.step(); }
    assert.equal(JSON.stringify(b.save()), JSON.stringify(a.save()));
  }
});
