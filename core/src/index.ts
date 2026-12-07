// EVERWOOD Core: 온톨로지·규칙·벡터·Utility·가축 FSM·시뮬레이션 (HLD 3절)
// 규칙: DOM·Tauri·Node API에 의존하지 않는다. tsconfig의 lib에 DOM이 없고 types가 비어 있어 컴파일 단계에서 막힌다.
// 외부 경계는 createSim / step / snapshot / command 네 개다 (HLD 2·6절).
export * from "./ontology/tbox.ts";
export { createSim, seededRng, DT, type Sim, type Snapshot, type Command, type SimOptions, type SimSave } from "./sim.ts";
export type { Resident, Building, Task, Animal } from "./world.ts";
export type { DecisionPolicy } from "./agent.ts";
