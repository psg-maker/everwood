// 장기 검증: 정상 마을의 저장본을 checkSave가 한 번이라도 거부하는지 매 틱 확인한다. 오래 걸려서 CI에는 넣지 않는다.
// 저장 형식이나 규칙을 바꿨을 때 직접 돌린다: npm run soak -- <시드,시드…> <분>
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSim, loadTBox } from "../src/index.ts";
import { checkSave } from "../src/save.ts";

const tbox = loadTBox(JSON.parse(readFileSync(new URL("../tbox/semantic.json", import.meta.url), "utf8")));
const seeds = (process.argv[2] ?? "1,42").split(",").map(Number), minutes = Number(process.argv[3] ?? 60);
const screens = [{ w: 1920, h: 1040 }, { w: 1280, h: 680 }, { w: 3840, h: 2120 }];
for (const [n, seed] of seeds.entries()) {
  const screen = screens[n % screens.length]!, sim = createSim({ seed, tbox, screen });
  let checked = 0, restored = 0;
  const pick = <T,>(m: ReadonlyMap<number, T>, i: number) => [...m.values()][i % m.size];
  for (let i = 1; i <= 30 * 60 * minutes; i++) {
    sim.step();
    // 사용자가 하는 조작도 섞는다
    if (i % 997 === 0) { const r = pick(sim.snapshot().residents, i); if (r) sim.command({ type: "pick", id: r.id }); }
    if (i % 1499 === 0) { const a = pick(sim.snapshot().animals, i); if (a) sim.command({ type: "pickAnimal", id: a.id }); }
    if (i % 997 < 40) sim.command({ type: "moveTo", x: (i * 7) % screen.w, y: (i * 3) % screen.h });
    if (i % 997 === 40 || i % 1499 === 40) sim.command({ type: "drop" });
    if (i % 5003 === 0) sim.command({ type: "summonResident" });
    if (i % 5009 === 0) sim.command({ type: "summonAnimal" });
    if (i % 7001 === 0) { const r = [...sim.snapshot().residents.values()].find((x) => x.partner !== undefined); if (r) sim.command({ type: "breakup", id: r.id }); }
    const save = sim.save();
    checkSave(save, tbox);
    checked++;
    if (i % 9000 === 0) { // 5분마다: 파일로 다녀와도 같고, 이후 30틱도 같다
      sim.command({ type: "drop" });
      const text = JSON.stringify(sim.save()), a = createSim({ seed: 1, tbox, screen }), b = createSim({ seed: 2, tbox, screen });
      a.load(JSON.parse(text)); b.load(JSON.parse(text));
      assert.equal(JSON.stringify(a.save()), text);
      for (let k = 0; k < 30; k++) { a.step(); b.step(); }
      assert.equal(JSON.stringify(a.save()), JSON.stringify(b.save()));
      restored++;
    }
  }
  const s = sim.snapshot();
  console.log(`시드 ${seed} ${screen.w}x${screen.h} ${minutes}분: 저장본 ${checked}개 모두 통과, 복원 ${restored}번 일치 (주민 ${s.residents.size}, 건물 ${s.buildings.size}, 가축 ${s.animals.size}, 관계 ${s.relations.size})`);
}
