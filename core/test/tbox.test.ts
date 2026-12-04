// TBox 로드 검사 테스트 (HLD 8절 1층: 규칙 단위 테스트). 실행: npm test -w @everwood/core
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTBox, TBoxError } from "../src/index.ts";

const raw = () => JSON.parse(readFileSync(new URL("../tbox/semantic.json", import.meta.url), "utf8"));

// 한 군데만 고친 데이터가 정확히 그 이유로 거부되는지 본다
function rejects(mutate: (d: any) => void, expected: RegExp) {
  const d = raw();
  mutate(d);
  assert.throws(() => loadTBox(d), (e: unknown) => {
    assert.ok(e instanceof TBoxError);
    assert.ok(e.problems.some((p) => expected.test(p)), `기대한 오류 ${expected} 없음. 실제:\n${e.problems.join("\n")}`);
    return true;
  });
}

test("실제 TBox 데이터는 통과한다", () => {
  const t = loadTBox(raw());
  assert.equal(t.personalities.size, 6);
  assert.equal(t.buildings.get("Hearth")?.affords.Eat?.appetite, 1.0);
  assert.equal(t.compatibility.get("Timid")?.get("Kind"), 1.4);
});

test("effects 합이 상한(1.6)을 넘으면 거부한다", () => {
  rejects((d) => { d.actions.find((a: any) => a.id === "Wander").effects = { explore: 1.0, social: 0.7 }; }, /effects 합 1\.70 > 상한 1\.6/);
  rejects((d) => { d.buildings.find((b: any) => b.id === "Hearth").affords.Eat = { appetite: 1.0, social: 0.7 }; }, /Hearth.*effects 합/);
});

test("자기 집 건축(생산 + 가정 보너스)도 상한 검사를 받는다", () => {
  rejects((d) => { d.buildings.find((b: any) => b.id === "Dwelling").buildBonusForOwner = { home: 0.7 }; }, /Build\(Dwelling, 자기 건물\)/);
});

test("C8: 표시용 키가 semantic에 섞이면 거부한다", () => {
  rejects((d) => { d.personalities[0].color = "#4a7bd0"; }, /알 수 없는 키 'color'/);
  rejects((d) => { d.buildings[0].label = "움막"; }, /알 수 없는 키 'label'/);
});

test("_로 시작하는 키는 주석으로 허용한다", () => {
  const d = raw();
  d.personalities[0]._note = "메모";
  assert.doesNotThrow(() => loadTBox(d));
});

test("차원이 코드와 다르면 거부한다 (순서 포함)", () => {
  rejects((d) => { d.needs = ["appetite", "rest", "social", "home", "explore", "production", "safety"]; }, /코드의 차원/);
  rejects((d) => { d.actions[1].effects = { fun: 0.3 }; }, /알 수 없는 키 'fun'/);
});

test("궁합표는 대칭이어야 한다", () => {
  rejects((d) => { d.compatibility.Timid.Kind = 0.9; }, /compatibility\.Kind\.Timid: 대칭 아님|compatibility\.Timid\.Kind: 대칭 아님/);
});

test("새 성격을 추가하면 궁합표 행·열도 있어야 한다 (6.2절 확장 조건)", () => {
  rejects((d) => { d.personalities.push({ ...d.personalities[0], id: "Shy" }); }, /필수 키 'Shy' 없음/);
});

test("없는 행동을 제공하거나, 건물 행동인데 제공 건물이 없으면 거부한다", () => {
  rejects((d) => { d.buildings[0].affords.Dance = { social: 0.3 }; }, /없는 행동 'Dance'/);
  rejects((d) => { d.buildings.find((b: any) => b.id === "Butchery").affords = {}; }, /actions\.Slaughter: 제공하는 건물이 없음/);
});

test("온도 0은 softmax에서 0으로 나누므로 거부한다", () => {
  rejects((d) => { d.personalities[0].temperature = 0; }, /temperature: 범위 밖/);
});

test("안전은 사건형이라 시간 상승 속도를 두면 거부한다", () => {
  rejects((d) => { d.tuning.baseRisePerSec.safety = 0.01; }, /사건형/);
});

test("오류를 첫 번째에서 멈추지 않고 모두 모은다", () => {
  const d = raw();
  d.personalities[0].color = "x";
  d.tuning.idleScore = -1;
  assert.throws(() => loadTBox(d), (e: unknown) => e instanceof TBoxError && e.problems.length >= 2);
});

test("이별 기준이 연애 기준 이상이면 거부한다 (히스테리시스)", () => {
  rejects((d) => { d.relationship.breakupThreshold = 0.8; }, /이별 기준이 연애 기준 이상/);
});
