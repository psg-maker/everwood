import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow, cursorPosition } from "@tauri-apps/api/window";

let greetInputEl: HTMLInputElement | null;
let greetMsgEl: HTMLElement | null;

async function greet() {
  if (greetMsgEl && greetInputEl) {
    // Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
    greetMsgEl.textContent = await invoke("greet", {
      name: greetInputEl.value,
    });
  }
}

window.addEventListener("DOMContentLoaded", () => {
  greetInputEl = document.querySelector("#greet-input");
  greetMsgEl = document.querySelector("#greet-msg");
  document.querySelector("#greet-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    greet();
  });
});

const stage = document.querySelector<HTMLCanvasElement>("#stage")!;
const context = stage.getContext("2d")!;
function resizeStage() {
  stage.width = window.innerWidth;
  stage.height = window.innerHeight;
}
resizeStage();
window.addEventListener("resize", resizeStage);

const sprite = document.createElement("canvas");
sprite.width = 16;
sprite.height = 24;
const brush = sprite.getContext("2d")!;
brush.fillStyle = "#8ee6ad";
brush.fillRect(0, 0, 16, 24);

const particles = Array.from({ length: 400 }, () => ({
  x: Math.random() * stage.width,
  y: Math.random() * stage.height,
  vx: 12 + Math.random() * 36,
  vy: 18 + Math.random() * 42,
}));
type Particle = (typeof particles)[number];

// 커서 아래 사각형. 나중에 그린 것이 위에 보이므로 뒤에서부터 찾는다.
function pick(x: number, y: number): Particle | undefined {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    if (x >= p.x && x < p.x + sprite.width && y >= p.y && y < p.y + sprite.height) return p;
  }
}

let last = 0;
const gaps: number[] = [];
let lastReport = performance.now();
function loop(now: number) {
  requestAnimationFrame(loop);
  if (now - last < 33.3 - 1) return;   // 30fps 상한 (1ms 여유)
  if (last) gaps.push(now - last);
  const seconds = last ? Math.min(now - last, 100) / 1000 : 0;
  last = now;
  const { width, height } = stage;
  context.clearRect(0, 0, width, height);
   if (now - lastReport > 2000) {
    const sorted = [...gaps].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    const fps = gaps.length / ((now - lastReport) / 1000);
    document.querySelector("#hud")!.textContent =
      `fps ${fps.toFixed(1)} | p95 ${p95.toFixed(1)}ms | n=${particles.length} | 통과 ${passThrough ? "ON" : "OFF"}`;
    gaps.length = 0;        // 배열 비우기
    lastReport = now;
  }
  for (const p of particles) {
    if (p === held) { context.drawImage(sprite, Math.floor(p.x), Math.floor(p.y)); continue; } // 잡힌 동안 자동 이동 정지
    p.x += p.vx * seconds;
    p.y += p.vy * seconds;
    if (p.x >= width) p.x = -sprite.width;
    if (p.y >= height) p.y = -sprite.height;
    context.drawImage(sprite, Math.floor(p.x), Math.floor(p.y));
  }

}
requestAnimationFrame(loop);

// 1c: 클릭 통과 전환. 기본은 통과, 커서가 스프라이트 위에 있을 때만 클릭을 받는다.
const win = getCurrentWindow();
let passThrough = true;

async function startClickThrough() {
  await win.setIgnoreCursorEvents(true);
  const origin = await win.innerPosition(); // 창 왼쪽 위, 화면 물리 픽셀
  const scale = await win.scaleFactor();    // 물리 픽셀 → CSS 픽셀
  // shortcut: 창 위치·배율을 시작 시 한 번만 읽음, 창 이동·DPI 변경은 PoC 3에서 처리
  setInterval(async () => {
    const c = await cursorPosition();
    const x = (c.x - origin.x) / scale;
    const y = (c.y - origin.y) / scale;
    const hit = held !== null || pick(x, y) !== undefined; // 드래그 중엔 무조건 클릭을 받는다
    if (hit === passThrough) {              // 상태가 바뀔 때만 OS 호출
      passThrough = !hit;
      await win.setIgnoreCursorEvents(passThrough);
    }
  }, 33);
}
startClickThrough();

// 1d: 드래그. 클릭 통과가 OFF일 때(커서가 사각형 위)만 이벤트가 들어온다.
let held: Particle | null = null;
let grabDX = 0, grabDY = 0; // 잡은 지점과 사각형 왼쪽 위의 차이 (잡는 순간 튀지 않게)

stage.addEventListener("pointerdown", (e) => {
  const p = pick(e.clientX, e.clientY);
  if (!p) return;
  held = p;
  grabDX = e.clientX - p.x;
  grabDY = e.clientY - p.y;
  stage.setPointerCapture(e.pointerId); // 빠르게 끌어 사각형 밖으로 나가도 이벤트 유지
});
stage.addEventListener("pointermove", (e) => {
  if (!held) return;
  // 창(작업 영역) 밖으로는 못 끌게 막는다. 작업 표시줄 위에 놓으면 안 보이는 곳에 남기 때문.
  held.x = Math.min(Math.max(e.clientX - grabDX, 0), stage.width - sprite.width);
  held.y = Math.min(Math.max(e.clientY - grabDY, 0), stage.height - sprite.height);
});
const release = () => { held = null; };
stage.addEventListener("pointerup", release);
stage.addEventListener("pointercancel", release);
