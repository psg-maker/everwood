// 관계·연애·이별·연인 인사·동거 (설계 3.7, C6, R1~R3, R13, U6). 수치는 TBox relationship
import type { TBox } from "./ontology/tbox.ts";
import { dist, relKey, type Relationship, type Resident, type Rng, type SimEvent, type World } from "./world.ts";

export const relOf = (w: World, a: number, b: number) => w.relations.get(relKey(a, b));

function ensureRel(w: World, a: number, b: number, time: number): Relationship {
  const k = relKey(a, b);
  let r = w.relations.get(k);
  if (!r) { r = { a: Math.min(a, b), b: Math.max(a, b), affinity: 0, last: time, kind: "Acquaintance", greetReadyAt: 0, birthReadyAt: 0 }; w.relations.set(k, r); }
  return r;
}

const isAdult = (r?: Resident): r is Resident => !!r && r.stage === "Adult";

// 대화 1회가 끝났을 때 (Socialize 완료). 친밀도 += 기본 × 궁합, 다혈질이 화난 채 대화하면 대신 −다툼.
// 그 뒤 친밀도 ≥ 기준이면 확률로 연애 성립 (C6: 성인 ∧ 이성 ∧ 둘 다 상대 없음 ∧ 재연애 쿨다운 지남)
export function chatted(w: World, tbox: TBox, r: Resident, o: Resident, rng: Rng, time: number, events: SimEvent[]): void {
  const R = tbox.relationship;
  const rel = ensureRel(w, r.id, o.id, time);
  const quarrel = [r, o].some((x) => x.personality === "HotTempered" && x.emotion?.kind === "Angry");
  const compat = tbox.compatibility.get(r.personality)!.get(o.personality)!;
  rel.affinity = Math.min(1, Math.max(0, rel.affinity + (quarrel ? -R.quarrelPenalty : R.affinityPerChat * compat)));
  rel.last = time;
  if (rel.kind === "Romance" || rel.affinity < R.romanceThreshold) return;
  if (!isAdult(r) || !isAdult(o) || r.sex === o.sex || r.partner !== undefined || o.partner !== undefined) return;
  if (time < r.reboundUntil || time < o.reboundUntil || rng() >= R.romanceChancePerChat) return;
  rel.kind = "Romance";
  r.partner = o.id; o.partner = r.id; // R2 양방향
  events.push({ type: "RomanceStarted", a: rel.a, b: rel.b }); // R3: 성립 순간에만 한 번
}

// 마지막 대화 이후 분당 −decayPerMin. 0이 된 아는 사이는 지운다 (기억 정리)
export function decayAffinity(w: World, tbox: TBox, dtSec: number): void {
  const d = (tbox.relationship.decayPerMin / 60) * dtSec;
  for (const [k, rel] of w.relations) {
    rel.affinity = Math.max(0, rel.affinity - d);
    if (rel.affinity === 0 && rel.kind === "Acquaintance") w.relations.delete(k);
  }
}

// 이별 공통 처리 (3.7): 연애 해제 → 한 명 퇴거 → 깨진 하트 1회 → 재연애 쿨다운. 아기는 집에 남는다 (R13)
export function breakUp(w: World, tbox: TBox, a: Resident, b: Resident, cause: "Autonomous" | "User", rng: Rng, time: number, events: SimEvent[]): void {
  const rel = relOf(w, a.id, b.id);
  if (rel) rel.kind = "Acquaintance";
  a.partner = undefined; b.partner = undefined;
  a.reboundUntil = b.reboundUntil = time + tbox.relationship.rebondCooldownSec;
  if (a.home !== undefined && a.home === b.home) (rng() < 0.5 ? a : b).home = undefined; // 퇴거한 쪽은 움막으로 (U6)
  events.push({ type: "Breakup", a: a.id, b: b.id, cause });
}

// 친밀도 < 이별 기준인 연인을 주기마다 확률로 헤어지게 한다
export function breakupCheck(w: World, tbox: TBox, rng: Rng, time: number, events: SimEvent[]): void {
  const R = tbox.relationship;
  for (const rel of [...w.relations.values()]) {
    if (rel.kind !== "Romance" || rel.affinity >= R.breakupThreshold || rng() >= R.breakupChance) continue;
    const a = w.residents.get(rel.a), b = w.residents.get(rel.b);
    if (a && b) breakUp(w, tbox, a, b, "Autonomous", rng, time, events);
  }
}

// 연인 인사 (3.7): 우연히 가까이 마주친 연인이 둘 다 걷거나 서 있으면 2초 하트. 일하는 중·강제 상태면 안 한다. 커플마다 쿨다운
const WORK = new Set(["Build", "Feed", "Herd", "Slaughter", "Childcare", "Farm"]);
const free = (r: Resident, time: number) =>
  !r.held && time >= (r.napUntil ?? 0) && time >= r.droppedUntil && time >= r.stunnedUntil && time >= r.greetUntil &&
  (!r.task || r.task.action === "Idle" || (r.task.phase === "walk" && !WORK.has(r.task.action)));
export function greetCheck(w: World, tbox: TBox, time: number): void {
  const R = tbox.relationship;
  for (const rel of w.relations.values()) {
    if (rel.kind !== "Romance" || time < rel.greetReadyAt) continue;
    const a = w.residents.get(rel.a), b = w.residents.get(rel.b);
    if (!a || !b || dist(a.x, a.y, b.x, b.y) > R.greetDistancePx || !free(a, time) || !free(b, time)) continue;
    a.greetUntil = b.greetUntil = time + R.greetDurationSec;
    rel.greetReadyAt = time + R.greetCooldownSec;
  }
}

// 동거 (U6, FR-15): 집이 없는 연인 = 움막 대기 커플
export function waitingCouples(w: World): [Resident, Resident][] {
  const out: [Resident, Resident][] = [];
  for (const rel of w.relations.values()) {
    if (rel.kind !== "Romance") continue;
    const a = w.residents.get(rel.a), b = w.residents.get(rel.b);
    if (a && b && a.home === undefined && b.home === undefined) out.push([a, b]);
  }
  return out;
}
// 비어 있는 완공 집에 대기 커플을 들인다. 부지를 세울 때 정한 주인(owners)이 있으면 그 커플이 먼저
export function moveIn(w: World): void {
  const lived = new Set<number>();
  for (const r of w.residents.values()) if (r.home !== undefined) lived.add(r.home);
  const waiting = waitingCouples(w);
  for (const b of w.buildings.values()) {
    if (b.fn !== "Dwelling" || !b.complete || lived.has(b.id) || !waiting.length) continue;
    const i = Math.max(0, waiting.findIndex(([x, y]) => b.owners?.includes(x.id) && b.owners.includes(y.id)));
    const [x, y] = waiting.splice(i, 1)[0]!;
    x.home = y.home = b.id;
    lived.add(b.id);
  }
}
