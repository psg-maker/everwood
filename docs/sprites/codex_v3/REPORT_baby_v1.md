# 아기 스프라이트 초안 v1 보고서

## 만든 파일과 실행 명령

파일 경로는 `docs/sprites/codex_v3/` 기준이다.

| 파일 | 내용 |
|---|---|
| `B/baby_blue.png`, `B/baby_red.png` | 파랑(Timid)·빨강(HotTempered) 60×12px 시트. 왼쪽부터 10×12px 프레임 6칸에 `baby_idle` 2장과 `baby_walk` 4장을 담았다. |
| `preview_baby_1x.png`, `preview_baby_4x.png` | 회색·남색·녹색 배경마다 B안 남성, 파란 아기, 빨간 아기, B안 여성을 같은 발높이에 세웠다. |
| `baby.ps1` | 두 벌이 공유하는 문자 격자와 동작을 추가했다. 상의 두 색은 `presentation.json`에서 읽는다. |
| `generate.ps1` | 기존 생성 명령에 아기 시트와 미리보기를 연결하고, Windows PowerShell에서 한글을 읽도록 UTF-8 BOM을 추가했다. |
| `REPORT_baby_v1.md` | 이 보고서. |

저장소 루트에서 실행한다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\docs\sprites\codex_v3\generate.ps1
```

## 확인 결과

- **1배 가독성** — 세 배경 모두 큰 머리, 성격색 몸통, 두 짧은 맨발이 구분된다. 밝은 회색에서는 맨발이 가장 옅게 보인다.
- **어른의 `childcare`와 조화** — 기존 5×4px 아기의 살구색 얼굴과 흰 포대기가 새 아기의 볼과 흰 기저귀로 이어져, 안긴 모습과 서 있는 모습이 어울린다.
- **동작과 재현성** — 발 중앙을 기준으로 대기할 때 머리와 몸통이 위아래로 1px, 걸을 때 머리가 좌우로 1px씩 움직이는 것을 픽셀 단위로 확인했다. 두 벌은 상의 두 색만 다르다. 4배 미리보기의 각 4×4칸은 원본 한 픽셀과 일치했고, 재생성한 PNG 네 장의 SHA-256도 각각 첫 실행과 같았다.

## 확인하지 못한 것

실제 앱의 투명 오버레이에서 재생할 때의 뒤뚱거리는 속도감과 바탕화면 사진 위 가독성은 확인하지 않았다.
