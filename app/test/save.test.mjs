import assert from "node:assert/strict";
import test from "node:test";
import { BACKUP_KEY, SAVE_KEY, loadSave, writeSave } from "../src/save.ts";

const fakeStore = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

test("읽을 수 있는 저장본은 그대로 둔다", () => {
  const s = fakeStore({ [SAVE_KEY]: '{"v":1}' });
  let got;
  assert.equal(loadSave(s, (d) => { got = d; }), "ok");
  assert.deepEqual(got, { v: 1 });
  assert.equal(s.getItem(SAVE_KEY), '{"v":1}');
  assert.equal(loadSave(fakeStore(), () => assert.fail()), "none");
});

test("못 읽는 저장본은 지우지 않고 보관한다 (JSON이 깨졌거나 형식이 다를 때)", () => {
  for (const [raw, load] of [["{깨짐", () => {}], ['{"v":2}', () => { throw new Error("형식 2"); }]]) {
    const s = fakeStore({ [SAVE_KEY]: raw });
    assert.equal(loadSave(s, load), "broken");
    assert.equal(s.getItem(SAVE_KEY), null);
    assert.equal(s.getItem(BACKUP_KEY), raw);
  }
});

test("저장 실패를 false로 알린다", () => {
  const s = fakeStore();
  assert.equal(writeSave(s, { v: 1 }), true);
  s.setItem = () => { throw new Error("QuotaExceeded"); };
  assert.equal(writeSave(s, { v: 1 }), false);
});
