# 단계 A5 · 앱 아이콘과 행동 말풍선

| 파일 | 내용 |
|---|---|
| `app_icon_1024.png` | 1024×1024. v5 관청의 시계탑과 지붕 앞에 화덕 불꽃을 배치했다. |
| `icon_act_harvest.png` | 9×9. 금빛 벼 이삭 옆에 은빛 낫을 그렸다. |
| `icon_act_cook.png` | 9×9. 청록색 밥솥 위에 김 두 줄을 올렸다. |
| `preview_icons_a5_4x.png` | 앱 아이콘의 32px 용도와 흰 말풍선 속 행동 아이콘을 4배 크기로 배치했다. |
| `icons_a5.ps1` | PNG 생성 스크립트 |
| `REPORT_stageA5.md` | 단계 보고서 |

저장소 루트에서 실행한다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File docs/sprites/codex_v5/icons/icons_a5.ps1
```

PNG 4장의 경로와 크기, 아이콘 3장의 배경 투명 픽셀과 불투명 픽셀을 확인했다. 실제 작업 표시줄에서의 32px 가독성은 미확인이다.
