# macOS 빌드·확인 안내 (12-07)

Windows에서는 Mac용 앱을 빌드할 수 없다. 그래서 Mac에서 직접 빌드한다.
코드는 Mac에서도 빌드되도록 OS별로 나눠 두었다. 다만 **Mac에서 실제로 빌드·실행한 적은 아직 없다.**

## 1. 준비 (처음 한 번)

터미널(Terminal.app)에서 차례로 실행한다.

```bash
# Xcode 명령줄 도구 (C 컴파일러·macOS SDK). 이미 있으면 "already installed"
xcode-select --install

# Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"

# Node.js 24 이상 (Runner가 .ts를 바로 실행한다). Homebrew가 있으면:
brew install node
node -v
```

- Homebrew가 없으면 https://nodejs.org 에서 LTS 설치 파일을 받는다.

## 2. 코드 받기

저장소가 비공개라 GitHub 로그인이 필요하다.

```bash
brew install gh        # 없으면
gh auth login
gh repo clone psg-maker/everwood
cd everwood
npm install
```

## 3. 빌드

```bash
cd app
npx tauri build --bundles dmg
```

- 결과: `app/src-tauri/target/release/bundle/dmg/EVERWOOD_0.1.0_aarch64.dmg`
  - Apple Silicon(M1 이후)에서 빌드하면 aarch64가 된다.
- 첫 빌드는 5~10분 걸릴 수 있다(추정).
- Intel Mac에서도 도는 **유니버설** 빌드가 필요하면:

```bash
rustup target add x86_64-apple-darwin aarch64-apple-darwin
npx tauri build --target universal-apple-darwin --bundles dmg
```

- 개발 모드로 바로 띄워 보려면, 저장소 루트에서 `npm run dev`를 실행한다.

## 4. 설치와 첫 실행

1. `.dmg`를 열고 EVERWOOD를 **응용 프로그램** 폴더로 끈다.
2. 서명이 없어서 처음에는 그냥 열리지 않는다. 아래 둘 중 하나로 연다.
   - Finder에서 EVERWOOD를 **우클릭 → 열기 → 열기**
   - "손상되었기 때문에 열 수 없습니다"가 뜨면 터미널에서 아래 명령을 실행한 뒤 다시 연다.

```bash
xattr -cr /Applications/EVERWOOD.app
```

3. 메뉴 막대 오른쪽 위에 트레이 아이콘이 생기면 실행된 것이다.

## 5. 확인할 것

Windows와 다르게 동작할 수 있는 곳을 위주로 본다.

| # | 확인 | 기대 | 다르면 |
|---|---|---|---|
| 1 | 메뉴 막대 아이콘 왼쪽 클릭 | 마을이 화면 전체에 투명하게 뜬다 | 배경이 검거나 흰색이면 투명 창 설정 문제 |
| 2 | 마을 위 빈 곳 클릭 | 아래 앱이 클릭된다 | 클릭 통과 문제 |
| 3 | 주민·가축 드래그 | 집어서 옮겨진다. Retina에서 위치가 맞는다 | 좌표 배율 문제 |
| 4 | 오른쪽 클릭 메뉴 → 유휴 기준 10초 → 10초 동안 손 떼기 | 마을이 저절로 뜬다 | 유휴 감지 문제. 권한 요청 창이 뜨는지도 본다 |
| 5 | 다시 왼쪽 클릭 → 저장하고 숨기기 → 다시 띄우기 | 같은 마을이 나온다 | 저장 문제 |
| 6 | 종료 → 저장하고 종료 → 다시 실행 | 같은 마을이 나온다 | |
| 7 | Dock에 아이콘이 생기는지 | (확인만) 생기면 알려 줄 것 | 숨기는 설정을 따로 넣어야 함 |
| 8 | 다른 앱을 앞으로 가져왔을 때 | 마을이 계속 맨 위에 보인다 | |

## 6. Windows와 다른 점 (알고 있는 것)

- **전체 화면 앱 감지 없음:** 영상·발표 중에도 유휴 시간이 지나면 마을이 뜰 수 있다. macOS에는 간단한 대응 API가 없어 1차에서는 뺐다(`lib.rs` shortcut 주석).
- **투명 창:** `macOSPrivateApi`를 켰다. 그래서 Mac App Store에는 낼 수 없다. 배포 저장소로 나누는 데는 문제없다.
- **서명·공증 없음:** 받은 사람도 4번의 우클릭 열기나 `xattr` 명령을 써야 한다. 없애려면 Apple 개발자 등록(연 $99)과 공증이 필요하다.
- **유휴 감지 권한:** CoreGraphics의 마지막 입력 시각 API를 쓴다. 손쉬운 사용 권한 없이 동작할 것으로 본다(추정, 5번 표 4번 항목으로 확인).
