mod timer;

use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Deserialize;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Runtime, State, WindowEvent};
use tauri_plugin_notification::NotificationExt;
use timer::{Completed, Config, Phase, Snapshot, Timer};

const TRAY_ID: &str = "main";
const PRODUCT_NAME: &str = "Anvecon Focus";
/// Passed by the autostart entry so the app starts in the tray.
const HIDDEN_ARG: &str = "--hidden";

/// User-visible strings the native side needs. The web UI owns i18n and
/// sends the current language's strings with `set_texts`.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Texts {
    focus: String,
    short_break: String,
    long_break: String,
    paused: String,
    focus_done_title: String,
    focus_done_body: String,
    break_done_title: String,
    break_done_body: String,
    tray_show: String,
    tray_toggle: String,
    tray_quit: String,
}

impl Default for Texts {
    fn default() -> Self {
        Self {
            focus: "Focus".into(),
            short_break: "Short break".into(),
            long_break: "Long break".into(),
            paused: "paused".into(),
            focus_done_title: "Focus session done".into(),
            focus_done_body: "Time for a break.".into(),
            break_done_title: "Break is over".into(),
            break_done_body: "Time to focus.".into(),
            tray_show: "Show".into(),
            tray_toggle: "Start / Pause".into(),
            tray_quit: "Quit".into(),
        }
    }
}

struct AppState {
    timer: Mutex<Timer>,
    texts: Mutex<Texts>,
    epoch: Instant,
}

impl AppState {
    fn now(&self) -> u64 {
        self.epoch.elapsed().as_millis() as u64
    }
}

fn phase_name(t: &Texts, p: Phase) -> &str {
    match p {
        Phase::Focus => &t.focus,
        Phase::ShortBreak => &t.short_break,
        Phase::LongBreak => &t.long_break,
    }
}

fn fmt_ms(ms: u64) -> String {
    let secs = ms.div_ceil(1000);
    format!("{:02}:{:02}", secs / 60, secs % 60)
}

fn update_tray<R: Runtime>(app: &AppHandle<R>, snap: &Snapshot, texts: &Texts) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let mut tip = format!("{PRODUCT_NAME} · {} {}", phase_name(texts, snap.phase), fmt_ms(snap.remaining_ms));
        if !snap.running {
            tip.push_str(&format!(" ({})", texts.paused));
        }
        let _ = tray.set_tooltip(Some(tip));
    }
}

/// Push the current state to the web UI and the tray.
fn publish<R: Runtime>(app: &AppHandle<R>) -> Snapshot {
    let state = app.state::<AppState>();
    let snap = state.timer.lock().unwrap().snapshot(state.now());
    let texts = state.texts.lock().unwrap().clone();
    update_tray(app, &snap, &texts);
    let _ = app.emit("timer:state", &snap);
    snap
}

fn notify_completed<R: Runtime>(app: &AppHandle<R>, done: &Completed) {
    let texts = app.state::<AppState>().texts.lock().unwrap().clone();
    let (title, body) = match done.phase {
        Phase::Focus => (texts.focus_done_title, texts.focus_done_body),
        _ => (texts.break_done_title, texts.break_done_body),
    };
    let _ = app.notification().builder().title(title).body(body).show();
    let _ = app.emit("timer:completed", done);
}

fn show_main<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn with_timer<R: Runtime>(app: &AppHandle<R>, f: impl FnOnce(&mut Timer, u64)) -> Snapshot {
    {
        let state = app.state::<AppState>();
        let now = state.now();
        f(&mut state.timer.lock().unwrap(), now);
    }
    publish(app)
}

fn build_tray_menu<R: Runtime>(app: &AppHandle<R>, t: &Texts) -> tauri::Result<Menu<R>> {
    let show = MenuItem::with_id(app, "show", &t.tray_show, true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", &t.tray_toggle, true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", &t.tray_quit, true, None::<&str>)?;
    Menu::with_items(app, &[&show, &toggle, &sep, &quit])
}

#[tauri::command]
fn get_state(app: AppHandle) -> Snapshot {
    publish(&app)
}

#[tauri::command]
fn toggle(app: AppHandle) -> Snapshot {
    with_timer(&app, |t, now| t.toggle(now))
}

#[tauri::command]
fn reset(app: AppHandle) -> Snapshot {
    with_timer(&app, |t, _| t.reset())
}

#[tauri::command]
fn skip(app: AppHandle) -> Snapshot {
    with_timer(&app, |t, now| t.skip(now))
}

#[tauri::command]
fn set_phase(app: AppHandle, phase: Phase) -> Snapshot {
    with_timer(&app, |t, _| t.set_phase(phase))
}

#[tauri::command]
fn set_config(app: AppHandle, config: Config) -> Snapshot {
    with_timer(&app, |t, _| t.set_config(config))
}

#[tauri::command]
fn set_texts(app: AppHandle, state: State<'_, AppState>, texts: Texts) -> Result<(), String> {
    *state.texts.lock().unwrap() = texts.clone();
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let menu = build_tray_menu(&app, &texts).map_err(|e| e.to_string())?;
        tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
    }
    publish(&app);
    Ok(())
}

/// Background ticker: drives deadlines even while the window is hidden and
/// the web view is throttled.
fn spawn_ticker<R: Runtime>(app: AppHandle<R>) {
    std::thread::spawn(move || {
        let mut last_sec = u64::MAX;
        loop {
            std::thread::sleep(Duration::from_millis(200));
            let (done, snap) = {
                let state = app.state::<AppState>();
                let now = state.now();
                let mut timer = state.timer.lock().unwrap();
                let done = timer.tick(now);
                (done, timer.snapshot(now))
            };
            if let Some(done) = done {
                notify_completed(&app, &done);
                last_sec = u64::MAX;
            }
            let sec = snap.remaining_ms.div_ceil(1000);
            if snap.running && sec != last_sec {
                last_sec = sec;
                publish(&app);
            }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Must be first: a second launch only brings the window forward.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![HIDDEN_ARG]),
        ))
        .manage(AppState {
            timer: Mutex::new(Timer::new(Config::default())),
            texts: Mutex::new(Texts::default()),
            epoch: Instant::now(),
        })
        .setup(|app| {
            use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
            let toggle_key = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyP);
            app.handle().plugin(
                tauri_plugin_global_shortcut::Builder::new()
                    .with_handler(move |app, shortcut, event| {
                        if shortcut == &toggle_key && event.state() == ShortcutState::Pressed {
                            with_timer(app, |t, now| t.toggle(now));
                        }
                    })
                    .build(),
            )?;
            // Another app may own the key; the timer still works without it.
            let _ = app.global_shortcut().register(toggle_key);

            let texts = Texts::default();
            let menu = build_tray_menu(app.handle(), &texts)?;
            let mut tray = TrayIconBuilder::with_id(TRAY_ID)
                .tooltip(PRODUCT_NAME)
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show_main(app),
                    "toggle" => {
                        with_timer(app, |t, now| t.toggle(now));
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            if !std::env::args().any(|a| a == HIDDEN_ARG) {
                show_main(app.handle());
            }
            spawn_ticker(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window keeps the timer running in the tray.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_state, toggle, reset, skip, set_phase, set_config, set_texts
        ])
        .run(tauri::generate_context!())
        .expect("error while running Anvecon Focus");
}
