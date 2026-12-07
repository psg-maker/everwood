# 단계 A2 작업 보고

- 관청은 `hut.png`로 갱신하고 원본을 `hut_old.png`에 보관했다. 지붕 옆선에 본체와 같은 깊이(오른쪽 5px, 위 10px)를 적용하고 측면 처마를 2px로 줄였다. 시계탑과 슬레이트 질감을 유지했다.
- 행동 아이콘은 B안 색으로 그렸다. 운반은 고기를 아래에서 받친 손으로 표현했다.
- 아이콘 파일은 `icons/act_{name}.png`이며 이름은 build, eat, rest, talk, explore, herd, feed, carry, home, childcare, shelter, near, graze다. `icons/preview_icons_4x.png`에 세 배경과 흰 말풍선을 담았다.

저장소 루트에서 사용하는 재생성 명령

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File docs/sprites/codex_v5/buildings_v5.ps1 -HallOnly
powershell -NoProfile -ExecutionPolicy Bypass -File docs/sprites/codex_v5/icons/actions.ps1
```

관청 72×64px, 아이콘 13종 각 9×9px, 아이콘 알파값 0·255를 검사했다. 실제 앱에서의 배치와 가독성은 미확인이다.
