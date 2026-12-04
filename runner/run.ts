// Headless Runner (HLD 8절). 화면 없이 고정 틱을 대기 없이 돌리고 지표를 남긴다.
// 실행: npm run sim -- --seed 42 --minutes 60 --out logs/
// 출력: events.jsonl(행동 시작), metrics.csv(1분 단위), summary.json(전체 요약 + 기준 판정)
// shortcut: Node 전용 스크립트라 core의 tsc 검사(DOM·Node 타입 없음) 밖에 둔다. 타입 오류는 실행 시 type stripping이 잡지 못한다.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadTBox, createSim, DT, NEED_DIMS, type Task } from "../core/src/index.ts";
import { inTerritory } from "../core/src/world.ts";

const { values: a } = parseArgs({
  options: {
    seed: { type: "string", default: "42" },
    minutes: { type: "string", default: "60" },
    residents: { type: "string" },
    policy: { type: "string", default: "utility" }, // MVP는 utility 하나 (HLD 8절)
    out: { type: "string", default: "logs" },
    tbox: { type: "string" }, // 수치 조정 실험용: 고친 semantic.json 경로 (4절 B안: 코드는 그대로, 데이터만 바꾼다)
  },
});
if (a.policy !== "utility") throw new Error(`정책 '${a.policy}' 없음. MVP는 utility만 있다`);

const tbox = loadTBox(JSON.parse(readFileSync(a.tbox ?? new URL("../core/tbox/semantic.json", import.meta.url), "utf8")));
const screen = { w: 1920, h: 1080 };
const sim = createSim({ seed: Number(a.seed), tbox, screen, residents: a.residents ? Number(a.residents) : undefined });
const world = { screen, residents: sim.snapshot().residents, buildings: sim.snapshot().buildings, nextId: 0 } as never;

const JITTER_SEC = 10; // 설계 4절: 시작 10초 안에 끼어들기로 바뀌면 떨림
const STARVE = 0.95; // 설계 4절: 식욕 n ≥ 0.95인 시간이 굶주림
const APPETITE = NEED_DIMS.indexOf("appetite");
const ticksPerMin = Math.round(60 / DT);

mkdirSync(a.out!, { recursive: true });
const events: string[] = [];
const csv = ["minute,idle,starving,jitter,interrupts,stepMsAvg,stepMsMax"];

// 주민별 직전 Task 참조와 시작 시각. Task 객체가 끊김 없이 다른 객체로 바뀌면 끼어들기, null을 거치면 완료다 (sim.ts)
const prev = new Map<number, { task: Task | null; startedAt: number }>();
// 성격 구분도: 성격별 행동 틱 수
const byPers = new Map<string, Map<string, number>>();
const all = new Map<string, number>();
let tot = { ticks: 0, idle: 0, starving: 0, jitter: 0, interrupts: 0, stepMs: 0, stepMsMax: 0 };

const violation = (msg: string) => { throw new Error(`규칙 위반 (t=${sim.snapshot().time.toFixed(2)}s): ${msg}`); };

for (let m = 1; m <= Number(a.minutes); m++) {
  const mm = { ticks: 0, idle: 0, starving: 0, jitter: 0, interrupts: 0, stepMs: 0, stepMsMax: 0 };
  for (let i = 0; i < ticksPerMin; i++) {
    const t0 = performance.now();
    sim.step();
    const ms = performance.now() - t0;
    mm.stepMs += ms; mm.stepMsMax = Math.max(mm.stepMsMax, ms);
    const { time, residents, buildings } = sim.snapshot();

    const occ = new Map<number, number>();
    for (const r of residents.values()) {
      // 규칙 위반은 즉시 실패 (HLD 8절)
      if (r.x < 0 || r.x > screen.w || r.y < 0 || r.y > screen.h) violation(`주민 ${r.id} 화면 밖`);
      if (r.held && r.task) violation(`C1: 들린 주민 ${r.id}이 행동 중`);
      if (r.task?.building !== undefined) occ.set(r.task.building, (occ.get(r.task.building) ?? 0) + 1);

      const p = prev.get(r.id);
      if (r.task && r.task !== p?.task) {
        if (r.task.building === undefined && r.task.action !== "Idle" && !inTerritory(world, tbox, r.task.x, r.task.y)) violation(`C3: 주민 ${r.id}의 ${r.task.action} 목적지가 영역 밖`);
        const interrupt = !!p?.task;
        if (interrupt) { mm.interrupts++; if (time - p!.startedAt < JITTER_SEC) mm.jitter++; }
        events.push(JSON.stringify({ t: +time.toFixed(3), id: r.id, action: r.task.action, interrupt }));
        prev.set(r.id, { task: r.task, startedAt: time });
      } else if (!r.task) prev.set(r.id, { task: null, startedAt: time });

      const act = r.task?.action ?? "Idle";
      mm.ticks++;
      if (act === "Idle") mm.idle++;
      if (r.needs[APPETITE]! >= STARVE) mm.starving++;
      const pm = byPers.get(r.personality) ?? byPers.set(r.personality, new Map()).get(r.personality)!;
      pm.set(act, (pm.get(act) ?? 0) + 1);
      all.set(act, (all.get(act) ?? 0) + 1);
    }
    for (const [id, n] of occ) if (n > tbox.buildings.get(buildings.get(id)!.fn)!.capacity) violation(`건물 ${id} 수용량 초과 ${n}`);
  }
  csv.push([m, mm.idle / mm.ticks, mm.starving / mm.ticks, mm.jitter, mm.interrupts, mm.stepMs / ticksPerMin, mm.stepMsMax].map((v, j) => (j === 0 || j === 3 || j === 4 ? v : (+v).toFixed(4))).join(","));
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
  starvingRatio: { value: +(tot.starving / tot.ticks).toFixed(3), target: "< 0.05", note: "화덕·고기가 없는 동안(6단계 전)은 식욕을 채울 방법이 없다" },
  jitter: { value: tot.jitter, interrupts: tot.interrupts, target: "거의 0", def: `시작 ${JITTER_SEC}초 안의 끼어들기` },
  stepMs: { avg: +(tot.stepMs / ticksTotal).toFixed(4), max: +tot.stepMsMax.toFixed(3), target: "avg < 2" },
  distinctiveness: { byPersonality: distinct, target: "ratio ≥ 1.3" },
  actionShare: Object.fromEntries([...all].sort((x, y) => y[1] - x[1]).map(([k]) => [k, +share(all, k).toFixed(3)])),
  violations: 0,
};
writeFileSync(`${a.out}/events.jsonl`, events.join("\n") + "\n");
writeFileSync(`${a.out}/metrics.csv`, csv.join("\n") + "\n");
writeFileSync(`${a.out}/summary.json`, JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
