// 하드 제약(C*)과 행동 후보 생성 (HLD 3절 rules). "해도 되는가"만 정한다. "얼마나 하고 싶은가"는 agent.
import { NEED_DIMS, type NeedMap, type TBox } from "./ontology/tbox.ts";
import { cellKey, dist, inTerritory, placeSite, territoryPoint, type Building, type Rng, type World, type Resident, type Animal } from "./world.ts";
import { canSlaughter, penAccepts, penAnimals } from "./livestock.ts";
import { relOf, waitingCouples } from "./social.ts";

export interface Candidate {
  action: string;
  x: number;
  y: number;
  effects: NeedMap;
  building?: number;
  targetResident?: number;
  animal?: number;
  bonus?: number; // 규칙이 더하는 점수 (연인의 귀가 초대)
}

const livesWithPartner = (w: World, r: Resident, b: number) => r.home === b && r.partner !== undefined && w.residents.get(r.partner)?.home === b;
const hasBabyAt = (w: World, b: number) => [...w.residents.values()].some((o) => o.stage === "Baby" && o.home === b);

// 건물 행동마다 추가 조건
const APPETITE = NEED_DIMS.indexOf("appetite");
const buildingActionAllowed: Record<string, (w: World, r: Resident, bId: number, tbox: TBox) => boolean> = {
  Rest: (w, r, b) => homeOk(w, r, b),
  SeekShelter: (w, r, b) => homeOk(w, r, b),
  // 재고 0이면 제외 → 도축·몰기 점수가 상대적으로 오른다 (3.7 가축). 이미 먹으러 가는 주민 몫은 예약된 것으로 뺀다:
  // 안 빼면 고기 10인분이 들어올 때 배고픈 주민 전원이 하던 일을 멈추고 몰려가 대부분 헛걸음한다 (떨림의 주원인이었다)
  // 식욕이 기준 이상일 때만 (12-04 결정): 덜 배고파도 1인분을 통째로 먹어 재고가 비고 배고픈 주민이 굶었다
  Eat: (w, r, b, tbox) => {
    if (r.needs[APPETITE]! < tbox.tuning.eatMinAppetite) return false;
    let reserved = 0;
    for (const o of w.residents.values()) if (o.id !== r.id && o.task?.action === "Eat" && o.task.building === b) reserved++;
    const h = w.buildings.get(b)!;
    return (h.stock ?? 0) + (h.rice ?? 0) - reserved >= 1; // 12-07: 고기 또는 밥
  },
  Feed: (w, _r, b) => penAnimals(w, b).length > 0,
  // 12-07 Farm: 익었고, 아무도 거두러 가지 않으며, 자리가 남은 곳간이 있을 때
  Farm: (w, _r, b, tbox) => {
    if (w.time < (w.buildings.get(b)!.ripeAt ?? Infinity)) return false;
    for (const o of w.residents.values()) if (o.task?.action === "Farm" && o.task.stage === 0 && o.task.building === b) return false;
    return [...w.buildings.values()].some((g) => g.fn === "Granary" && g.complete && (g.grain ?? 0) < tbox.tuning.granaryMax);
  },
  // 12-07 Cook: 곳간에 (다른 주민 몫을 뺀) 쌀이 한 솥 있고, 밥을 받을 화덕이 있을 때
  Cook: (w, _r, b, tbox) => {
    const T = tbox.tuning;
    let going = 0;
    for (const o of w.residents.values()) if (o.task?.action === "Cook") { if (o.task.stage === 0 && o.task.building === b) going++; }
    if ((w.buildings.get(b)!.grain ?? 0) - going * T.cookBatch < T.cookBatch) return false;
    return [...w.buildings.values()].some((h) => h.fn === "Hearth" && h.complete && (h.stock ?? 0) + (h.rice ?? 0) + T.cookBatch <= T.hearthStockMax);
  },
  GoHomeTogether: (w, r, b) => livesWithPartner(w, r, b), // 같은 집에 사는 연인과 함께 귀가 (FR-15: 벡터로 고르는 자율 행동)
  Childcare: (w, r, b) => r.home === b && hasBabyAt(w, b),
};

// 이미 누가 데려가거나 데려가려는 가축은 다른 주민의 후보에서 뺀다
const claimed = (w: World) => {
  const s = new Set<number>();
  for (const o of w.residents.values()) if (o.task?.animal !== undefined) s.add(o.task.animal);
  return s;
};

// Herd: 이 우리가 받을 수 있는 방목 가축 중 가장 가까운 것에게 간다 (C10)
function herdTarget(w: World, tbox: TBox, r: Resident, pen: Building, taken: Set<number>, loose: Animal[]): { x: number; y: number; animal: number } | null {
  let best: { x: number; y: number; animal: number } | null = null, bd = Infinity;
  const accepts = new Map<string, boolean>(); // 받는지는 종에만 달렸다. 가축마다 다시 세면 방목 가축이 많을 때 틱 시간이 두 배가 됐다 (12-05)
  for (const a of loose) {
    if (a.pen !== undefined || a.ledBy !== undefined || a.held || taken.has(a.id)) continue; // 틱 중에 우리에 들어간 가축도 거른다
    if (!accepts.has(a.species)) accepts.set(a.species, penAccepts(w, tbox, pen, a.species));
    if (!accepts.get(a.species)) continue;
    const d = dist(r.x, r.y, a.x, a.y);
    if (d < bd) { bd = d; best = { x: a.x, y: a.y, animal: a.id }; }
  }
  return best;
}

// Slaughter: 화덕이 있고, C9(우리마다 번식 쌍 남기기)를 지키며 잡을 수 있는 우리 안 가축이 있을 때. 먼저 그 우리로 간다
function slaughterTarget(w: World, tbox: TBox, taken: Set<number>): { x: number; y: number; animal: number } | null {
  const hearths = [...w.buildings.values()].filter((b) => b.fn === "Hearth" && b.complete);
  if (!hearths.length) return null;
  // 12-05: 화덕 재고 상한. 없으면 4×에서 855인분까지 쌓였다. 도축하러 가는 중인 고기까지 센다
  let meat = hearths.reduce((n, b) => n + (b.stock ?? 0) + (b.rice ?? 0), 0); // 12-07: 밥도 같은 화덕 상한을 나눠 쓴다
  for (const r of w.residents.values()) if (r.task?.action === "Slaughter") meat += tbox.livestock.meatYield;
  if (meat + tbox.livestock.meatYield > hearths.length * tbox.tuning.hearthStockMax) return null;
  for (const a of w.animals.values()) {
    if (a.pen === undefined || a.ledBy !== undefined || taken.has(a.id) || !canSlaughter(w, tbox, a)) continue;
    const pen = w.buildings.get(a.pen)!;
    return { x: pen.x, y: pen.y, animal: a.id };
  }
  return null;
}
// 집(Dwelling)은 자기 집만 쓴다. 움막·화덕은 공용 (U6)
const homeOk = (w: World, r: Resident, bId: number) => w.buildings.get(bId)!.fn !== "Dwelling" || r.home === bId;

// 건물마다 지금 그 건물로 가는 중이거나 쓰는 중인 주민 수 (capacity 검사). 건물마다 주민 전체를 훑지 않게 한 번에 센다 (12-05)
function occupancy(w: World): Map<number, number> {
  const m = new Map<number, number>();
  for (const o of w.residents.values()) if (o.task?.building !== undefined) m.set(o.task.building, (m.get(o.task.building) ?? 0) + 1);
  return m;
}

// 한 틱 안에서 주민마다 다시 세지 않게 나눠 쓰는 값. 누가 새 행동을 고르면 sim이 비운다 (12-06: 인구 300에서 candidates가 틱 시간의 41%)
export type TickCache = { occ?: Map<number, number>; taken?: Set<number>; adults?: Resident[]; loose?: Animal[] };

export function candidates(w: World, tbox: TBox, r: Resident, rng: Rng, crowd: Map<number, number>, cache: TickCache = {}): Candidate[] {
  if (r.held) return []; // C1
  const out: Candidate[] = [];
  const { crowdCellPx, crowdMax } = tbox.tuning;
  // C3: 목적지는 영역 안이고, 붐비는 칸(주민 ≥ crowdMax)이 아니어야 한다. 건물 목적지는 capacity로 따로 막는다
  const pointOk = (x: number, y: number) => inTerritory(w, tbox, x, y) && (crowd.get(cellKey(x, y, crowdCellPx)) ?? 0) < crowdMax;

  // C5: 들리거나 충돌 연출 중인 주민은 상대 불가. C14: 아기는 대화·곁에 머물기 대상이 아니다
  cache.adults ??= [...w.residents.values()].filter((o) => o.stage === "Adult" && !o.held);
  const others = cache.adults.filter((o) => o.id !== r.id && w.time >= o.stunnedUntil);
  for (const a of tbox.actions.values()) {
    if (a.needsBuilding || !a.effects) continue; // Idle은 agent가 따로 다룬다
    let p: { x: number; y: number; target?: number } | null = null;
    if (a.id === "Wander") p = territoryPoint(w, tbox, rng, false);
    else if (a.id === "Explore") p = territoryPoint(w, tbox, rng, true);
    else if (a.id === "Socialize" && others.length) {
      // 대화 상대는 가중치 1 + 친밀도 × partnerWeightPerAffinity로 뽑는다 (아는 사이끼리 다시 만나는 경향, B1)
      const ws = others.map((o) => 1 + (relOf(w, r.id, o.id)?.affinity ?? 0) * tbox.relationship.partnerWeightPerAffinity);
      let x = rng() * ws.reduce((s, v) => s + v, 0), i = 0;
      while (i < ws.length - 1 && (x -= ws[i]!) >= 0) i++;
      const o = others[i]!;
      p = { x: o.x, y: o.y, target: o.id };
    } else if (a.id === "StayNear") {
      // 아는 주민(친밀도 > 0) 중 가장 가까운 주민 곁 (4절 안전 행동)
      let best: Resident | undefined;
      for (const o of others) {
        if (!((relOf(w, r.id, o.id)?.affinity ?? 0) > 0)) continue;
        if (!best || dist(r.x, r.y, o.x, o.y) < dist(r.x, r.y, best.x, best.y)) best = o;
      }
      if (best) p = { x: best.x, y: best.y, target: best.id };
    }
    if (p && pointOk(p.x, p.y)) out.push({ action: a.id, x: p.x, y: p.y, effects: a.effects, targetResident: p.target });
  }

  const occ = (cache.occ ??= occupancy(w));
  const taken = (cache.taken ??= claimed(w));
  const loose = (cache.loose ??= [...w.animals.values()].filter((a) => a.pen === undefined)); // 방목 가축만. 대부분은 우리 안에 있다
  for (const b of w.buildings.values()) {
    const fn = tbox.buildings.get(b.fn)!;
    const cap = b.complete ? fn.capacity : Math.min(fn.capacity, tbox.tuning.buildersPerSite); // 12-05: 부지에 너무 많이 달라붙었다
    if ((occ.get(b.id) ?? 0) - (r.task?.building === b.id ? 1 : 0) >= cap) continue;
    // 건설 중 부지는 Build 후보만 준다. 효과는 buildEffects (자기 집 보너스는 집 주인이 생기는 연애 단계에서)
    if (!b.complete) {
      // 자기 집을 지으면 생산 + 가정 보너스 (U6). TBox 로드 때 합이 상한 이하인지 검사했다
      const own = b.owners?.includes(r.id) && fn.buildBonusForOwner;
      const effects = own ? sumNeeds(tbox.buildEffects, fn.buildBonusForOwner!) : tbox.buildEffects;
      out.push({ action: "Build", x: b.x, y: b.y, effects, building: b.id });
      continue;
    }
    for (const [act, eff] of Object.entries(fn.affords)) {
      if (act === "Herd" || act === "Slaughter") {
        const t = act === "Herd" ? herdTarget(w, tbox, r, b, taken, loose) : slaughterTarget(w, tbox, taken);
        if (t) out.push({ action: act, x: t.x, y: t.y, effects: eff, building: b.id, animal: t.animal });
      } else if (buildingActionAllowed[act]?.(w, r, b.id, tbox)) {
        const bonus = act === "GoHomeTogether" && w.time < r.invitedUntil ? tbox.relationship.inviteBonus : undefined;
        out.push({ action: act, x: b.x, y: b.y, effects: eff, building: b.id, bonus });
      }
    }
  }
  return out;
}

// 건설 필요 판정 (U8). 필요한 건물을 우선순위대로 모아, 실제로 놓을 자리가 있는 첫 번째를 돌려준다. 부지도 '있음'으로 센다.
// 자리를 보는 이유: 가지 끝이 막힌 건물이 앞에 있으면 뒤의 집·우리까지 영원히 못 짓는다 (화덕 가지는 3자리뿐)
export function siteNeeded(w: World, tbox: TBox): string | null {
  const bs = [...w.buildings.values()];
  if (bs.filter((b) => !b.complete).length >= tbox.tuning.maxConcurrentSites) return null;
  const count = (fn: string, completeOnly = false) => bs.filter((b) => b.fn === fn && (!completeOnly || b.complete)).length;
  const needs: string[] = [];
  if (count("Hearth") === 0) needs.push("Hearth");
  if (w.residents.size >= tbox.livestock.firstPenPopulation && count("Enclosure") === 0) needs.push("Enclosure");
  if (count("Enclosure", true) > 0 && count("Butchery") === 0) needs.push("Butchery");
  // 12-04 추가: 화덕 1곳이 감당하는 성인 수를 넘으면 화덕을 더 (수용량 8이 차서 재고가 있어도 못 먹는 병목)
  const adults = [...w.residents.values()].filter((r) => r.stage === "Adult").length;
  if (count("Hearth") > 0 && adults > count("Hearth") * tbox.tuning.residentsPerHearth) needs.push("Hearth");
  // 12-04 추가: 도축 건물 1곳(수용 2)의 처리량 상한이 4× 굶주림의 원인이었다 (설계 3.7.0). 성인 수가 도축 건물 수 × 이 값을 넘으면 하나 더
  if (count("Butchery") > 0 && adults > count("Butchery") * tbox.tuning.residentsPerButchery) needs.push("Butchery");
  // 12-04 추가: 받아 줄 우리가 없는 방목 가축이 있으면 우리를 하나 더 (우리 1곳 = 한 종, C10). 짓는 중인 우리가 있으면 기다린다
  // 12-05: 종마다 우리 1곳 + 어른 adultsPerExtraPen명마다 1곳 더. 꽉 찰 때마다 지으면 15곳까지 늘었고,
  // 1곳으로 막으면 번식 쌍이 고정돼 1×에서 인구 250명을 넘자 고기가 바닥났다 (120분 측정)
  const pens = bs.filter((b) => b.fn === "Enclosure");
  const perSpecies = 1 + Math.floor(adults / tbox.livestock.adultsPerExtraPen);
  const penCount = new Map<string, number>();
  for (const p of pens) { const s = penAnimals(w, p.id)[0]?.species; if (s) penCount.set(s, (penCount.get(s) ?? 0) + 1); }
  if (pens.length && pens.length < tbox.livestock.maxPens && pens.every((p) => p.complete) && // 12-07: 우리 상한
      [...w.animals.values()].some((a) => a.pen === undefined && (penCount.get(a.species) ?? 0) < perSpecies && !pens.some((p) => penAccepts(w, tbox, p, a.species)))) needs.push("Enclosure");
  // 12-07 논밭: 화덕이 있고 성인 adultsPerField명마다 1곳
  if (count("Hearth", true) > 0 && count("Field") < Math.min(tbox.tuning.maxFields, Math.floor(adults / tbox.tuning.adultsPerField))) needs.push("Field");
  // 12-07 곳간: 논밭 fieldsPerGranary곳마다 1곳 (첫 논밭이 완공되면 바로 1곳)
  if (count("Field", true) > 0 && count("Granary") < Math.ceil(count("Field") / tbox.tuning.fieldsPerGranary)) needs.push("Granary");
  // 빈 집(부지 포함) 수가 동거 대기 커플 수보다 적으면 집 부지 (U8). 집 수 상한 maxDwellings
  const lived = new Set([...w.residents.values()].map((r) => r.home));
  const emptyHomes = bs.filter((b) => b.fn === "Dwelling" && !lived.has(b.id)).length;
  // 12-05 (A안): 연애를 기다리지 않고 어른 adultsPerSpareHome명마다 빈 집 1채를 미리 지어 둔다
  const spare = Math.floor(adults / tbox.tuning.adultsPerSpareHome);
  if (emptyHomes < waitingCouples(w).length + spare && count("Dwelling") < tbox.population.maxDwellings) needs.push("Dwelling");
  return needs.find((fn) => placeSite(w, tbox, fn)) ?? null;
}

function sumNeeds(a: NeedMap, b: NeedMap): NeedMap {
  const out: NeedMap = { ...a };
  for (const d of NEED_DIMS) if (b[d] !== undefined) out[d] = (out[d] ?? 0) + b[d]!;
  return out;
}
