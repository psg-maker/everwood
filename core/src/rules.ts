// 하드 제약(C*)과 행동 후보 생성 (HLD 3절 rules). "해도 되는가"만 정한다. "얼마나 하고 싶은가"는 agent.
import type { NeedMap, TBox } from "./ontology/tbox.ts";
import { cellKey, dist, inTerritory, territoryPoint, type Rng, type World, type Resident } from "./world.ts";

export interface Candidate {
  action: string;
  x: number;
  y: number;
  effects: NeedMap;
  building?: number;
  targetResident?: number;
}

// 건물 행동마다 추가 조건. 여기 없는 건물 행동(GoHomeTogether·Childcare·Feed·Herd·Slaughter)은
// 연인·아기·가축이 생기는 6단계 전까지 후보가 되지 않는다.
const buildingActionAllowed: Record<string, (w: World, r: Resident, bId: number) => boolean> = {
  Rest: (w, r, b) => homeOk(w, r, b),
  SeekShelter: (w, r, b) => homeOk(w, r, b),
  Eat: () => true, // shortcut: 화덕 재고 0이면 제외하는 규칙은 재고가 생기는 6단계에서 넣는다
};
// 집(Dwelling)은 자기 집만 쓴다. 움막·화덕은 공용 (U6)
const homeOk = (w: World, r: Resident, bId: number) => w.buildings.get(bId)!.fn !== "Dwelling" || r.home === bId;

// 지금 그 건물로 가는 중이거나 쓰는 중인 주민 수 (capacity 검사)
function occupants(w: World, bId: number): number {
  let n = 0;
  for (const o of w.residents.values()) if (o.task?.building === bId) n++;
  return n;
}

export function candidates(w: World, tbox: TBox, r: Resident, rng: Rng, crowd: Map<number, number>): Candidate[] {
  if (r.held) return []; // C1
  const out: Candidate[] = [];
  const { crowdCellPx, crowdMax } = tbox.tuning;
  // C3: 목적지는 영역 안이고, 붐비는 칸(주민 ≥ crowdMax)이 아니어야 한다. 건물 목적지는 capacity로 따로 막는다
  const pointOk = (x: number, y: number) => inTerritory(w, tbox, x, y) && (crowd.get(cellKey(x, y, crowdCellPx)) ?? 0) < crowdMax;

  const others = [...w.residents.values()].filter((o) => o.id !== r.id && !o.held); // C5: 들린 주민은 상대 불가
  for (const a of tbox.actions.values()) {
    if (a.needsBuilding || !a.effects) continue; // Idle은 agent가 따로 다룬다
    let p: { x: number; y: number; target?: number } | null = null;
    if (a.id === "Wander") p = territoryPoint(w, tbox, rng, false);
    else if (a.id === "Explore") p = territoryPoint(w, tbox, rng, true);
    else if (a.id === "Socialize" && others.length) {
      const o = others[Math.floor(rng() * others.length)]!; // shortcut: 친밀도 가중(1 + 친밀도×2)은 관계가 생기는 6단계에서
      p = { x: o.x, y: o.y, target: o.id };
    } else if (a.id === "StayNear" && others.length) {
      // shortcut: '아는 주민' 대신 가장 가까운 주민. 관계(Acquaintance)가 생기는 6단계에서 바꾼다
      let best = others[0]!;
      for (const o of others) if (dist(r.x, r.y, o.x, o.y) < dist(r.x, r.y, best.x, best.y)) best = o;
      p = { x: best.x, y: best.y, target: best.id };
    }
    if (p && pointOk(p.x, p.y)) out.push({ action: a.id, x: p.x, y: p.y, effects: a.effects, targetResident: p.target });
  }

  for (const b of w.buildings.values()) {
    const fn = tbox.buildings.get(b.fn)!;
    if (occupants(w, b.id) - (r.task?.building === b.id ? 1 : 0) >= fn.capacity) continue;
    // 건설 중 부지는 Build 후보만 준다. 효과는 buildEffects (자기 집 보너스는 집 주인이 생기는 연애 단계에서)
    if (!b.complete) { out.push({ action: "Build", x: b.x, y: b.y, effects: tbox.buildEffects, building: b.id }); continue; }
    for (const [act, eff] of Object.entries(fn.affords)) {
      if (buildingActionAllowed[act]?.(w, r, b.id)) out.push({ action: act, x: b.x, y: b.y, effects: eff, building: b.id });
    }
  }
  return out;
}

// 건설 필요 판정 (U8). 지금 세워야 할 건물 기능 하나를 돌려준다. 부지도 '있음'으로 센다
export function siteNeeded(w: World, tbox: TBox): string | null {
  const bs = [...w.buildings.values()];
  if (bs.filter((b) => !b.complete).length >= tbox.tuning.maxConcurrentSites) return null;
  const count = (fn: string, completeOnly = false) => bs.filter((b) => b.fn === fn && (!completeOnly || b.complete)).length;
  if (count("Hearth") === 0) return "Hearth";
  if (w.residents.size >= tbox.livestock.firstPenPopulation && count("Enclosure") === 0) return "Enclosure";
  if (count("Enclosure", true) > 0 && count("Butchery") === 0) return "Butchery";
  // shortcut: 집 부지(빈 집 < 동거 대기 커플)는 연애가 생기는 단계에서 넣는다
  return null;
}
