# 단계 B · 주민 질감과 행동

- `residents/resident_{male|female}_{성격색}_{태그}.png` 180장. 성인 12벌 × 아래 15개 태그. 모든 칸은 16×24px, 왼쪽부터 재생한다.
- `residents/generate_residents.ps1`, `residents/preview_residents_4x.png`, `residents/preview_residents_4x.gif`. 미리보기 행은 위부터 build, feed, carry, talk, childcare, lifted, dropped, nap 순이다.

| 태그 | 기존 → 결과 프레임 수 |
|---|---|
| build, feed, carry, talk, childcare | 4 → 6 |
| lifted | 4 → 4 |
| dropped | 3 → 5 |
| nap | 신규 2 |
| idle, rub_head, kick, pat, dust_off | 4 유지 |
| walk, sit | 각각 2, 3 유지 |

남색 바탕에서 머리와 하체가 읽히도록 머리결·치마·신발에 밝은 갈색을 쓰고 상의 주름은 기존 두 톤으로 그렸다.  
행동에는 1px 체중 이동을 넣고, 들린 발은 좌우로 번갈아 접었다.  
철푸덕은 엎어짐 → 머무름 → 팔로 짚음 → 무릎 → 기립으로, 낮잠은 옆으로 누운 가슴과 머리의 1px 호흡으로 표현했다.

저장소 루트에서 실행한다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File docs/sprites/codex_v5/residents/generate_residents.ps1
```

기계 검사에서 주민 시트 180장의 경로·규격과 각 칸의 투명 배경·불투명 픽셀을 확인했다. 앱 재생 속도와 기존 눕힘 회전을 해제한 뒤의 인게임 모습은 미확인이다.
