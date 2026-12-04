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
}

export interface Task {
  action: string; // ActionType id. "Idle"도 Task로 둔다 (재평가 주기만큼 서 있기)
  x: number; // 목적지. targetResident가 있으면 매 틱 그 주민 위치로 갱신
  y: number;
  building?: number;
  targetResident?: number;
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
  droppedUntil: number; // ForcedState(Dropped): 이 시각까지 철푸덕 후 일어나는 중, 자율 행동 없음 (C2와 같은 취급)
  home?: number; // livesIn. 없으면 움막 (U6)
}

export interface World {
  screen: { w: number; h: number };
  residents: Map<number, Resident>;
  buildings: Map<number, Building>;
  nextId: number;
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

// 마인드맵 배치 (U8): 새 부지는 자기 가지의 끝(가장 최근 건물)에서 가지 방향으로 간격만큼 떨어진 곳.
// 막히면 ±30°로 갈라진다. 영역 안 · 화면 안 · 다른 건물과 간격 이상이어야 한다. 놓을 곳이 없으면 null (다음 판정 때 다시)
export function placeSite(w: World, tbox: TBox, fn: string): { x: number; y: number; parent: number } | null {
  const { buildingSpacingPx: gap, branchAngleDeg } = tbox.tuning;
  const branch = tbox.buildings.get(fn)!.branch;
  const all = [...w.buildings.values()];
  const root = all.find((b) => tbox.buildings.get(b.fn)!.branch === "root");
  if (!root) return null;
  const sameBranch = all.filter((b) => tbox.buildings.get(b.fn)!.branch === branch);
  const parent = branch === "center" || !sameBranch.length ? root : sameBranch[sameBranch.length - 1]!;
  const ok = (x: number, y: number) =>
    x >= gap / 2 && x <= w.screen.w - gap / 2 && y >= gap / 2 && y <= w.screen.h - gap / 2 &&
    inTerritory(w, tbox, x, y) && all.every((b) => dist(x, y, b.x, b.y) >= gap / 2); // 최소 간격은 가지 길이의 절반: 같으면 ±30° 갈래(현 길이 약 0.52배)가 늘 막힌다
  for (const off of [0, 30, -30]) {
    const a = ((branchAngleDeg[branch]! + off) * Math.PI) / 180;
    const x = parent.x + gap * Math.cos(a), y = parent.y + gap * Math.sin(a);
    if (ok(x, y)) return { x, y, parent: parent.id };
  }
  return null; // shortcut: 가지 끝이 막히면 더 뻗지 않는다. 화면이 꽉 차는 문제가 실제로 보이면 다른 가지점을 찾게 한다
}
