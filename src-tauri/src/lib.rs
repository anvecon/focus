mod packaged;
mod timer;
mod tray_badge;

use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Deserialize;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::image::Image;
use tauri::window::{ProgressBarState, ProgressBarStatus};
use tauri::{AppHandle, Emitter, Manager, Runtime, State, WindowEvent};
use tauri_plugin_notification::NotificationExt;
use timer::{Completed, Config, Phase, Snapshot, Timer};
use tray_badge::{Badge, Painter};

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
    tray_bg_sound: String,
    tray_quit: String,
    hidden_title: String,
    hidden_body: String,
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
            tray_bg_sound: "Background sound".into(),
            tray_quit: "Quit".into(),
            hidden_title: "Anvecon Focus is still running".into(),
            hidden_body: "The timer keeps going in the tray. Click the icon next to the clock to open it; right-click > Quit to close.".into(),
        }
    }
}

/// What the tray icon and taskbar button show now, so they change only when needed.
#[derive(Default)]
struct Shown {
    badge: Option<Option<Badge>>,
    /// (0 idle, 1 running, 2 paused; percent done)
    progress: Option<(u8, u64)>,
}

struct AppState {
    timer: Mutex<Timer>,
    texts: Mutex<Texts>,
    painter: Painter,
    shown: Mutex<Shown>,
    /// Background sound on (the web UI plays it; the tray shows a check mark).
    bg_sound: Mutex<bool>,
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

fn phase_rgb(p: Phase) -> [u8; 3] {
    match p {
        Phase::Focus => [0x1c, 0x64, 0x85],
        Phase::ShortBreak => [0x2f, 0x8f, 0x6b],
        Phase::LongBreak => [0x6a, 0x55, 0xc6],
    }
}

/// Untouched phase (stopped at full length) shows the plain app icon.
fn is_idle(snap: &Snapshot) -> bool {
    !snap.running && snap.remaining_ms >= snap.duration_ms
}

/// Tray badge with the minutes left, and the taskbar button's progress bar.
fn update_indicators<R: Runtime>(app: &AppHandle<R>, snap: &Snapshot) {
    let state = app.state::<AppState>();
    let mut shown = state.shown.lock().unwrap();

    let badge = if is_idle(snap) {
        None
    } else if snap.running {
        let minutes = (snap.remaining_ms.div_ceil(60_000) as u32).max(1);
        Some(Badge::Minutes { rgb: phase_rgb(snap.phase), minutes })
    } else {
        Some(Badge::Paused)
    };
    if shown.badge != Some(badge) {
        if let Some(tray) = app.tray_by_id(TRAY_ID) {
            let image = badge
                .and_then(|b| state.painter.render(b))
                .map(|rgba| Image::new_owned(rgba, tray_badge::SIZE, tray_badge::SIZE))
                .or_else(|| app.default_window_icon().cloned());
            let _ = tray.set_icon(image);
        }
        shown.badge = Some(badge);
    }

    let status = if is_idle(snap) {
        None
    } else if snap.running {
        Some(ProgressBarStatus::Normal)
    } else {
        Some(ProgressBarStatus::Paused)
    };
    let done = snap.duration_ms.saturating_sub(snap.remaining_ms);
    let pct = (done * 100).checked_div(snap.duration_ms).unwrap_or(0);
    let key = (if is_idle(snap) { 0 } else if snap.running { 1 } else { 2 }, pct);
    if shown.progress != Some(key) {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.set_progress_bar(ProgressBarState {
                status: Some(status.unwrap_or(ProgressBarStatus::None)),
                progress: status.map(|_| pct),
            });
        }
        shown.progress = Some(key);
    }
}

/// Push the current state to the web UI and the tray.
fn publish<R: Runtime>(app: &AppHandle<R>) -> Snapshot {
    let state = app.state::<AppState>();
    let snap = state.timer.lock().unwrap().snapshot(state.now());
    let texts = state.texts.lock().unwrap().clone();
    update_tray(app, &snap, &texts);
    update_indicators(app, &snap);
    let _ = app.emit("timer:state", &snap);
    snap
}

fn notify_completed<R: Runtime>(app: &AppHandle<R>, done: &Completed) {
    let texts = app.state::<AppState>().texts.lock().unwrap().clone();
    let (title, body) = match done.phase {
        Phase::Focus => (texts.focus_done_title, texts.focus_done_body),
        _ => (texts.break_done_title, texts.break_done_body),
    };
    notify(app, &title, &body);
    let _ = app.emit("timer:completed", done);
}

/// Windows toast: under the package identity in the Store build, else the plugin.
fn notify<R: Runtime>(app: &AppHandle<R>, title: &str, body: &str) {
    if packaged::is_packaged() && packaged::toast(title, body) {
        return;
    }
    let _ = app.notification().builder().title(title).body(body).show();
}

/// The first time the window goes to the tray, say that the app is still running.
fn first_hide_tip<R: Runtime>(app: &AppHandle<R>) {
    use tauri_plugin_store::StoreExt;
    let Ok(store) = app.store("focus.json") else { return };
    if store.get("hiddenTipShown").and_then(|v| v.as_bool()) == Some(true) {
        return;
    }
    let t = app.state::<AppState>().texts.lock().unwrap().clone();
    notify(app, &t.hidden_title, &t.hidden_body);
    store.set("hiddenTipShown", true);
    let _ = store.save();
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

fn build_tray_menu<R: Runtime>(app: &AppHandle<R>, t: &Texts, bg_sound: bool) -> tauri::Result<Menu<R>> {
    let show = MenuItem::with_id(app, "show", &t.tray_show, true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", &t.tray_toggle, true, None::<&str>)?;
    let sound = CheckMenuItem::with_id(app, "bg_sound", &t.tray_bg_sound, true, bg_sound, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", &t.tray_quit, true, None::<&str>)?;
    Menu::with_items(app, &[&show, &toggle, &sound, &sep, &quit])
}

/// Rebuild the tray menu after the texts or the background sound switch change.
fn refresh_tray_menu<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let state = app.state::<AppState>();
    let texts = state.texts.lock().unwrap().clone();
    let bg_sound = *state.bg_sound.lock().unwrap();
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let menu = build_tray_menu(app, &texts, bg_sound).map_err(|e| e.to_string())?;
        tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Opens Windows Settings > Personalization > Taskbar, where the user can keep
/// the tray icon next to the clock. Apps cannot (and should not) set this.
#[tauri::command]
fn open_tray_settings() -> Result<(), String> {
    #[cfg(windows)]
    std::process::Command::new("explorer.exe")
        .arg("ms-settings:taskbar")
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Start with Windows. The Store package uses its StartupTask; the plain build
/// uses the autostart plugin (Run key with --hidden).
#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    if packaged::is_packaged() {
        packaged::startup_enabled()
    } else {
        app.autolaunch().is_enabled().unwrap_or(false)
    }
}

#[tauri::command]
fn set_autostart(app: AppHandle, enable: bool) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    if packaged::is_packaged() {
        match packaged::set_startup(enable) {
            Ok(on) => on,
            Err(()) => {
                // Turned off by the user in Settings: only they can turn it back on.
                #[cfg(windows)]
                let _ = std::process::Command::new("explorer.exe").arg("ms-settings:startupapps").spawn();
                false
            }
        }
    } else {
        let al = app.autolaunch();
        let _ = if enable { al.enable() } else { al.disable() };
        al.is_enabled().unwrap_or(false)
    }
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
    *state.texts.lock().unwrap() = texts;
    refresh_tray_menu(&app)?;
    publish(&app);
    Ok(())
}

/// The web UI tells the tray whether the background sound is on.
#[tauri::command]
fn set_bg_sound(app: AppHandle, state: State<'_, AppState>, on: bool) -> Result<(), String> {
    *state.bg_sound.lock().unwrap() = on;
    refresh_tray_menu(&app)
}

/// The ticker pushes state once a second while running, and always right after
/// a phase ends: the next phase may wait stopped, and without this push the UI
/// and tray would keep showing the last second of the finished phase.
fn should_publish(completed: bool, running: bool, sec: u64, last_sec: u64) -> bool {
    completed || (running && sec != last_sec)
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
            let completed = done.is_some();
            if let Some(done) = done {
                notify_completed(&app, &done);
            }
            let sec = snap.remaining_ms.div_ceil(1000);
            if should_publish(completed, snap.running, sec, last_sec) {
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
            painter: Painter::load(),
            shown: Mutex::new(Shown::default()),
            bg_sound: Mutex::new(false),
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
            let menu = build_tray_menu(app.handle(), &texts, false)?;
            let mut tray = TrayIconBuilder::with_id(TRAY_ID)
                .tooltip(PRODUCT_NAME)
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show_main(app),
                    "toggle" => {
                        with_timer(app, |t, now| t.toggle(now));
                    }
                    // The web UI owns the setting and plays the sound; it answers with set_bg_sound.
                    "bg_sound" => {
                        let _ = app.emit("tray:bg-sound", ());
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

            let at_login = std::env::args().any(|a| a == HIDDEN_ARG) || packaged::launched_at_startup();
            if !at_login {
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
                first_hide_tip(window.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_state, toggle, reset, skip, set_phase, set_config, set_texts, set_bg_sound, open_tray_settings, get_autostart, set_autostart
        ])
        .run(tauri::generate_context!())
        .expect("error while running Anvecon Focus");
}

#[cfg(test)]
mod tests {
    use super::should_publish;

    #[test]
    fn publishes_when_a_phase_ends_into_a_stopped_phase() {
        // Break ended, focus waits stopped: must still publish once.
        assert!(should_publish(true, false, 1500, 1));
    }

    #[test]
    fn publishes_each_new_second_while_running_only() {
        assert!(should_publish(false, true, 59, 60));
        assert!(!should_publish(false, true, 59, 59));
        assert!(!should_publish(false, false, 59, 60));
    }
}
