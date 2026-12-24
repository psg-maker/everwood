import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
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
