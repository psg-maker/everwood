// 가축 FSM과 가축 규칙 (HLD 3절 livestock, 설계 3.7 가축·R14·R15·C9·C10)
import type { TBox } from "./ontology/tbox.ts";
import { clampToScreen, dist, inTerritory, territoryPoint, type Animal, type Building, type Rng, type World } from "./world.ts";

export const penAnimals = (w: World, penId: number) => [...w.animals.values()].filter((a) => a.pen === penId);

// C10: 우리 1곳에 capacity마리, 한 종만. 지금 들어가는 중(Herd)인 가축도 자리를 차지한 것으로 센다
export function penAccepts(w: World, tbox: TBox, pen: Building, species: string): boolean {
  if (!pen.complete || pen.fn !== "Enclosure") return false;
  const kinds = penAnimals(w, pen.id).map((a) => a.species);
  for (const r of w.residents.values()) {
    const a = r.task?.action === "Herd" && r.task.building === pen.id ? w.animals.get(r.task.animal!) : undefined;
    if (a) kinds.push(a.species);
  }
  return kinds.length < tbox.buildings.get("Enclosure")!.capacity && kinds.every((s) => s === species);
}

// C9 (12-04 2차 변경, 우리 단위): 도축해도 그 우리에 같은 성별이 pairsKeptPerPen마리 이상 남아야 한다 → 우리마다 번식 쌍을 그만큼 남긴다.
// 이전 규칙(종 전체에서 암수 1마리씩)은 우리마다 쌍 하나만 남아 번식 속도가 우리 수에 묶였다 (성인 약 140명이 식량 상한, 설계 3.7.0)
// 반대 성별이 없어도 남는 수만큼은 잡을 수 있다: 한 성별로 꽉 찬 우리가 영원히 막히지 않게. 남긴 개체가 짝이 오면 번식한다
// 다른 주민이 이미 도축하러 데려가는 가축은 없는 것으로 센다: 두 주민이 동시에 각자 판정하면 둘 다 통과한다 (Runner가 잡은 경쟁 조건)
export function canSlaughter(w: World, tbox: TBox, a: Animal): boolean {
  if (a.pen === undefined) return false;
  const doomed = new Set<number>();
  for (const r of w.residents.values()) if (r.task?.action === "Slaughter" && r.task.animal !== undefined && r.task.animal !== a.id) doomed.add(r.task.animal);
  let same = 0;
  for (const o of w.animals.values()) if (o.pen === a.pen && o.sex === a.sex && !doomed.has(o.id)) same++;
  return same - 1 >= tbox.livestock.pairsKeptPerPen;
}

const rand = (rng: Rng, lo: number, hi: number) => lo + rng() * (hi - lo);

export function newAnimal(w: World, tbox: TBox, rng: Rng, time: number, x: number, y: number, pen?: number, species?: string): Animal {
  const sp = tbox.livestock.species;
  const a: Animal = {
    id: w.nextId++, species: species ?? sp[Math.floor(rng() * sp.length)]!, sex: rng() < 0.5 ? "M" : "F", // 성별 50:50 (U7)
    x, y, pen, state: "graze", tx: x, ty: y, until: time + rand(rng, tbox.livestock.stateMinSec, tbox.livestock.stateMaxSec),
  };
  w.animals.set(a.id, a);
  return a;
}

// 한 틱: 끌려가는 가축은 주민 뒤를 따르고, 나머지는 배회·풀 뜯기·쉬기를 무작위로 오간다
export function stepAnimals(w: World, tbox: TBox, rng: Rng, time: number, dt: number): void {
  const L = tbox.livestock;
  for (const a of w.animals.values()) {
    if (a.held) continue; // 마우스로 들린 가축은 커서를 따른다
    if (a.ledBy !== undefined) {
      const r = w.residents.get(a.ledBy);
      if (r && r.task?.animal === a.id) { a.x = r.x - 8; a.y = r.y + 2; continue; }
      a.ledBy = undefined; // 데려가던 주민이 행동을 바꿨다: 그 자리에 풀어 준다
    }
    if (time >= a.until) {
      const k = rng();
      a.state = k < 0.4 ? "wander" : k < 0.8 ? "graze" : "rest";
      a.until = time + rand(rng, L.stateMinSec, L.stateMaxSec);
      if (a.state === "wander") {
        const pen = a.pen !== undefined ? w.buildings.get(a.pen) : undefined;
        const [cx, cy, R] = pen ? [pen.x, pen.y, L.penRoamPx] : [a.x, a.y, L.wanderPx];
        const ang = rng() * Math.PI * 2, d = R * Math.sqrt(rng());
        // 12-05: 화면 안으로. 우리가 화면 끝에 붙으면 가축이 화면 밖으로 나가고, 몰이하는 주민이 따라 나갔다
        const { x: tx, y: ty } = clampToScreen(w, cx + Math.cos(ang) * d, cy + Math.sin(ang) * d);
        // 방목 가축도 목적지는 문명 영역 안 (3.7.1). 밖이면 이번에는 그 자리에서 풀을 뜯는다
        if (pen || inTerritory(w, tbox, tx, ty)) { a.tx = tx; a.ty = ty; } else a.state = "graze";
      }
    }
    if (a.state === "wander") {
      const d = dist(a.x, a.y, a.tx, a.ty), step = L.speedPxPerSec * dt;
      if (d <= step) { a.x = a.tx; a.y = a.ty; a.state = "graze"; }
      else { a.x += ((a.tx - a.x) * step) / d; a.y += ((a.ty - a.y) * step) / d; }
    }
  }
}

// 도축한 고기를 가져갈 화덕: 재고가 가장 적은 곳, 같으면 가까운 곳. 가장 가까운 곳에만 쌓으면 새 화덕은 늘 비어 쓸모가 없다
export function deliveryHearth(w: World, x: number, y: number): Building | undefined {
  let best: Building | undefined;
  for (const b of w.buildings.values()) {
    if (b.fn !== "Hearth" || !b.complete) continue;
    const s = b.stock ?? 0, bs = best?.stock ?? 0;
    if (!best || s < bs || (s === bs && dist(x, y, b.x, b.y) < dist(x, y, best.x, best.y))) best = b;
  }
  return best;
}

// R15: 첫 우리 완공 뒤부터 주기마다 1마리가 영역 가장자리 어딘가에서 방목 상태로 나타난다. 전체 상한 미만일 때만
export function spawnAnimal(w: World, tbox: TBox, rng: Rng, time: number): Animal | null {
  const hasPen = [...w.buildings.values()].some((b) => b.fn === "Enclosure" && b.complete);
  if (!hasPen || w.animals.size >= tbox.livestock.maxTotal) return null;
  const p = territoryPoint(w, tbox, rng, true);
  return p ? newAnimal(w, tbox, rng, time, p.x, p.y) : null;
}

// R14: 우리마다 같은 종 암수 쌍마다 ∧ 자리 있음 ∧ 쿨다운 지남 → 확률로 새끼 (우리 밖은 번식 안 함)
export function breedPens(w: World, tbox: TBox, rng: Rng, time: number): Animal[] {
  const L = tbox.livestock, born: Animal[] = [];
  for (const pen of w.buildings.values()) {
    if (pen.fn !== "Enclosure" || !pen.complete || time < (pen.breedReadyAt ?? 0)) continue;
    const inside = penAnimals(w, pen.id);
    if (!inside.some((a) => a.sex === "M") || !inside.some((a) => a.sex === "F")) continue;
    // 자리 판정은 몰고 들어오는 중인 가축까지 센다 (penAccepts). 안 세면 4× 배속에서 11마리가 됐다 (Runner C10)
    // 12-04: 암수 쌍마다 따로 판정한다 (쌍 수 = 적은 성별 수). 쿨다운은 한 마리라도 태어나면 우리 전체에
    const pairs = Math.min(inside.filter((a) => a.sex === "M").length, inside.filter((a) => a.sex === "F").length);
    let any = false;
    // 12-07: 전체 상한(maxTotal)은 번식에도 건다. 전에는 등장(R15)에만 걸려 Runner에서 181마리(상한 150)까지 늘었다
    for (let i = 0; i < pairs && w.animals.size < L.maxTotal && penAccepts(w, tbox, pen, inside[0]!.species); i++) {
      if (rng() >= L.breedChance) continue;
      born.push(newAnimal(w, tbox, rng, time, pen.x, pen.y, pen.id, inside[0]!.species));
      any = true;
    }
    if (any) pen.breedReadyAt = time + L.breedCooldownSec;
  }
  return born;
}
