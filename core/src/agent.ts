// 욕구와 행동 선택 (HLD 3절 agent, 설계 4절). 후보는 rules가 거른 것만 받는다.
import { NEED_DIMS, type NeedMap, type TBox } from "./ontology/tbox.ts";
import type { Candidate } from "./rules.ts";
import type { Resident, Rng, World } from "./world.ts";

const SAFETY = NEED_DIMS.indexOf("safety");
const REST = NEED_DIMS.indexOf("rest");
const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);

// 시간형 차원은 기본 속도 × 성격 배율 + 수행 중 행동의 drain + 이동 drain만큼 오른다. 안전은 사건형이라 진정만 한다
export function riseNeeds(tbox: TBox, r: Resident, dt: number, movedPx: number): void {
  const { baseRisePerSec, moveDrainPer100px, safety } = tbox.tuning;
  const p = tbox.personalities.get(r.personality)!;
  const drain = r.task?.phase === "perform" ? tbox.actions.get(r.task.action)?.drainPerSec : undefined;
  NEED_DIMS.forEach((d, i) => {
    if (i === SAFETY) {
      r.needs[i] = clamp01(r.needs[i]! - safety.calmPerSec * p.safetyCalm * dt);
      return;
    }
    const rise = (baseRisePerSec[d] ?? 0) * (p.riseRate[d] ?? 1) * dt + (drain?.[d] ?? 0) * dt + ((moveDrainPer100px[d] ?? 0) * movedPx) / 100;
    r.needs[i] = clamp01(r.needs[i]! + rise);
  });
}

export function applyEffects(r: Resident, effects: NeedMap): void {
  NEED_DIMS.forEach((d, i) => { r.needs[i] = clamp01(r.needs[i]! - (effects[d] ?? 0)); });
}

// U = s·a − c거리(성격) × (1 + s휴식) × d + [현재 행동이면] b유지(성격),  s = n²,  d = 직선거리 ÷ 화면 대각선
export function utility(tbox: TBox, w: World, r: Resident, c: Candidate, isCurrent: boolean): number {
  const p = tbox.personalities.get(r.personality)!;
  const s = r.needs.map((n) => n * n);
  let dot = 0;
  NEED_DIMS.forEach((d, i) => { dot += s[i]! * (c.effects[d] ?? 0); });
  const d = Math.hypot(c.x - r.x, c.y - r.y) / Math.hypot(w.screen.w, w.screen.h);
  const cost = tbox.tuning.distanceCost * p.costCoef.distance * (1 + s[REST]!) * d;
  return dot - cost + (isCurrent ? tbox.tuning.keepBonus * p.costCoef.keep : 0) + (c.bonus ?? 0);
}

// 규칙으로 온도 보정: 겁 많음 ∧ 안전 n > 0.8 → 0 (가장 급한 것만), 화남 → +0.05
export function temperature(tbox: TBox, r: Resident): number {
  if (r.personality === "Timid" && r.needs[SAFETY]! > 0.8) return 0;
  return tbox.personalities.get(r.personality)!.temperature + (r.emotion?.kind === "Angry" ? tbox.tuning.angryTemperatureBonus : 0);
}

// §09 비교 실험 교체 지점 (HLD 8절). 고른 후보의 번호를 돌려준다
export interface DecisionPolicy {
  choose(utils: number[], temperature: number, rng: Rng): number;
}

// 온도 softmax. T = 0이면 최댓값(같으면 앞쪽)
export const utilityPolicy: DecisionPolicy = {
  choose(utils, T, rng) {
    const max = Math.max(...utils);
    if (T === 0) return utils.indexOf(max);
    const ws = utils.map((u) => Math.exp((u - max) / T)); // max를 빼서 exp 넘침을 막는다
    let x = rng() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < ws.length; i++) if ((x -= ws[i]!) < 0) return i;
    return ws.length - 1;
  },
};
