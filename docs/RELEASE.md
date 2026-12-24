# 배포 안내 (0.2.0부터)

## 1. 처음 한 번만

**서명 키 만들기** (PowerShell, 저장소 루트)

```powershell
npm.cmd install
npm.cmd run tauri -w @everwood/app -- signer generate -w "$env:USERPROFILE\.tauri\everwood.key"
```

- `everwood.key.pub` 내용을 `app/src-tauri/tauri.conf.json`의 `plugins.updater.pubkey`에 넣는다.
- `everwood.key`와 비밀번호는 저장소에 올리지 않는다. **두 곳에 백업한다. 잃어버리면 기존 사용자에게 업데이트를 보낼 수 없다.**

**GitHub 토큰 만들기:** Settings → Developer settings → Fine-grained tokens. 저장소는 `everwood-releases` 하나만, 권한은 Contents: Read and write만 준다. 만료되면 다시 만든다.

**`everwood` 저장소 Settings → Secrets and variables → Actions에 등록**

| 이름 | 값 |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` | `everwood.key` 파일 내용 전체 |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | 키 비밀번호 |
| `RELEASES_TOKEN` | 위에서 만든 토큰 |

## 2. 배포할 때마다

1. 버전을 올린다: `app/src-tauri/tauri.conf.json`, `app/src-tauri/Cargo.toml`, `app/package.json` 세 곳. main에 합친다.
2. Actions → **Release draft** → Run workflow. 바뀐 점을 적는다.
3. `everwood-releases`에 생긴 **초안**에서 설치 파일을 받아 직접 설치해 본다. 초안은 앱의 업데이트 확인에 보이지 않는다.
4. 문제가 없으면 초안을 **Publish** 한다. 이때부터 사용자에게 업데이트가 보인다.
5. `docs/release/README.md` 내용을 `everwood-releases`의 README에 옮긴다.

- Pre-release로 표시하면 `releases/latest`에 잡히지 않아 업데이트가 보이지 않는다.
- 0.1.0에는 업데이트 확인 기능이 없다. 0.1.0 사용자는 0.2.0을 한 번 직접 설치해야 한다.
- 공개한 버전을 급히 거두려면 `everwood-releases`에서 그 Release를 초안으로 되돌린다. 아직 설치하지 않은 앱은 누를 때 다시 확인하므로 받지 않는다. 이미 설치한 사용자는 되돌릴 수 없다.
- 잘못된 버전을 냈으면 버전 번호를 더 올려 고친 것을 낸다. 앱은 낮은 버전으로 돌아가지 않는다.

## 3. 배포용과 시험용 설치 파일의 차이

- 빌드 명령은 같다. CI의 시험용 파일은 서명(`.sig`)과 `latest.json`이 없을 뿐이다.
- 공개 키를 넣은 뒤에는 시험용 파일에도 같은 공개 키가 들어간다.
- `pubkey`가 비어 있으면 Release draft는 첫 단계에서 멈춘다.
- 비밀 값은 서명 단계(서명 키)와 올리기 단계(토큰)에만 전달된다.

## 4. 업데이트가 실패했을 때 남는 것

- 확인, 받기, 서명 확인, 저장, 창 닫기 중 어디서 실패해도 설치하지 않는다. 지금 버전과 마을이 그대로 남는다.
- 설치 프로그램이 시작된 뒤(앱이 꺼진 뒤)의 실패는 앱이 되돌리지 못한다. 이때도 마을은 설치 폴더가 아니라 `%LOCALAPPDATA%\com.everwood.app`에 있어 설치 파일을 다시 받아 설치하면 이어진다.
