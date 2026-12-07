# 단계 A3 · 논밭 (Field)

- 그림 2장 — `field.png`(완공), `field_growing.png`(새싹). 모두 56×40px이며 알파값은 0과 255만 사용한다.
- 미리보기 — `preview_field_4x.png`. 회색·남색·녹색 배경마다 왼쪽부터 v5 집, 완공 논밭, 새싹 논밭을 배치했다.
- 생성 스크립트 — `field_v5.ps1`. 저장소 루트에서 다음 명령으로 PNG 3장을 다시 만든다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File docs/sprites/codex_v5/field_v5.ps1
```

네 줄의 흙 이랑은 v5의 깊이 방향(오른쪽 1px, 위로 2px)을 따르고, 흙덩이는 1~2px 명암으로 표현했다.
두 상태는 같은 자리에 심은 작물의 높이와 색으로 구별한다. 완공 상태에는 황금빛 이삭을, 새싹 상태에는 낮은 초록 잎을 그렸다.

PNG 크기와 알파값을 검사하고 세 배경의 4배 미리보기를 확인했다. 실제 앱 화면에서의 배치와 가독성은 미확인이다.
