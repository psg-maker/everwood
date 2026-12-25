import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { createSim, loadTBox } from "../../core/src/index.ts";
import { BACKUP_KEY, SAVE_KEY, openSaves } from "../src/save.ts";

const fakeStore = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};
const fail = () => { throw new Error("형식이 다르다"); };

test("읽을 수 있는 저장본은 그대로 둔다", () => {
  const s = fakeStore({ [SAVE_KEY]: '{"v":1}' });
  let got;
  assert.equal(openSaves(s, (d) => { got = d; }).state, "ok");
  assert.deepEqual(got, { v: 1 });
  assert.equal(s.getItem(SAVE_KEY), '{"v":1}');
  assert.equal(openSaves(fakeStore(), fail).state, "none");
});

test("못 읽는 저장본은 원본 그대로 보관하고, 두 번 실패해도 먼저 것을 덮어쓰지 않는다", () => {
  const s = fakeStore({ [SAVE_KEY]: "{깨짐" });
  const a = openSaves(s, () => {}, 1);
  assert.equal(a.state, "broken");
  assert.equal(s.getItem(SAVE_KEY), null);
  a.write({ v: 2 }); // 새 마을을 저장해도
  assert.equal(openSaves(s, fail, 2).state, "broken");
  assert.equal(s.getItem(`${BACKUP_KEY}.1`), "{깨짐"); // 처음 원본은 남아 있다
  assert.equal(s.getItem(`${BACKUP_KEY}.2`), '{"v":2}');
});

test("보관도 못 하면 원본을 그 자리에 두고, 저장과 삭제를 막는다", () => {
  const s = fakeStore({ [SAVE_KEY]: "원본" });
  s.setItem = () => { throw new Error("QuotaExceeded"); };
  const a = openSaves(s, fail);
  assert.equal(a.state, "locked");
  s.setItem = (k, v) => void s.m.set(k, v);
  assert.equal(a.write({ v: 1 }), false);
  a.drop();
  assert.equal(s.getItem(SAVE_KEY), "원본");
});

test("같은 시각에 또 실패해도 먼저 보관한 것을 덮어쓰지 않는다", () => {
  const s = fakeStore();
  for (const raw of ["하나", "둘", "셋"]) {
    s.setItem(SAVE_KEY, raw);
    assert.equal(openSaves(s, fail, 7).state, "broken");
  }
  const kept = [...s.m].filter(([k]) => k.startsWith(`${BACKUP_KEY}.`)).map(([, v]) => v);
  assert.deepEqual(kept, ["하나", "둘", "셋"]);
});

test("저장소를 읽는 것부터 실패해도 앱은 켜지고, 저장과 삭제를 막는다", () => {
  const s = fakeStore({ [SAVE_KEY]: "원본" });
  s.getItem = () => { throw new Error("SecurityError"); };
  const a = openSaves(s, () => assert.fail());
  assert.equal(a.state, "locked");
  assert.equal(a.write({ v: 1 }), false);
  a.drop();
  assert.equal(s.m.get(SAVE_KEY), "원본");
  // localStorage라는 이름을 쓰는 것만으로 던지는 환경도 있다
  assert.equal(openSaves(() => { throw new Error("SecurityError"); }, fail).state, "locked");
});

test("보관본이 다르게 저장되면 원본을 비우지 않는다", () => {
  const s = fakeStore({ [SAVE_KEY]: "원본" });
  s.setItem = (k, v) => void s.m.set(k, v.slice(1));
  assert.equal(openSaves(s, fail).state, "locked");
  assert.equal(s.getItem(SAVE_KEY), "원본");
});

test("공간이 부족해 저장에 실패하면 직전 저장본이 남는다", () => {
  const s = fakeStore({ [SAVE_KEY]: '{"v":1}' });
  const a = openSaves(s, () => {});
  s.setItem = () => { throw new Error("QuotaExceeded"); };
  assert.equal(a.write({ v: 1, big: 1 }), false);
  assert.equal(s.getItem(SAVE_KEY), '{"v":1}');
});

test("삭제에 실패해도 던지지 않는다 (던지면 종료가 멈춘다)", () => {
  const s = fakeStore({ [SAVE_KEY]: '{"v":1}' });
  const a = openSaves(s, () => {});
  s.removeItem = () => { throw new Error("실패"); };
  a.drop();
});

test("실제 시뮬레이션과 함께: 0.1.0 저장본은 불러오고, 주민이 겹친 저장본은 원본을 보관한다", () => {
  const tbox = loadTBox(JSON.parse(readFileSync(new URL("../../core/tbox/semantic.json", import.meta.url), "utf8")));
  const old = gunzipSync(readFileSync(new URL("../../core/test/fixtures/save-v0.1.0.json.gz", import.meta.url))).toString();
  const run = (raw) => {
    const s = fakeStore({ [SAVE_KEY]: raw }), sim = createSim({ seed: 1, tbox, screen: { w: 1920, h: 1040 } });
    return { s, sim, state: openSaves(s, (d) => sim.load(d), 1).state };
  };
  const good = run(old);
  assert.equal(good.state, "ok");
  assert.equal(JSON.stringify(good.sim.save()), old);
  for (const change of [(d) => { d.residents[1].id = d.residents[0].id; }, (d) => { d.nextId = 5; }, (d) => { delete d.relations; }, (d) => { d.timers = Array(7).fill("x"); }]) {
    const d = JSON.parse(old);
    change(d);
    const raw = JSON.stringify(d), r = run(raw);
    assert.equal(r.state, "broken");
    assert.equal(r.s.getItem(`${BACKUP_KEY}.1`), raw);
  }
});

test("저장 실패를 false로 알린다", () => {
  const s = fakeStore();
  const a = openSaves(s, fail);
  assert.equal(a.write({ v: 1 }), true);
  s.setItem = () => { throw new Error("QuotaExceeded"); };
  assert.equal(a.write({ v: 1 }), false);
});

test("앱 식별자와 화면 주소 방식이 바뀌면 저장 위치도 바뀌어 기존 마을을 잃는다", () => {
  const conf = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
  assert.equal(conf.identifier, "com.everwood.app");
  assert.equal(conf.productName, "EVERWOOD");
  assert.ok(!readFileSync(new URL("../src-tauri/src/lib.rs", import.meta.url), "utf8").includes("use_https_scheme"));
});
