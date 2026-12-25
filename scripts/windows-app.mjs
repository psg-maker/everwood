// Windows CI 전용. 설치된 EVERWOOD를 켜고 끄고 화면 안을 들여다보는 도구. 화면은 WebView2 원격 디버깅으로 조작한다
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

if (process.platform !== "win32" || !process.env.CI) throw new Error("설치된 EVERWOOD를 바꾸므로 Windows CI에서만 돌린다");
export const PORT = 9333;
export const EXE = join(process.env.LOCALAPPDATA, "EVERWOOD", "everwood.exe");
// 환경 변수로는 관리자 권한인 CI에서 적용되지 않아 정책 레지스트리로 켠다
execFileSync("reg", ["add", String.raw`HKLM\Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments`, "/v", "everwood.exe", "/t", "REG_SZ", "/d", `--remote-debugging-port=${PORT} --remote-allow-origins=*`, "/f"]);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, f, sec = 60) {
  let last;
  for (let i = 0; i < sec * 2; i++) {
    try { const v = await f(); if (v) return v; } catch (e) { last = e; }
    await sleep(500);
  }
  diagnose();
  throw new Error(`시간 초과: ${what} ${last ?? ""}`);
}
export const ps = (script) => execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8", timeout: 60_000 }).trim();
function diagnose() {
  try {
    console.log(ps(`Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'everwood|msedgewebview2|explorer' } | ForEach-Object { "$($_.ProcessId) $($_.Name) $(($_.CommandLine + '').Substring(0, [Math]::Min(260, ($_.CommandLine + '').Length)))" }`));
  } catch (e) { console.log("진단 실패", e.message); }
}
/** 트레이 아이콘 왼쪽 클릭. tray-icon이 쓰는 숨은 창에 Windows가 보내는 것과 같은 메시지(6002, WM_LBUTTONUP)를 보낸다 */
export const clickTray = () => ps(`
Add-Type -Namespace U -Name W -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);'
$h = [U.W]::FindWindow('tray_icon_app', $null)
if ($h -eq [IntPtr]::Zero) { throw 'no tray window' }
[U.W]::PostMessage($h, 6002, [IntPtr]::Zero, [IntPtr]0x0202)`);
export const install = (file) => execFileSync(file, ["/S"], { stdio: "inherit", timeout: 180_000 });
export const launch = () => spawn(EXE, [], { detached: true, stdio: "ignore" }).unref();
export const kill = () => { try { execFileSync("taskkill", ["/F", "/T", "/IM", "everwood.exe"], { stdio: "ignore" }); } catch { /* 이미 꺼짐 */ } };
export const pages = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(3000) })).json()).filter((p) => p.type === "page");
export const page = async () => (await pages())[0];

/** 마을 창 안에서 코드를 돌리고 결과를 받는다 */
export async function evaluate(expression) {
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
export const readSave = async () => JSON.parse(await evaluate(`localStorage.getItem("everwood.save")`));
// 숨기기 전 창에는 __old를 남겨 새로 열린 창과 구별한다
export const fresh = () => evaluate(`!window.__old && !!document.querySelector("#hud-text")?.textContent`);
export const hide = () => evaluate(`window.__old = true; window.__TAURI__.event.emitTo("main", "tray", "back").then(() => true)`);
/** 새 마을 창을 기다린다. CI는 입력이 없어 유휴 감지로 저절로 뜨기도 한다. 6초 안에 안 뜨면 트레이를 누른다 (이미 떠 있을 때 누르면 숨겨진다) */
export async function open() {
  for (let i = 0; i < 12; i++) {
    if (await fresh().catch(() => false)) return;
    await sleep(500);
  }
  await until("트레이", () => clickTray());
  await until("화면 준비", fresh);
}

const look = (r) => [r.id, r.sex, r.personality].join();
/** 0.1.0 코드로 20분 키운 마을(주민 189, 관계 481)을 넣는다. 작은 마을로는 저장이 늦거나 잘리는 문제를 못 본다 */
export async function bigVillage() {
  const save = gunzipSync(readFileSync("core/test/fixtures/save-v0.1.0.json.gz")).toString();
  await evaluate(`localStorage.setItem("everwood.save", ${JSON.stringify(save)}); location.reload(); true`);
  await sleep(3000);
  await open();
  return JSON.parse(save);
}
/** after가 before에서 이어진 같은 마을인지 본다. 그사이 수명이 다한 주민만 빠질 수 있다 */
export function sameVillage(before, after) {
  assert.ok(after.time >= before.time, "마을 시간이 되돌아갔다");
  const now = new Set(after.residents.map(look));
  for (const r of before.residents) assert.ok(now.has(look(r)) || r.deathAt <= after.life, `주민 #${r.id}가 사라졌다`);
  assert.ok(after.residents.length >= before.residents.length * 0.9 && after.relations.length >= before.relations.length * 0.8, "주민이나 관계가 크게 줄었다");
  for (const b of before.buildings) assert.ok(after.buildings.some((x) => x.id === b.id && x.fn === b.fn && x.x === b.x && x.y === b.y), `건물 #${b.id}이 달라졌다`);
}
