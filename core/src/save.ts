// 저장본 무결성 검사 (0.2.0). 읽기만 하고 아무것도 바꾸지 않는다. 문제가 있으면 이유를 담아 던진다.
// 거부하는 것: 불러오면 주민이 사라지거나, 덮어쓰이거나, 마을이 멈추는 것.
// 거부하지 않는 것: 정상 마을에서도 생기는 모양. 죽은 부모(parents), 죽은 입주 예정자(owners),
// 방금 사라진 대화 상대·가축(task), 방금 죽은 인솔자(ledBy). 규칙 코드가 이미 처리한다 (0.1.0 저장본 875개로 확인)
import { NEED_DIMS, type TBox } from "./ontology/tbox.ts";
import { relKey } from "./world.ts";
import type { SimSave } from "./sim.ts";

const TIMERS = 7;
const TIMER_AHEAD = 3600; // 타이머는 길어야 몇 분 뒤다. 한 시간 넘게 앞서면 그 사건은 사실상 멈춘 것이다
type Obj = Record<string, unknown>;

export function checkSave(raw: unknown, tbox: TBox): asserts raw is SimSave {
  const bad = (where: string, why: string): never => { throw new Error(`저장본이 깨졌다: ${where} ${why}`); };
  const obj = (v: unknown, p: string): Obj => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : bad(p, "객체가 아니다"));
  const list = (v: unknown, p: string): unknown[] => (Array.isArray(v) ? v : bad(p, "배열이 아니다"));
  const num = (v: unknown, p: string): number => (typeof v === "number" && Number.isFinite(v) ? v : bad(p, "유한한 숫자가 아니다"));
  const clock = (v: unknown, p: string): number => (num(v, p) >= 0 ? (v as number) : bad(p, "음수 시각이다"));
  const id = (v: unknown, p: string): number => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : bad(p, "올바른 ID가 아니다"));
  const nums = (o: Obj, keys: string[], p: string) => { for (const k of keys) num(o[k], `${p}.${k}`); };
  const optNums = (o: Obj, keys: string[], p: string) => { for (const k of keys) if (o[k] !== undefined) num(o[k], `${p}.${k}`); };
  const oneOf = (v: unknown, ok: (s: string) => boolean, p: string) => { if (typeof v !== "string" || !ok(v)) bad(p, `모르는 값이다 (${String(v)})`); };
  const among = (...xs: string[]) => (s: string) => xs.includes(s);

  const d = obj(raw, "저장본");
  if (d.v !== 1) throw new Error(`저장 형식 ${String(d.v)}는 읽을 수 없다`);
  const time = clock(d.time, "time"), life = clock(d.life, "life");
  num(d.rng, "rng");
  const timers = list(d.timers, "timers");
  if (timers.length !== TIMERS) bad("timers", `${TIMERS}개가 아니다`);
  timers.forEach((t, i) => { if (clock(t, `timers[${i}]`) > Math.max(time, life) + TIMER_AHEAD) bad(`timers[${i}]`, "너무 먼 미래다"); });

  // ID는 주민·건물·가축이 번호 하나를 같이 쓴다 (World.nextId)
  const seen = new Set<number>();
  const collect = (key: string): [Obj, string][] => list(d[key], key).map((v, i) => {
    const p = `${key}[${i}]`, o = obj(v, p), n = id(o.id, `${p}.id`);
    if (seen.has(n)) bad(`${p}.id`, `${n}이 겹친다`);
    seen.add(n);
    return [o, p];
  });
  const buildings = collect("buildings"), residents = collect("residents"), animals = collect("animals");
  const nextId = id(d.nextId, "nextId");
  for (const n of seen) if (n >= nextId) bad("nextId", `${nextId}가 이미 있는 ID ${n}보다 크지 않다`);
  if (!buildings.length) bad("buildings", "비어 있다"); // 관청은 시작부터 있고 건물은 없어지지 않는다

  // 건물은 없어지지 않고 죽은 주민의 연인·관계는 바로 지워진다. 그래서 아래 참조는 정상 마을에서 끊길 수 없다
  const buildingIds = new Set(buildings.map(([b]) => b.id)), residentIds = new Set(residents.map(([r]) => r.id));
  const ref = (v: unknown, ids: Set<unknown>, p: string) => { if (v !== undefined && !ids.has(v)) bad(p, `가리키는 ${String(v)}이 없다`); };

  for (const [b, p] of buildings) {
    oneOf(b.fn, (s) => tbox.buildings.has(s), `${p}.fn`);
    nums(b, ["x", "y", "progress"], p);
    if (typeof b.complete !== "boolean") bad(`${p}.complete`, "참·거짓이 아니다");
    optNums(b, ["stock", "rice", "grain", "level", "harvests", "ripeAt", "breedReadyAt"], p);
    ref(b.parent, buildingIds, `${p}.parent`);
    if (b.owners !== undefined) list(b.owners, `${p}.owners`).forEach((o) => id(o, `${p}.owners`));
  }
  for (const [r, p] of residents) {
    oneOf(r.sex, among("M", "F"), `${p}.sex`);
    oneOf(r.stage, among("Baby", "Adult"), `${p}.stage`);
    oneOf(r.personality, (s) => tbox.personalities.has(s), `${p}.personality`);
    nums(r, ["x", "y", "bornAt", "adultAt", "deathAt", "stunnedUntil", "droppedUntil", "reboundUntil", "invitedUntil", "greetUntil"], p);
    clock(r.nextEvalAt, `${p}.nextEvalAt`);
    optNums(r, ["napUntil"], p);
    const needs = list(r.needs, `${p}.needs`);
    if (needs.length !== NEED_DIMS.length) bad(`${p}.needs`, `${NEED_DIMS.length}개가 아니다`);
    needs.forEach((n) => num(n, `${p}.needs`));
    list(r.parents, `${p}.parents`).forEach((n) => id(n, `${p}.parents`));
    ref(r.home, buildingIds, `${p}.home`);
    ref(r.partner, residentIds, `${p}.partner`);
    if (r.emotion !== null) nums(obj(r.emotion, `${p}.emotion`), ["until"], `${p}.emotion`);
    if (r.baby !== undefined) nums(obj(r.baby, `${p}.baby`), ["tx", "ty", "until"], `${p}.baby`);
    if (r.task !== null) {
      const t = obj(r.task, `${p}.task`);
      oneOf(t.action, (s) => s === "Idle" || tbox.actions.has(s), `${p}.task.action`);
      oneOf(t.phase, among("walk", "perform"), `${p}.task.phase`);
      nums(t, ["x", "y", "performLeft"], `${p}.task`);
      optNums(t, ["stage", "amount", "targetResident", "animal"], `${p}.task`);
      ref(t.building, buildingIds, `${p}.task.building`);
      const effects = obj(t.effects, `${p}.task.effects`);
      nums(effects, Object.keys(effects), `${p}.task.effects`);
    }
  }
  for (const [a, p] of animals) {
    oneOf(a.species, (s) => tbox.livestock.species.includes(s), `${p}.species`);
    oneOf(a.sex, among("M", "F"), `${p}.sex`);
    oneOf(a.state, among("wander", "graze", "rest"), `${p}.state`);
    nums(a, ["x", "y", "tx", "ty", "until"], p);
    optNums(a, ["ledBy"], p);
    ref(a.pen, buildingIds, `${p}.pen`);
  }
  const keys = new Set<unknown>();
  list(d.relations, "relations").forEach((v, i) => {
    const p = `relations[${i}]`, pair = list(v, p), rel = obj(pair[1], p);
    const a = id(rel.a, `${p}.a`), b = id(rel.b, `${p}.b`);
    if (a === b || pair[0] !== relKey(a, b)) bad(p, "키와 내용이 다르다");
    if (keys.has(pair[0])) bad(p, `${String(pair[0])}이 겹친다`);
    keys.add(pair[0]);
    ref(a, residentIds, `${p}.a`);
    ref(b, residentIds, `${p}.b`);
    oneOf(rel.kind, among("Acquaintance", "Romance"), `${p}.kind`);
    nums(rel, ["affinity", "last", "greetReadyAt", "birthReadyAt"], p);
  });
}
