// Headless Runner (HLD 8절). 화면 없이 고정 틱을 대기 없이 돌리고 지표를 남긴다.
// 실행: npm run sim -- --seed 42 --minutes 60 --out logs/
// 출력: events.jsonl(행동 시작 + 사회 이벤트), metrics.csv(1분 단위), summary.json(전체 요약 + 기준 판정)
// shortcut: Node 전용 스크립트라 core의 tsc 검사(DOM·Node 타입 없음) 밖에 둔다. 타입 오류는 실행 시 type stripping이 잡지 못한다.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadTBox, createSim, DT, NEED_DIMS, type Task } from "../core/src/index.ts";
import { inTerritory } from "../core/src/world.ts";
import { waitingCouples } from "../core/src/social.ts";

const { values: a } = parseArgs({
  options: {
    seed: { type: "string", default: "42" },
    minutes: { type: "string", default: "60" },
    residents: { type: "string" },
    policy: { type: "string", default: "utility" }, // MVP는 utility 하나 (HLD 8절)
    out: { type: "string", default: "logs" },
    tbox: { type: "string" },
    scale: { type: "string", default: "1" }, // 세월 배속 1·2·4 (3.7.0) // 수치 조정 실험용: 고친 semantic.json 경로 (4절 B안: 코드는 그대로, 데이터만 바꾼다)
  },
});
if (a.policy !== "utility") throw new Error(`정책 '${a.policy}' 없음. MVP는 utility만 있다`);

const tbox = loadTBox(JSON.parse(readFileSync(a.tbox ?? new URL("../core/tbox/semantic.json", import.meta.url), "utf8")));
const screen = { w: 1920, h: 1080 };
const sim = createSim({ seed: Number(a.seed), tbox, screen, residents: a.residents ? Number(a.residents) : undefined });
sim.command({ type: "setLifeScale", scale: Number(a.scale) });
if (sim.snapshot().lifeScale !== Number(a.scale)) throw new Error(`배속 ${a.scale} 없음. ${tbox.lifeTime.scaleOptions}만 된다`);
const world = { screen, residents: sim.snapshot().residents, buildings: sim.snapshot().buildings, animals: sim.snapshot().animals, nextId: 0 } as never;

// 떨림 (12-04 재정의): 시작 10초 안의 끼어들기 중 '헛전환'만 센다 = 같은 행동으로 다시(장소만 바뀜) 또는 A→B→A 왕복.
// 먹으러 가기·대피(→Eat·→SeekShelter)는 상황 변화에 대한 정당한 반응이라 reactions로 따로 센다
const JITTER_SEC = 10;
const REACTIONS = new Set(["Eat", "SeekShelter"]);
const STARVE = 0.95; // 설계 4절: 식욕 n ≥ 0.95인 시간이 굶주림
const APPETITE = NEED_DIMS.indexOf("appetite");
const ticksPerMin = Math.round(60 / DT);

mkdirSync(a.out!, { recursive: true });
const events: string[] = [];
const csv = ["minute,idle,starving,jitter,reactions,interrupts,stepMsAvg,stepMsMax,residents,animals,inPen,hearthStock,slaughtered,babies,couples,waitingCouples"];
const life: Record<string, number> = {}; // 사회 이벤트 횟수 (RomanceStarted·Breakup·Born·Died ...)
let firstRomanceAt: number | null = null;
let slaughtered = 0;
const pairOf = new Map<string, boolean>(); // 종별로 암수 쌍이 있었는가 (C9 검사)
let prevAnimals = new Set<number>(); // 사라진 가축 = 도축 (가축이 줄어드는 길은 도축뿐)

// 주민별 직전 Task 참조와 시작 시각. Task 객체가 끊김 없이 다른 객체로 바뀌면 끼어들기, null을 거치면 완료다 (sim.ts)
const prev = new Map<number, { task: Task | null; startedAt: number; before?: string }>(); // before = 끼어들기로 밀려난 직전 행동
// 성격 구분도: 성격별 행동 틱 수
const byPers = new Map<string, Map<string, number>>();
const all = new Map<string, number>();
let tot = { ticks: 0, idle: 0, starving: 0, jitter: 0, reactions: 0, quick: 0, interrupts: 0, stepMs: 0, stepMsMax: 0 };

const violation = (msg: string) => { throw new Error(`규칙 위반 (t=${sim.snapshot().time.toFixed(2)}s): ${msg}`); };

for (let m = 1; m <= Number(a.minutes); m++) {
  const mm = { babies: 0, ticks: 0, idle: 0, starving: 0, jitter: 0, reactions: 0, quick: 0, interrupts: 0, stepMs: 0, stepMsMax: 0 };
  for (let i = 0; i < ticksPerMin; i++) {
    const t0 = performance.now();
    sim.step();
    const ms = performance.now() - t0;
    mm.stepMs += ms; mm.stepMsMax = Math.max(mm.stepMsMax, ms);
    const { time, residents, buildings } = sim.snapshot();
    for (const e of sim.takeEvents()) {
      life[e.type] = (life[e.type] ?? 0) + 1;
      if (e.type === "RomanceStarted") firstRomanceAt ??= time;
      if (e.type !== "ResidentSpawned" && e.type !== "BuildingCompleted") events.push(JSON.stringify({ t: +time.toFixed(3), ...e }));
    }

    const occ = new Map<number, number>(), homes = new Map<number, number>();
    for (const r of residents.values()) {
      // 규칙 위반은 즉시 실패 (HLD 8절)
      if (r.x < 0 || r.x > screen.w || r.y < 0 || r.y > screen.h) violation(`주민 ${r.id} 화면 밖`);
      if (r.held && r.task) violation(`C1: 들린 주민 ${r.id}이 행동 중`);
      if (r.partner !== undefined && residents.get(r.partner)?.partner !== r.id) violation(`R2: 주민 ${r.id}의 연인 관계가 한쪽뿐`);
      if (r.home !== undefined) homes.set(r.home, (homes.get(r.home) ?? 0) + 1);
      if (r.stage === "Baby") { mm.babies++; continue; } // 아기는 Utility를 안 쓰므로 행동 지표에서 뺀다
      if (r.task?.building !== undefined) occ.set(r.task.building, (occ.get(r.task.building) ?? 0) + 1);

      const p = prev.get(r.id);
      if (r.task && r.task !== p?.task) {
        if (r.task.building === undefined && r.task.action !== "Idle" && !inTerritory(world, tbox, r.task.x, r.task.y)) violation(`C3: 주민 ${r.id}의 ${r.task.action} 목적지가 영역 밖`);
        const interrupt = !!p?.task;
        if (interrupt) {
          mm.interrupts++;
          const was = p!.task!.action, now = r.task.action;
          if (time - p!.startedAt < JITTER_SEC) {
            if (now === was || now === p!.before) mm.jitter++;
            else if (REACTIONS.has(now)) mm.reactions++;
            else mm.quick++;
          }
        }
        events.push(JSON.stringify({ t: +time.toFixed(3), id: r.id, action: r.task.action, interrupt }));
        prev.set(r.id, { task: r.task, startedAt: time, before: interrupt ? p!.task!.action : undefined });
      } else if (!r.task) prev.set(r.id, { task: null, startedAt: time });

      const act = r.task?.action ?? "Idle";
      mm.ticks++;
      if (act === "Idle") mm.idle++;
      if (r.needs[APPETITE]! >= STARVE) mm.starving++;
      const pm = byPers.get(r.personality) ?? byPers.set(r.personality, new Map()).get(r.personality)!;
      pm.set(act, (pm.get(act) ?? 0) + 1);
      all.set(act, (all.get(act) ?? 0) + 1);
    }
    for (const [id, n] of homes) if (n > tbox.buildings.get(buildings.get(id)!.fn)!.capacity) violation(`집 ${id}에 ${n}명`);
    for (const [id, n] of occ) if (n > tbox.buildings.get(buildings.get(id)!.fn)!.capacity) violation(`건물 ${id} 수용량 초과 ${n}`);
    // C10: 우리마다 수용량 이하, 한 종만
    const pens = new Map<number, string[]>();
    const sexes = new Map<string, { m: number; f: number }>();
    for (const an of sim.snapshot().animals.values()) {
      if (an.pen !== undefined) pens.set(an.pen, [...(pens.get(an.pen) ?? []), an.species]);
      const c = sexes.get(an.species) ?? { m: 0, f: 0 };
      an.sex === "M" ? c.m++ : c.f++;
      sexes.set(an.species, c);
    }
    for (const [id, sp] of pens) {
      if (sp.length > tbox.buildings.get("Enclosure")!.capacity) violation(`C10: 우리 ${id}에 ${sp.length}마리`);
      if (new Set(sp).size > 1) violation(`C10: 우리 ${id}에 여러 종 ${[...new Set(sp)]}`);
    }
    const nowAnimals = new Set(sim.snapshot().animals.keys());
    for (const id of prevAnimals) if (!nowAnimals.has(id)) slaughtered++;
    prevAnimals = nowAnimals;
    // C9: 암수 쌍이 있던 종이 쌍을 잃으면 위반 (가축이 줄어드는 길은 도축뿐)
    for (const sp of tbox.livestock.species) {
      const c = sexes.get(sp) ?? { m: 0, f: 0 }, has = c.m > 0 && c.f > 0;
      if (pairOf.get(sp) && !has) violation(`C9: ${sp}의 마지막 번식 쌍을 도축했다`);
      pairOf.set(sp, has);
    }
  }
  const s = sim.snapshot();
  const animals = [...s.animals.values()];
  const stock = [...s.buildings.values()].reduce((x, b) => x + (b.stock ?? 0), 0);
  csv.push([...[m, mm.idle / mm.ticks, mm.starving / mm.ticks, mm.jitter, mm.reactions, mm.interrupts, mm.stepMs / ticksPerMin, mm.stepMsMax].map((v, j) => (j === 0 || (j >= 3 && j <= 5) ? v : (+v).toFixed(4))),
    s.residents.size, animals.length, animals.filter((x) => x.pen !== undefined).length, stock, slaughtered,
    Math.round(mm.babies / ticksPerMin), [...s.relations.values()].filter((r) => r.kind === "Romance").length, waitingCouples(s as never).length].join(","));
  for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] = k === "stepMsMax" ? Math.max(tot[k], mm[k]) : tot[k] + mm[k];
}

// 성격 구분도: 성격마다 Idle 제외 주력 행동의 비율 ÷ 전체 평균 비율 (설계 4절 목표 ≥ 1.3)
const share = (m: Map<string, number>, k: string) => (m.get(k) ?? 0) / [...m.values()].reduce((x, y) => x + y, 0);
const distinct = Object.fromEntries([...byPers].map(([p, m]) => {
  const [top] = [...m].filter(([k]) => k !== "Idle").sort((x, y) => y[1] - x[1]);
  return [p, top ? { action: top[0], ratio: +(share(m, top[0]) / share(all, top[0])).toFixed(2) } : null];
}));
const ticksTotal = Number(a.minutes) * ticksPerMin;
const summary = {
  args: a,
  idleRatio: { value: +(tot.idle / tot.ticks).toFixed(3), target: "0.05~0.20" },
  starvingRatio: { value: +(tot.starving / tot.ticks).toFixed(3), target: "< 0.05" },
  jitter: {
    value: tot.jitter, reactions: tot.reactions, otherQuick: tot.quick, interrupts: tot.interrupts, target: "거의 0",
    def: `시작 ${JITTER_SEC}초 안의 끼어들기 중 같은 행동 재선택·A→B→A 왕복. reactions = →${[...REACTIONS]}, otherQuick = 그 밖의 10초 내 전환`,
  },
  stepMs: { avg: +(tot.stepMs / ticksTotal).toFixed(4), max: +tot.stepMsMax.toFixed(3), target: "avg < 2" },
  distinctiveness: { byPersonality: distinct, target: "ratio ≥ 1.3" },
  actionShare: Object.fromEntries([...all].sort((x, y) => y[1] - x[1]).map(([k]) => [k, +share(all, k).toFixed(3)])),
  violations: 0,
  world: (() => {
    const s = sim.snapshot();
    return {
      residents: s.residents.size, animals: s.animals.size, slaughtered,
      babies: [...s.residents.values()].filter((r) => r.stage === "Baby").length,
      couples: [...s.relations.values()].filter((r) => r.kind === "Romance").length,
      waitingCouples: waitingCouples(s as never).length,
      homed: [...s.residents.values()].filter((r) => r.home !== undefined).length,
      events: life, firstRomanceAt: firstRomanceAt === null ? null : +firstRomanceAt.toFixed(1),
      buildings: [...s.buildings.values()].map((b) => `${b.fn}${b.complete ? "" : "(부지)"}`),
    };
  })(),
};
writeFileSync(`${a.out}/events.jsonl`, events.join("\n") + "\n");
writeFileSync(`${a.out}/metrics.csv`, csv.join("\n") + "\n");
writeFileSync(`${a.out}/summary.json`, JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
