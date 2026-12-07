# 단계 1 분석

- P2 배치 — `core/src/world.ts:190`의 `placeSite`는 우리 두 개의 `penHalfPx` 합에 `buildingMarginPx`를 더해 중심 간격을 검사한다. 마름모에 맞추려면 가로·세로 반폭을 정하고 마름모 외곽 간격을 검사해야 한다.
- P2 배회 — `core/src/livestock.ts:58`은 `penRoamPx` 반경의 원 안에서 목적지를 뽑는다. 마름모 내부에서 목적지를 뽑도록 바꾸고 `penHalfPx > penRoamPx`를 확인하는 TBox 검증도 새 경계에 맞춰야 한다.
- P2 렌더링 — `app/src/main.ts:155`의 `drawBuilding`은 `penHalfPx`로 정사각형을 그린다. 배치·배회와 같은 중심과 가로·세로 반폭에 맞춰 마름모를 그려야 한다.
- P1 분리 가능 — [제안] 88×88 PNG의 위에서부터 0기준 `y=44` 경계(43행과 44행 사이)로, `y=0–43`은 `pen_back`, `y=44–87`은 `pen_front`에 둔다.
  두 레이어 모두 원본 캔버스와 픽셀 위치를 유지하면 좌우 울타리가 이어지며, 뒤쪽 → 가축 → 앞쪽 순으로 그릴 수 있다.
