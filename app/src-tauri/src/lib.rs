// PoC 2: 트레이 상주 + 유휴 감지 + 오버레이 창 생성/파괴 (HLD 7절: 트레이에선 창을 닫아 WebView2 RAM 반환)
mod update;

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Listener, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder,
};

// 유휴 기준(ms). 트레이 메뉴로 바꾸고, 고른 값은 설정 파일에 남긴다 (0.2.0)
const IDLE_CHOICES: &[(&str, u64, &str)] = &[
    #[cfg(debug_assertions)] // 10초는 개발할 때만. 배포판에서는 잠깐 손을 떼도 마을이 떠서 불편했다
    ("idle10s", 10_000, "유휴 기준: 10초 (테스트)"),
    ("idle1m", 60_000, "유휴 기준: 1분"),
    ("idle5m", 300_000, "유휴 기준: 5분"),
    ("idle10m", 600_000, "유휴 기준: 10분"),
];
const IDLE_DEFAULT: u64 = 60_000;
static IDLE_MS: AtomicU64 = AtomicU64::new(IDLE_DEFAULT);

/// 설정 파일 내용에서 유휴 기준을 읽는다. 깨졌거나 메뉴에 없는 값이면 기본값
fn parse_idle(text: &str) -> u64 {
    serde_json::from_str::<serde_json::Value>(text)
        .ok()
        .and_then(|v| v["idleMs"].as_u64())
        .filter(|ms| IDLE_CHOICES.iter().any(|c| c.1 == *ms))
        .unwrap_or(IDLE_DEFAULT)
}

fn load_idle(app: &AppHandle) -> u64 {
    let text = app.path().app_config_dir().ok().and_then(|d| std::fs::read_to_string(d.join("settings.json")).ok());
    parse_idle(&text.unwrap_or_default())
}

fn save_idle(app: &AppHandle, ms: u64) {
    let write = || -> Result<(), Box<dyn std::error::Error>> {
        let dir = app.path().app_config_dir()?;
        std::fs::create_dir_all(&dir)?;
        Ok(std::fs::write(dir.join("settings.json"), serde_json::json!({ "idleMs": ms }).to_string())?)
    };
    if let Err(e) = write() {
        eprintln!("설정 저장 실패: {e}");
    }
}

/// 마지막 키보드·마우스 입력 이후 지난 시간(ms). 시스템 전체 기준이다.
#[cfg(windows)]
fn idle_ms() -> u64 {
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut info = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe {
        if GetLastInputInfo(&mut info) == 0 {
            return 0; // 실패하면 "방금 입력 있음"으로 취급해 창을 띄우지 않는다
        }
        // 틱 카운트는 약 49.7일마다 0으로 돌아가므로 wrapping_sub로 뺀다
        GetTickCount().wrapping_sub(info.dwTime) as u64
    }
}

// 12-07 macOS: CoreGraphics가 마지막 입력 이후 초를 준다 (새 라이브러리 없이 직접 연결)
#[cfg(target_os = "macos")]
fn idle_ms() -> u64 {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state: i32, event_type: u32) -> f64;
    }
    // 0 = kCGEventSourceStateCombinedSessionState, u32::MAX = kCGAnyInputEventType
    let secs = unsafe { CGEventSourceSecondsSinceLastEventType(0, u32::MAX) };
    if secs.is_finite() && secs >= 0.0 { (secs * 1000.0) as u64 } else { 0 }
}

#[cfg(not(any(windows, target_os = "macos")))]
fn idle_ms() -> u64 {
    0 // 지원하지 않는 OS: 자동 소환 없음, 트레이 수동 소환만
}

/// 지금 오버레이를 띄워도 되는가. 전체 화면 앱(영상·게임·발표)이나 잠금 상태면 false.
#[cfg(windows)]
fn screen_is_free() -> bool {
    use windows_sys::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUNS_ACCEPTS_NOTIFICATIONS, QUNS_QUIET_TIME,
    };
    let mut state = 0;
    // 실패하면 띄우지 않는다: 사용자 화면을 가리는 쪽이 더 나쁜 실패이기 때문
    let ok = unsafe { SHQueryUserNotificationState(&mut state) } == 0;
    ok && (state == QUNS_ACCEPTS_NOTIFICATIONS || state == QUNS_QUIET_TIME)
}

// shortcut: macOS 등은 전체 화면 앱 감지를 하지 않는다(간단한 대응 API가 없음). 영상 중에도 자동으로 뜰 수 있다, 사용자 불만이 나오면 CGWindowList로 구현
#[cfg(not(windows))]
fn screen_is_free() -> bool {
    true
}

/// 마을 창을 띄운다. 메인 스레드에서 부르면 멈추므로(wry#583) 항상 다른 스레드에서 부른다
fn open_overlay(app: &AppHandle) {
    // 창이 다 만들어질 때까지 다음 요청을 세워 둔다. 예전에는 유휴 감지와 트레이 클릭이 겹치면 둘 다 "창이 없다"고 보고
    // 마을 창을 두 개 만들었다 (#1). 그중 하나는 앱이 다시 닫을 수도 없었고, 두 마을이 같은 저장본을 번갈아 덮어썼다
    static OPENING: Mutex<()> = Mutex::new(());
    let _guard = OPENING.lock().unwrap_or_else(|e| e.into_inner());
    if update::installing() || app.get_webview_window("main").is_some() {
        return;
    }
    let result = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("EVERWOOD")
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(false)
        .maximized(true)
        .build();
    if let Err(e) = result {
        eprintln!("오버레이 창 생성 실패: {e}");
    }
}

// 12-07: 트레이로 돌아가기는 화면(main.ts)이 마을을 저장하고(0.2.0부터 묻지 않는다) 창을 스스로 파괴한다
// (숨기기가 아니라 파괴해야 WebView2 프로세스가 내려간다). 창이 없으면 할 일이 없다
fn close_overlay(app: &AppHandle) {
    if app.get_webview_window("main").is_some() {
        let _ = app.emit_to("main", "tray", "back");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // 중복 실행 방지 (#1). 반드시 첫 번째 플러그인이어야 한다. 이미 켜져 있으면 새로 켠 쪽은 꺼지고, 원래 앱이 마을을 띄운다
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            let h = app.clone();
            std::thread::spawn(move || open_overlay(&h)); // 메뉴 핸들러와 같은 이유로 스레드에서 (wry#583)
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![update::update_label])
        .setup(|app| {
            // 12-07: 화면이 저장 질문에 답을 받은 뒤 보내는 "이제 꺼도 됨"
            let h = app.handle().clone();
            app.listen("quit-now", move |_| h.exit(0));
            let h = app.handle().clone();
            app.listen("update-click", move |_| update::clicked(&h)); // 상태창의 업데이트 버튼
            let h = app.handle().clone();
            app.listen("install-now", move |_| update::install(&h)); // 화면이 마을을 저장했다
            let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
            let idle = load_idle(app.handle());
            IDLE_MS.store(idle, Ordering::Relaxed);
            let idle_items = IDLE_CHOICES
                .iter()
                .map(|(id, ms, text)| CheckMenuItem::with_id(app, *id, *text, true, *ms == idle, None::<&str>))
                .collect::<tauri::Result<Vec<_>>>()?;
            let update_item = item("update", "업데이트 확인")?;
            let menu = Menu::with_items(
                app,
                &[
                    &item("summon", "지금 소환")?,
                    &item("back", "트레이로 돌아가기")?,
                    &item("status", "상태창 보기/숨기기")?,
                    &PredefinedMenuItem::separator(app)?,
                ],
            )?;
            for i in &idle_items {
                menu.append(i)?;
            }
            menu.append_items(&[&PredefinedMenuItem::separator(app)?, &update_item, &item("quit", "종료")?])?;
            app.manage(update::UpdateMenu(update_item));
            update::watch(app.handle().clone());
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("EVERWOOD")
                .menu(&menu)
                .show_menu_on_left_click(false) // 왼쪽 클릭은 띄우기/숨기기, 메뉴는 오른쪽 클릭
                // 12-07: 트레이 아이콘 왼쪽 클릭으로 마을 창 띄우기/숨기기. 숨길 때는 화면이 저장 여부를 먼저 묻는다
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        let app = tray.app_handle();
                        if app.get_webview_window("main").is_some() {
                            close_overlay(app);
                        } else {
                            let h = app.clone();
                            std::thread::spawn(move || open_overlay(&h)); // 메뉴 핸들러와 같은 이유로 스레드에서 (wry#583)
                        }
                    }
                })
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    // 메뉴 핸들러 안에서 창을 만들면 Windows에서 멈출 수 있어(wry#583) 스레드로 넘긴다
                    "summon" => {
                        let h = app.clone();
                        std::thread::spawn(move || open_overlay(&h));
                    }
                    "back" => close_overlay(app),
                    "update" => update::clicked(app),
                    // 상태창은 화면(main.ts)이 가지고 있어 창으로 넘긴다. 창이 없으면 무시된다
                    id @ "status" => {
                        let _ = app.emit_to("main", "tray", id);
                    }
                    // 12-07: 마을 창이 있으면 화면이 저장할지 먼저 묻는다. 트레이에 숨어 있으면(숨길 때 이미 정했다) 바로 끈다
                    "quit" => {
                        if app.get_webview_window("main").is_some() {
                            let _ = app.emit_to("main", "tray", "quit");
                        } else {
                            app.exit(0);
                        }
                    }
                    id => {
                        if let Some((_, ms, _)) = IDLE_CHOICES.iter().find(|c| c.0 == id) {
                            IDLE_MS.store(*ms, Ordering::Relaxed);
                            save_idle(app, *ms);
                            for i in &idle_items {
                                let _ = i.set_checked(i.id().as_ref() == id); // 고른 것 하나에만 체크
                            }
                        }
                    }
                })
                .build(app)?;

            // 1초마다 유휴 시간 확인. 창이 이미 있으면 open_overlay가 아무것도 안 한다.
            let handle = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(1));
                // 수동 소환은 막지 않는다. 자동 활성화만 전체 화면 앱을 피한다 (PoC 3-③)
                if idle_ms() >= IDLE_MS.load(Ordering::Relaxed) && screen_is_free() {
                    open_overlay(&handle);
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|_, event| {
        // 창을 닫아도 앱은 트레이에 남는다. "종료" 메뉴(app.exit)만 실제로 끝낸다.
        if let RunEvent::ExitRequested { code: None, api, .. } = event {
            api.prevent_exit();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn idle_setting_falls_back_to_one_minute() {
        assert_eq!(parse_idle(r#"{"idleMs":300000}"#), 300_000);
        for bad in ["", "{", "{}", r#"{"idleMs":"x"}"#, r#"{"idleMs":0}"#, r#"{"idleMs":1234}"#] {
            assert_eq!(parse_idle(bad), 60_000, "{bad}");
        }
    }
}
