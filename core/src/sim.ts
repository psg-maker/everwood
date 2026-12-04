// 시계·시드 RNG·경계 함수 (HLD 3절 sim, 4절 루프, 6절 인터페이스)
import { NEED_DIMS, type TBox } from "./ontology/tbox.ts";
import { applyEffects, riseNeeds, temperature, utility, utilityPolicy, type DecisionPolicy } from "./agent.ts";
import { candidates, siteNeeded, type Candidate } from "./rules.ts";
import { clampToScreen, crowdGrid, dist, placeSite, territoryPoint, type Building, type Resident, type Rng, type World } from "./world.ts";

export const DT = 1 / 30; // 고정 틱 (HLD 4절). 그래서 step()은 dt 인자를 받지 않는다

// mulberry32: 32비트 상태 하나로 충분한 시드 고정 난수 (설계 3.7 "난수")
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Command =
  | { type: "pick"; id: number }
  | { type: "moveTo"; x: number; y: number }
  | { type: "drop" };

export interface Snapshot {
  time: number;
  residents: ReadonlyMap<number, Readonly<Resident>>;
  buildings: ReadonlyMap<number, Readonly<Building>>;
}

export interface SimOptions {
  seed: number;
  tbox: TBox;
  screen: { w: number; h: number };
  policy?: DecisionPolicy;
  residents?: number; // 기본 population.initial. 테스트·성능 측정용
}

export function createSim(opts: SimOptions) {
  const { tbox } = opts;
  const policy = opts.policy ?? utilityPolicy;
  const rng = seededRng(opts.seed);
  const T = tbox.tuning;
  const w: World = { screen: opts.screen, residents: new Map(), buildings: new Map(), nextId: 1 };
  let time = 0;
  let heldId: number | undefined;

  // 움막은 메인 모니터 중앙에 완공 상태로 시작한다 (U8 마인드맵 루트)
  const hut: Building = { id: w.nextId++, fn: "MainBuilding", x: opts.screen.w / 2, y: opts.screen.h / 2, complete: true, progress: 0 };
  w.buildings.set(hut.id, hut);

  const personalityIds = [...tbox.personalities.keys()];
  const n = opts.residents ?? tbox.population.initial;
  for (let i = 0; i < n; i++) {
    const p = territoryPoint(w, tbox, rng, false)!;
    const r: Resident = {
      id: w.nextId++,
      sex: i % 2 === 0 ? "M" : "F", // 번갈아 둬서 성비 하한(P1)을 처음부터 지킨다
      personality: personalityIds[Math.floor(rng() * personalityIds.length)]!,
      x: p.x,
      y: p.y,
      needs: NEED_DIMS.map((d) => (d === "safety" ? 0 : rng() * T.initialNeedMax)),
      task: null,
      nextEvalAt: rng() * T.reevaluateSec, // 판정 시점을 흩어 한 틱에 몰리지 않게 (설계 4절)
      held: false,
      droppedUntil: 0,
    };
    w.residents.set(r.id, r);
  }

  const taskFrom = (c: Candidate) => ({
    action: c.action, x: c.x, y: c.y, building: c.building, targetResident: c.targetResident,
    effects: c.effects, phase: "walk" as const, performLeft: 0,
  });
  const idle = (r: Resident) => ({ action: "Idle", x: r.x, y: r.y, effects: {}, phase: "perform" as const, performLeft: T.reevaluateSec });

  function choose(r: Resident, cands: Candidate[]): void {
    // Idle 고정 점수보다 낮은 후보는 뽑기에서 뺀다. 모두 낮으면 Idle (설계 4절)
    const ok = cands.map((c) => ({ c, u: utility(tbox, w, r, c, false) })).filter((x) => x.u >= T.idleScore);
    if (!ok.length) { r.task = idle(r); return; }
    r.task = taskFrom(ok[policy.choose(ok.map((x) => x.u), temperature(tbox, r), rng)]!.c);
  }

  // 건축 한 틱: 진행률을 쌓고, 다 차면 완공하며 그 순간 일하던 주민 모두에게 효과를 주고 끝낸다. 계속 일하면 true
  function buildTick(r: Resident, bId: number): boolean {
    const b = w.buildings.get(bId);
    if (!b || b.complete) { r.task = null; return false; }
    b.progress += DT;
    if (b.progress < tbox.buildings.get(b.fn)!.workRequired) return true;
    b.complete = true;
    for (const o of w.residents.values()) {
      if (o.task?.building === bId && o.task.action === "Build" && o.task.phase === "perform") { applyEffects(o, o.task.effects); o.task = null; }
    }
    return false;
  }

  let nextSiteCheck = 0;
  function siteRules(): void {
    if (time < nextSiteCheck) return;
    nextSiteCheck = time + 1; // 1초마다 판정
    const fn = siteNeeded(w, tbox);
    const p = fn && placeSite(w, tbox, fn);
    if (fn && p) w.buildings.set(w.nextId, { id: w.nextId++, fn, x: p.x, y: p.y, complete: false, progress: 0, parent: p.parent });
  }

  function stepResident(r: Resident, crowd: Map<number, number>): void {
    if (r.held || time < r.droppedUntil) { riseNeeds(tbox, r, DT, 0); return; }
    if (!r.task) choose(r, candidates(w, tbox, r, rng, crowd));
    else if (time >= r.nextEvalAt) {
      do r.nextEvalAt += T.reevaluateSec; while (r.nextEvalAt <= time); // 들려 있던 동안 밀린 판정은 한 번으로 친다
      // 2초 끼어들기: 다른 후보가 '현재 U + 유지 보너스'를 넘을 때만 중단하고 새로 뽑는다. Idle은 2초 뒤 스스로 끝난다
      if (r.task.action !== "Idle") {
        const cands = candidates(w, tbox, r, rng, crowd);
        const cur = utility(tbox, w, r, r.task, true);
        if (cands.some((c) => utility(tbox, w, r, c, false) > cur)) choose(r, cands);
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
      }
      const d = dist(r.x, r.y, task.x, task.y);
      const stepPx = T.walkSpeedPxPerSec * DT;
      if (d - reach <= stepPx) {
        moved = Math.max(d - reach, 0);
        if (d > 0) { r.x += ((task.x - r.x) * moved) / d; r.y += ((task.y - r.y) * moved) / d; }
        task.phase = "perform";
        task.performLeft = tbox.actions.get(task.action)?.durationSec ?? T.actionDurationSec;
      } else {
        moved = stepPx;
        r.x += ((task.x - r.x) * stepPx) / d;
        r.y += ((task.y - r.y) * stepPx) / d;
      }
    } else if (task.action === "Build" && !buildTick(r, task.building!)) {
      // 부지가 이미 완공됐다: 효과 없이 끝낸다 (완공 순간 일하던 주민은 buildTick이 효과를 줬다)
    } else if ((task.performLeft -= DT) <= 0) {
      applyEffects(r, task.effects); // 총량 기준: 끝까지 해야 효과를 얻는다 (설계 4절)
      r.task = null;
    }
    riseNeeds(tbox, r, DT, moved);
  }

  return {
    step(): void {
      time += DT;
      siteRules();
      const crowd = crowdGrid(w, T.crowdCellPx);
      for (const r of w.residents.values()) stepResident(r, crowd);
    },
    snapshot(): Snapshot {
      return { time, residents: w.residents, buildings: w.buildings };
    },
    command(cmd: Command): void {
      if (cmd.type === "pick") {
        const r = w.residents.get(cmd.id);
        if (!r || heldId !== undefined) return;
        r.held = true;
        r.task = null; // C1: 들린 동안 자율 행동 없음
        r.needs[NEED_DIMS.indexOf("safety")] = Math.min(1, r.needs[NEED_DIMS.indexOf("safety")]! + T.safety.lifted);
        heldId = r.id;
      } else if (cmd.type === "moveTo") {
        const r = heldId !== undefined ? w.residents.get(heldId) : undefined;
        if (r) Object.assign(r, clampToScreen(w, cmd.x, cmd.y));
      } else {
        const r = heldId !== undefined ? w.residents.get(heldId) : undefined;
        if (r) { r.held = false; r.droppedUntil = time + T.droppedSec; } // 일어난 뒤 task가 null이라 새로 고른다
        heldId = undefined;
      }
    },
  };
}
export type Sim = ReturnType<typeof createSim>;
