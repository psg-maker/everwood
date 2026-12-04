// 가축 FSM과 가축 규칙 (HLD 3절 livestock, 설계 3.7 가축·R14·R15·C9·C10)
import type { TBox } from "./ontology/tbox.ts";
import { dist, inTerritory, territoryPoint, type Animal, type Building, type Rng, type World } from "./world.ts";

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

// C9 (12-04 변경): 암수 쌍이 있는 종에서만 도축하고, 빼도 암수가 1마리 이상씩 남아야 한다.
// 이전의 '쌍이 없는 종은 허용(암3·수0)' 예외는 없앴다: 짝이 오기 전에 잡혀 번식이 한 번도 일어나지 않았다 (Headless)
// 다른 주민이 이미 도축하러 데려가는 가축은 없는 것으로 센다: 두 주민이 동시에 각자 판정하면 둘 다 통과해 쌍이 사라진다 (Runner가 잡은 경쟁 조건)
export function canSlaughter(w: World, a: Animal): boolean {
  const doomed = new Set<number>();
  for (const r of w.residents.values()) if (r.task?.action === "Slaughter" && r.task.animal !== undefined && r.task.animal !== a.id) doomed.add(r.task.animal);
  let m = 0, f = 0;
  for (const o of w.animals.values()) if (o.species === a.species && !doomed.has(o.id)) o.sex === "M" ? m++ : f++;
  if (m === 0 || f === 0) return false;
  return a.sex === "M" ? m - 1 >= 1 : f - 1 >= 1;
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
        const tx = cx + Math.cos(ang) * d, ty = cy + Math.sin(ang) * d;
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

// R14: 우리마다 같은 종 암수 ≥ 1 ∧ 자리 있음 ∧ 쿨다운 지남 → 확률로 새끼 (우리 밖은 번식 안 함)
export function breedPens(w: World, tbox: TBox, rng: Rng, time: number): Animal[] {
  const L = tbox.livestock, born: Animal[] = [];
  for (const pen of w.buildings.values()) {
    if (pen.fn !== "Enclosure" || !pen.complete || time < (pen.breedReadyAt ?? 0)) continue;
    const inside = penAnimals(w, pen.id);
    if (!inside.some((a) => a.sex === "M") || !inside.some((a) => a.sex === "F")) continue;
    // 자리 판정은 몰고 들어오는 중인 가축까지 센다 (penAccepts). 안 세면 4× 배속에서 11마리가 됐다 (Runner C10)
    if (!penAccepts(w, tbox, pen, inside[0]!.species)) continue;
    if (rng() >= L.breedChance) continue;
    born.push(newAnimal(w, tbox, rng, time, pen.x, pen.y, pen.id, inside[0]!.species));
    pen.breedReadyAt = time + L.breedCooldownSec;
  }
  return born;
}
