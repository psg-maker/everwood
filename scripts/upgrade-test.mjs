// Windows CI 전용. 배포된 0.1.0에서 마을을 저장하고, 지우지 않고 새 버전을 설치한 뒤 같은 마을이 이어지는지 본다.
// 이어서 못 읽는 저장본을 넣어 원본이 보관되는지도 본다
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bigVillage, evaluate, hide, install, kill, launch, open, pages, ps, readSave, sameVillage, sleep, until } from "./windows-app.mjs";

// 1. 배포된 0.1.0을 설치하고 마을을 저장한다
const dir = mkdtempSync(join(tmpdir(), "everwood-"));
execFileSync("gh", ["release", "download", "v0.1.0", "--repo", "psg-maker/everwood-releases", "--pattern", "*-setup.exe", "--dir", dir]);
install(join(dir, "EVERWOOD_0.1.0_x64-setup.exe"));
console.log("0.1.0 설치함");
launch();
await open();
const grown = await bigVillage();
await sleep(15_000);
await hide();
await until("0.1.0 저장 질문", () => evaluate(`!document.querySelector("#ask").hidden && ([...document.querySelectorAll("#ask-buttons button")].find((b) => b.textContent === "저장하고 숨기기")?.click(), true)`));
await open(); // 저장본을 불러온다
const before = await readSave();
sameVillage(grown, before);
console.log(`0.1.0 저장: 시각 ${before.time.toFixed(1)}초, 주민 ${before.residents.length}, 건물 ${before.buildings.length}, 관계 ${before.relations.length}`);

// 2. 켜 둔 채로, 지우지 않고 새 버전을 설치한다
const nsis = "app/src-tauri/target/release/bundle/nsis";
install(join(nsis, readdirSync(nsis).find((f) => f.endsWith("-setup.exe"))));
await sleep(2000);
kill();
await sleep(2000);
launch();
await open();
console.log("새 버전 설치하고 켬");
assert.equal(await evaluate(`!!document.querySelector("#update")`), true, "새 버전이 아니다");
assert.deepEqual(await readSave(), before, "저장본이 설치 뒤에 달라졌다");
assert.equal(await evaluate(`Object.keys(localStorage).some((k) => k.startsWith("everwood.save.backup"))`), false, "정상 저장본을 못 읽는 것으로 처리했다");

// 3. 숨기면 묻지 않고 저장되고, 같은 마을이 이어진다
await hide();
for (let i = 0; i < 5; i++) launch(); // 여러 번 겹쳐 켜도 앱도 마을 창도 하나다 (#1)
await open();
await sleep(5000);
assert.equal((await pages()).length, 1, "마을 창이 여러 개다");
assert.equal(ps("(Get-Process everwood).Count"), "1", "앱이 두 개 켜져 있다");
const after = await readSave();
console.log(`새 버전 저장: 시각 ${after.time.toFixed(1)}초, 주민 ${after.residents.length}, 건물 ${after.buildings.length}, 관계 ${after.relations.length}`);
assert.ok(after.time > before.time, "마을 시간이 이어지지 않았다");
sameVillage(before, after);

// 4. 못 읽는 저장본: 형식이 다른 것도, 형식은 맞지만 주민이 겹친 것도 원본이 글자 하나 다르지 않게 남는다
const twins = structuredClone(before);
twins.residents[1].id = twins.residents[0].id;
for (const bad of [JSON.stringify({ ...before, v: 999 }), JSON.stringify(twins)]) {
  await evaluate(`localStorage.setItem("everwood.save", ${JSON.stringify(bad)}); location.reload(); true`);
  await sleep(3000);
  await open();
  const kept = await evaluate(`Object.keys(localStorage).filter((k) => k.startsWith("everwood.save.backup.")).map((k) => localStorage.getItem(k))`);
  assert.ok(kept.includes(bad), "원본이 보관되지 않았다");
  assert.equal(await evaluate(`document.querySelector("#ask").hidden`), false, "사용자에게 알리지 않았다");
}
kill();
console.log("통과: 0.1.0 마을 유지, 못 읽는 저장본 보관");
process.exit(0);
