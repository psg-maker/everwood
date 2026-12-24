import assert from "node:assert/strict";
import test from "node:test";
import { keyId, makeLatest } from "../../scripts/make-latest-json.mjs";

const wrap = (id, tail = "") => {
  const line = Buffer.concat([Buffer.from("Ed"), Buffer.from(id, "hex"), Buffer.alloc(32)]).toString("base64");
  return Buffer.from(`untrusted comment: x\n${line}\n${tail}`).toString("base64");
};
const A = "0011223344556677", B = "8899aabbccddeeff";
const sig = (id, v) => wrap(id, `trusted comment: timestamp:1\tfile:x.exe${v ? `\tversion:${v}` : ""}\n`);

test("latest.json: 키와 버전이 맞으면 만들어진다", () => {
  assert.equal(keyId(wrap(A)), A);
  const r = makeLatest({ version: "0.2.0", pubkey: wrap(A), signature: sig(A, "0.2.0"), notes: "n" });
  assert.equal(r.platforms["windows-x86_64"].url, "https://github.com/psg-maker/everwood-releases/releases/download/v0.2.0/EVERWOOD_0.2.0_x64-setup.exe");
});

test("latest.json: 공개 키가 없거나, 키가 다르거나, 서명 버전이 다르면 멈춘다", () => {
  for (const [pubkey, signature] of [["", sig(A, "0.2.0")], [wrap(B), sig(A, "0.2.0")], [wrap(A), sig(A, "0.1.0")], [wrap(A), sig(A)]]) {
    assert.throws(() => makeLatest({ version: "0.2.0", pubkey, signature }));
  }
});
