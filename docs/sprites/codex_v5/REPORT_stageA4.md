# 단계 A4 · 곳간 (Granary)

| 파일 | 내용 |
|---|---|
| `granary.png` | 완공, 문 옆 가마니 1개 |
| `granary_full.png` | 비축, 가마니 4개 |
| `granary_v5.ps1` | 원본과 비교 그림 생성 |
| `preview_granary_4x.png` | 회색·남색·녹색 바탕에 집, 곳간, 비축 곳간, 논밭 순서로 배치 |
| `REPORT_stageA4.md` | 작업 보고 |

저장소 루트에서 실행한다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File docs/sprites/codex_v5/granary_v5.ps1
```

집보다 낮은 짚지붕 아래에 통문 하나를 달고, 바닥과 땅 사이에 나무 받침이 보이게 했다. 두 상태는 문 오른쪽의 가마니 수로 구분한다.

원본은 각각 40×40px이고 미리보기는 1024×648px이다. 파일 경로와 원본의 투명 배경을 기계 검사했다. 실제 앱 배치와 지정 모델 사용 여부는 확인하지 못했다.
