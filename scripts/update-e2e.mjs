// Windows CI 전용. 앱 안의 "업데이트" 버튼으로 실제로 새 버전이 설치되는지, 실패했을 때 지금 버전과 마을이 남는지 본다.
// 진짜 서명 키와 배포 주소 대신 임시 키와 로컬 서버를 쓴다. 나머지는 배포용과 같은 명령으로 만든다.
// 사용법: node scripts/update-e2e.mjs build → node scripts/update-e2e.mjs test
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { makeLatest } from "./make-latest-json.mjs";
import { EXE, bigVillage, evaluate, hide, install, launch, kill, open, pages, ps, readSave, sameVillage, sleep, until } from "./windows-app.mjs";

const WORK = join(process.env.RUNNER_TEMP, "update-e2e"), KEY = join(WORK, "test.key");
const OLD = "0.1.9", NEW = JSON.parse(readFileSync("app/src-tauri/tauri.conf.json", "utf8")).version;
const setup = (v) => join(WORK, `EVERWOOD_${v}_x64-setup.exe`);
const tauri = (...args) => execFileSync("npm", ["run", "tauri", "-w", "@everwood/app", "--", ...args], { stdio: "inherit", shell: true });
const sign = (file, version) => {
  tauri("signer", "sign", "-f", KEY, "-p", "test", "--app-version", version, file);
  return readFileSync(`${file}.sig`, "utf8").trim();
};

if (process.argv[2] === "build") {
  mkdirSync(WORK, { recursive: true });
  tauri("signer", "generate", "--ci", "-p", "test", "-w", KEY);
  for (const version of [OLD, NEW]) {
    const conf = join(WORK, `${version}.json`);
    writeFileSync(conf, JSON.stringify({ version, plugins: { updater: { pubkey: readFileSync(`${KEY}.pub`, "utf8").trim(), endpoints: ["http://127.0.0.1:8765/latest.json"], dangerousInsecureTransportProtocol: true } } }));
    tauri("build", "--config", conf);
    cpSync(`app/src-tauri/target/release/bundle/nsis/EVERWOOD_${version}_x64-setup.exe`, setup(version));
  }
  process.exit(0);
}

// 배포 서버 흉내. answer를 바꿔 가며 상황을 만든다
const pubkey = readFileSync(`${KEY}.pub`, "utf8").trim();
const release = (file, signature, version = NEW) => {
  const json = makeLatest({ version, pubkey, signature });
  json.platforms["windows-x86_64"].url = "http://127.0.0.1:8765/package";
  return { json, file: readFileSync(file) };
};
let answer = null, downloads = 0;
createServer((req, res) => {
  if (!answer) return res.writeHead(404).end();
  if (req.url === "/package") { downloads++; return res.end(answer.file); }
  res.end(JSON.stringify(answer.json));
}).listen(8765, "127.0.0.1");

const version = () => ps(`(Get-Item '${EXE}').VersionInfo.ProductVersion`);
const button = () => evaluate(`document.querySelector("#update").hidden ? "" : document.querySelector("#update").textContent`);
const click = () => evaluate(`window.__TAURI__.event.emit("update-click").then(() => true)`);
const says = (text, sec) => until(`"${text}" 표시`, async () => (await button()).startsWith(text), sec);
const good = release(setup(NEW), sign(setup(NEW), NEW));

install(setup(OLD));
launch();
await open();
assert.equal(version(), OLD);
const lock = join(process.env.LOCALAPPDATA, "com.everwood.app", "EBWebView", "lockfile");
assert.ok(existsSync(lock), "창이 떠 있는데 lockfile이 없다. close_screen의 종료 확인이 아무것도 확인하지 못한다");
const grown = await bigVillage();
await sleep(5000);
await hide();
await sleep(500);
await open();
const before = await readSave();
sameVillage(grown, before);

// 1. 새 버전을 찾아 보여 준 뒤 배포가 철회되면 설치하지 않는다
answer = good;
await click();
await says(`업데이트 설치 (v${NEW})`);
answer = { json: { ...good.json, version: OLD }, file: Buffer.alloc(0) };
await click();
await says("최신 버전입니다");
assert.equal(downloads, 0);
console.log("통과: 철회된 버전은 받지 않는다");

// 2. 내용이 바뀐 파일은 서명 확인에서 걸린다
answer = { json: good.json, file: Buffer.concat([good.file, Buffer.from("x")]) };
await click();
await says("업데이트 설치");
await click();
await says("업데이트 실패");
assert.equal(version(), OLD);
sameVillage(before, await readSave());
console.log("통과: 변조된 파일을 거부하고 마을이 그대로다");

// 3. 서명은 맞지만 설치할 수 없는 파일: 마을을 저장하고 창을 닫은 뒤 실패한다. 창이 다시 열리고 마을이 이어져야 한다
const junk = join(WORK, "junk.exe");
writeFileSync(junk, "설치 파일이 아니다");
answer = release(junk, sign(junk, NEW));
await evaluate(`window.__old = true`);
await click();
await until("마을 창이 다시 열림", async () => (await evaluate(`!window.__old && !!document.querySelector("#hud-text")?.textContent`)), 60);
assert.equal(version(), OLD);
const restored = await readSave();
sameVillage(before, restored);
assert.ok(restored.time > before.time, "설치 전에 저장하지 않았다");
await sleep(3000);
assert.equal((await pages()).length, 1, "마을 창이 여러 개다"); // 다시 여는 순간과 유휴 감지가 겹쳐 두 개가 된 적이 있다
console.log("통과: 설치에 실패하면 마을을 저장한 채 창을 다시 연다");

// 4. 정상 업데이트. 버튼을 세 번 겹쳐 눌러도 한 번만 받고 설치한다
answer = good;
downloads = 0;
const pid = ps("(Get-Process everwood).Id");
await evaluate(`window.__old = true`);
await evaluate(`Promise.all([1, 2, 3].map(() => window.__TAURI__.event.emit("update-click"))).then(() => true)`);
await until("새 버전 설치", () => version() === NEW, 90).catch(async (e) => { console.log("상태창 버튼:", await button().catch(() => "창 없음")); throw e; });
await until("스스로 다시 켜짐", () => { const now = ps("(Get-Process everwood -ErrorAction SilentlyContinue).Id"); return now && now !== pid; }, 60);
assert.equal(downloads, 1, "여러 번 받았다");
await open();
assert.equal(ps("@(Get-Process everwood).Count"), "1");
const after = await readSave();
sameVillage(restored, after);
assert.ok(after.time > restored.time, "업데이트 직전 마을이 저장되지 않았다");
assert.equal(await evaluate(`Object.keys(localStorage).some((k) => k.startsWith("everwood.save.backup"))`), false);
kill();
console.log(`통과: ${OLD} → ${NEW} 앱 안에서 업데이트, 마을 유지 (시각 ${before.time.toFixed(1)} → ${after.time.toFixed(1)}초, 주민 ${after.residents.length}, 건물 ${after.buildings.length}, 관계 ${after.relations.length})`);
process.exit(0);
