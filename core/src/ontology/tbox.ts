// TBox 로드와 검사 (HLD 5절). 입력은 이미 파싱된 JSON 값이다. 파일 읽기는 호출하는 쪽(app: Vite import, runner: fs)이 한다.
// 검사는 첫 오류에서 멈추지 않고 모두 모아 던진다: 데이터를 손으로 고칠 때 한 번에 다 보이게 하려고.

export const NEED_DIMS = ["rest", "appetite", "social", "home", "explore", "production", "safety"] as const;
export type Need = (typeof NEED_DIMS)[number];
export type NeedMap = Partial<Record<Need, number>>;

export interface Tuning {
  effectsSumMax: number;
  idleScore: number;
  keepBonus: number;
  distanceCost: number;
  angryTemperatureBonus: number;
  reevaluateSec: number;
  walkSpeedPxPerSec: number;
  crowdCellPx: number;
  crowdMax: number;
  buildingBumpChance: number;
  initialNeedMax: number; // 시작 주민의 시간형 욕구 n을 [0, 이 값)에서 뽑는다
  actionDurationSec: number; // 목적지 도착 후 수행 시간 기본값. 효과는 수행이 끝날 때 한 번에 준다 (총량 기준)
  reachPx: number; // 다른 주민을 따라갈 때 이 거리 안이면 도착
  napRestAt: number; // 걷는 중 휴식 원값이 이 이상이면 길에서 쓰러져 잔다 (N1)
  napSec: number;
  napRecoverPerSec: number;
  droppedSec: number; // 놓인 뒤 철푸덕 → 일어나기 시간. 이 동안 자율 행동 없음
  footprintPx: number; // 건물 점유 영역 반지름. 걷다 이 원에 들어서면 충돌 판정 (3.7.1)
  stunnedSec: number; // 충돌 연출 시간 (C2)
  emotionSec: number; // 충돌 뒤 화남·아픔 지속 기본값. 화남은 성격 angerDuration을 곱한다
  buildingSpacingPx: number; // 부모 건물에서 새 부지까지 거리. 건물끼리 최소 간격은 이 값의 절반 (점유 영역 대신)
  buildingMarginPx: number; // 우리끼리 울타리 끝 사이 최소 틈 (12-05)
  roadWidthPx: number; // 길 폭. 완공 건물과 부모 건물 사이 (12-05)
  roadSpeedMul: number; // 길 위 걷기 속도 배수
  adultsPerSpareHome: number; // 어른 이 수마다 빈 집 1채를 미리 지어 둔다 (12-05 A안)
  hearthStockMax: number; // 화덕 1곳 고기 재고 상한(인분). 넘으면 도축하지 않는다 (12-05)
  personalSpacePx: number; // 서 있는 주민끼리 이 거리보다 가까우면 민다 (12-05)
  buildersPerSite: number; // 짓는 중인 부지 하나에 붙는 주민 수 상한 (12-05)
  maxConcurrentSites: number; // 동시에 짓는 부지 수 상한 (U8)
  eatMinAppetite: number; // 식욕이 이 값 이상일 때만 Eat을 할 수 있다 (덜 배고플 때 1인분을 통째로 먹는 낭비 방지)
  housingSpacingPx: number; // 집끼리 간격 (다닥다닥 배치, 다른 건물과는 buildingSpacingPx 기준)
  residentsPerHearth: number;
  residentsPerButchery: number; // 성인 수가 도축 건물 수 × 이 값을 넘으면 도축 건물을 더 짓는다 (도축 처리량 병목) // 성인 수가 화덕 수 × 이 값을 넘으면 화덕을 더 짓는다 (화덕 접근 병목)
  adultsPerField: number; // [제안 12-07] 성인 이 값마다 논밭 1곳
  maxFields: number; // 논밭 수 상한
  fieldGrowSec: number; // 논밭이 익는 시간
  fieldYieldPerLevel: number; // 수확량 = 단계 × 이 값 (쌀 인분)
  fieldHarvestsPerLevel: number; // 수확 이 횟수마다 한 단계 커진다
  fieldMaxLevel: number;
  fieldsPerGranary: number; // 논밭 이 수마다 곳간 1곳
  granaryMax: number; // 곳간 1곳 쌀 상한
  cookBatch: number; // 밥 짓기 1번 = 쌀 이만큼 → 밥 이만큼
  branchAngleDeg: Record<string, number>; // 마인드맵 가지 방향. 0 = 오른쪽, 90 = 아래 (화면 좌표)
  baseRisePerSec: NeedMap;
  safety: { collision: number; lifted: number; calmPerSec: number };
  moveDrainPer100px: NeedMap;
}
export interface PersonalityType {
  id: string;
  riseRate: NeedMap; // 기본 상승 속도에 곱하는 배율. 없는 차원은 1
  safetyCalm: number;
  angerDuration: number;
  costCoef: { distance: number; keep: number };
  temperature: number;
}
export interface ActionType {
  id: string;
  needsBuilding: boolean;
  effects?: NeedMap; // 건물 없이 하는 행동의 효과. 건물 행동은 BuildingFunction.affords에 있다 (R12)
  drainPerSec?: NeedMap;
  durationSec?: number; // 없으면 tuning.actionDurationSec. 0이면 도착 즉시 끝난다
}
export interface BuildingFunction {
  id: string;
  territoryRadius: number; // 문명 영역에 더하는 원의 반경(px). 영역 = 완공 건물 원들의 합
  capacity: number;
  workRequired: number;
  affords: Record<string, NeedMap>;
  buildBonusForOwner?: NeedMap;
  branch: string; // 마인드맵 가지 (U8). root = 움막, center = 움막에 바로 붙음
}
export interface LivestockRules {
  species: string[];
  meatYield: number;
  breedIntervalSec: number;
  breedChance: number;
  breedCooldownSec: number;
  adultsPerExtraPen: number; // 종마다 우리 1곳 + 어른 이 수마다 1곳 더 (12-05)
  pairsKeptPerPen: number; // C9: 우리마다 암수 각각 이만큼은 도축하지 않고 남긴다 = 번식 쌍 수
  spawnIntervalSec: number;
  maxTotal: number;
  firstPenPopulation: number;
  speedPxPerSec: number; // 가축 걷기 속도
  stateMinSec: number; // FSM 상태(배회·풀 뜯기·쉬기) 하나의 지속 시간 범위
  stateMaxSec: number;
  wanderPx: number; // 방목 가축이 한 번에 걷는 최대 거리
  penRoamPx: number; // 우리 안 가축이 우리 중심에서 벗어나는 최대 거리
  penHalfPx: number; // 우리 울타리 반폭 (정사각). 배치 간격(placeSite)과 앱 그림이 함께 쓴다. penRoamPx보다 커야 가축이 울타리 안에 있다
  maxPens: number; // 우리 수 상한 (12-07 결정 13)
}
export interface RelationshipRules {
  affinityPerChat: number;
  partnerWeightPerAffinity: number;
  decayPerMin: number;
  quarrelPenalty: number;
  romanceThreshold: number;
  romanceChancePerChat: number;
  breakupThreshold: number;
  breakupCheckSec: number;
  breakupChance: number;
  rebondCooldownSec: number;
  greetDistancePx: number; // 연인 인사: 우연히 이 거리 안으로 마주치면 2초 하트 (FR-14와 별개)
  greetDurationSec: number;
  greetCooldownSec: number;
  inviteSec: number; // GoHomeTogether 초대가 유효한 시간 (3.7 출생: 한쪽이 고르면 상대 귀가 점수를 올린다)
  inviteBonus: number; // 초대받은 동안 상대의 GoHomeTogether 점수에 더하는 값
}
export interface LifeTimeRules {
  adultLifespanSec: number;
  lifespanJitter: number; // 개인차 ±비율
}
export interface BirthRules {
  checkSec: number;
  chancePerAffinity: number;
  cooldownSec: number;
}
export interface PopulationRules {
  babyToAdultSec: number; // R10 T. 아기는 FSM, 성인이 되면 Utility로 전환
  max: number;
  initial: number;
  spawnIntervalSec: number;
  minSexRatio: number;
  maxDwellings: number;
  babyRoamPx: number; // 아기는 집(없으면 움막) 중심에서 이 거리 안만 다닌다 (C14)
  babySpeedPxPerSec: number;
}
export interface TBox {
  tuning: Tuning;
  personalities: ReadonlyMap<string, PersonalityType>;
  compatibility: ReadonlyMap<string, ReadonlyMap<string, number>>;
  actions: ReadonlyMap<string, ActionType>;
  buildings: ReadonlyMap<string, BuildingFunction>;
  buildEffects: NeedMap;
  livestock: LivestockRules;
  relationship: RelationshipRules;
  lifeTime: LifeTimeRules;
  birth: BirthRules;
  population: PopulationRules;
}

export class TBoxError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`TBox 검사 실패 ${problems.length}건:\n- ${problems.join("\n- ")}`);
    this.problems = problems;
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const idOf = (v: unknown, i: number) => (isObj(v) && typeof v.id === "string" ? v.id : `#${i}`);

export function loadTBox(raw: unknown): TBox {
  const errs: string[] = [];
  const err = (path: string, msg: string) => errs.push(`${path}: ${msg}`);

  // 허용한 키만 받는다. 표시용 키(color, label 등)가 섞이면 여기서 걸린다 (C8). `_`로 시작하는 키는 주석.
  const obj = (v: unknown, path: string, keys: string[], optional: string[] = []): Obj => {
    if (!isObj(v)) { err(path, "객체가 아님"); return {}; }
    for (const k of Object.keys(v)) {
      if (!k.startsWith("_") && !keys.includes(k) && !optional.includes(k)) err(path, `알 수 없는 키 '${k}'`);
    }
    for (const k of keys) if (!(k in v)) err(path, `필수 키 '${k}' 없음`);
    return v;
  };
  const num = (v: unknown, path: string, min = 0, max = Infinity): number => {
    if (typeof v !== "number" || !Number.isFinite(v)) { err(path, "숫자가 아님"); return 0; }
    if (v < min || v > max) err(path, `범위 밖 (${v}, 허용 ${min}~${max})`);
    return v;
  };
  const needMap = (v: unknown, path: string): NeedMap => {
    const o = obj(v, path, [], [...NEED_DIMS]);
    const out: NeedMap = {};
    for (const d of NEED_DIMS) if (d in o) out[d] = num(o[d], `${path}.${d}`);
    return out;
  };
  const sum = (m: NeedMap) => Object.values(m).reduce((a, b) => a + (b ?? 0), 0);
  const uniqueIds = <T extends { id: string }>(list: T[], path: string): Map<string, T> => {
    const m = new Map<string, T>();
    for (const x of list) {
      if (m.has(x.id)) err(path, `id 중복 '${x.id}'`);
      m.set(x.id, x);
    }
    return m;
  };
  const list = (v: unknown, path: string): unknown[] => {
    if (!Array.isArray(v)) { err(path, "배열이 아님"); return []; }
    return v;
  };

  const root = obj(raw, "root", ["needs", "tuning", "personalities", "compatibility", "actions", "buildings", "buildEffects", "livestock", "relationship", "lifeTime", "birth", "population"]);

  // 차원은 코드(NEED_DIMS)와 데이터가 같은 순서로 일치해야 한다. 벡터 칸이 어긋나면 모든 계산이 조용히 틀어지기 때문.
  const needs = list(root.needs, "needs");
  if (needs.join() !== NEED_DIMS.join()) err("needs", `코드의 차원 [${NEED_DIMS.join(", ")}]과 다름`);

  const t = obj(root.tuning, "tuning", ["effectsSumMax", "idleScore", "keepBonus", "distanceCost", "angryTemperatureBonus", "reevaluateSec", "walkSpeedPxPerSec", "crowdCellPx", "crowdMax", "buildingBumpChance", "initialNeedMax", "actionDurationSec", "reachPx", "droppedSec", "napRestAt", "napSec", "napRecoverPerSec", "footprintPx", "stunnedSec", "emotionSec", "buildingSpacingPx", "housingSpacingPx", "maxConcurrentSites", "buildersPerSite", "personalSpacePx", "hearthStockMax", "buildingMarginPx", "roadWidthPx", "roadSpeedMul", "adultsPerSpareHome", "eatMinAppetite", "residentsPerHearth", "residentsPerButchery", "adultsPerField", "maxFields", "fieldGrowSec", "fieldYieldPerLevel", "fieldHarvestsPerLevel", "fieldMaxLevel", "fieldsPerGranary", "granaryMax", "cookBatch", "branchAngleDeg", "baseRisePerSec", "safety", "moveDrainPer100px"]);
  const s = obj(t.safety, "tuning.safety", ["collision", "lifted", "calmPerSec"]);
  const tuning: Tuning = {
    effectsSumMax: num(t.effectsSumMax, "tuning.effectsSumMax", 0.0001),
    idleScore: num(t.idleScore, "tuning.idleScore"),
    keepBonus: num(t.keepBonus, "tuning.keepBonus"),
    distanceCost: num(t.distanceCost, "tuning.distanceCost"),
    angryTemperatureBonus: num(t.angryTemperatureBonus, "tuning.angryTemperatureBonus"),
    reevaluateSec: num(t.reevaluateSec, "tuning.reevaluateSec", 0.0001),
    walkSpeedPxPerSec: num(t.walkSpeedPxPerSec, "tuning.walkSpeedPxPerSec", 0.0001),
    crowdCellPx: num(t.crowdCellPx, "tuning.crowdCellPx", 1),
    crowdMax: num(t.crowdMax, "tuning.crowdMax", 1),
    buildingBumpChance: num(t.buildingBumpChance, "tuning.buildingBumpChance", 0, 1),
    initialNeedMax: num(t.initialNeedMax, "tuning.initialNeedMax", 0, 1),
    actionDurationSec: num(t.actionDurationSec, "tuning.actionDurationSec"),
    reachPx: num(t.reachPx, "tuning.reachPx", 1),
    droppedSec: num(t.droppedSec, "tuning.droppedSec"),
    napRestAt: num(t.napRestAt, "tuning.napRestAt"),
    napSec: num(t.napSec, "tuning.napSec"),
    napRecoverPerSec: num(t.napRecoverPerSec, "tuning.napRecoverPerSec"),
    footprintPx: num(t.footprintPx, "tuning.footprintPx", 1),
    stunnedSec: num(t.stunnedSec, "tuning.stunnedSec"),
    emotionSec: num(t.emotionSec, "tuning.emotionSec"),
    buildingSpacingPx: num(t.buildingSpacingPx, "tuning.buildingSpacingPx", 1),
    maxConcurrentSites: num(t.maxConcurrentSites, "tuning.maxConcurrentSites", 1),
    buildersPerSite: num(t.buildersPerSite, "tuning.buildersPerSite", 1),
    personalSpacePx: num(t.personalSpacePx, "tuning.personalSpacePx", 1),
    hearthStockMax: num(t.hearthStockMax, "tuning.hearthStockMax", 1),
    buildingMarginPx: num(t.buildingMarginPx, "tuning.buildingMarginPx", 0),
    roadWidthPx: num(t.roadWidthPx, "tuning.roadWidthPx", 1),
    roadSpeedMul: num(t.roadSpeedMul, "tuning.roadSpeedMul", 1),
    adultsPerSpareHome: num(t.adultsPerSpareHome, "tuning.adultsPerSpareHome", 1),
    eatMinAppetite: num(t.eatMinAppetite, "tuning.eatMinAppetite", 0, 1),
    housingSpacingPx: num(t.housingSpacingPx, "tuning.housingSpacingPx", 1),
    residentsPerButchery: num(t.residentsPerButchery, "tuning.residentsPerButchery", 1),
    adultsPerField: num(t.adultsPerField, "tuning.adultsPerField", 1),
    maxFields: num(t.maxFields, "tuning.maxFields", 0),
    fieldGrowSec: num(t.fieldGrowSec, "tuning.fieldGrowSec", 1),
    fieldYieldPerLevel: num(t.fieldYieldPerLevel, "tuning.fieldYieldPerLevel", 1),
    fieldHarvestsPerLevel: num(t.fieldHarvestsPerLevel, "tuning.fieldHarvestsPerLevel", 1),
    fieldMaxLevel: num(t.fieldMaxLevel, "tuning.fieldMaxLevel", 1),
    fieldsPerGranary: num(t.fieldsPerGranary, "tuning.fieldsPerGranary", 1),
    granaryMax: num(t.granaryMax, "tuning.granaryMax", 1),
    cookBatch: num(t.cookBatch, "tuning.cookBatch", 1),
    residentsPerHearth: num(t.residentsPerHearth, "tuning.residentsPerHearth", 1),
    branchAngleDeg: Object.fromEntries(Object.entries(isObj(t.branchAngleDeg) ? t.branchAngleDeg : (err("tuning.branchAngleDeg", "객체가 아님"), {})).filter(([k]) => !k.startsWith("_")).map(([k, v]) => [k, num(v, `tuning.branchAngleDeg.${k}`, -360, 360)])),
    baseRisePerSec: needMap(t.baseRisePerSec, "tuning.baseRisePerSec"),
    safety: {
      collision: num(s.collision, "tuning.safety.collision", 0, 1),
      lifted: num(s.lifted, "tuning.safety.lifted", 0, 1),
      calmPerSec: num(s.calmPerSec, "tuning.safety.calmPerSec"),
    },
    moveDrainPer100px: needMap(t.moveDrainPer100px, "tuning.moveDrainPer100px"),
  };
  if (tuning.baseRisePerSec.safety !== undefined) err("tuning.baseRisePerSec.safety", "안전은 사건형이라 시간 상승이 없어야 함");
  // effects 합 상한 검사 (4절): 약한 효과를 데이터로 부풀리는 것을 막는다
  const capCheck = (m: NeedMap, path: string) => {
    if (sum(m) > tuning.effectsSumMax + 1e-9) err(path, `effects 합 ${sum(m).toFixed(2)} > 상한 ${tuning.effectsSumMax}`);
  };

  const personalities = uniqueIds(
    list(root.personalities, "personalities").map((v, i): PersonalityType => {
      const p = `personalities.${idOf(v, i)}`; // 오류 위치를 번호가 아니라 id로 보여 준다
      const o = obj(v, p, ["id", "riseRate", "safetyCalm", "angerDuration", "costCoef", "temperature"]);
      const c = obj(o.costCoef, `${p}.costCoef`, ["distance", "keep"]);
      return {
        id: String(o.id),
        riseRate: needMap(o.riseRate, `${p}.riseRate`),
        safetyCalm: num(o.safetyCalm, `${p}.safetyCalm`, 0.0001),
        angerDuration: num(o.angerDuration, `${p}.angerDuration`, 0.0001),
        costCoef: { distance: num(c.distance, `${p}.costCoef.distance`), keep: num(c.keep, `${p}.costCoef.keep`) },
        temperature: num(o.temperature, `${p}.temperature`, 0.0001, 1), // 0이면 softmax에서 0으로 나눈다
      };
    }),
    "personalities",
  );

  // 궁합은 모든 성격 쌍이 있고 대칭이어야 한다 (3.7)
  const compatRaw = obj(root.compatibility, "compatibility", [...personalities.keys()]);
  const compatibility = new Map<string, Map<string, number>>();
  for (const a of personalities.keys()) {
    const row = obj(compatRaw[a], `compatibility.${a}`, [...personalities.keys()]);
    compatibility.set(a, new Map([...personalities.keys()].map((b) => [b, num(row[b], `compatibility.${a}.${b}`)] as const)));
  }
  for (const a of personalities.keys())
    for (const b of personalities.keys())
      if (a < b && compatibility.get(a)?.get(b) !== compatibility.get(b)?.get(a)) err(`compatibility.${a}.${b}`, `대칭 아님 (${b}.${a}와 다름)`);

  const actions = uniqueIds(
    list(root.actions, "actions").map((v, i): ActionType => {
      const p = `actions.${idOf(v, i)}`; // 오류 위치를 번호가 아니라 id로 보여 준다
      const o = obj(v, p, ["id", "needsBuilding"], ["effects", "drainPerSec", "durationSec"]);
      const a: ActionType = { id: String(o.id), needsBuilding: o.needsBuilding === true };
      if (typeof o.needsBuilding !== "boolean") err(`${p}.needsBuilding`, "true/false가 아님");
      if (o.effects !== undefined) { a.effects = needMap(o.effects, `${p}.effects`); capCheck(a.effects, `${p}.effects`); }
      if (o.drainPerSec !== undefined) a.drainPerSec = needMap(o.drainPerSec, `${p}.drainPerSec`);
      if (o.durationSec !== undefined) a.durationSec = num(o.durationSec, `${p}.durationSec`);
      if (a.needsBuilding && a.effects) err(p, `'${a.id}'은 건물 행동이라 효과는 buildings.affords에 둬야 함`);
      return a;
    }),
    "actions",
  );

  const buildings = uniqueIds(
    list(root.buildings, "buildings").map((v, i): BuildingFunction => {
      const p = `buildings.${idOf(v, i)}`; // 오류 위치를 번호가 아니라 id로 보여 준다
      const o = obj(v, p, ["id", "territoryRadius", "capacity", "workRequired", "affords", "branch"], ["buildBonusForOwner"]);
      const affordsRaw = isObj(o.affords) ? o.affords : (err(`${p}.affords`, "객체가 아님"), {});
      const affords: Record<string, NeedMap> = {};
      for (const [act, eff] of Object.entries(affordsRaw)) {
        if (act.startsWith("_")) continue;
        const ap = `${p}.affords.${act}`;
        const action = actions.get(act);
        if (!action) err(ap, `없는 행동 '${act}'`);
        else if (!action.needsBuilding) err(ap, `'${act}'은 건물 없이 하는 행동`);
        affords[act] = needMap(eff, ap);
        capCheck(affords[act], ap);
      }
      const b: BuildingFunction = {
        id: String(o.id),
        territoryRadius: num(o.territoryRadius, `${p}.territoryRadius`, 1),
        capacity: num(o.capacity, `${p}.capacity`, 1),
        workRequired: num(o.workRequired, `${p}.workRequired`),
        affords,
        branch: String(o.branch),
      };
      if (o.buildBonusForOwner !== undefined) b.buildBonusForOwner = needMap(o.buildBonusForOwner, `${p}.buildBonusForOwner`);
      return b;
    }),
    "buildings",
  );

  // 건물 행동은 그 행동을 제공하는 건물이 하나 이상 있어야 후보가 될 수 있다
  for (const a of actions.values()) {
    // Build는 완공 건물이 아니라 건설 부지에서 하고, 효과는 buildEffects에서 온다
    if (a.needsBuilding && a.id !== "Build" && ![...buildings.values()].some((b) => a.id in b.affords)) err(`actions.${a.id}`, "제공하는 건물이 없음");
    if (!a.needsBuilding && !a.effects && a.id !== "Idle") err(`actions.${a.id}`, "효과가 없음");
  }

  // 움막(root)이 아닌 건물의 가지는 방향이 정해져 있어야 부지를 놓을 수 있다
  for (const b of buildings.values())
    if (b.branch !== "root" && !(b.branch in tuning.branchAngleDeg)) err(`buildings.${b.id}.branch`, `tuning.branchAngleDeg에 '${b.branch}' 방향이 없음`);
  const buildEffects = needMap(root.buildEffects, "buildEffects");
  for (const b of buildings.values()) capCheck(sumMaps(buildEffects, b.buildBonusForOwner ?? {}), `Build(${b.id}, 자기 건물)`);

  const l = obj(root.livestock, "livestock", ["species", "meatYield", "breedIntervalSec", "breedChance", "breedCooldownSec", "pairsKeptPerPen", "adultsPerExtraPen", "spawnIntervalSec", "maxTotal", "firstPenPopulation", "speedPxPerSec", "stateMinSec", "stateMaxSec", "wanderPx", "penRoamPx", "penHalfPx", "maxPens"]);
  const livestock: LivestockRules = {
    species: list(l.species, "livestock.species").map(String),
    meatYield: num(l.meatYield, "livestock.meatYield", 1),
    breedIntervalSec: num(l.breedIntervalSec, "livestock.breedIntervalSec", 0.0001),
    breedChance: num(l.breedChance, "livestock.breedChance", 0, 1),
    breedCooldownSec: num(l.breedCooldownSec, "livestock.breedCooldownSec"),
    pairsKeptPerPen: num(l.pairsKeptPerPen, "livestock.pairsKeptPerPen", 1),
    adultsPerExtraPen: num(l.adultsPerExtraPen, "livestock.adultsPerExtraPen", 1),
    spawnIntervalSec: num(l.spawnIntervalSec, "livestock.spawnIntervalSec", 0.0001),
    maxTotal: num(l.maxTotal, "livestock.maxTotal", 1),
    firstPenPopulation: num(l.firstPenPopulation, "livestock.firstPenPopulation", 1),
    speedPxPerSec: num(l.speedPxPerSec, "livestock.speedPxPerSec", 0.0001),
    stateMinSec: num(l.stateMinSec, "livestock.stateMinSec", 0.0001),
    stateMaxSec: num(l.stateMaxSec, "livestock.stateMaxSec", 0.0001),
    wanderPx: num(l.wanderPx, "livestock.wanderPx", 1),
    penRoamPx: num(l.penRoamPx, "livestock.penRoamPx", 1),
    penHalfPx: num(l.penHalfPx, "livestock.penHalfPx", 1),
    maxPens: num(l.maxPens, "livestock.maxPens", 1),
  };

  const r = obj(root.relationship, "relationship", ["affinityPerChat", "partnerWeightPerAffinity", "decayPerMin", "quarrelPenalty", "romanceThreshold", "romanceChancePerChat", "breakupThreshold", "breakupCheckSec", "breakupChance", "rebondCooldownSec", "greetDistancePx", "greetDurationSec", "greetCooldownSec", "inviteSec", "inviteBonus"]);
  const relationship: RelationshipRules = {
    affinityPerChat: num(r.affinityPerChat, "relationship.affinityPerChat", 0, 1),
    partnerWeightPerAffinity: num(r.partnerWeightPerAffinity, "relationship.partnerWeightPerAffinity"),
    decayPerMin: num(r.decayPerMin, "relationship.decayPerMin", 0, 1),
    quarrelPenalty: num(r.quarrelPenalty, "relationship.quarrelPenalty", 0, 1),
    romanceThreshold: num(r.romanceThreshold, "relationship.romanceThreshold", 0, 1),
    romanceChancePerChat: num(r.romanceChancePerChat, "relationship.romanceChancePerChat", 0, 1),
    breakupThreshold: num(r.breakupThreshold, "relationship.breakupThreshold", 0, 1),
    breakupCheckSec: num(r.breakupCheckSec, "relationship.breakupCheckSec", 0.0001),
    breakupChance: num(r.breakupChance, "relationship.breakupChance", 0, 1),
    rebondCooldownSec: num(r.rebondCooldownSec, "relationship.rebondCooldownSec"),
    greetDistancePx: num(r.greetDistancePx, "relationship.greetDistancePx", 1),
    greetDurationSec: num(r.greetDurationSec, "relationship.greetDurationSec", 0.0001),
    greetCooldownSec: num(r.greetCooldownSec, "relationship.greetCooldownSec"),
    inviteSec: num(r.inviteSec, "relationship.inviteSec"),
    inviteBonus: num(r.inviteBonus, "relationship.inviteBonus"),
  };
  // 성립 기준이 이별 기준보다 충분히 높아야 사귀었다 헤어졌다를 반복하지 않는다 (3.7 히스테리시스)
  if (livestock.stateMinSec > livestock.stateMaxSec) err("livestock", "stateMinSec > stateMaxSec");
  if (relationship.breakupThreshold >= relationship.romanceThreshold) err("relationship", "이별 기준이 연애 기준 이상");

  const lt = obj(root.lifeTime, "lifeTime", ["adultLifespanSec", "lifespanJitter"]);
  const lifeTime: LifeTimeRules = {
    adultLifespanSec: num(lt.adultLifespanSec, "lifeTime.adultLifespanSec", 1),
    lifespanJitter: num(lt.lifespanJitter, "lifeTime.lifespanJitter", 0, 0.99),
  };

  const bt = obj(root.birth, "birth", ["checkSec", "chancePerAffinity", "cooldownSec"]);
  const birth: BirthRules = {
    checkSec: num(bt.checkSec, "birth.checkSec", 0.0001),
    chancePerAffinity: num(bt.chancePerAffinity, "birth.chancePerAffinity", 0, 1),
    cooldownSec: num(bt.cooldownSec, "birth.cooldownSec"),
  };

  const q = obj(root.population, "population", ["babyToAdultSec", "max", "initial", "spawnIntervalSec", "minSexRatio", "maxDwellings", "babyRoamPx", "babySpeedPxPerSec"]);
  const population: PopulationRules = {
    babyToAdultSec: num(q.babyToAdultSec, "population.babyToAdultSec", 0.0001),
    max: num(q.max, "population.max", 1),
    initial: num(q.initial, "population.initial", 0),
    spawnIntervalSec: num(q.spawnIntervalSec, "population.spawnIntervalSec", 0.0001),
    minSexRatio: num(q.minSexRatio, "population.minSexRatio", 0, 0.5),
    maxDwellings: num(q.maxDwellings, "population.maxDwellings", 0),
    babyRoamPx: num(q.babyRoamPx, "population.babyRoamPx", 1),
    babySpeedPxPerSec: num(q.babySpeedPxPerSec, "population.babySpeedPxPerSec", 0.0001),
  };
  if (population.initial > population.max) err("population.initial", "max보다 큼");
  if (livestock.penHalfPx <= livestock.penRoamPx) err("livestock.penHalfPx", "penRoamPx 이하: 가축이 울타리 밖으로 나간다");

  if (errs.length) throw new TBoxError(errs);
  return { tuning, personalities, compatibility, actions, buildings, buildEffects, livestock, relationship, lifeTime, birth, population };
}

function sumMaps(a: NeedMap, b: NeedMap): NeedMap {
  const out: NeedMap = { ...a };
  for (const d of NEED_DIMS) if (b[d] !== undefined) out[d] = (out[d] ?? 0) + b[d]!;
  return out;
}
