/// <reference types="vite/client" />
// view (HLD 3절): Core 스냅샷을 읽어 그리기만 한다. 상태 변경은 command로만 보낸다.
import { getCurrentWindow, cursorPosition } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { createSim, loadTBox, DT, type Animal, type Building, type Resident } from "@everwood/core";
import semantic from "@everwood/core/tbox/semantic.json";
import presentation from "@everwood/core/tbox/presentation.json";
import { WalkClock, walkFrame } from "./anim";
import { openSaves } from "./save";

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
const newSim = () => createSim({ seed: Date.now() >>> 0, tbox, screen: { w: stage.width, h: stage.height } });
const sim = newSim();
// 12-07 마을 이어 가기: 트레이로 숨기면 창이 파괴된다(메모리 2~3MB). 숨길 때 저장해 두고(0.2.0부터 묻지 않는다), 다시 열면 그 마을을 불러온다.
// 숨긴 동안은 마을 시간이 멈춘다 (결정 12-07). 묻지 않고 꺼지면(작업 관리자 종료 등) 마지막 저장본에서 이어진다
const saves = openSaves(() => localStorage, (d) => {
  // 구조 검사는 Core의 load(checkSave)가 한다. 그걸 통과하고도 돌리면 멈추는 경우를 위한 마지막 그물이다. 복사본으로 1초를 먼저 돌려 보고, 괜찮을 때만 쓴다
  const probe = newSim();
  probe.load(structuredClone(d));
  for (let i = 0; i < 30; i++) probe.step();
  sim.load(d);
});
const saveVillage = () => saves.write(sim.save());

// 스프라이트: 동작마다 가로 띠 PNG resident_{male|female}_{presentation.sprite}_{tag}.png, 프레임 16×24 (ANIMATION_SPEC.md)
const urls = import.meta.glob<string>("./assets/residents/*.png", { eager: true, import: "default" });
const images = new Map<string, HTMLImageElement>();
for (const [path, url] of Object.entries(urls)) {
  const img = new Image();
  img.src = url;
  images.set(path.slice(path.lastIndexOf("/resident_") + 10, -4), img); // "male_timid_blue_walk"
}
const personalities = presentation.personalities as Record<string, { sprite: string; shirt: string[]; collisionAnim: string }>;
// 아이콘 heart_big·heart_small·heart_broken·anger (ANIMATION_SPEC). 위치와 떠오르기는 코드가 정한다
const icons = new Map<string, HTMLImageElement>();
for (const [path, url] of Object.entries(import.meta.glob<string>("./assets/icons/*.png", { eager: true, import: "default" }))) {
  const img = new Image();
  img.src = url;
  icons.set(path.slice(path.lastIndexOf("/icon_") + 6, -4), img);
}
const strip = (r: Readonly<Resident>, tag: string) =>
  images.get(`${r.sex === "M" ? "male" : "female"}_${personalities[r.personality]!.sprite}_${tag}`)!;

// 프레임 고르기. 시각은 Core 시계를 써서 화면이 멈추면 동작도 멈춘다. 주민마다 박자를 어긋나게 해 똑같이 움직이지 않게 한다
const hash = (a: number, b: number) => (Math.imul(a ^ Math.imul(b, 0x9e3779b1), 0x85ebca6b) >>> 0) / 4294967296;
const walkClocks = new WeakMap<Readonly<Resident>, WalkClock>();
function sampleWalks() {
  const { residents, time } = sim.snapshot();
  for (const r of residents.values()) {
    let clock = walkClocks.get(r);
    if (!clock) {
      clock = new WalkClock(r);
      walkClocks.set(r, clock);
    }
    clock.update(r, time);
  }
}
sampleWalks();
function frameOf(r: Readonly<Resident>, t: number): { img: HTMLImageElement; frame: number; lift: number; wide?: boolean } {
  // 프레임 수는 그림 폭에서 읽는다 (16px 칸). 12-07 단계 B에서 4 → 6칸이 된 동작이 있다
  const loop = (tag: string, fps: number) => { const img = strip(r, tag), n = Math.max(1, img.width / 16); return { img, frame: Math.floor(t * fps + hash(r.id, 0) * n) % n, lift: 0 }; };
  if (r.held) return loop("lifted", 8); // 버둥
  // 누운 그림은 32×16 넓은 칸 (단계 B2). 발 중앙 = 칸 아래 가운데
  if (t < (r.napUntil ?? 0)) return { img: strip(r, "nap"), frame: Math.floor(t * 1.5 + hash(r.id, 0) * 2) % 2, lift: 0, wide: true }; // N1 길에서 쓰러져 잠
  if (t < r.droppedUntil) {
    // 12-07 단계 B 5칸: 엎어짐 → 머무름 → 팔로 짚음 → 무릎 → 섬. 앞 40%는 엎어져 있다
    const p = 1 - (r.droppedUntil - t) / tbox.tuning.droppedSec;
    if (p < 0.6) return { img: strip(r, "dropped_lie"), frame: p < 0.1 ? 0 : p < 0.4 ? 1 : 2, lift: 0, wide: true }; // 엎어짐 → 머무름 → 팔로 짚음
    return { img: strip(r, "dropped"), frame: p < 0.8 ? 3 : 4, lift: 0 };
  }
  if (t < r.stunnedUntil) {
    // 충돌 반응 (R8, presentation collisionAnim): 멈춘 시간 동안 한 번 재생하고 마지막 프레임에 머문다
    const img = strip(r, personalities[r.personality]!.collisionAnim), n = Math.max(1, img.width / 16);
    const p = 1 - (r.stunnedUntil - t) / tbox.tuning.stunnedSec;
    return { img, frame: Math.min(n - 1, Math.floor(p * n)), lift: 0 };
  }
  if (r.task?.action === "Childcare" && r.task.phase === "perform") return loop("childcare", 4);
  if (r.task?.action === "Socialize" && r.task.phase === "perform") return loop("talk", 4);
  if ((r.task?.action === "Build" || r.task?.action === "Farm") && r.task.phase === "perform") return loop("build", 6); // 논밭 일구기는 짓기 동작을 빌린다
  const carrying = (r.task?.action === "Slaughter" && r.task.stage === 2) || ((r.task?.action === "Farm" || r.task?.action === "Cook") && r.task.stage === 1); // 고기·볍씨·쌀 나르기
  if ((r.task?.action === "Feed" || r.task?.action === "Herd") && r.task.phase === "perform") return loop("feed", 4);
  const clock = walkClocks.get(r);
  if (clock?.walking) {
    const { tag, frame, lift } = walkFrame(t, clock.startedAt, carrying);
    return { img: strip(r, tag), frame, lift };
  }
  if (carrying) return { img: strip(r, "carry"), frame: 0, lift: 0 };
  // 서 있기: 대체로 기본, 약 4초마다 0.15초 깜빡임, 3초 구간마다 1/4 확률로 왼쪽·오른쪽 보기
  const phase = t + hash(r.id, 1) * 4;
  if (phase % 4 < 0.15) return { img: strip(r, "idle"), frame: 1, lift: 0 };
  const h = hash(r.id, Math.floor(t / 3) + 2);
  return { img: strip(r, "idle"), frame: h < 0.125 ? 2 : h < 0.25 ? 3 : 0, lift: 0 };
}

// 건물 안에서 하는 행동(쉬기 등)을 하는 동안은 건물 안에 들어간 것으로 보고 그리지 않는다
// 건축 중인 주민은 부지 둘레에 흩어 세운다 (Core 위치는 부지 중심 한 점이라 겹치기 때문. 표시만 옮긴다)
// 아기 돌보기는 집 앞에서 아기를 안은 모습으로 보이고, 그동안 그 집 아기는 따로 그리지 않는다 (같은 아기가 둘로 보이지 않게)
const performing = (r: Readonly<Resident>, action: string) => r.task?.action === action && r.task.phase === "perform" && !r.held;
const inside = (r: Readonly<Resident>) => r.task?.building !== undefined && r.task.phase === "perform" && r.task.action !== "Build" && r.task.action !== "Childcare" && !r.held;
function posOf(r: Readonly<Resident>): { x: number; y: number } {
  if (performing(r, "Childcare")) return { x: r.x + (hash(r.id, 7) < 0.5 ? -10 : 10), y: r.y + 14 }; // 집 문 앞, 양옆
  if (!performing(r, "Build")) return r;
  const a = hash(r.id, 7) * Math.PI * 2;
  return { x: r.x + Math.cos(a) * 18, y: r.y + 6 + Math.sin(a) * 8 };
}
// 그리는 순서 = 발 y 오름차순 (3.8절: 아래쪽이 앞)
const drawOrder = () => {
  const rs = [...sim.snapshot().residents.values()];
  const carried = new Set(rs.filter((r) => performing(r, "Childcare")).map((r) => r.task!.building));
  return rs.filter((r) => !inside(r) && !(r.stage === "Baby" && r.home !== undefined && carried.has(r.home))).map((r) => ({ r, ...posOf(r) })).sort((a, b) => a.y - b.y);
};

// 커서 아래 주민. 나중에 그린(앞에 있는) 것부터 찾는다. 판정 기준은 그려진 스프라이트 사각형 (HLD 3절)
function pick(x: number, y: number): Readonly<Resident> | undefined {
  const rs = drawOrder().filter((p) => p.r.stage !== "Baby"); // shortcut: 아기 들기는 PRD 미정이라 막아 둔다. 정해지면 아기 그림 크기로 판정
  for (let i = rs.length - 1; i >= 0; i--) {
    const p = rs[i]!;
    if (x >= p.x - W / 2 && x < p.x + W / 2 && y >= p.y - H && y < p.y) return p.r;
  }
}

// 커서 아래 가축 (12-07, 들기). 그려진 프레임 사각형으로 판정, 발 중앙 기준
function pickAnimal(x: number, y: number): Readonly<Animal> | undefined {
  for (const a of sim.snapshot().animals.values()) {
    const img = animalImgs.get(a.species.toLowerCase());
    if (!img?.complete) continue;
    const fw = img.width / 6, fh = img.height, pad = 2; // 닭(10×10)도 잡기 쉽게 2px 여유
    if (x >= a.x - fw / 2 - pad && x < a.x + fw / 2 + pad && y >= a.y - fh - pad && y < a.y + pad) return a;
  }
}

// 길 (Core world.roads와 같은 규칙): 완공 건물 ↔ 완공된 부모. shortcut: 흙색 선. 길 그림은 그래픽 3단계에서
function drawRoads() {
  const bs = sim.snapshot().buildings;
  ctx.strokeStyle = "#b08a5a"; ctx.lineWidth = tbox.tuning.roadWidthPx; ctx.lineCap = "round";
  ctx.beginPath();
  for (const b of bs.values()) {
    const p = b.parent === undefined ? undefined : bs.get(b.parent);
    if (b.complete && p?.complete) { ctx.moveTo(p.x, p.y); ctx.lineTo(b.x, b.y); }
  }
  ctx.stroke();
}

// 건물 그림: Codex v5 (3/4 오블리크 + B안 질감, 약 1.3배. docs/sprites/codex_v5 → assets/buildings 복사본. 우리 앞뒤는 v4). 기준 = 건물 좌표에 그림 중심
// shortcut: generate_v4.ps1을 다시 돌리면 assets/buildings·assets/livestock으로 직접 복사해야 한다
const buildingImgs = new Map<string, HTMLImageElement>();
for (const [path, url] of Object.entries(import.meta.glob<string>("./assets/buildings/*.png", { eager: true, import: "default" }))) {
  const img = new Image();
  img.src = url;
  buildingImgs.set(path.slice(path.lastIndexOf("/") + 1, -4), img);
}
const drawCentered = (name: string, x: number, y: number, k = 1) => {
  const img = buildingImgs.get(name)!, w = Math.round(img.width * k), h = Math.round(img.height * k);
  ctx.drawImage(img, Math.round(x - w / 2), Math.round(y - h / 2), w, h);
};

function drawBuilding(b: Readonly<Building>, t: number) {
  const { x, y } = b;
  if (!b.complete) {
    // 부지: B안 말뚝 그림 + 진행률 막대
    drawCentered("site", x, y);
    const p = Math.min(b.progress / tbox.buildings.get(b.fn)!.workRequired, 1);
    ctx.fillStyle = "#0008"; ctx.fillRect(x - 15, y + 18, 30, 3);
    ctx.fillStyle = "#e0c060"; ctx.fillRect(x - 15, y + 18, Math.round(30 * p), 3);
    return;
  }
  if (b.fn === "Enclosure") {
    drawCentered("pen_back", x, y); // P1 울타리 뒤쪽 (88×88 = penHalfPx×2). 앞쪽은 가축 다음에 drawPenFronts가 그린다
    return;
  }
  if (b.fn === "Hearth") {
    drawCentered(`hearth_${Math.floor(t * 6) % 3}`, x, y); // 불꽃 3프레임
    // 재고: 문명 색(갈색) 상자 안에 밝은 글씨 (12-07: 흰 글씨는 밝은 바탕화면에서 안 보였다)
    const lines = [`고기 ${b.stock ?? 0}`, `밥 ${b.rice ?? 0}`]; // 고기 아래 밥 (12-07)
    ctx.font = "10px monospace";
    const tw = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))), bx = Math.round(x - tw / 2 - 3), by = Math.round(y + 16);
    ctx.fillStyle = "#2a1c10"; ctx.fillRect(bx - 1, by - 1, tw + 8, 26);
    ctx.fillStyle = "#6b4a2c"; ctx.fillRect(bx, by, tw + 6, 24);
    ctx.fillStyle = "#f3e6c8"; lines.forEach((l, i) => ctx.fillText(l, bx + 3, by + 10 + i * 12));
    return;
  }
  if (b.fn === "Dwelling") { drawCentered("house", x, y); return; }
  if (b.fn === "MainBuilding") { drawCentered("hut", x, y); return; }
  if (b.fn === "Butchery") { drawCentered("butchery", x, y); return; }
  // 12-07 논밭: 단계마다 커진다 (56→70→84px). 익기 전엔 싹, 익으면 벼
  if (b.fn === "Field") { drawCentered(sim.snapshot().time >= (b.ripeAt ?? Infinity) ? "field" : "field_growing", x, y, 1 + 0.25 * ((b.level ?? 1) - 1)); return; }
  if (b.fn === "Granary") { drawCentered((b.grain ?? 0) >= tbox.tuning.granaryMax / 2 ? "granary_full" : "granary", x, y); return; } // 절반 이상 차면 가마니가 쌓인 그림
}
// 우리 앞쪽 울타리: 가축을 뒤·앞 울타리 사이에 끼운다
function drawPenFronts() {
  for (const b of sim.snapshot().buildings.values()) if (b.fn === "Enclosure" && b.complete) drawCentered("pen_front", b.x, b.y);
}
// 가축: livestock_{cow,pig,chicken}.png 가로 6칸 = idle · walk 2 · graze 2 · rest (codex_v4). 오른쪽을 본다. 기준 = 발 중앙
const animalImgs = new Map<string, HTMLImageElement>();
for (const [path, url] of Object.entries(import.meta.glob<string>("./assets/livestock/*.png", { eager: true, import: "default" }))) {
  const img = new Image();
  img.src = url;
  animalImgs.set(path.slice(path.lastIndexOf("_") + 1, -4), img); // "cow"
}
const animalFacing = new Map<number, number>(); // 가축 id → 1 오른쪽 / -1 왼쪽, 마지막으로 움직인 방향
const animalLastX = new Map<number, number>();
function drawAnimal(a: Readonly<Animal>, t: number) {
  const img = animalImgs.get(a.species.toLowerCase());
  if (!img?.complete) return;
  const fw = img.width / 6, fh = img.height;
  const dx = a.x - (animalLastX.get(a.id) ?? a.x);
  animalLastX.set(a.id, a.x);
  if (Math.abs(dx) > 0.01) animalFacing.set(a.id, dx > 0 ? 1 : -1);
  const moving = a.ledBy !== undefined || a.state === "wander";
  const phase = hash(a.id, 1) * 2;
  const frame = a.held ? 1 + (Math.floor(t * 8) % 2) : moving ? 1 + (Math.floor(t * 6 + phase) % 2) : a.state === "graze" ? 3 + (Math.floor(t * 2 + phase) % 2) : a.state === "rest" ? 5 : 0;
  const x = Math.round(a.x), y = Math.round(a.y);
  ctx.save();
  ctx.translate(x, y);
  if ((animalFacing.get(a.id) ?? 1) < 0) ctx.scale(-1, 1); // 왼쪽 이동은 좌우 반전
  ctx.drawImage(img, frame * fw, 0, fw, fh, -Math.round(fw / 2), -fh, fw, fh);
  ctx.restore();
}
// 아기: resident_baby_{sprite}.png, 10×12 프레임 6칸 = idle 2 + walk 4 (docs/sprites/codex_v3/baby.ps1). 기준 = 발 중앙
function drawBaby(r: Readonly<Resident>, x: number, y: number, t: number) {
  const img = images.get(`baby_${personalities[r.personality]!.sprite}`)!;
  const walking = walkClocks.get(r)?.walking;
  const frame = walking ? 2 + (Math.floor(t * 6 + hash(r.id, 0) * 4) % 4) : Math.floor(t * 2 + hash(r.id, 0) * 2) % 2;
  ctx.drawImage(img, frame * 10, 0, 10, 12, Math.round(x) - 5, Math.round(y) - 12, 10, 12);
}

// 일회성 연출 (takeEvents). 연애 시작 = 두 주민 사이 큰 하트, 이별 = 깨진 하트, 출생 = 아기 위 작은 하트, 모두 2초 떠오르기
const FX_SEC = 2;
const fx: { icon: string; ids: number[]; start: number }[] = [];
const graves: { x: number; y: number; until: number }[] = []; // 실제 시간 graveVisibleSec 동안 (배속 무관)
function takeEvents(t: number) {
  for (const e of sim.takeEvents()) {
    if (e.type === "RomanceStarted") fx.push({ icon: "heart_big", ids: [e.a, e.b], start: t });
    else if (e.type === "Breakup") fx.push({ icon: "heart_broken", ids: [e.a, e.b], start: t });
    else if (e.type === "Born") fx.push({ icon: "heart_small", ids: [e.id], start: t });
    else if (e.type === "Died") graves.push({ x: e.x, y: e.y, until: t + presentation.graveVisibleSec });
  }
}
function drawIcon(name: string, x: number, y: number) {
  const img = icons.get(name)!;
  ctx.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height));
}
// 말풍선 (12-07): 각 개체가 뭘 하는지 한눈에. 틀은 코드가, 안의 9×9 아이콘은 Codex(icon_act_*.png)가 그린다
// Rest는 뺀다 (12-07: 쉬러 집에 걸어가는 동안 Zz가 떠서 자면서 걷는 것처럼 보였다. 쉬는 중에는 집 안이라 안 보인다)
// Wander·Idle은 비워 둔다 (300명이 모두 풍선을 달면 화면이 덮인다). 건물 안(Rest·Eat 수행)은 주민이 안 보여 풍선도 없다
const ACT_ICON: Record<string, string> = {
  Build: "build", Eat: "eat", SeekShelter: "shelter", GoHomeTogether: "home", Socialize: "talk", Explore: "explore",
  Herd: "herd", Feed: "feed", Childcare: "childcare", StayNear: "near", Farm: "harvest", Cook: "cook",
};
let bubblesOn = true;
function bubbleIcon(r: Readonly<Resident>): string | undefined {
  const tk = r.task;
  if (!tk) return undefined;
  if (tk.action === "Slaughter") return tk.stage === 2 ? "carry" : "herd"; // 운반 / 데려가기. 도축 장면은 표시하지 않는다 (C12)
  if (tk.action === "Farm") return tk.stage === 1 ? "carry" : "harvest"; // 수확 / 볍씨 나르기
  if (tk.action === "Cook") return tk.stage === 1 ? "cook" : "carry"; // 곳간에서 쌀 꺼내러 / 쌀 들고 밥 지으러
  return ACT_ICON[tk.action];
}
// 화남: 욕설을 가린 듯한 "#!@" (12-07). 9×9 픽셀 그림을 코드로 만든다
const grawlix = (() => {
  const rows = [".........", ".........", "X.X.X.XXX", "XXX.X.X.X", "X.X.X.XXX", "XXX...X..", "X.X.X.XXX", ".........", "........."];
  const c = document.createElement("canvas"); c.width = 9; c.height = 9;
  const g = c.getContext("2d")!; g.fillStyle = "#c0302a";
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === "X") g.fillRect(x, y, 1, 1); }));
  return c;
})();
function drawBubble(icon: string, x: number, y: number) {
  const img: HTMLImageElement | HTMLCanvasElement | undefined = icon === "angry" ? grawlix : icons.get(`act_${icon}`);
  if (!img || ("complete" in img && !img.complete) || !img.width) return; // 아이콘이 아직 없으면 그리지 않는다
  const w = img.width + 4, h = img.height + 4, bx = Math.round(x - w / 2), by = Math.round(y - h - 3);
  ctx.fillStyle = "#2a1c10"; ctx.fillRect(bx - 1, by - 1, w + 2, h + 2); // 1px 테두리
  ctx.fillStyle = "#fbf6ea"; ctx.fillRect(bx, by, w, h);
  ctx.fillRect(Math.round(x) - 1, by + h, 3, 1); ctx.fillRect(Math.round(x), by + h + 1, 1, 1); // 꼬리
  ctx.fillStyle = "#2a1c10"; ctx.fillRect(Math.round(x) - 2, by + h, 1, 1); ctx.fillRect(Math.round(x) + 2, by + h, 1, 1); ctx.fillRect(Math.round(x) - 1, by + h + 1, 1, 1); ctx.fillRect(Math.round(x) + 1, by + h + 1, 1, 1); ctx.fillRect(Math.round(x), by + h + 2, 1, 1);
  ctx.drawImage(img, bx + 2, by + 2);
}
function drawFx(t: number) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]!;
    const at = f.ids.map((id) => sim.snapshot().residents.get(id)).filter((r) => r && !inside(r)).map((r) => posOf(r!));
    if (t - f.start > FX_SEC || !at.length) { fx.splice(i, 1); continue; }
    const x = at.reduce((s, p) => s + p.x, 0) / at.length, y = Math.min(...at.map((p) => p.y));
    drawIcon(f.icon, x, y - H - 2 - (t - f.start) * 4); // 초당 4px 떠오른다
  }
}
function drawGraves(t: number) {
  for (let i = graves.length - 1; i >= 0; i--) {
    const g = graves[i]!;
    if (t >= g.until) { graves.splice(i, 1); continue; }
    // 초록 풀무덤 (12-07: 흙색 6×3은 잘 안 보였다) + 작은 묘비
    const x = Math.round(g.x), y = Math.round(g.y);
    ctx.fillStyle = "#2f4a22"; ctx.fillRect(x - 6, y - 4, 12, 5); ctx.fillRect(x - 5, y - 5, 10, 1);
    ctx.fillStyle = "#5f9a3c"; ctx.fillRect(x - 5, y - 4, 10, 4); ctx.fillRect(x - 4, y - 5, 8, 1);
    ctx.fillStyle = "#86c05a"; ctx.fillRect(x - 3, y - 4, 4, 1);
    ctx.fillStyle = "#3a3a40"; ctx.fillRect(x - 2, y - 11, 4, 7);
    ctx.fillStyle = "#9a9aa4"; ctx.fillRect(x - 1, y - 10, 2, 5);
  }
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
  while (acc >= TICK_MS && ticks < 3) {
    sim.step();
    sampleWalks(); // 한 화면에 여러 틱을 처리해도 중간에 돌아선 순간을 놓치지 않는다
    acc -= TICK_MS;
    ticks++;
  }
  if (ticks === 3) acc = Math.min(acc, TICK_MS);

  ctx.clearRect(0, 0, stage.width, stage.height);
  const t = sim.snapshot().time;
  takeEvents(t);
  drawRoads();
  for (const b of [...sim.snapshot().buildings.values()].sort((a, b) => a.y - b.y)) drawBuilding(b, t); // 위쪽 건물부터 (집 그림 44px가 간격 40px보다 넓어 겹친다)
  drawGraves(t);
  for (const { r, x, y } of drawOrder()) {
    if (r.stage === "Baby") { drawBaby(r, x, y, t); continue; }
    const { img, frame, lift, wide } = frameOf(r, t);
    if (wide) ctx.drawImage(img, frame * 32, 0, 32, 16, Math.round(x - W), Math.round(y - (H * 2) / 3), W * 2, (H * 2) / 3); // 32×16 = 16×24 칸의 가로 2배·세로 2/3
    else ctx.drawImage(img, frame * 16, 0, 16, 24, Math.round(x - W / 2), Math.round(y - H) - lift * SCALE, W, H);
    if (t < r.greetUntil) drawIcon("heart_small", x, y - H - 1); // 연인 인사 (양쪽에 작은 하트 2초)
    else if (r.emotion?.kind === "Angry") drawBubble("angry", x, y - H - 1); // R8 화남: 욕설 가린 말풍선 (12-07, 이전 anger 아이콘 대신)
    else if (bubblesOn && !r.held) { const ic = t < (r.napUntil ?? 0) ? "rest" : bubbleIcon(r); if (ic) drawBubble(ic, x, y - H - 1); }
  }
  for (const a of sim.snapshot().animals.values()) drawAnimal(a, t); // 12-07: 주민을 먼저, 가축을 나중에 그린다 (사용자 결정). shortcut: y 정렬은 합치지 않았다
  drawPenFronts();
  if (bubblesOn) for (const a of sim.snapshot().animals.values()) { // 가축: 풀 뜯기·쉬기만 (걷기는 비움)
    const ic = a.held || a.ledBy !== undefined ? undefined : a.state === "graze" ? "graze" : a.state === "rest" ? "rest" : undefined;
    const img = animalImgs.get(a.species.toLowerCase());
    if (ic && img?.complete) drawBubble(ic, a.x, a.y - img.height - 1);
  }
  const animals = sim.snapshot().animals; // 도축된 가축의 방향 기록 정리 (오래 켜 두면 쌓인다)
  if (animalLastX.size > animals.size * 2 + 50) for (const id of animalLastX.keys()) if (!animals.has(id)) { animalLastX.delete(id); animalFacing.delete(id); }
  drawFx(t);

  if (now - lastReport > 2000) {
    const sorted = [...gaps].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    const fps = gaps.length / ((now - lastReport) / 1000);
    const counts = new Map<string, number>();
    for (const r of sim.snapshot().residents.values()) {
      const k = r.stage === "Baby" ? "Baby" : r.held ? "Held" : r.task ? r.task.action + (r.task.phase === "walk" ? "→" : "") : "-";
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    // shortcut: 임시 상태 패널(숫자만). 정식 상태창·위치는 U11 결정 후
    const s = sim.snapshot(), rs = [...s.residents.values()], bs = [...s.buildings.values()].filter((b) => b.complete);
    const nb = (fn: string) => bs.filter((b) => b.fn === fn).length;
    const babies = rs.filter((r) => r.stage === "Baby").length;
    counts.delete("Baby");
    hudText.textContent = [
      `인구 ${rs.length} (어른 ${rs.length - babies} · 아기 ${babies}) · 커플 ${[...s.relations.values()].filter((x) => x.kind === "Romance").length}`,
      `집 ${nb("Dwelling")} · 우리 ${nb("Enclosure")} · 논밭 ${nb("Field")} · 가축 ${s.animals.size} · 고기 ${bs.reduce((n, b) => n + (b.stock ?? 0), 0)} · 밥 ${bs.reduce((n, b) => n + (b.rice ?? 0), 0)} · 곳간 쌀 ${bs.reduce((n, b) => n + (b.grain ?? 0), 0)}`,
      `하는 일: ${[...counts].map(([k, v]) => `${k} ${v}`).join(" · ")}`,
      `fps ${fps.toFixed(1)} · p95 ${p95.toFixed(1)}ms · 통과 ${passThrough ? "ON" : "OFF"}`,
    ].join("\n");
    // 12-07 커플 목록: 이름이 없어 #id(성격)으로 적는다. 친밀도 높은 순, 같은 집에 살면 🏠
    if (coupleBox.open) {
      const who = (id: number) => { const r = s.residents.get(id); return r ? `#${id}(${PERS_KO[r.personality] ?? r.personality})` : `#${id}`; };
      const cs = [...s.relations.values()].filter((x) => x.kind === "Romance").sort((a, b) => b.affinity - a.affinity);
      coupleText.textContent = cs.length
        ? cs.map((c) => { const a = s.residents.get(c.a), home = a?.home !== undefined && a.home === s.residents.get(c.b)?.home; return `${who(c.a)} ♥ ${who(c.b)} · 친밀 ${c.affinity.toFixed(2)}${home ? " 🏠" : ""}`; }).join("\n")
        : "아직 없음";
    }
    summonAnimalBtn.disabled = !bs.some((b) => b.fn === "Enclosure") || s.animals.size >= tbox.livestock.maxTotal;
    gaps.length = 0;
    lastReport = now;
  }
}
requestAnimationFrame(loop);

// 클릭 통과 전환 (PoC 1c, HLD 6절). 기본은 통과, 커서가 주민 위에 있을 때만 클릭을 받는다
// 브라우저(vite)로 열면 Tauri API가 없다. 그때는 클릭 통과·트레이 없이 그리기만 한다
const inTauri = "__TAURI_INTERNALS__" in window;
let passThrough = true;
let held = false;

async function startClickThrough() {
  const win = getCurrentWindow();
  await win.setIgnoreCursorEvents(true);
  const origin = await win.innerPosition();
  const scale = await win.scaleFactor();
  // shortcut: 창 위치·배율을 시작 시 한 번만 읽음. 창 이동·DPI 변경은 다중 모니터 검증 때
  setInterval(async () => {
    const c = await cursorPosition();
    const x = (c.x - origin.x) / scale, y = (c.y - origin.y) / scale;
    const hit = held || pick(x, y) !== undefined || pickAnimal(x, y) !== undefined || overHud(x, y) || !guide.hidden || !askBox.hidden; // 가이드가 떠 있으면 클릭을 받는다
    if (hit === passThrough) {
      passThrough = !hit;
      await win.setIgnoreCursorEvents(passThrough);
    }
  }, 33);
}
if (inTauri) startClickThrough();

// 트레이 메뉴 (lib.rs): 상태창 보기/숨기기
// shortcut: 창을 닫았다 열면 시뮬레이션과 함께 표시 상태도 처음으로 돌아간다. 설정 저장은 MVP에서
if (inTauri) listen<string>("tray", ({ payload }) => {
  if (payload === "status") hud.hidden = !hud.hidden;
  if (payload === "back") void backToTray();
  if (payload === "quit") void quitApp();
  if (payload === "update") void saveForUpdate();
});

// 상태창 (12-06): 소환 버튼은 command로만 보낸다. 패널 위에서는 클릭 통과를 끈다
const hud = document.querySelector<HTMLElement>("#hud")!;
const hudText = document.querySelector<HTMLElement>("#hud-text")!;
const coupleBox = document.querySelector<HTMLDetailsElement>("#couples")!;
const coupleText = document.querySelector<HTMLElement>("#couple-text")!;
const summonAnimalBtn = document.querySelector<HTMLButtonElement>("#summon-animal")!;
const bubblesBtn = document.querySelector<HTMLButtonElement>("#toggle-bubbles")!;
bubblesBtn.addEventListener("click", () => { bubblesOn = !bubblesOn; bubblesBtn.textContent = `말풍선 ${bubblesOn ? "끄기" : "켜기"}`; });
function overHud(x: number, y: number): boolean {
  if (hud.hidden) return false;
  const b = hud.getBoundingClientRect();
  return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
}
document.querySelector("#summon-resident")!.addEventListener("click", () => sim.command({ type: "summonResident" }));
summonAnimalBtn.addEventListener("click", () => sim.command({ type: "summonAnimal" }));
// 업데이트 버튼 (0.2.0): 새 버전을 찾았거나 메뉴에서 직접 확인했을 때만 보인다. 글자는 update.rs가 정한다
const updateBtn = document.querySelector<HTMLButtonElement>("#update")!;
const showUpdate = (text: string | null) => { updateBtn.textContent = text ?? ""; updateBtn.hidden = !text; };
updateBtn.addEventListener("click", () => void emit("update-click"));
if (inTauri) {
  void listen<string | null>("update-label", ({ payload }) => showUpdate(payload));
  void invoke<string | null>("update_label").then(showUpdate);
}
document.querySelector("#hud-close")!.addEventListener("click", () => { hud.hidden = true; });
// 상태창 끌기: 제목줄을 잡고 옮긴다. 화면 밖으로는 못 나간다
const hudTitle = document.querySelector<HTMLElement>(".hud-title")!;
let hudGrab: { dx: number; dy: number } | null = null;
hudTitle.addEventListener("pointerdown", (e) => {
  if ((e.target as HTMLElement).closest("button")) return; // × 버튼은 누르기만
  const b = hud.getBoundingClientRect();
  hudGrab = { dx: e.clientX - b.left, dy: e.clientY - b.top };
  hud.style.right = "auto"; hud.style.transform = "none";
  hud.style.left = `${b.left}px`; hud.style.top = `${b.top}px`;
  hudTitle.setPointerCapture(e.pointerId);
});
hudTitle.addEventListener("pointermove", (e) => {
  if (!hudGrab) return;
  const b = hud.getBoundingClientRect();
  hud.style.left = `${Math.min(Math.max(0, e.clientX - hudGrab.dx), innerWidth - b.width)}px`;
  hud.style.top = `${Math.min(Math.max(0, e.clientY - hudGrab.dy), innerHeight - b.height)}px`;
});
const hudRelease = () => { hudGrab = null; };
hudTitle.addEventListener("pointerup", hudRelease);
hudTitle.addEventListener("pointercancel", hudRelease);

// 드래그 → command pick / moveTo / drop (HLD 3절). 잡은 지점과 발 위치의 차이를 유지해 잡는 순간 튀지 않게 한다
let grabDX = 0, grabDY = 0;
stage.addEventListener("pointerdown", (e) => {
  const r = pick(e.clientX, e.clientY);
  if (!r) {
    const a = pickAnimal(e.clientX, e.clientY); // 주민이 없으면 가축을 든다. 우리 안에 놓으면 그 우리 가축이 된다 (같은 종·자리 있을 때)
    if (!a) return;
    held = true;
    grabDX = e.clientX - a.x; grabDY = e.clientY - a.y;
    sim.command({ type: "pickAnimal", id: a.id });
    stage.setPointerCapture(e.pointerId);
    return;
  }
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

// 첫 실행 가이드 (12-07): 처음 한 번만 뜬다. 말풍선 그림 → 설명, 끌어서 옮기기 규칙
const GUIDE: [string, string][] = [
  ["build", "짓는 중"], ["harvest", "벼 수확"], ["cook", "밥 지으러 감"], ["eat", "화덕으로 먹으러 감"], ["shelter", "무서워서 집으로 피함"], ["home", "연인과 함께 귀가"],
  ["talk", "이웃과 대화"], ["explore", "마을 밖 탐험"], ["herd", "가축을 우리로 데려감"], ["carry", "고기를 화덕으로 나름"],
  ["feed", "가축 먹이 주기"], ["childcare", "아기 돌보기"], ["near", "아는 주민 곁에 머묾"], ["rest", "길에서 쓰러져 잠 · 가축 쉼"],
  ["graze", "가축이 풀 뜯음"],
];
const guide = document.querySelector<HTMLElement>("#guide")!;
document.querySelector("#guide-legend")!.append(...GUIDE.map(([ic, text]) => {
  const li = document.createElement("li"), img = document.createElement("img");
  img.src = icons.get(`act_${ic}`)?.src ?? ""; li.append(img, text); return li;
}), Object.assign(document.createElement("li"), { textContent: "#!@ 화남 (부딪힘·들림)" }));
const guideSeen = (set?: string) => { try { if (set) localStorage.setItem("everwood.guideSeen", set); return !!localStorage.getItem("everwood.guideSeen"); } catch { return false; } }; // 저장소가 막혀도 앱은 돈다
if (!guideSeen()) guide.hidden = false;
document.querySelector("#guide-close")!.addEventListener("click", () => { guide.hidden = true; guideSeen("1"); });
const PERS_KO: Record<string, string> = { Timid: "겁많음", Active: "활발", HotTempered: "다혈질", Easygoing: "느긋", Kind: "다정", Diligent: "성실" }; // 커플 목록용 (presentation label은 앱 타입에 없다)
document.querySelector("#open-guide")!.addEventListener("click", () => { guide.hidden = false; }); // 첫 실행 뒤에도 상태창에서 다시 본다

// 12-07 질문 창: 버튼을 누르면 그 버튼 글자를 돌려준다. 떠 있는 동안은 클릭을 받는다 (hit 판정)
const askBox = document.querySelector<HTMLElement>("#ask")!;
function ask(text: string, buttons: string[]): Promise<string> {
  document.querySelector("#ask-text")!.textContent = text;
  const row = document.querySelector("#ask-buttons")!;
  return new Promise((done) => {
    row.replaceChildren(...buttons.map((label) => Object.assign(document.createElement("button"), { textContent: label, onclick: () => { askBox.hidden = true; done(label); } })));
    askBox.hidden = false;
  });
}
// 0.2.0 (#2): 숨길 때는 묻지 않고 저장한다. 저장에 실패했을 때만 묻는다
const savedOr = async (go: string) => saveVillage() || (await ask(saves.state === "locked"
  ? "이전 저장본을 지키기 위해 이번 마을은 저장할 수 없어요. 그래도 계속할까요?\n계속하면 지금 마을은 사라져요."
  : "마을을 저장하지 못했어요. 그래도 계속할까요?\n계속하면 마지막으로 저장한 마을로 돌아갑니다.", [go, "취소"])) === go;
async function backToTray() {
  if (!askBox.hidden) return; // 이미 묻는 중
  if (await savedOr("그래도 숨기기")) await getCurrentWindow().destroy();
}
// 설치 파일을 다 받은 뒤 update.rs가 부른다. 저장이 끝나야 설치를 시작한다
async function saveForUpdate() {
  if (!askBox.hidden) return;
  if (await savedOr("그래도 업데이트")) await emit("install-now");
}
if (saves.state === "broken" || saves.state === "locked") void ask(`저장된 마을을 읽지 못해 새 마을로 시작했어요.\n${saves.state === "locked" ? "이전 저장본은 건드리지 않았어요.\n그 저장본을 지키기 위해 이번 마을은 저장되지 않아요." : "이전 저장본은 지우지 않고 보관해 두었어요."}`, ["확인"]);
document.querySelector("#new-village")!.addEventListener("click", async () => {
  const a = await ask("지금 마을을 지우고 새 마을을 시작할까요? 되돌릴 수 없어요.", ["새 마을 시작", "취소"]);
  if (a !== "새 마을 시작") return;
  saves.drop();
  location.reload();
});
async function quitApp() {
  if (!askBox.hidden) return;
  const a = await ask("종료하기 전에 지금 마을을 저장할까요?\n저장하지 않으면 숨길 때 저장해 둔 것까지 지워지고, 다음에 새 마을로 시작해요.", ["저장하고 종료", "마을 지우고 종료", "취소"]);
  if (a === "취소") return;
  if (a === "저장하고 종료") { if (!(await savedOr("그래도 종료"))) return; } else saves.drop();
  await emit("quit-now");
}
