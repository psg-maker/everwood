// 시계·시드 RNG·경계 함수 (HLD 3절 sim, 4절 루프, 6절 인터페이스)
import { NEED_DIMS, type TBox } from "./ontology/tbox.ts";
import { applyEffects, riseNeeds, temperature, utility, utilityPolicy, type DecisionPolicy } from "./agent.ts";
import { candidates, siteNeeded, type Candidate, type TickCache } from "./rules.ts";
import { breedPens, canSlaughter, deliveryHearth, penAccepts, spawnAnimal, stepAnimals } from "./livestock.ts";
import { breakUp, breakupCheck, chatted, decayAffinity, greetCheck, moveIn, waitingCouples } from "./social.ts";
import { clampToScreen, crowdGrid, onRoad, roads, separate, dist, placeSite, territoryPoint, type Animal, type Building, type Relationship, type Resident, type Rng, type SimEvent, type Task, type World } from "./world.ts";
const REST = NEED_DIMS.indexOf("rest");

export const DT = 1 / 30; // 고정 틱 (HLD 4절). 그래서 step()은 dt 인자를 받지 않는다

// mulberry32: 32비트 상태 하나로 충분한 시드 고정 난수 (설계 3.7 "난수")
export function seededRng(seed: number): Rng & { save(): number; load(v: number): void } {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(next, { save: () => a, load: (v: number) => { a = v >>> 0; } }); // 저장·복원 (12-07)
}

export type Command =
  | { type: "pick"; id: number }
  | { type: "pickAnimal"; id: number } // 12-07: 가축 들기. moveTo·drop은 주민과 같이 쓴다
  | { type: "moveTo"; x: number; y: number }
  | { type: "drop" }
  | { type: "breakup"; id: number } // 상태창 "헤어지게 하기" (3.7 이별, 유저 원인)
  | { type: "summonResident" } // 상태창 수동 소환 (FR-04). 인구 상한·성비 규칙은 자동 생성과 같다
  | { type: "summonAnimal" }; // 상태창 가축 소환. 완공된 우리가 없거나 상한이면 무시

export interface SimSave {
  v: 1;
  time: number;
  life: number;
  nextId: number;
  rng: number;
  residents: Resident[];
  buildings: Building[];
  animals: Animal[];
  relations: [string, Relationship][];
  timers: number[];
}
export interface Snapshot {
  time: number;
  residents: ReadonlyMap<number, Readonly<Resident>>;
  buildings: ReadonlyMap<number, Readonly<Building>>;
  animals: ReadonlyMap<number, Readonly<Animal>>;
  relations: ReadonlyMap<string, Readonly<Relationship>>;
  life: number; // 세월 시계. 12-05 배속을 없애 실제 시간과 같다 (세월 수치를 4배 빠른 값으로 바꿈)
}

export interface SimOptions {
  seed: number;
  tbox: TBox;
  screen: { w: number; h: number };
  policy?: DecisionPolicy;
  residents?: number; // 기본 population.initial. 테스트·성능 측정용
  spawnResidents?: boolean; // 주민 자동 등장. 기본 켬. 테스트에서 인원을 고정할 때 끈다
}

export function createSim(opts: SimOptions) {
  const { tbox } = opts;
  const policy = opts.policy ?? utilityPolicy;
  const rng = seededRng(opts.seed);
  const T = tbox.tuning, L = tbox.livestock, P = tbox.population;
  const w: World = { screen: opts.screen, residents: new Map(), buildings: new Map(), animals: new Map(), nextId: 1, time: 0, relations: new Map() };
  let time = 0;
  // 세월 시계 (3.7.0): 배속을 곱해 흐른다. 성장·수명·자동 생성·번식·출생 타이머만 이 시계를 쓴다. 걷기·욕구·친밀도·건축은 time(1×)
  let life = 0;
  let events: SimEvent[] = [];
  let heldId: number | undefined;
  let heldAnimal: number | undefined;

  // 움막은 메인 모니터 중앙에 완공 상태로 시작한다 (U8 마인드맵 루트)
  const hut: Building = { id: w.nextId++, fn: "MainBuilding", x: opts.screen.w / 2, y: opts.screen.h / 2, complete: true, progress: 0 };
  w.buildings.set(hut.id, hut);

  const personalityIds = [...tbox.personalities.keys()];
  const lifespan = () => tbox.lifeTime.adultLifespanSec * (1 + tbox.lifeTime.lifespanJitter * (2 * rng() - 1));
  function addResident(sex: "M" | "F", edge: boolean, baby?: { parents: Resident[]; home: Building }): Resident {
    const p = baby ? baby.home : territoryPoint(w, tbox, rng, edge)!;
    // R11: 아기 성격은 50% 부모 중 하나, 50% 무작위
    const personality = baby && rng() < 0.5
      ? baby.parents[Math.floor(rng() * baby.parents.length)]!.personality
      : personalityIds[Math.floor(rng() * personalityIds.length)]!;
    const adultAt = baby ? life + P.babyToAdultSec : life;
    const r: Resident = {
      id: w.nextId++,
      sex,
      personality,
      x: p.x,
      y: p.y,
      stage: baby ? "Baby" : "Adult",
      bornAt: life,
      adultAt,
      deathAt: adultAt + lifespan(),
      parents: baby ? baby.parents.map((x) => x.id) : [],
      home: baby?.home.id,
      reboundUntil: 0,
      invitedUntil: 0,
      greetUntil: 0,
      needs: NEED_DIMS.map((d) => (d === "safety" ? 0 : rng() * T.initialNeedMax)),
      task: null,
      nextEvalAt: time + rng() * T.reevaluateSec, // 판정 시점을 흩어 한 틱에 몰리지 않게 (설계 4절)
      held: false,
      droppedUntil: 0,
      stunnedUntil: 0,
      emotion: null,
    };
    w.residents.set(r.id, r);
    return r;
  }
  const n = opts.residents ?? P.initial;
  for (let i = 0; i < n; i++) addResident(i % 2 === 0 ? "M" : "F", false); // 번갈아 둬서 성비 하한(P1)을 처음부터 지킨다

  // P1 (모든 인구 증가 경로): 인구 < 상한 ∧ 적은 쪽 성별 비율 ≥ minSexRatio 유지. 넣으면 비율이 깨지는 성별은 고르지 않는다
  function pickSex(): "M" | "F" | null {
    const size = w.residents.size;
    if (size >= P.max) return null;
    let m = 0;
    for (const r of w.residents.values()) if (r.sex === "M") m++;
    const f = size - m;
    let sex: "M" | "F" = rng() < 0.5 ? "M" : "F";
    if ((sex === "M" ? f : m) / (size + 1) < P.minSexRatio) sex = sex === "M" ? "F" : "M";
    return sex;
  }
  function spawnResident(): void {
    const sex = pickSex();
    if (!sex) return;
    const r = addResident(sex, true); // 영역 가장자리에서 나타난다
    events.push({ type: "ResidentSpawned", id: r.id }); // FR-20 새 주민 표시
  }

  const taskFrom = (c: Candidate): Task => ({
    action: c.action, x: c.x, y: c.y, building: c.building, targetResident: c.targetResident, animal: c.animal,
    stage: c.animal !== undefined || c.action === "Farm" || c.action === "Cook" ? 0 : undefined, effects: c.effects, phase: "walk", performLeft: 0,
  });
  const idle = (r: Resident): Task => ({ action: "Idle", x: r.x, y: r.y, effects: {}, phase: "perform", performLeft: T.reevaluateSec });

  function choose(r: Resident, cands: Candidate[]): void {
    // Idle 고정 점수보다 낮은 후보는 뽑기에서 뺀다. 모두 낮으면 Idle (설계 4절)
    const ok = cands.map((c) => ({ c, u: utility(tbox, w, r, c, false) })).filter((x) => x.u >= T.idleScore);
    if (!ok.length) { r.task = idle(r); return; }
    r.task = taskFrom(ok[policy.choose(ok.map((x) => x.u), temperature(tbox, r), rng)]!.c);
    cache = {}; // 점유·예약이 바뀌었다
    // 공동 행동 (3.7 출생): 함께 귀가를 고르면 연인에게 초대를 보내 상대의 귀가 점수를 올린다
    if (r.task.action === "GoHomeTogether" && r.partner !== undefined) {
      const o = w.residents.get(r.partner);
      if (o) o.invitedUntil = time + tbox.relationship.inviteSec;
    }
  }

  // 건축 한 틱: 진행률을 쌓고, 다 차면 완공하며 그 순간 일하던 주민 모두에게 효과를 주고 끝낸다. 계속 일하면 true
  function buildTick(r: Resident, bId: number): boolean {
    const b = w.buildings.get(bId);
    if (!b || b.complete) { r.task = null; return false; }
    b.progress += DT;
    if (b.progress < tbox.buildings.get(b.fn)!.workRequired) return true;
    b.complete = true;
    if (b.fn === "Hearth") { b.stock = 0; b.rice = 0; }
    if (b.fn === "Field") { b.level = 1; b.harvests = 0; b.ripeAt = time + T.fieldGrowSec; }
    if (b.fn === "Granary") b.grain = 0;
    events.push({ type: "BuildingCompleted", id: b.id });
    for (const o of w.residents.values()) {
      if (o.task?.building === bId && o.task.action === "Build" && o.task.phase === "perform") { applyEffects(o, o.task.effects); o.task = null; }
    }
    return false;
  }

  const nearestHearth = (x: number, y: number) => {
    let best: Building | undefined;
    for (const b of w.buildings.values())
      if (b.fn === "Hearth" && b.complete && (!best || dist(x, y, b.x, b.y) < dist(x, y, best.x, best.y))) best = b;
    return best;
  };

  // 12-07: 자리가 남은 가장 가까운 곳간 / 밥을 지을 화덕(재고가 가장 적고 상한 아래)
  const granaryFor = (x: number, y: number) => {
    let best: Building | undefined;
    for (const b of w.buildings.values())
      if (b.fn === "Granary" && b.complete && (b.grain ?? 0) < T.granaryMax && (!best || dist(x, y, b.x, b.y) < dist(x, y, best.x, best.y))) best = b;
    return best;
  };
  const cookHearth = () => {
    let best: Building | undefined;
    const food = (b: Building) => (b.stock ?? 0) + (b.rice ?? 0);
    for (const b of w.buildings.values())
      if (b.fn === "Hearth" && b.complete && food(b) + T.cookBatch <= T.hearthStockMax && (!best || food(b) < food(best))) best = b;
    return best;
  };

  // 목적지에 닿았을 때. 여러 구간 행동은 다음 구간 목적지로 바꾸고 계속 걷는다(false). 수행을 시작하면 true
  function arrive(r: Resident, task: Task): boolean {
    const a = task.animal !== undefined ? w.animals.get(task.animal) : undefined;
    if (task.action === "Herd" && task.stage === 0) {
      const pen = w.buildings.get(task.building!);
      if (!a || a.pen !== undefined || a.ledBy !== undefined || !pen) { r.task = null; return false; }
      a.ledBy = r.id; task.stage = 1; task.x = pen.x; task.y = pen.y; // 가축을 데리고 우리로
      return false;
    }
    if (task.action === "Herd" && task.stage === 1) {
      if (a) { a.ledBy = undefined; a.pen = task.building; a.until = time; }
      return true;
    }
    if (task.action === "Slaughter" && task.stage === 0) {
      const butchery = w.buildings.get(task.building!);
      if (!a || a.pen === undefined || a.ledBy !== undefined || !butchery || !canSlaughter(w, tbox, a)) { r.task = null; return false; } // C9 다시 확인
      a.ledBy = r.id; a.pen = undefined; task.stage = 1; task.x = butchery.x; task.y = butchery.y;
      return false;
    }
    // 12-07 벼농사: 논밭 수확 → 곳간, 곳간 쌀 → 화덕에서 밥 짓기
    if (task.action === "Farm" && task.stage === 0) {
      const f = w.buildings.get(task.building!);
      if (!f || time < (f.ripeAt ?? Infinity)) { r.task = null; return false; } // 그새 다른 주민이 거뒀다
      return true;
    }
    if (task.action === "Farm" && task.stage === 1) {
      const g = granaryFor(r.x, r.y); // 도착한 곳 = 고를 때 정한 곳간 (building은 논밭으로 둔다: 곳간 수용량을 운반꾼이 차지하지 않게)
      if (g) g.grain = Math.min(T.granaryMax, (g.grain ?? 0) + (task.amount ?? 0));
      r.task = null;
      return false;
    }
    if (task.action === "Cook" && task.stage === 0) {
      const g = w.buildings.get(task.building!), h = cookHearth();
      if (!g || (g.grain ?? 0) < T.cookBatch || !h) { r.task = null; return false; }
      g.grain! -= T.cookBatch; task.stage = 1; task.x = h.x; task.y = h.y; // 쌀을 들고 화덕으로. building은 곳간 그대로 (화덕 수용량은 먹는 주민 몫)
      return false;
    }
    if (task.action === "Cook" && task.stage === 1) {
      const h = nearestHearth(r.x, r.y);
      if (h) h.rice = (h.rice ?? 0) + T.cookBatch; // 화덕에 앉혀 밥을 짓는다
      r.task = null;
      return false;
    }
    if (task.action === "Slaughter" && task.stage === 2) {
      const h = nearestHearth(r.x, r.y); // 도착한 곳 = 고를 때 정한 화덕
      if (h) h.stock = (h.stock ?? 0) + L.meatYield; // 운반 끝: 화덕 재고 +10
      r.task = null;
      return false;
    }
    return true;
  }

  // 수행이 끝났을 때. 효과를 주고 끝내거나(null), 다음 구간으로 넘어간다
  function finish(r: Resident, task: Task): void {
    if (task.action === "Eat") {
      const h = w.buildings.get(task.building!);
      // 1인분 (U7). 밥과 고기 중 많은 쪽을 먹는다. 그새 재고가 떨어졌으면 못 먹는다
      if (h && (h.rice ?? 0) >= 1 && (h.rice ?? 0) >= (h.stock ?? 0)) { h.rice! -= 1; applyEffects(r, task.effects); }
      else if (h && (h.stock ?? 0) >= 1) { h.stock! -= 1; applyEffects(r, task.effects); }
      r.task = null;
      return;
    }
    applyEffects(r, task.effects); // 총량 기준: 끝까지 해야 효과를 얻는다 (설계 4절)
    if (task.action === "Socialize" && task.targetResident !== undefined) {
      const o = w.residents.get(task.targetResident);
      if (o) chatted(w, tbox, r, o, rng, time, events);
    }
    if (task.action === "Farm" && task.stage === 0) {
      const f = w.buildings.get(task.building!)!;
      task.amount = f.level! * T.fieldYieldPerLevel;
      f.harvests = f.harvests! + 1;
      if (f.harvests % T.fieldHarvestsPerLevel === 0) f.level = Math.min(T.fieldMaxLevel, f.level! + 1); // 서서히 커진다
      f.ripeAt = time + T.fieldGrowSec;
      const g = granaryFor(r.x, r.y);
      if (!g) { r.task = null; return; }
      task.stage = 1; task.phase = "walk"; task.x = g.x; task.y = g.y; // 볍씨를 들고 곳간으로
      return;
    }
    if (task.action === "Slaughter" && task.stage === 1) {
      w.animals.delete(task.animal!); // C12: 장면은 그리지 않는다
      const h = deliveryHearth(w, r.x, r.y);
      if (!h) { r.task = null; return; }
      task.stage = 2; task.animal = undefined; task.phase = "walk"; task.x = h.x; task.y = h.y; // 고기를 들고 화덕으로 (3.7.1)
      return;
    }
    r.task = null;
  }

  // 건물 충돌 (3.7.1, R8): 목적지가 아닌 완공 건물의 점유 원에 막 들어섰으면 30% 확률로 부딪힌다. 나머지는 건물 뒤로 지나간다
  function bumpInto(r: Resident, px: number, py: number, target?: number): boolean {
    const R = T.footprintPx;
    for (const b of w.buildings.values()) {
      if (!b.complete || b.id === target) continue;
      const dx = r.x - b.x, dy = r.y - b.y;
      if (dx * dx + dy * dy > R * R || dist(px, py, b.x, b.y) <= R) continue; // 이번 틱에 원 안으로 들어선 경우만. 먼저 제곱 거리로 거른다
      if (rng() >= T.buildingBumpChance) continue;
      // 하던 일은 지우지 않는다: 연출이 끝나면 이어 간다. 지우면 나르던 고기·데려가던 가축을 잃어 굶주림이 5% → 19%로 올랐다
      r.stunnedUntil = time + T.stunnedSec;
      const s = NEED_DIMS.indexOf("safety");
      r.needs[s] = Math.min(1, r.needs[s]! + T.safety.collision);
      const p = tbox.personalities.get(r.personality)!;
      r.emotion = r.personality === "HotTempered"
        ? { kind: "Angry", until: time + T.emotionSec * p.angerDuration }
        : { kind: "Hurt", until: time + T.emotionSec };
      return true;
    }
    return false;
  }

  // 아기 FSM (R10, C14): Utility 없이 집(없으면 움막) 근처 배회 ↔ 집에서 쉬기. 욕구는 성인이 될 때 새로 정한다
  function stepBaby(r: Resident): void {
    const home = (r.home !== undefined ? w.buildings.get(r.home) : undefined) ?? hut;
    if (!r.baby || time >= r.baby.until) {
      const wander = rng() < 0.5, a = rng() * Math.PI * 2, d = P.babyRoamPx * Math.sqrt(rng());
      r.baby = {
        mode: wander ? "wander" : "rest",
        tx: wander ? home.x + Math.cos(a) * d : home.x,
        ty: wander ? home.y + Math.sin(a) * d : home.y,
        until: time + L.stateMinSec + rng() * (L.stateMaxSec - L.stateMinSec),
      };
    }
    const d = dist(r.x, r.y, r.baby.tx, r.baby.ty), step = P.babySpeedPxPerSec * DT;
    if (d <= step) { r.x = r.baby.tx; r.y = r.baby.ty; }
    else { r.x += ((r.baby.tx - r.x) * step) / d; r.y += ((r.baby.ty - r.y) * step) / d; }
  }

  // C13 출생: 같은 집에 사는 연인 ∧ 둘 다 집 안 ∧ 집 수용량 여유 ∧ 쿨다운 경과 ∧ 인구 < 상한. p = 확률 × 친밀도
  function birthCheck(): void {
    const B = tbox.birth;
    for (const rel of w.relations.values()) {
      if (rel.kind !== "Romance" || life < rel.birthReadyAt) continue;
      const a = w.residents.get(rel.a), b = w.residents.get(rel.b);
      if (!a || !b || a.home === undefined || a.home !== b.home) continue;
      const inside = (x: Resident) => x.task?.building === x.home && x.task?.phase === "perform";
      if (!inside(a) || !inside(b)) continue;
      const home = w.buildings.get(a.home)!;
      const living = [...w.residents.values()].filter((x) => x.home === home.id).length;
      if (living >= tbox.buildings.get(home.fn)!.capacity || rng() >= B.chancePerAffinity * rel.affinity) continue;
      const sex = pickSex();
      if (!sex) continue;
      const baby = addResident(sex, false, { parents: [a, b], home });
      rel.birthReadyAt = life + B.cooldownSec;
      events.push({ type: "Born", id: baby.id, parents: [a.id, b.id] });
    }
  }

  // R10 성장과 수명. 굶주림 사망은 없다 (12-04 결정)
  function lifeCycle(): void {
    for (const r of [...w.residents.values()]) {
      if (r.stage === "Baby" && life >= r.adultAt) {
        r.stage = "Adult"; r.baby = undefined; r.task = null; r.nextEvalAt = time;
        r.needs = NEED_DIMS.map((d) => (d === "safety" ? 0 : rng() * T.initialNeedMax));
      } else if (r.stage === "Adult" && life >= r.deathAt) die(r);
    }
  }
  function die(r: Resident): void {
    // U18: 연인 해제는 이별 처리와 같게(재연애 쿨다운) 하되 깨진 하트는 없다. 아기는 집에 남아 남은 부모가 돌본다 (R13)
    if (r.partner !== undefined) {
      const o = w.residents.get(r.partner);
      if (o) { o.partner = undefined; o.reboundUntil = time + tbox.relationship.rebondCooldownSec; }
    }
    for (const [k, rel] of w.relations) if (rel.a === r.id || rel.b === r.id) w.relations.delete(k);
    if (heldId === r.id) heldId = undefined;
    w.residents.delete(r.id);
    events.push({ type: "Died", id: r.id, x: r.x, y: r.y }); // 무덤 표시는 view (presentation graveVisibleSec)
  }

  let segs: ReturnType<typeof roads> = [];
  let cache: TickCache = {};
  function stepResident(r: Resident, crowd: Map<number, number>): void {
    if (r.stage === "Baby") { if (!r.held) stepBaby(r); return; } // 들린 아기는 커서를 따른다 (C1)
    // 강제 상태(들림·놓임·충돌)와 연인 인사 동안은 멈춘다. 하던 일은 그대로 두고 끝나면 이어 간다
    // N1 길에서 낮잠: 걷다가 휴식이 한계에 닿으면 그 자리에 쓰러져 잔다. 하던 일은 버리고 깨면 새로 고른다
    if (!r.held && r.task?.phase === "walk" && r.needs[REST]! >= T.napRestAt && time >= r.droppedUntil) { r.napUntil = time + T.napSec; r.task = null; }
    if (time < (r.napUntil ?? 0)) { r.needs[REST] = Math.max(0, r.needs[REST]! - T.napRecoverPerSec * DT); return; }
    if (r.held || time < r.droppedUntil || time < r.stunnedUntil || time < r.greetUntil) { riseNeeds(tbox, r, DT, 0); return; }
    if (r.emotion && time >= r.emotion.until) r.emotion = null;
    if (!r.task) choose(r, candidates(w, tbox, r, rng, crowd, cache));
    else if (time >= r.nextEvalAt) {
      do r.nextEvalAt += T.reevaluateSec; while (r.nextEvalAt <= time); // 들려 있던 동안 밀린 판정은 한 번으로 친다
      // 2초 끼어들기: 다른 후보가 '현재 U + 유지 보너스'를 넘을 때만 중단하고 새로 뽑는다.
      // Idle은 2초 뒤 스스로 끝나고, 가축을 데려가거나 고기를 나르는 중(stage ≥ 1)에는 끼어들지 않는다
      if (r.task.action !== "Idle" && !((r.task.stage ?? 0) >= 1)) {
        const cands = candidates(w, tbox, r, rng, crowd, cache);
        const cur = utility(tbox, w, r, r.task, true);
        // 판정에서 빼는 후보: 현재와 같은 행동(목적지만 다름)과 무작위 목적지 행동(Wander·Explore).
        // 둘 다 점수 차이가 '더 하고 싶어서'가 아니라 목적지를 새로 뽑은 우연에서 나와 떨림을 만든다 (Headless 12-04)
        const rivals = cands.filter((c) => c.action !== r.task!.action && c.action !== "Wander" && c.action !== "Explore");
        // 다시 고를 때도 현재보다 나은 후보 안에서만 뽑는다. 전체에서 뽑으면 같은 행동을 장소만 바꿔 다시 고르는 헛전환이 생겼다 (12-04, 10초 내 끼어들기 605건 중 92건)
        const better = rivals.filter((c) => utility(tbox, w, r, c, false) > cur);
        if (better.length) choose(r, better);
      }
    }
    const task = r.task!;
    let moved = 0;
    if (task.phase === "walk") {
      let reach = 0;
      if (task.targetResident !== undefined) {
        const o = w.residents.get(task.targetResident);
        if (!o || o.held) { r.task = null; riseNeeds(tbox, r, DT, 0); return; } // 상대가 사라지거나 들리면 다시 고른다 (C5)
        task.x = o.x; task.y = o.y; reach = T.reachPx;
      } else if (task.action === "Herd" && task.stage === 0) {
        const a = w.animals.get(task.animal!);
        const pen = w.buildings.get(task.building!);
        if (!a || a.pen !== undefined || a.ledBy !== undefined || !pen) { r.task = null; riseNeeds(tbox, r, DT, 0); return; } // 우리 자리는 고를 때 예약됐다 (penAccepts)
        task.x = a.x; task.y = a.y; reach = T.reachPx; // 움직이는 가축을 따라간다
      }
      const d = dist(r.x, r.y, task.x, task.y);
      const stepPx = T.walkSpeedPxPerSec * DT * (onRoad(segs, T.roadWidthPx, r.x, r.y) ? T.roadSpeedMul : 1); // 길 위는 빠르다 (12-05)
      if (d - reach <= stepPx) {
        moved = Math.max(d - reach, 0);
        // 고정점이면 목적지에 정확히 둔다. 비율로 계산하면 화면 끝(x=0) 목적지에서 -1e-16이 나와 화면 밖이 됐다 (Runner 12-04)
        if (reach === 0) { r.x = task.x; r.y = task.y; }
        else if (d > 0) { r.x += ((task.x - r.x) * moved) / d; r.y += ((task.y - r.y) * moved) / d; }
        if (arrive(r, task)) {
          task.phase = "perform";
          task.performLeft = tbox.actions.get(task.action)?.durationSec ?? T.actionDurationSec;
        }
      } else {
        moved = stepPx;
        const px = r.x, py = r.y;
        r.x += ((task.x - r.x) * stepPx) / d;
        r.y += ((task.y - r.y) * stepPx) / d;
        if (bumpInto(r, px, py, task.building)) { riseNeeds(tbox, r, DT, moved); return; }
      }
    } else if (task.action === "Build" && !buildTick(r, task.building!)) {
      // 부지가 이미 완공됐다: 효과 없이 끝낸다 (완공 순간 일하던 주민은 buildTick이 효과를 줬다)
    } else if ((task.performLeft -= DT) <= 0) {
      finish(r, task);
    }
    riseNeeds(tbox, r, DT, moved);
  }

  // 주기 판정. 다음 판정 시각을 들고 있다가 지나면 실행한다. 실제 시간(time)과 세월 시계(life)를 구분한다
  let nextSecond = 0, nextBreakup = tbox.relationship.breakupCheckSec;
  let nextResident = P.spawnIntervalSec, nextAnimal = 0, nextBreed = L.breedIntervalSec, nextBirth = tbox.birth.checkSec, nextLife = 0;
  function periodic(): void {
    if (time >= nextSecond) { // 실제 1초마다
      nextSecond = time + 1;
      const fn = siteNeeded(w, tbox);
      const p = fn && placeSite(w, tbox, fn);
      if (fn && p) {
        const site: Building = { id: w.nextId++, fn, x: p.x, y: p.y, complete: false, progress: 0, parent: p.parent };
        if (fn === "Dwelling") {
          // 이 집에 들어갈 대기 커플을 정해 둔다 (자기 집 건축 보너스 대상). 이미 다른 부지의 주인인 커플은 건너뛴다
          const owned = new Set([...w.buildings.values()].flatMap((b) => b.owners ?? []));
          const c = waitingCouples(w).find(([a, b]) => !owned.has(a.id) && !owned.has(b.id));
          if (c) site.owners = [c[0].id, c[1].id];
        }
        w.buildings.set(site.id, site);
      }
      decayAffinity(w, tbox, 1);
      moveIn(w);
    }
    if (time >= nextBreakup) { nextBreakup = time + tbox.relationship.breakupCheckSec; breakupCheck(w, tbox, rng, time, events); }
    greetCheck(w, tbox, time);
    // 세월 시계 기준 (배속 영향)
    if (life >= nextLife) { nextLife = life + 1; lifeCycle(); }
    if (opts.spawnResidents !== false && life >= nextResident) { nextResident = life + P.spawnIntervalSec; spawnResident(); }
    if (life >= nextAnimal) {
      // 첫 우리가 생기기 전에는 1초마다 확인만 하고, 생긴 뒤로는 spawnIntervalSec마다 1마리
      nextAnimal = life + (spawnAnimal(w, tbox, rng, life) ? L.spawnIntervalSec : 1);
    }
    if (life >= nextBreed) { nextBreed = life + L.breedIntervalSec; breedPens(w, tbox, rng, life); }
    if (life >= nextBirth) { nextBirth = life + tbox.birth.checkSec; birthCheck(); }
  }

  return {
    step(): void {
      time += DT;
      life += DT;
      w.time = time;
      periodic();
      const crowd = crowdGrid(w, T.crowdCellPx);
      segs = roads(w);
      cache = {};
      for (const r of w.residents.values()) stepResident(r, crowd);
      separate(w, T.personalSpacePx);
      for (const r of w.residents.values()) if (!r.held) Object.assign(r, clampToScreen(w, r.x, r.y)); // 안전장치: 어떤 이유로든 화면 밖이면 되돌린다 (12-05)
      stepAnimals(w, tbox, rng, time, DT);
    },
    // 12-07 저장·복원: 트레이로 숨기면 창(웹뷰)이 파괴되므로, 다시 열 때 같은 마을을 잇는다. JSON으로 바로 쓸 수 있는 값만 담는다
    save(): SimSave {
      // 들고 있던 것은 저장본에서만 내려놓는다 (주기 저장이 끌던 주민을 떨어뜨리면 안 된다)
      return {
        v: 1, time, life, nextId: w.nextId, rng: rng.save(),
        residents: [...w.residents.values()].map((r) => (r.held ? { ...r, held: false } : r)),
        buildings: [...w.buildings.values()],
        animals: [...w.animals.values()].map((a) => (a.held ? { ...a, held: false } : a)),
        relations: [...w.relations.entries()],
        timers: [nextSecond, nextBreakup, nextResident, nextAnimal, nextBreed, nextBirth, nextLife],
      };
    },
    load(d: SimSave): void {
      if (d.v !== 1) throw new Error(`저장 형식 ${d.v}는 읽을 수 없다`);
      // 먼저 다 읽어 보고 바꾼다. 중간에 실패해도 지금 마을이 반쯤 섞이지 않게 (0.2.0)
      const residents = new Map(d.residents.map((r) => [r.id, r]));
      const buildings = new Map(d.buildings.map((b) => [b.id, b]));
      const animals = new Map(d.animals.map((a) => [a.id, a]));
      const relations = new Map(d.relations);
      if (![d.time, d.life, d.nextId, d.rng].every(Number.isFinite) || d.timers.length !== 7) throw new Error("저장본이 깨졌다");
      time = w.time = d.time; life = d.life; w.nextId = d.nextId; rng.load(d.rng);
      w.residents = residents; w.buildings = buildings; w.animals = animals; w.relations = relations;
      [nextSecond, nextBreakup, nextResident, nextAnimal, nextBreed, nextBirth, nextLife] = d.timers;
      heldId = heldAnimal = undefined; events = []; cache = {};
    },
    snapshot(): Snapshot {
      return { time, residents: w.residents, buildings: w.buildings, animals: w.animals, relations: w.relations, life };
    },
    // 일회성 이벤트는 한 번 읽으면 비운다 (HLD 6절): 하트 연출이 정확히 한 번 재생되게
    takeEvents(): SimEvent[] {
      const out = events;
      events = [];
      return out;
    },
    command(cmd: Command): void {
      if (cmd.type === "pick") {
        const r = w.residents.get(cmd.id);
        if (!r || heldId !== undefined) return;
        r.held = true;
        r.task = null; r.napUntil = undefined; // C1: 들린 동안 자율 행동 없음. 데려가던 가축은 stepAnimals가 풀어 준다, 나르던 고기는 사라진다
        r.needs[NEED_DIMS.indexOf("safety")] = Math.min(1, r.needs[NEED_DIMS.indexOf("safety")]! + T.safety.lifted);
        heldId = r.id;
      } else if (cmd.type === "pickAnimal") {
        const a = w.animals.get(cmd.id);
        if (!a || heldId !== undefined || heldAnimal !== undefined) return;
        for (const r of w.residents.values()) if (r.task?.animal === a.id) r.task = null; // 데려가거나 잡으러 가던 주민은 다시 고른다
        a.held = true; a.ledBy = undefined; a.pen = undefined; a.state = "rest";
        heldAnimal = a.id;
      } else if (cmd.type === "breakup") {
        const a = w.residents.get(cmd.id), b = a?.partner !== undefined ? w.residents.get(a.partner) : undefined;
        if (a && b) breakUp(w, tbox, a, b, "User", rng, time, events);
      } else if (cmd.type === "summonResident") {
        spawnResident();
      } else if (cmd.type === "summonAnimal") {
        spawnAnimal(w, tbox, rng, life);
      } else if (cmd.type === "moveTo") {
        const r = heldId !== undefined ? w.residents.get(heldId) : undefined;
        if (r) Object.assign(r, clampToScreen(w, cmd.x, cmd.y));
        const a = heldAnimal !== undefined ? w.animals.get(heldAnimal) : undefined;
        if (a) { Object.assign(a, clampToScreen(w, cmd.x, cmd.y)); a.tx = a.x; a.ty = a.y; }
      } else {
        const a = heldAnimal !== undefined ? w.animals.get(heldAnimal) : undefined;
        if (a) { // 놓은 자리가 이 종을 받는 우리 안이면 그 우리 가축 (C10), 아니면 방목
          a.held = false; a.state = "graze"; a.until = time + 1;
          const h = tbox.livestock.penHalfPx;
          const pen = [...w.buildings.values()].find((b) => Math.abs(a.x - b.x) <= h && Math.abs(a.y - b.y) <= h && penAccepts(w, tbox, b, a.species));
          if (pen) a.pen = pen.id;
        }
        heldAnimal = undefined;
        const r = heldId !== undefined ? w.residents.get(heldId) : undefined;
        if (r) { r.held = false; r.droppedUntil = time + T.droppedSec; } // 일어난 뒤 task가 null이라 새로 고른다
        heldId = undefined;
      }
    },
  };
}
export type Sim = ReturnType<typeof createSim>;
