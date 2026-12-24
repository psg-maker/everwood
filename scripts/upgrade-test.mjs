// Windows CI 전용. 배포된 0.1.0에서 마을을 저장하고, 지우지 않고 새 버전을 설치한 뒤 같은 마을이 이어지는지 본다.
// 이어서 못 읽는 저장본을 넣어 원본이 보관되는지도 본다. 화면은 WebView2 원격 디버깅으로 조작한다
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

if (process.platform !== "win32" || !process.env.CI) throw new Error("설치된 EVERWOOD를 바꾸므로 Windows CI에서만 돌린다");
const PORT = 9333;
const EXE = join(process.env.LOCALAPPDATA, "EVERWOOD", "everwood.exe");
// 환경 변수로는 관리자 권한인 CI에서 적용되지 않아 정책 레지스트리로 켠다
execFileSync("reg", ["add", String.raw`HKLM\Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments`, "/v", "everwood.exe", "/t", "REG_SZ", "/d", `--remote-debugging-port=${PORT} --remote-allow-origins=*`, "/f"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, f, sec = 60) {
  let last;
  for (let i = 0; i < sec * 2; i++) {
    try { const v = await f(); if (v) return v; } catch (e) { last = e; }
    await sleep(500);
  }
  diagnose();
  throw new Error(`시간 초과: ${what} ${last ?? ""}`);
}
const ps = (script) => execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8", timeout: 60_000 }).trim();
function diagnose() {
  try {
    console.log(ps(`Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'everwood|msedgewebview2|explorer' } | ForEach-Object { "$($_.ProcessId) $($_.Name) $(($_.CommandLine + '').Substring(0, [Math]::Min(260, ($_.CommandLine + '').Length)))" }`));
  } catch (e) { console.log("진단 실패", e.message); }
}
/** 트레이 아이콘 왼쪽 클릭. tray-icon이 쓰는 숨은 창에 Windows가 보내는 것과 같은 메시지(6002, WM_LBUTTONUP)를 보낸다 */
const clickTray = () => ps(`
Add-Type -Namespace U -Name W -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);'
$h = [U.W]::FindWindow('tray_icon_app', $null)
if ($h -eq [IntPtr]::Zero) { throw 'no tray window' }
[U.W]::PostMessage($h, 6002, [IntPtr]::Zero, [IntPtr]0x0202)`);
const install = (file) => execFileSync(file, ["/S"], { stdio: "inherit", timeout: 180_000 });
const launch = () => spawn(EXE, [], { detached: true, stdio: "ignore" }).unref();
const kill = () => { try { execFileSync("taskkill", ["/F", "/T", "/IM", "everwood.exe"], { stdio: "ignore" }); } catch { /* 이미 꺼짐 */ } };
const page = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(3000) })).json()).find((p) => p.type === "page");

/** 마을 창 안에서 코드를 돌리고 결과를 받는다 */
async function evaluate(expression) {
  const target = await page();
  if (!target) throw new Error("마을 창이 없다");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("연결 실패")); });
  try {
    return await new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error("응답 없음")), 20_000);
      ws.onmessage = (m) => {
        const r = JSON.parse(m.data);
        if (r.id !== 1) return;
        clearTimeout(timer);
        r.result?.exceptionDetails ? no(new Error(JSON.stringify(r.result.exceptionDetails))) : ok(r.result.result.value);
      };
      ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
    });
  } finally { ws.close(); }
}
const readSave = async () => JSON.parse(await evaluate(`localStorage.getItem("everwood.save")`));
// 숨기기 전 창에는 __old를 남겨 새로 열린 창과 구별한다
const fresh = () => evaluate(`!window.__old && !!document.querySelector("#hud-text")?.textContent`);
const hide = () => evaluate(`window.__old = true; window.__TAURI__.event.emitTo("main", "tray", "back").then(() => true)`);
/** 새 마을 창을 기다린다. CI는 입력이 없어 유휴 감지로 저절로 뜨기도 한다. 6초 안에 안 뜨면 트레이를 누른다 (이미 떠 있을 때 누르면 숨겨진다) */
async function open() {
  for (let i = 0; i < 12; i++) {
    if (await fresh().catch(() => false)) return;
    await sleep(500);
  }
  await until("트레이", () => clickTray());
  await until("화면 준비", fresh);
}

// 1. 배포된 0.1.0을 설치하고 마을을 저장한다
const dir = mkdtempSync(join(tmpdir(), "everwood-"));
execFileSync("gh", ["release", "download", "v0.1.0", "--repo", "psg-maker/everwood-releases", "--pattern", "*-setup.exe", "--dir", dir]);
install(join(dir, "EVERWOOD_0.1.0_x64-setup.exe"));
console.log("0.1.0 설치함");
launch();
await open();
await sleep(15_000);
await hide();
await until("0.1.0 저장 질문", () => evaluate(`!document.querySelector("#ask").hidden && ([...document.querySelectorAll("#ask-buttons button")].find((b) => b.textContent === "저장하고 숨기기")?.click(), true)`));
await open(); // 저장본을 불러온다
const before = await readSave();
assert.ok(before.residents.length > 0 && before.buildings.length > 0, "0.1.0 마을이 비어 있다");
console.log(`0.1.0 저장: 시각 ${before.time.toFixed(1)}초, 주민 ${before.residents.length}, 건물 ${before.buildings.length}`);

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
launch(); // 한 번 더 켜면 새 창이 아니라 원래 앱이 마을을 띄운다 (중복 실행 방지)
await open();
assert.equal(ps("(Get-Process everwood).Count"), "1", "앱이 두 개 켜져 있다");
const after = await readSave();
console.log(`새 버전 저장: 시각 ${after.time.toFixed(1)}초, 주민 ${after.residents.length}, 건물 ${after.buildings.length}`);
assert.ok(after.time > before.time, "마을 시간이 이어지지 않았다");
const look = (r) => [r.id, r.sex, r.personality].join();
const now = new Set(after.residents.map(look));
for (const r of before.residents) assert.ok(now.has(look(r)), `주민 #${r.id}가 사라졌다`);
for (const b of before.buildings) assert.ok(after.buildings.some((x) => x.id === b.id && x.fn === b.fn && x.x === b.x && x.y === b.y), `건물 #${b.id}이 달라졌다`);

// 4. 못 읽는 저장본: 원본이 글자 하나 다르지 않게 남는다
const bad = JSON.stringify({ ...before, v: 999 });
await evaluate(`localStorage.setItem("everwood.save", ${JSON.stringify(bad)}); location.reload(); true`);
await sleep(3000);
await open();
const kept = await evaluate(`localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("everwood.save.backup.")))`);
assert.equal(kept, bad, "원본이 보관되지 않았다");
assert.equal(await evaluate(`document.querySelector("#ask").hidden`), false, "사용자에게 알리지 않았다");
kill();
console.log("통과: 0.1.0 마을 유지, 못 읽는 저장본 보관");
process.exit(0);
