# EVERWOOD 건물 시점 레퍼런스 v1

바탕화면 오버레이 1배 기준으로 집은 폭 32–48px, 관청(MainBuilding)은 48–56px이다. 폭 48px에서 겹치므로 외곽과 정면의 큰 형태만으로도 구별할 수 있는 조합을 우선한다.
목표인 30–45°는 위에서 내려다보는 인상이다. 아래의 26.6°, 45° 등은 화면에서 잰 선의 각도다. 픽셀 치수는 출처에서 배운 기법을 EVERWOOD에 적용하기 위한 초안이다.

## 1. 투영 방식 후보

### A. 3/4 탑다운 오블리크, 옆면을 좁게 노출

- **정의** — 정면의 가로·세로 축을 유지하고 뒤쪽 모서리를 위로, 옆으로 조금 밀어 정면·지붕·좁은 한쪽 벽을 보여 준다. 여기서는 깊이축을 가파르게 잡은 정면 오블리크 변형을 뜻한다.
- **장점** — 현관과 창이 정면에서 읽히면서 지붕과 옆벽으로 부피를 전달한다. **단점** — 깊은 건물은 옆으로 더 넓어지며, 직교 지면에 맞닿는 받침이나 계단에 별도 기준이 필요하다.
- **픽셀 팁** — 정면은 0°/90°. 깊이선은 오른쪽 1px마다 위로 2px씩(약 63.4°), 가령 뒤 모서리를 오른쪽 3px·위로 6px 옮긴다. 기초와 처마에서 서로 평행한 깊이선은 같은 계단 패턴을 공유하고, 모든 건물에서 옆면이 보이는 방향을 고정한다.
- **배울 기법** — 정면 개구부와 윗면을 동시에 읽히게 하는 면 분배, 정면에 비스듬한 깊이축을 더해 옆면을 여는 방식. [Raymond Schlitter, Graphical Projection Part 1](https://www.slynyrd.com/blog/2018/3/14/pixelblog-3-graphical-projections-1) · [Gridwright Studio, Oblique Projection in Pixel Art](https://gridwright.store/blog/oblique-projection-pixel-art)

### B. 캐비닛 오블리크

- **정의** — 정면의 비례를 보존하고 깊이축 길이를 실제 비례의 절반으로 줄이는 평행투영이다. 비교용으로 45° 깊이선을 쓴다. 밀리터리 오블리크에서는 평면도 쪽의 형태가 보존된다.
- **장점** — 문과 기둥의 정면 치수를 그대로 재사용하고 윗면과 옆면도 보여 줄 수 있다. **단점** — 같은 화면상 상승량이면 A안보다 옆면이 넓어져, 폭 제한 안에서 정면이 좁아진다.
- **픽셀 팁** — 깊이선은 오른쪽 1px·위로 1px을 반복하고, 정면선은 0°/90°를 유지한다. 원래 깊이의 절반을 대각선 길이로 잡은 뒤 각 성분을 정수 픽셀로 한 번 반올림한다. 같은 깊이의 벽과 처마에는 그 오프셋을 재사용한다.
- **배울 기법** — 정면을 보존하며 깊이를 단축하는 규칙과, 보존할 면을 바꾸면 도형의 인상이 달라지는 원리. [미 해군, Engineering Aid, 그림 6-48~6-51](https://media.defense.gov/2014/Jun/20/2002655920/-1/-1/1/140620-N-ZZ182-6562.pdf#page=290) · [University of the Arts London, Constructing the Architectural Moving Drawing, 그림 4-45](https://ualresearchonline.arts.ac.uk/id/eprint/16063/1/Suess-Constructing%20the%20architectural%20moving%20drawing_B.pdf#page=145)

### C. 2:1 아이소메트릭

- **정의** — 바닥의 두 축을 좌우 대칭으로 기울여 정사각형 바닥을 2:1 마름모로 그린다. 세로축은 수직이다. 픽셀아트 관용명은 아이소메트릭이고 기하학적으로는 두 축의 축소율이 같은 이측투영이다.
- **장점** — 지붕과 두 벽의 연결이 명확하고 마름모 타일에 반복 배치하기 좋다. **단점** — 벽 둘이 폭을 나눠 쓰므로 32–48px 집의 문이나 관청 정면의 대칭 구성이 압축된다.
- **픽셀 팁** — 바닥 및 평행한 처마선은 가로 2px마다 세로 1px(±26.6°), 높이는 수직 1px씩 쌓는다. 좌우 대각선이 만나는 꼭짓점의 픽셀 배치를 템플릿 하나로 고정해 평행한 면과 인접 타일에서 맞춘다.
- **배울 기법** — 일정한 2:1 계단으로 바닥과 평행한 모서리를 정렬하고, 공통 꼭짓점으로 면을 맞물리는 방식. [Raymond Schlitter, Graphical Projection Part 2](https://www.slynyrd.com/blog/2018/4/12/pixelblog-4-graphical-projection-part-2) · [Raymond Schlitter, Isometric Pixel Art](https://www.slynyrd.com/blog/2022/11/28/pixelblog-41-isometric-pixel-art)

### D. 정면+지붕 기울임, 옆면 생략

- **정의** — 직교 지면에 정면 벽을 수평·수직으로 세우고, 지붕 앞 경사면의 깊이를 화면 위쪽 띠로 표현하는 스타일화된 정면형 탑다운이다.
- **장점** — 주어진 폭을 정면에 거의 전부 써서 작은 문, 기둥, 좌우 균형을 읽히게 한다. **단점** — 옆벽이 없어서 지붕 띠가 지나치게 얇으면 평면 간판처럼 보인다.
- **픽셀 팁** — 용마루와 처마는 0°로 두고 두 선 사이를 정수 px로 잡는다. 양끝 지붕 윤곽을 비스듬히 닫는 경우에는 45°(1px:1px) 계단을 좌우 대칭으로 쓴다. 처마는 좌우로 각각 1px 내미는 값에서 시작한다.
- **배울 기법** — 정면을 직사각형으로 유지한 채 용마루·경사면·처마의 수평 띠와 명도 차로 깊이를 만드는 방식. [Raymond Schlitter, Graphical Projection Part 1](https://www.slynyrd.com/blog/2018/3/14/pixelblog-3-graphical-projections-1) · [Gridwright Studio, Top-Down Walls and Roofs in Pixel Art](https://gridwright.store/blog/top-down-walls-and-roofs-pixel-art)

## 2. 1배에서 관청과 집을 구별하는 기법

1. **실루엣의 높낮이** — 가운데 몸체를 양쪽보다 3–4px 높여 위쪽 외곽에서 중심이 솟게 한다. 배울 기법은 중앙과 양옆의 높이 차로 중심을 드러내는 구성이다. [필라델피아시, City Hall 건축 기록](https://www.phila.gov/media/20241211110722/2008-2010-Chestnut-St-nomination.pdf#page=35)
2. **지붕 형태** — 집의 지붕 윤곽과 구별되도록 관청은 길고 낮은 마루와 경사가 꺾인 지붕의 두 면을 크게 잡는다. 배울 기법은 지붕을 큰 경사 덩어리로 나누는 방식이다. [Texas Tech University Libraries, Philadelphia City Hall 외관 기록](https://exhibits.lib.ttu.edu/s/openarch/item/42723)
3. **탑과 시계** — 지붕 위에 7–9px 폭의 짧은 탑을 두고 시계판은 대비가 큰 3×3px 덩어리로 줄인다. 배울 기법은 건물 상단의 수직 덩어리에 한눈에 보이는 표식을 두는 방식이다. [Manchester City Council, Town Hall 외관과 시계탑](https://www.manchester.gov.uk/the-council-and-democracy/town-hall-complex/town-hall/the-building)
4. **깃발** — 1px 장대 끝에 4×3px 정도의 한 색 면을 붙여 외곽에서 읽히게 한다. 배울 기법은 공공 출입부에 멀리서도 보이는 표지를 두는 방식이다. [필라델피아시, City Hall 앞 깃대 사진, p.25](https://www.phila.gov/media/20200831114408/Historical-marker-Gloria-Casarez-submission-3.pdf#page=25)
5. **넓은 계단** — 문보다 좌우로 3px씩 넓은 계단을 두고 밝고 어두운 1px 띠로 단차를 표현한다. 배울 기법은 낮고 넓은 계단으로 접근 방향을 드러내는 방식이다. [필라델피아시, City Hall 앞 계단 사진, p.25](https://www.phila.gov/media/20200831114408/Historical-marker-Gloria-Casarez-submission-3.pdf#page=25)
6. **기둥** — 현관 양쪽에 2px 폭의 밝은 수직 면을 세우고 뒤 벽과 명도를 분리한다. 배울 기법은 반복되는 수직 부재로 정면에 리듬을 만드는 방식이다. [NYC Design Commission, City Hall 건축사](https://www.nyc.gov/site/designcommission/archive/city-hall/architectural-history.page)
7. **색과 명도** — 채도가 낮은 벽을 큰 면으로 잡고, 짙은 지붕으로 명도를 분리한다. 배울 기법은 중간색과 강조색을 제한해 작은 화면에서 면의 역할을 나누는 방식이다. [Raymond Schlitter, Color Palettes](https://www.slynyrd.com/blog/2018/1/10/pixelblog-1-color-palettes)
8. **크기 비율** — 둘 다 폭 48px일 때 관청 정면 벽을 3–4px 높게 잡아 세로 비율을 달리한다. 배울 기법은 키 큰 개구부와 벽의 비례로 건물의 규모감을 드러내는 방식이다. [필라델피아시, City Hall 건축 기록](https://www.phila.gov/media/20241211110722/2008-2010-Chestnut-St-nomination.pdf#page=35)
9. **중앙 출입구** — 문을 정면의 중심축에 놓고 6–8px 폭의 어두운 면으로 묶는다. 배울 기법은 돌출 현관으로 주 출입구 한 곳을 강조하는 방식이다. [Visit Manchester, Town Hall 외관 분석](https://www.visitmanchester.com/ideas-and-inspiration/blog/post/building-a-civic-gothic-palace-for-britain-s-cotton-empire-the-architecture-of-manchester-town-hall/)

## 3. EVERWOOD 적용안

### [제안] 1안 — 좁은 옆면과 시계탑
- **투영** — A의 3/4 탑다운 오블리크를 전 건물에 적용한다. 깊이선은 오른쪽 1px·위로 2px을 반복한다.
- **관청 요소 ①** 8px 폭의 짧은 시계탑과 3×3px 시계판으로 지붕 위 중심을 잡는다.
- **관청 요소 ②** 중앙에 8px 폭의 어두운 출입구를 둔다.
- **관청 요소 ③** 14px 폭의 낮은 계단을 문 앞에 놓고 1px 띠로 단차를 그린다.

### [제안] 2안 — 정면 폭을 살린 기둥 현관
- **투영** — D의 정면+지붕 기울임을 전 건물에 적용한다. 용마루와 처마를 수평으로 유지한다.
- **관청 요소 ①** 길고 낮은 마루 아래에 경사가 꺾인 두 지붕 면을 둔다.
- **관청 요소 ②** 현관 양옆에 2px 폭의 밝은 기둥을 한 개씩 둔다.
- **관청 요소 ③** 저채도 밝은 벽과 짙은 지붕의 큰 명도 차로 건물의 덩어리를 나눈다.

## 4. 확인 못한 것

- 폭 48px에서 두 건물을 나란히 놓았을 때의 1배 식별성과, 밝고 어두운 바탕화면에서의 윤곽·색 대비.
- 현행 지면 타일과 A안의 비스듬한 건물 바닥선이 맞물리는지, 탑·계단을 포함한 외곽이 실제 배치와 겹침에 미치는 영향.
- 각 투영이 기존 지형·소품과 함께 보일 때 목표한 30–45° 내려다보기 인상을 주는지, 제안한 픽셀 치수가 실제 렌더링에서 충분한지.
