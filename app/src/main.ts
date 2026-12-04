/// <reference types="vite/client" />
// view (HLD 3절): Core 스냅샷을 읽어 그리기만 한다. 상태 변경은 command로만 보낸다.
import { getCurrentWindow, cursorPosition } from "@tauri-apps/api/window";
import { createSim, loadTBox, DT, type Building, type Resident } from "@everwood/core";
import semantic from "@everwood/core/tbox/semantic.json";
import presentation from "@everwood/core/tbox/presentation.json";

const SCALE = 1; // 스프라이트 원본 크기(16×24)로 그린다. 픽셀아트라 정수 배율만 쓴다 (1.5배면 칸 크기가 들쭉날쭉해진다)
const W = 16 * SCALE, H = 24 * SCALE;

const stage = document.querySelector<HTMLCanvasElement>("#stage")!;
const ctx = stage.getContext("2d")!;
function resizeStage() {
  stage.width = window.innerWidth;
  stage.height = window.innerHeight;
  ctx.imageSmoothingEnabled = false; // 픽셀아트는 최근접 보간 (3.8절). 캔버스 크기를 바꾸면 초기화되므로 여기서 다시 건다
}
resizeStage();
window.addEventListener("resize", resizeStage);
// shortcut: Core 화면 크기는 시작 때 한 번만 정한다. 창 크기 변경·DPI 변경 반영은 다중 모니터 검증(2차 MVP) 때

const tbox = loadTBox(semantic);
const sim = createSim({ seed: Date.now() >>> 0, tbox, screen: { w: stage.width, h: stage.height } });

// 스프라이트: 동작마다 가로 띠 PNG resident_{male|female}_{presentation.sprite}_{tag}.png, 프레임 16×24 (ANIMATION_SPEC.md)
const urls = import.meta.glob<string>("./assets/residents/*.png", { eager: true, import: "default" });
const images = new Map<string, HTMLImageElement>();
for (const [path, url] of Object.entries(urls)) {
  const img = new Image();
  img.src = url;
  images.set(path.slice(path.lastIndexOf("/resident_") + 10, -4), img); // "male_timid_blue_walk"
}
const personalities = presentation.personalities as Record<string, { sprite: string }>;
const strip = (r: Readonly<Resident>, tag: string) =>
  images.get(`${r.sex === "M" ? "male" : "female"}_${personalities[r.personality]!.sprite}_${tag}`)!;

// 프레임 고르기. 시각은 Core 시계를 써서 화면이 멈추면 동작도 멈춘다. 주민마다 박자를 어긋나게 해 똑같이 움직이지 않게 한다
const hash = (a: number, b: number) => (Math.imul(a ^ Math.imul(b, 0x9e3779b1), 0x85ebca6b) >>> 0) / 4294967296;
function frameOf(r: Readonly<Resident>, t: number): { img: HTMLImageElement; frame: number; lift: number } {
  const loop = (tag: string, fps: number, n: number) => ({ img: strip(r, tag), frame: Math.floor(t * fps + hash(r.id, 0) * n) % n, lift: 0 });
  if (r.held) return loop("lifted", 8, 4); // 버둥
  if (t < r.droppedUntil) {
    // 철푸덕 → 반쯤 → 기본. 앞 절반은 납작하게 머문다
    const p = 1 - (r.droppedUntil - t) / tbox.tuning.droppedSec;
    return { img: strip(r, "dropped"), frame: p < 0.5 ? 0 : p < 0.75 ? 1 : 2, lift: 0 };
  }
  if (r.task?.action === "Socialize" && r.task.phase === "perform") return loop("talk", 4, 4);
  if (r.task?.action === "Build" && r.task.phase === "perform") return loop("build", 6, 4);
  if (r.task?.phase === "walk" && !r.held) {
    // 걷기 4박: 기본 → 왼다리 → 기본 → 오른다리, 8fps. 다리를 든 박자에 몸 1px 위로
    const beat = Math.floor(t * 8 + hash(r.id, 0) * 4) % 4;
    return beat % 2 === 0 ? { img: strip(r, "idle"), frame: 0, lift: 0 } : { img: strip(r, "walk"), frame: beat === 1 ? 0 : 1, lift: 1 };
  }
  // 서 있기: 대체로 기본, 약 4초마다 0.15초 깜빡임, 3초 구간마다 1/4 확률로 왼쪽·오른쪽 보기
  const phase = t + hash(r.id, 1) * 4;
  if (phase % 4 < 0.15) return { img: strip(r, "idle"), frame: 1, lift: 0 };
  const h = hash(r.id, Math.floor(t / 3) + 2);
  return { img: strip(r, "idle"), frame: h < 0.125 ? 2 : h < 0.25 ? 3 : 0, lift: 0 };
  // shortcut: feed·carry·childcare·충돌 반응은 그 행동이 생기면 여기 더한다
}

// 건물 안에서 하는 행동(쉬기 등)을 하는 동안은 건물 안에 들어간 것으로 보고 그리지 않는다
// 건축 중인 주민은 부지 둘레에 흩어 세운다 (Core 위치는 부지 중심 한 점이라 겹치기 때문. 표시만 옮긴다)
const inside = (r: Readonly<Resident>) => r.task?.building !== undefined && r.task.phase === "perform" && r.task.action !== "Build" && !r.held;
function posOf(r: Readonly<Resident>): { x: number; y: number } {
  if (r.task?.action !== "Build" || r.task.phase !== "perform" || r.held) return r;
  const a = hash(r.id, 7) * Math.PI * 2;
  return { x: r.x + Math.cos(a) * 18, y: r.y + 6 + Math.sin(a) * 8 };
}
// 그리는 순서 = 발 y 오름차순 (3.8절: 아래쪽이 앞)
const drawOrder = () =>
  [...sim.snapshot().residents.values()].filter((r) => !inside(r)).map((r) => ({ r, ...posOf(r) })).sort((a, b) => a.y - b.y);

// 커서 아래 주민. 나중에 그린(앞에 있는) 것부터 찾는다. 판정 기준은 그려진 스프라이트 사각형 (HLD 3절)
function pick(x: number, y: number): Readonly<Resident> | undefined {
  const rs = drawOrder();
  for (let i = rs.length - 1; i >= 0; i--) {
    const p = rs[i]!;
    if (x >= p.x - W / 2 && x < p.x + W / 2 && y >= p.y - H && y < p.y) return p.r;
  }
}

function drawBuilding(b: Readonly<Building>, t: number) {
  // shortcut: 건물 외형(복셀 렌더링, 3.8절)이 나오기 전 임시 도형. 기준 = 건물 좌표(중심)
  const { x, y } = b;
  if (!b.complete) {
    // 부지: 말뚝 네 개 + 진행률 막대
    ctx.fillStyle = "#8a5a3a";
    for (const [dx, dy] of [[-14, -6], [14, -6], [-14, 6], [14, 6]]) ctx.fillRect(x + dx! - 1, y + dy! - 5, 2, 6);
    const p = Math.min(b.progress / tbox.buildings.get(b.fn)!.workRequired, 1);
    ctx.fillStyle = "#0008"; ctx.fillRect(x - 15, y + 10, 30, 3);
    ctx.fillStyle = "#e0c060"; ctx.fillRect(x - 15, y + 10, Math.round(30 * p), 3);
    return;
  }
  if (b.fn === "Hearth") {
    // 돌 둘레 + 깜빡이는 불
    ctx.fillStyle = "#777";
    for (let i = 0; i < 8; i++) ctx.fillRect(Math.round(x + Math.cos(i * 0.785) * 9) - 2, Math.round(y + Math.sin(i * 0.785) * 5) - 2, 4, 3);
    const f = Math.floor(t * 6) % 2;
    ctx.fillStyle = "#e8883a"; ctx.fillRect(x - 3, y - 7 - f, 6, 7 + f);
    ctx.fillStyle = "#f0d060"; ctx.fillRect(x - 1, y - 4, 2, 4);
    return;
  }
  if (b.fn !== "MainBuilding") { ctx.fillStyle = "#7a5a3a"; ctx.fillRect(x - 12, y - 10, 24, 18); return; } // 아직 그림 없는 건물
  drawHut(x, y);
}
function drawHut(x: number, y: number) {
  ctx.fillStyle = "#7a5a3a";
  ctx.fillRect(x - 24, y - 8, 48, 24);
  ctx.fillStyle = "#a8743c";
  ctx.beginPath();
  ctx.moveTo(x - 32, y - 8); ctx.lineTo(x, y - 36); ctx.lineTo(x + 32, y - 8);
  ctx.fill();
  ctx.fillStyle = "#3a2a22";
  ctx.fillRect(x - 6, y + 2, 12, 14);
}

// 고정 30Hz 틱, 렌더 30fps 상한, 한 프레임에 최대 3틱까지 따라잡고 나머지는 버린다 (HLD 4절)
const TICK_MS = DT * 1000;
let last = 0, acc = 0;
const gaps: number[] = [];
let lastReport = performance.now();
function loop(now: number) {
  requestAnimationFrame(loop);
  if (now - last < TICK_MS - 1) return;
  if (last) { gaps.push(now - last); acc += now - last; }
  last = now;
  let ticks = 0;
  while (acc >= TICK_MS && ticks < 3) { sim.step(); acc -= TICK_MS; ticks++; }
  if (ticks === 3) acc = Math.min(acc, TICK_MS);

  ctx.clearRect(0, 0, stage.width, stage.height);
  const t = sim.snapshot().time;
  for (const b of sim.snapshot().buildings.values()) drawBuilding(b, t);
  for (const { r, x, y } of drawOrder()) {
    const { img, frame, lift } = frameOf(r, t);
    ctx.drawImage(img, frame * 16, 0, 16, 24, Math.round(x - W / 2), Math.round(y - H) - lift * SCALE, W, H);
  }

  if (now - lastReport > 2000) {
    const sorted = [...gaps].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    const fps = gaps.length / ((now - lastReport) / 1000);
    const counts = new Map<string, number>();
    for (const r of sim.snapshot().residents.values()) {
      const k = r.held ? "Held" : r.task ? r.task.action + (r.task.phase === "walk" ? "→" : "") : "-";
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    document.querySelector("#hud")!.textContent =
      `fps ${fps.toFixed(1)} | p95 ${p95.toFixed(1)}ms | 통과 ${passThrough ? "ON" : "OFF"} | ` +
      [...counts].map(([k, v]) => `${k} ${v}`).join(" · ");
    gaps.length = 0;
    lastReport = now;
  }
}
requestAnimationFrame(loop);

// 클릭 통과 전환 (PoC 1c, HLD 6절). 기본은 통과, 커서가 주민 위에 있을 때만 클릭을 받는다
const win = getCurrentWindow();
let passThrough = true;
let held = false;

async function startClickThrough() {
  await win.setIgnoreCursorEvents(true);
  const origin = await win.innerPosition();
  const scale = await win.scaleFactor();
  // shortcut: 창 위치·배율을 시작 시 한 번만 읽음. 창 이동·DPI 변경은 다중 모니터 검증 때
  setInterval(async () => {
    const c = await cursorPosition();
    const hit = held || pick((c.x - origin.x) / scale, (c.y - origin.y) / scale) !== undefined;
    if (hit === passThrough) {
      passThrough = !hit;
      await win.setIgnoreCursorEvents(passThrough);
    }
  }, 33);
}
startClickThrough();

// 드래그 → command pick / moveTo / drop (HLD 3절). 잡은 지점과 발 위치의 차이를 유지해 잡는 순간 튀지 않게 한다
let grabDX = 0, grabDY = 0;
stage.addEventListener("pointerdown", (e) => {
  const r = pick(e.clientX, e.clientY);
  if (!r) return;
  held = true;
  const p = posOf(r);
  grabDX = e.clientX - p.x;
  grabDY = e.clientY - p.y;
  sim.command({ type: "pick", id: r.id });
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener("pointermove", (e) => {
  if (held) sim.command({ type: "moveTo", x: e.clientX - grabDX, y: e.clientY - grabDY });
});
const release = () => {
  if (!held) return;
  held = false;
  sim.command({ type: "drop" });
};
stage.addEventListener("pointerup", release);
stage.addEventListener("pointercancel", release);
