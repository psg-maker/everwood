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
3. `everwood-releases`에 생긴 **초안**에서 설치 파일을 받아 직접 설치해 본다.
4. 문제가 없으면 초안을 **Publish** 한다. 이때부터 사용자에게 업데이트가 보인다.
5. `docs/release/README.md` 내용을 `everwood-releases`의 README에 옮긴다.

- Pre-release로 표시하면 `releases/latest`에 잡히지 않아 업데이트가 보이지 않는다.
- 0.1.0에는 업데이트 확인 기능이 없다. 0.1.0 사용자는 0.2.0을 한 번 직접 설치해야 한다.
- 잘못된 버전을 냈으면 버전 번호를 더 올려 고친 것을 낸다. 앱은 낮은 버전으로 돌아가지 않는다.
