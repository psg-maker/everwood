// 자동 업데이트 (0.2.0): 확인은 스스로 하고, 설치는 사용자가 누를 때만 한다.
// Windows에서는 설치가 시작되면 앱이 바로 꺼진다(plugin-updater). 그래서 순서는 받기 → 마을 저장 → 창 닫기 → 설치다.
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use std::time::Duration;
use tauri::{menu::MenuItem, AppHandle, Emitter, Manager, Wry};
use tauri_plugin_updater::{Update, UpdaterExt};

const DAY: Duration = Duration::from_secs(24 * 60 * 60);
const RETRY: Duration = Duration::from_secs(60 * 60); // 인터넷이 없으면 1시간 뒤 다시

/// 설치 직전에 켠다. 유휴 감지나 트레이 클릭이 마을 창을 다시 띄우지 못하게 막는다
pub static INSTALLING: AtomicBool = AtomicBool::new(false);
/// 확인·다운로드가 겹치지 않게 한다 (메뉴 연타, 하루 한 번 확인과 겹침)
static BUSY: AtomicBool = AtomicBool::new(false);

pub struct Updates {
    menu: MenuItem<Wry>,
    found: Mutex<Option<Update>>,
    ready: Mutex<Option<(Update, Vec<u8>)>>, // 다 받아 서명까지 확인한 설치 파일
}

impl Updates {
    pub fn new(menu: MenuItem<Wry>) -> Self {
        Self { menu, found: Mutex::new(None), ready: Mutex::new(None) }
    }
}

/// 트레이 메뉴와 상태창 버튼에 같은 글자를 보여 준다
fn label(app: &AppHandle, text: &str) {
    let _ = app.state::<Updates>().menu.set_text(text);
    let _ = app.emit_to("main", "update-label", text);
}

/// 새 버전이 있으면 상태창 버튼 글자를, 없으면 None을 준다. 마을 창이 열릴 때 화면이 부른다
#[tauri::command]
pub fn update_label(state: tauri::State<'_, Updates>) -> Option<String> {
    state.found.lock().unwrap().as_ref().map(|u| install_label(&u.version))
}

fn install_label(version: &str) -> String {
    format!("업데이트 설치 (v{version})")
}

/// 앱을 켰을 때와 그 뒤 하루 한 번 확인한다
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || loop {
        let ok = tauri::async_runtime::block_on(check(&app, false));
        std::thread::sleep(if ok { DAY } else { RETRY });
    });
}

/// 메뉴·상태창의 업데이트를 눌렀을 때. 찾은 버전이 있으면 받아서 설치하고, 없으면 지금 확인한다
pub fn clicked(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if app.state::<Updates>().ready.lock().unwrap().is_some() {
            return ask_to_save(&app); // 이미 받아 뒀다
        }
        let found = app.state::<Updates>().found.lock().unwrap().clone();
        match found {
            Some(update) => download(&app, update).await,
            None => {
                check(&app, true).await;
            }
        }
    });
}

/// 확인에 성공했으면 true. manual이면 결과를 메뉴 글자로 알려 준다
async fn check(app: &AppHandle, manual: bool) -> bool {
    if BUSY.swap(true, Ordering::SeqCst) {
        return true;
    }
    if manual {
        label(app, "업데이트 확인 중…");
    }
    // 시간 제한이 없으면 연결이 멈췄을 때 BUSY가 풀리지 않는다. 받기에도 같은 제한이 걸린다
    let result = match app.updater_builder().timeout(Duration::from_secs(300)).build() {
        Ok(updater) => updater.check().await,
        Err(e) => Err(e),
    };
    let ok = result.is_ok();
    match result {
        Ok(Some(update)) => {
            let text = install_label(&update.version);
            let state = app.state::<Updates>();
            // 받아 둔 것보다 더 새 버전이 나왔으면 받아 둔 것은 버린다
            state.ready.lock().unwrap().take_if(|(old, _)| old.version != update.version);
            *state.found.lock().unwrap() = Some(update);
            label(app, &text);
        }
        Ok(None) if manual => label(app, &format!("최신 버전입니다 (v{})", app.package_info().version)),
        Err(e) => {
            eprintln!("업데이트 확인 실패: {e}");
            if manual {
                label(app, "업데이트 확인 실패 (다시 시도)");
            }
        }
        Ok(None) => {}
    }
    BUSY.store(false, Ordering::SeqCst);
    ok
}

async fn download(app: &AppHandle, update: Update) {
    if BUSY.swap(true, Ordering::SeqCst) {
        return;
    }
    label(app, "업데이트 받는 중…");
    // download가 서명까지 확인한다. 서명이 다르면 Err다
    let result = update.download(|_, _| {}, || {}).await;
    BUSY.store(false, Ordering::SeqCst);
    match result {
        Ok(bytes) => {
            label(app, &install_label(&update.version));
            *app.state::<Updates>().ready.lock().unwrap() = Some((update, bytes));
            ask_to_save(app);
        }
        Err(e) => {
            eprintln!("업데이트 받기 실패: {e}");
            label(app, "업데이트 실패 (다시 시도)");
        }
    }
}

/// 마을 창이 있으면 화면이 저장을 끝낸 뒤 "install-now"를 보낸다. 창이 없으면 숨길 때 이미 저장했다
fn ask_to_save(app: &AppHandle) {
    if app.get_webview_window("main").is_some() {
        let _ = app.emit_to("main", "tray", "update");
    } else {
        install(app);
    }
}

pub fn install(app: &AppHandle) {
    let Some((update, bytes)) = app.state::<Updates>().ready.lock().unwrap().take() else { return };
    INSTALLING.store(true, Ordering::SeqCst);
    let app = app.clone();
    std::thread::spawn(move || {
        // 창을 먼저 정상적으로 닫아 WebView2가 저장 내용을 디스크에 쓸 시간을 준다
        let window = app.get_webview_window("main");
        if let Some(w) = &window {
            let _ = w.destroy();
            std::thread::sleep(Duration::from_secs(1));
        }
        match update.install(&bytes) {
            Ok(()) => app.restart(), // Windows는 여기 오기 전에 꺼지고 설치 프로그램이 새 버전을 켠다
            Err(e) => {
                eprintln!("업데이트 설치 실패: {e}");
                INSTALLING.store(false, Ordering::SeqCst);
                label(&app, "업데이트 실패 (다시 시도)");
                if window.is_some() {
                    crate::open_overlay(&app); // 보던 마을이 말없이 사라진 채로 두지 않는다
                }
            }
        }
    });
}
