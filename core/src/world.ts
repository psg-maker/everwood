// ABox(실제 개체)와 공간 계산 (HLD 3절 world). 규칙·판단은 넣지 않는다.
import type { NeedMap, TBox } from "./ontology/tbox.ts";

export type Rng = () => number; // [0, 1) 균등. sim이 시드 고정 RNG를 넘긴다

export interface Building {
  id: number;
  fn: string; // BuildingFunction id
  x: number;
  y: number;
  complete: boolean;
  progress: number; // 누적 작업량(인·초). workRequired에 닿으면 완공. 중단돼도 남는다 (U8)
  parent?: number; // attachedTo: 마인드맵 부모. 움막은 없음
  stock?: number; // 화덕 고기 재고(인분). 도축 고기 +meatYield, 먹기 -1
  rice?: number; // 화덕 밥 재고(인분). 밥 짓기 +cookBatch, 먹기 -1 (12-07)
  grain?: number; // 곳간 쌀 (12-07)
  level?: number; // 논밭 단계 1..fieldMaxLevel (12-07)
  harvests?: number; // 논밭 누적 수확 횟수
  ripeAt?: number; // 논밭이 익는 시각 (sim 시계)
  breedReadyAt?: number; // 우리: 이 시각 이후 번식 판정 (R14 쿨다운, 세월 시계)
  owners?: number[]; // 집 부지를 세울 때 정한 입주 예정 커플. 자기 집 건축 보너스 대상 (U6)
}

// 가축 (HLD livestock). Utility 없이 FSM으로 움직인다
export interface Animal {
  id: number;
  species: string;
  sex: "M" | "F";
  x: number;
  y: number;
  pen?: number; // keptIn. 없으면 방목
  state: "wander" | "graze" | "rest";
  tx: number; // wander 목적지
  ty: number;
  until: number; // 현재 상태가 끝나는 시각
  ledBy?: number; // 몰기·도축으로 주민이 데려가는 중
  held?: boolean; // 12-07: 마우스로 들려 있다 (FSM 멈춤, 몰기·도축 대상 아님)
}

export interface Task {
  action: string; // ActionType id. "Idle"도 Task로 둔다 (재평가 주기만큼 서 있기)
  x: number; // 목적지. targetResident가 있으면 매 틱 그 주민 위치로 갱신
  y: number;
  building?: number;
  targetResident?: number;
  animal?: number; // Herd·Slaughter가 다루는 가축
  amount?: number; // Farm이 나르는 쌀 (12-07)
  stage?: number; // 여러 구간 행동의 단계. Herd 0 가축에게 → 1 우리로, Slaughter 0 우리로 → 1 도축 건물로 → 2 고기 들고 화덕으로
  effects: NeedMap; // 고를 때 정해진 효과. 끼어들기 판정에서 현재 행동 점수를 다시 낼 때 쓴다
  phase: "walk" | "perform";
  performLeft: number;
}

export interface Resident {
  id: number;
  sex: "M" | "F";
  personality: string;
  x: number;
  y: number;
  needs: number[]; // 원값 n, NEED_DIMS 순서. 급함 s = n² 는 agent가 계산
  task: Task | null; // null = 다음 틱에 새 행동을 고른다
  nextEvalAt: number; // 다음 2초 끼어들기 판정 시각 (주민마다 어긋나게)
  held: boolean; // ForcedState(Held), C1
  stunnedUntil: number; // ForcedState(Stunned): 건물 충돌 연출 중 (C2)
  emotion: { kind: "Angry" | "Hurt"; until: number } | null; // R8. 화남은 온도 +0.05, 다혈질은 더 오래
  napUntil?: number; // 길에서 쓰러져 자는 중 (규칙 N1). 이 시각까지 자율 행동 없음, 휴식 회복
  droppedUntil: number; // ForcedState(Dropped): 이 시각까지 철푸덕 후 일어나는 중, 자율 행동 없음 (C2와 같은 취급)
  home?: number; // livesIn. 없으면 움막 (U6)
  stage: "Baby" | "Adult"; // R10
  bornAt: number; // 세월 시계 기준. 아기 성장(R10)에 쓴다
  adultAt: number; // 세월 시계 기준. 수명은 성인이 된 때부터
  deathAt: number; // 세월 시계 기준. 개인차 ±lifespanJitter
  parents: number[]; // parentOf의 역 (R16 가족 표시)
  partner?: number; // romanticPartnerOf, 최대 1명 (R1·R2)
  reboundUntil: number; // 이별 뒤 재연애 쿨다운 (실제 시간)
  invitedUntil: number; // 연인이 GoHomeTogether를 골라 초대한 시각까지
  greetUntil: number; // 연인 인사(2초 하트) 중이면 그 끝 시각. 이 동안 제자리에 멈춘다
  baby?: { mode: "wander" | "rest"; tx: number; ty: number; until: number }; // 아기 FSM (R10)
}

// 관계 객체 (3.4절 관계 객체화). 두 주민 쌍마다 하나
export interface Relationship {
  a: number;
  b: number;
  affinity: number;
  last: number; // 마지막 대화 시각
  kind: "Acquaintance" | "Romance";
  greetReadyAt: number; // 이 커플의 다음 인사 가능 시각
  birthReadyAt: number; // 세월 시계 기준. 출생 쿨다운
}
export const relKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);

export type SimEvent =
  | { type: "RomanceStarted"; a: number; b: number }
  | { type: "Breakup"; a: number; b: number; cause: "Autonomous" | "User" }
  | { type: "Born"; id: number; parents: number[] }
  | { type: "Died"; id: number; x: number; y: number }
  | { type: "ResidentSpawned"; id: number }
  | { type: "BuildingCompleted"; id: number };

export interface World {
  screen: { w: number; h: number };
  residents: Map<number, Resident>;
  buildings: Map<number, Building>;
  animals: Map<number, Animal>;
  nextId: number;
  time: number; // sim 시계. 규칙이 '지금 강제 상태인가'를 볼 때 쓴다
  relations: Map<string, Relationship>;
}

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
export const clampToScreen = (w: World, x: number, y: number) => ({
  x: Math.min(Math.max(x, 0), w.screen.w),
  y: Math.min(Math.max(y, 0), w.screen.h),
});

// 문명 영역 = 완공 건물마다 territoryRadius 원을 그린 합집합 (3.7.1 크립 방식)
export function inTerritory(w: World, tbox: TBox, x: number, y: number): boolean {
  for (const b of w.buildings.values()) {
    if (b.complete && dist(x, y, b.x, b.y) <= tbox.buildings.get(b.fn)!.territoryRadius) return true;
  }
  return false;
}

// 영역 안 무작위 점: 완공 건물 하나를 고르고 그 원 안에서 균등하게 뽑는다. edge면 바깥 20% 띠에서 뽑는다 (Explore)
export function territoryPoint(w: World, tbox: TBox, rng: Rng, edge: boolean): { x: number; y: number } | null {
  const done = [...w.buildings.values()].filter((b) => b.complete);
  if (done.length === 0) return null;
  const b = done[Math.floor(rng() * done.length)]!;
  const R = tbox.buildings.get(b.fn)!.territoryRadius;
  const r = edge ? R * (0.8 + 0.2 * rng()) : R * Math.sqrt(rng());
  const a = rng() * Math.PI * 2;
  return clampToScreen(w, b.x + r * Math.cos(a), b.y + r * Math.sin(a));
}

// C3 혼잡 판정용 격자. 칸 키 → 주민 수. 매 틱 한 번 만든다 (O(n))
export const cellKey = (x: number, y: number, cell: number) => Math.floor(y / cell) * 100000 + Math.floor(x / cell);
export function crowdGrid(w: World, cell: number): Map<number, number> {
  const g = new Map<number, number>();
  for (const r of w.residents.values()) {
    const k = cellKey(r.x, r.y, cell);
    g.set(k, (g.get(k) ?? 0) + 1);
  }
  return g;
}

// 길 (12-05): 관청에서 뻗는 마인드맵 연결. 완공 건물과 완공된 부모 사이가 길이다. 집은 부모(관청·이웃 집) 곁에 지어지므로 늘 길가에 있다
export function roads(w: World): [Building, Building][] {
  const out: [Building, Building][] = [];
  for (const b of w.buildings.values()) {
    const p = b.parent === undefined ? undefined : w.buildings.get(b.parent);
    if (b.complete && p?.complete) out.push([p, b]);
  }
  return out;
}
// segs = roads(w). 매 틱 한 번만 만들어 넘긴다 (주민마다 만들면 걷는 주민 수 × 건물 수)
export function onRoad(segs: [Building, Building][], width: number, x: number, y: number): boolean {
  for (const [a, b] of segs) {
    const vx = b.x - a.x, vy = b.y - a.y, len2 = vx * vx + vy * vy;
    const t = len2 ? Math.min(1, Math.max(0, ((x - a.x) * vx + (y - a.y) * vy) / len2)) : 0;
    if (dist(x, y, a.x + t * vx, a.y + t * vy) <= width / 2) return true;
  }
  return false;
}

// 12-05: 서 있는 주민끼리 겹치지 않게 민다. 건물 행동은 건물 중심 한 점에 도착해 여럿이 포개졌다.
// 가까운 쌍마다 겹친 만큼 반씩 벌린다. 걷는 중인 주민은 지나쳐 가도 되므로 밀지 않는다. 격자로 이웃 칸만 본다 (O(n))
export function separate(w: World, space: number): void {
  const still = [...w.residents.values()].filter((r) => !r.held && r.task?.phase !== "walk");
  const grid = new Map<number, Resident[]>();
  for (const r of still) { const k = cellKey(r.x, r.y, space); (grid.get(k) ?? grid.set(k, []).get(k)!).push(r); }
  for (const a of still) {
    const cx = Math.floor(a.x / space), cy = Math.floor(a.y / space);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const b of grid.get((cy + dy) * 100000 + cx + dx) ?? []) {
        if (b.id <= a.id) continue;
        let d = dist(a.x, a.y, b.x, b.y), ux = (a.x - b.x) / d, uy = (a.y - b.y) / d;
        if (d >= space) continue;
        if (d === 0) { const t = (a.id * 2.399963) % (Math.PI * 2); ux = Math.cos(t); uy = Math.sin(t); d = 0; } // 정확히 포개지면 id로 방향을 정한다 (결정적)
        const push = (space - d) / 2;
        Object.assign(a, clampToScreen(w, a.x + ux * push, a.y + uy * push));
        Object.assign(b, clampToScreen(w, b.x - ux * push, b.y - uy * push));
      }
    }
  }
}

// 마인드맵 배치 (U8): 새 부지는 자기 가지의 끝(가장 최근 건물)에서 가지 방향으로 간격만큼 떨어진 곳.
// 막히면 ±30°로 갈라지고, 그래도 막히면 같은 가지의 다른 건물에서 갈라진다. 영역 안 · 화면 안 · 다른 건물과 간격 이상이어야 한다. 놓을 곳이 없으면 null (다음 판정 때 다시)
export function placeSite(w: World, tbox: TBox, fn: string): { x: number; y: number; parent: number } | null {
  const { buildingSpacingPx: gap, branchAngleDeg } = tbox.tuning;
  const branch = tbox.buildings.get(fn)!.branch;
  const all = [...w.buildings.values()];
  const root = all.find((b) => tbox.buildings.get(b.fn)!.branch === "root");
  if (!root) return null;
  const sameBranch = all.filter((b) => tbox.buildings.get(b.fn)!.branch === branch);
  // 12-05: 우리는 울타리 폭(penRoamPx 기준)이 커서 중심 간격만 보면 서로 붙거나 겹쳤다. 우리가 낀 쌍은 울타리 끝끼리 buildingMarginPx를 띄운다
  const half = (f: string) => (f === "Enclosure" ? tbox.livestock.penHalfPx : 0); // 울타리 반폭 (앱 drawBuilding도 같은 값을 쓴다)
  const need = (f: string) => (half(f) && half(fn) ? half(f) + half(fn) + tbox.tuning.buildingMarginPx : gap / 2);
  const ok = (x: number, y: number) =>
    x >= gap / 2 && x <= w.screen.w - gap / 2 && y >= gap / 2 && y <= w.screen.h - gap / 2 &&
    inTerritory(w, tbox, x, y) && all.every((b) => dist(x, y, b.x, b.y) >= Math.max(gap / 2, need(b.fn))); // 최소 간격은 가지 길이의 절반: 같으면 ±30° 갈래(현 길이 약 0.52배)가 늘 막힌다
  // 집은 관청(움막) 곁에 다닥다닥 (12-04 결정): 먼저 관청 바로 옆(주거 쪽 반원, 간격 gap/2)부터, 그다음 기존 집들 둘레를 housingSpacingPx 간격으로 채운다.
  // 관청과 오래된 집부터 둘레를 채워 한 덩어리로 모인다. 집끼리만 좁은 간격을 쓰고 다른 건물과는 기존 간격(gap/2)을 지킨다
  if (branch === "housing") {
    const s = tbox.tuning.housingSpacingPx;
    const okPacked = (x: number, y: number) =>
      x >= s / 2 && x <= w.screen.w - s / 2 && y >= s / 2 && y <= w.screen.h - s / 2 && inTerritory(w, tbox, x, y) &&
      all.every((b) => dist(x, y, b.x, b.y) >= (tbox.buildings.get(b.fn)!.branch === "housing" ? s - 0.5 : gap / 2 - 0.5)); // 0.5: 부동소수 오차
    const city = () => {
      for (const p of [root, ...sameBranch]) {
        const [d, offs] = p === root ? [gap / 2, [0, 60, -60]] : [s, [0, 60, -60, 120, -120, 180]]; // 관청에서는 주거 쪽으로만: 화덕·목축 가지 자리를 막지 않게
        for (const off of offs) {
          const a = ((branchAngleDeg[branch]! + off) * Math.PI) / 180;
          const x = p.x + d * Math.cos(a), y = p.y + d * Math.sin(a);
          if (okPacked(x, y)) return { x, y, parent: p.id };
        }
      }
      return null;
    };
    // 12-07: 화덕 둘레에도 집을 두른다 (관청 곁 = 도시, 화덕 곁 = 농촌). 집을 번갈아 관청 쪽·화덕 쪽에 짓는다
    const rural = () => {
      for (const h of all.filter((b) => b.fn === "Hearth" && b.complete)) for (const d of [gap * 0.6, gap * 0.6 + s])
        for (let k = 0; k < 12; k++) {
          const a = (k * 30 * Math.PI) / 180, x = h.x + d * Math.cos(a), y = h.y + d * Math.sin(a);
          if (okPacked(x, y)) return { x, y, parent: h.id };
        }
      return null;
    };
    return sameBranch.length % 2 ? rural() ?? city() : city() ?? rural();
  }
  // 12-07: 우리는 도축 건물(식량고)을 가운데 두고 둘레로 빙 둘러 짓는다 (8칸 → 그 바깥 16칸 ...). 칸 간격 = 울타리 폭 + buildingMarginPx.
  // 도축 건물이 아직 없으면 첫 우리를 가운데로 둔다. 가까운 고리부터, 같은 고리에서는 가까운 칸부터. 막힌 칸(화면·영역·다른 건물)은 건너뛴다
  const pens = all.filter((b) => b.fn === "Enclosure");
  if (fn === "Enclosure" && pens.length) {
    const step = 2 * tbox.livestock.penHalfPx + tbox.tuning.buildingMarginPx;
    const o = all.find((b) => b.fn === "Butchery") ?? pens[0]!;
    const cells: [number, number][] = [];
    for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) if (i || j) cells.push([i, j]);
    const ring = ([i, j]: [number, number]) => Math.max(Math.abs(i), Math.abs(j));
    cells.sort((a, b) => ring(a) - ring(b) || Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
    for (const [i, j] of cells) {
      const x = o.x + i * step, y = o.y + j * step;
      if (!ok(x, y)) continue;
      const parent = [o, ...pens].reduce((m, p) => (dist(x, y, p.x, p.y) < dist(x, y, m.x, m.y) ? p : m));
      return { x, y, parent: parent.id };
    }
    return null;
  }
  // 12-07: 논밭은 화덕 둘레 바깥 고리(농촌)에 둔다
  if (fn === "Field") {
    for (const h of all.filter((b) => b.fn === "Hearth")) for (const d of [gap * 1.2, gap * 1.8])
      for (let k = 0; k < 12; k++) {
        const a = ((k * 30 + 15) * Math.PI) / 180, x = h.x + d * Math.cos(a), y = h.y + d * Math.sin(a);
        if (ok(x, y)) return { x, y, parent: h.id };
      }
    return null;
  }
  // 12-07: 곳간은 논밭과 그 화덕 사이(가운데부터 논밭 쪽으로)에 둔다. 막히면 논밭 둘레
  if (fn === "Granary") {
    for (const f of all.filter((b) => b.fn === "Field")) {
      const h = all.find((b) => b.id === f.parent) ?? f;
      for (const t of [0.5, 0.65, 0.35]) { const x = h.x + (f.x - h.x) * t, y = h.y + (f.y - h.y) * t; if (ok(x, y)) return { x, y, parent: f.id }; }
      for (let k = 0; k < 12; k++) {
        const a = (k * 30 * Math.PI) / 180, x = f.x + gap * 0.6 * Math.cos(a), y = f.y + gap * 0.6 * Math.sin(a);
        if (ok(x, y)) return { x, y, parent: f.id };
      }
    }
    return null;
  }
  // 12-04: 가지 끝이 막히면 같은 가지의 다른 건물에서 갈라진다 (전에는 끝에서 멈춰 목축 가지가 화면 끝 1824px에서, 화덕은 3자리에서 막혔다).
  // 목축 등은 가장 최근 건물부터(기존 사슬 모양 유지), 화덕(center)은 움막부터 오래된 순으로(움막 가까이 모이게)
  const parents = branch === "center" ? [root, ...sameBranch] : sameBranch.length ? [...sameBranch].reverse() : [root];
  for (const parent of parents) for (const off of [0, 30, -30]) {
    const a = ((branchAngleDeg[branch]! + off) * Math.PI) / 180;
    const d = Math.max(gap, need(parent.fn)); // 우리 다음 우리는 울타리 간격만큼 더 멀리
    const x = parent.x + d * Math.cos(a), y = parent.y + d * Math.sin(a);
    if (ok(x, y)) return { x, y, parent: parent.id };
  }
  return null;
}
