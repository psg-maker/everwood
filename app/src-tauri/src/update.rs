// 자동 업데이트 (0.2.0): 확인은 스스로 하고, 설치는 사용자가 누를 때만 한다.
// 순서: 다시 확인 → 받기(서명 확인) → 마을 저장 → 창 닫기 → 화면 프로세스가 끝난 것 확인 → 설치.
// 어느 단계든 실패하면 설치하지 않는다. 지금 버전과 마을이 그대로 남는다.
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tauri::{menu::MenuItem, AppHandle, Emitter, Manager, Wry};
use tauri_plugin_updater::{Update, UpdaterExt};

const DAY: Duration = Duration::from_secs(24 * 60 * 60);
const RETRY: Duration = Duration::from_secs(60 * 60); // 인터넷이 없으면 1시간 뒤 다시
const CLOSE_LIMIT: Duration = Duration::from_secs(20);

#[derive(Clone, Copy, PartialEq, Debug)]
enum Phase {
    Idle,
    Busy,       // 확인 중이거나 받는 중
    Installing, // 창을 닫고 설치를 시작하는 중. 마을 창을 열지 못한다
}

/// 업데이트 상태는 모두 여기 있고 잠금 하나로 지킨다. 트레이, 상태창, 하루 한 번 확인이 겹쳐도 한 번에 하나만 진행된다
struct Flow<P> {
    phase: Phase,
    offered: Option<String>,    // 지금 배포되어 있는 새 버전
    ready: Option<(String, P)>, // 다 받아 서명까지 확인한 설치 파일. 열쇠는 서명 (같은 버전을 다시 올려도 구별된다)
}

impl<P> Flow<P> {
    const fn new() -> Self {
        Self { phase: Phase::Idle, offered: None, ready: None }
    }
    /// 확인을 시작한다. 이미 무언가 하는 중이면 false
    fn begin(&mut self) -> bool {
        let ok = self.phase == Phase::Idle;
        if ok {
            self.phase = Phase::Busy;
        }
        ok
    }
    /// 확인 결과를 적는다. 배포가 철회됐거나 바뀌었으면 받아 둔 파일도 버린다
    fn offer(&mut self, latest: Option<(&str, &str)>) {
        self.offered = latest.map(|(version, _)| version.to_string());
        self.ready.take_if(|(signature, _)| latest.map(|(_, s)| s) != Some(signature.as_str()));
    }
    fn end(&mut self) {
        if self.phase == Phase::Busy {
            self.phase = Phase::Idle;
        }
    }
    /// 받은 파일을 넣고 끝낸다. 한 잠금 안에서 하므로 그 사이에 두 번 받을 틈이 없다
    fn downloaded(&mut self, signature: String, package: P) {
        self.ready = Some((signature, package));
        self.end();
    }
    /// 설치를 시작할 수 있을 때만 파일을 꺼내 준다. 저장 완료 신호가 두 번 와도 한 번만 된다
    fn start_install(&mut self) -> Option<(String, P)> {
        if self.phase != Phase::Idle {
            return None;
        }
        let package = self.ready.take()?;
        self.phase = Phase::Installing;
        Some(package)
    }
    /// 설치하지 못했다. 다시 시도할 수 있게 처음 상태로 돌린다
    fn install_failed(&mut self, package: (String, P)) {
        self.ready = Some(package);
        self.phase = Phase::Idle;
    }
}

static FLOW: Mutex<Flow<(Update, Vec<u8>)>> = Mutex::new(Flow::new());
fn flow() -> MutexGuard<'static, Flow<(Update, Vec<u8>)>> {
    FLOW.lock().unwrap_or_else(|e| e.into_inner())
}

/// 설치 직전부터 켜져 있다. 유휴 감지나 트레이 클릭이 마을 창을 다시 띄우지 못하게 막는다
pub fn installing() -> bool {
    flow().phase == Phase::Installing
}

pub struct UpdateMenu(pub MenuItem<Wry>);

/// 트레이 메뉴와 상태창 버튼 글자. button이 None이면 상태창 버튼을 숨긴다
fn label(app: &AppHandle, menu: &str, button: Option<&str>) {
    let _ = app.state::<UpdateMenu>().0.set_text(menu);
    let _ = app.emit_to("main", "update-label", button);
}
fn say(app: &AppHandle, text: &str) {
    label(app, text, Some(text));
}
fn install_label(version: &str) -> String {
    format!("업데이트 설치 (v{version})")
}

/// 마을 창이 열릴 때 화면이 부른다. 새 버전이 없으면 None
#[tauri::command]
pub fn update_label() -> Option<String> {
    flow().offered.as_deref().map(install_label)
}

/// 앱을 켰을 때와 그 뒤 하루 한 번 확인한다
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || loop {
        let mut wait = DAY;
        if flow().begin() {
            match tauri::async_runtime::block_on(query(&app)) {
                Ok(Some(update)) => {
                    flow().offer(Some((&update.version, &update.signature)));
                    say(&app, &install_label(&update.version));
                }
                Ok(None) => {
                    flow().offer(None);
                    label(&app, "업데이트 확인", None);
                }
                Err(e) => {
                    eprintln!("업데이트 확인 실패: {e}");
                    wait = RETRY;
                }
            }
            flow().end();
        }
        std::thread::sleep(wait);
    });
}

/// 메뉴·상태창의 업데이트를 눌렀을 때. 새 버전을 보여 준 적이 있으면 설치까지, 아니면 확인만 한다.
/// 누를 때마다 배포 상태를 다시 묻는다. 하루 전에 찾은 버전이 그사이 철회됐을 수 있다
pub fn clicked(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let wanted = {
            let mut f = flow();
            if !f.begin() {
                return; // 확인·다운로드·설치 중. 메뉴 글자가 지금 하는 일을 보여 준다
            }
            f.offered.is_some()
        };
        if prepare(&app, wanted).await {
            ask_to_save(&app);
        } else {
            flow().end();
        }
    });
}

/// 확인하고, 원하면 받는다. 설치할 파일이 준비됐으면 true (이때 상태는 이미 Idle이다)
async fn prepare(app: &AppHandle, wanted: bool) -> bool {
    say(app, "업데이트 확인 중…");
    let update = match query(app).await {
        Ok(Some(update)) => update,
        Ok(None) => {
            flow().offer(None);
            say(app, &format!("최신 버전입니다 (v{})", app.package_info().version));
            return false;
        }
        Err(e) => {
            eprintln!("업데이트 확인 실패: {e}");
            say(app, "업데이트 확인 실패 (다시 시도)");
            return false;
        }
    };
    let text = install_label(&update.version);
    let have = {
        let mut f = flow();
        f.offer(Some((&update.version, &update.signature)));
        f.ready.is_some()
    };
    if !wanted {
        say(app, &text);
        return false;
    }
    if have {
        flow().end();
    } else {
        say(app, "업데이트 받는 중…");
        // download가 서명과 서명 안의 버전까지 확인한다. 다르면 Err다
        match update.download(|_, _| {}, || {}).await {
            Ok(bytes) => flow().downloaded(update.signature.clone(), (update, bytes)),
            Err(e) => {
                eprintln!("업데이트 받기 실패: {e}");
                say(app, "업데이트 실패 (다시 시도)");
                return false;
            }
        }
    }
    say(app, &text);
    true
}

async fn query(app: &AppHandle) -> tauri_plugin_updater::Result<Option<Update>> {
    // 시간 제한이 없으면 연결이 멈췄을 때 Busy가 풀리지 않는다. 받기에도 같은 제한이 걸린다
    app.updater_builder().timeout(Duration::from_secs(300)).build()?.check().await
}

/// 마을 창이 있으면 화면이 저장을 끝낸 뒤 "install-now"를 보낸다. 창이 없으면 숨길 때 이미 저장했다.
/// 다른 질문이 떠 있거나 사용자가 취소하면 신호가 오지 않는다. 파일은 남아 있어 다시 누르면 이어진다
fn ask_to_save(app: &AppHandle) {
    if app.get_webview_window("main").is_some() {
        let _ = app.emit_to("main", "tray", "update");
    } else {
        install(app);
    }
}

pub fn install(app: &AppHandle) {
    let Some(package) = flow().start_install() else { return };
    let app = app.clone();
    std::thread::spawn(move || {
        let had_window = app.get_webview_window("main").is_some();
        let (_, (update, bytes)) = &package;
        // Windows에서 install은 설치 프로그램을 띄운 뒤 앱을 끄므로 성공하면 돌아오지 않는다
        let result = close_screen(&app).and_then(|()| update.install(bytes).map_err(|e| e.to_string()));
        match result {
            Ok(()) => app.restart(),
            Err(e) => {
                eprintln!("업데이트 설치 실패: {e}");
                flow().install_failed(package);
                say(&app, "업데이트 실패 (다시 시도)");
                if had_window {
                    crate::open_overlay(&app); // 보던 마을이 말없이 사라진 채로 두지 않는다
                }
            }
        }
    });
}

/// 마을 창을 닫고, 저장 내용을 쥐고 있는 WebView2 프로세스가 끝날 때까지 기다린다.
/// localStorage는 메모리에 먼저 쓰이고 나중에 디스크로 간다. 프로세스가 정상으로 끝나면 남은 것을 다 쓴다.
/// 그래서 정해진 시간을 자는 대신 끝난 것을 확인하고, 확인하지 못하면 설치하지 않는다
fn close_screen(app: &AppHandle) -> Result<(), String> {
    let start = Instant::now();
    let mut gone = 0;
    // 막기 직전에 열리기 시작한 창이 뒤늦게 나타날 수 있어, 0.5초 동안 계속 없어야 닫힌 것으로 본다
    while gone < 5 {
        match app.get_webview_window("main") {
            Some(w) => {
                gone = 0;
                w.destroy().map_err(|e| format!("마을 창을 닫지 못했다: {e}"))?;
            }
            None => gone += 1,
        }
        if start.elapsed() > CLOSE_LIMIT {
            return Err("마을 창이 닫히지 않는다".into());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    #[cfg(windows)]
    {
        // 이 파일은 WebView2가 저장 폴더를 쓰는 동안만 있다 (끝나면 Windows가 지운다)
        let lock = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("EBWebView").join("lockfile");
        while !matches!(lock.try_exists(), Ok(false)) {
            if start.elapsed() > CLOSE_LIMIT {
                return Err("화면 프로세스가 끝나지 않아 저장을 확신할 수 없다".into());
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ready() -> Flow<u8> {
        let mut f = Flow::new();
        assert!(f.begin());
        f.offer(Some(("0.3.0", "sigA")));
        f.downloaded("sigA".into(), 1);
        f
    }

    #[test]
    fn only_one_job_at_a_time() {
        let mut f = Flow::<u8>::new();
        assert!(f.begin());
        assert!(!f.begin()); // 트레이와 상태창을 동시에 누르거나 하루 한 번 확인과 겹침
        f.end();
        assert!(f.begin());
    }

    #[test]
    fn download_becomes_ready_in_the_same_step_it_stops_being_busy() {
        let f = ready();
        assert_eq!((f.phase, f.ready.is_some()), (Phase::Idle, true));
    }

    #[test]
    fn nothing_starts_while_installing_and_install_runs_once() {
        let mut f = ready();
        assert!(f.start_install().is_some());
        assert!(f.start_install().is_none()); // 저장 완료 신호가 두 번 왔을 때
        assert!(!f.begin()); // 설치 중 추가 클릭
        f.end();
        assert_eq!(f.phase, Phase::Installing); // 늦게 끝난 확인이 설치 상태를 풀지 못한다
    }

    #[test]
    fn install_waits_for_a_running_check() {
        let mut f = ready();
        assert!(f.begin());
        assert!(f.start_install().is_none());
        f.end();
        assert!(f.start_install().is_some());
    }

    #[test]
    fn withdrawn_or_replaced_release_drops_the_downloaded_file() {
        let mut f = ready();
        f.offer(Some(("0.3.0", "sigA")));
        assert!(f.ready.is_some());
        f.offer(Some(("0.3.0", "sigB"))); // 같은 버전을 다시 올림
        assert!(f.ready.is_none());
        let mut f = ready();
        f.offer(None);
        assert!(f.ready.is_none() && f.offered.is_none());
    }

    #[test]
    fn failed_install_can_be_retried() {
        let mut f = ready();
        let package = f.start_install().unwrap();
        f.install_failed(package);
        assert!(f.begin());
        f.offer(Some(("0.3.0", "sigA")));
        f.end();
        assert!(f.start_install().is_some());
    }
}
