# 단계 2 · 가축, 우리, 건물 제작

## 만든 파일

| 파일 | 내용 |
|---|---|
| `livestock_cow.png`, `livestock_pig.png`, `livestock_chicken.png` | 종별 가로 시트. 왼쪽부터 `idle` 1칸, `walk` 2칸, `graze` 2칸, `rest` 1칸 |
| `pen_back.png`, `pen_front.png` | P1 울타리의 뒤·앞 레이어. 각 88×88px |
| `butchery.png` | 도축 건물 |
| `hut.png`, `house.png`, `site.png` | 관청, 집, 건축 부지 |
| `hearth_0.png`, `hearth_1.png`, `hearth_2.png` | 화덕 3단계 |
| `preview_livestock_1x.png`, `preview_livestock_4x.png` | 세 배경에 가축 3종의 6프레임, 우리 장면, 도축 건물 배치 |
| `preview_buildings_1x.png`, `preview_buildings_4x.png` | 세 배경에 건물과 우리를 96px 간격으로 배치. 화덕은 배경별로 한 단계씩 표시 |
| `animals_v4.ps1`, `buildings_v4.ps1`, `generate_v4.ps1` | 가축·건물 생성 스크립트와 실행 스크립트 |
| `REPORT_stage2.md` | 단계 2 보고서 |

## 실행 명령

저장소 루트에서 실행한다. 우리 레이어 생성에는 같은 폴더에 있는 단계 1의 `pen_P1.png`가 필요하다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\docs\sprites\codex_v4\generate_v4.ps1
```

위 명령으로 PNG 생성을 완료했다. 가축·건물 생성 스크립트를 개별 실행할 때는 별도 임시 폴더에도 테스트용 PNG를 생성했다.

## 디자인 판단

1. 가축은 오른쪽을 향하고, 먹이 동작은 머리를 내리는 높이로, 휴식은 몸통이 낮아지는 실루엣으로 표현했다.
2. P1 울타리는 원본 픽셀 좌표를 유지한 채 위·아래 44px씩 나누고, 미리보기에서 가축을 두 레이어 사이에 배치했다.
3. 건물 깊이는 오른쪽 1px, 위쪽 2px 단위로 표현했다. 관청은 시계탑과 넓은 계단, 집은 박공지붕, 도축 건물은 세로 환기구와 넓은 작업 입구로 구분했다.

## 모델과 사용량

| 작업 | 모델 | 추론 강도 | `/usage` 토큰 수 |
|---|---|---|---|
| 픽셀 그림, 생성 스크립트, 미리보기 | GPT-6.2 Astra | 미확인 | 미확인 |
| 단계 2 보고서 | GPT-6.2 Sol | 미확인 | 미확인 |

## 확인하지 못한 항목

- 현재 셸에서 Codex CLI를 실행할 수 없어 `/usage`를 확인하지 못했다.
- 세 배경에서 1배율로 봤을 때 가축 종과 동작이 구분되는지, 집과 관청이 지붕 실루엣으로 구분되는지는 단계 3 검수 항목이다.
