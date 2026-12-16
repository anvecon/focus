//! Differences when the app runs from its Microsoft Store (MSIX) package.
//!
//! - Start with Windows: a package cannot use the Run registry key (its writes
//!   are virtualised), so the manifest declares a StartupTask instead.
//! - Notifications: a packaged app shows toasts under its package identity.
//!
//! Outside a package every function reports "not packaged" and callers use
//! the plugins as before.

/// Task id of the `uap5:StartupTask` in the AppxManifest (store/AppxManifest.xml).
pub const STARTUP_TASK_ID: &str = "AnveconFocusStartup";

#[cfg(windows)]
mod imp {
    use windows::core::HSTRING;
    use windows::ApplicationModel::Activation::ActivationKind;
    use windows::ApplicationModel::{AppInstance, Package, StartupTask, StartupTaskState};
    use windows::UI::Notifications::{ToastNotification, ToastNotificationManager, ToastTemplateType};

    pub fn is_packaged() -> bool {
        Package::Current().is_ok()
    }

    pub fn launched_at_startup() -> bool {
        AppInstance::GetActivatedEventArgs()
            .and_then(|a| a.Kind())
            .map(|k| k == ActivationKind::StartupTask)
            .unwrap_or(false)
    }

    fn task() -> windows::core::Result<StartupTask> {
        StartupTask::GetAsync(&HSTRING::from(super::STARTUP_TASK_ID))?.join()
    }

    pub fn startup_enabled() -> bool {
        task()
            .and_then(|t| t.State())
            .map(|s| s == StartupTaskState::Enabled || s == StartupTaskState::EnabledByPolicy)
            .unwrap_or(false)
    }

    /// Returns the state afterwards. `Err(())` when the user turned the task off
    /// in Settings: only they can turn it back on there.
    pub fn set_startup(enable: bool) -> Result<bool, ()> {
        let t = task().map_err(|_| ())?;
        if enable {
            let state = t.RequestEnableAsync().and_then(|op| op.join()).map_err(|_| ())?;
            if state == StartupTaskState::DisabledByUser {
                return Err(());
            }
        } else {
            let _ = t.Disable();
        }
        Ok(startup_enabled())
    }

    pub fn toast(title: &str, body: &str) -> bool {
        let show = || -> windows::core::Result<()> {
            let xml = ToastNotificationManager::GetTemplateContent(ToastTemplateType::ToastText02)?;
            let texts = xml.GetElementsByTagName(&HSTRING::from("text"))?;
            texts.Item(0)?.AppendChild(&xml.CreateTextNode(&HSTRING::from(title))?)?;
            texts.Item(1)?.AppendChild(&xml.CreateTextNode(&HSTRING::from(body))?)?;
            let toast = ToastNotification::CreateToastNotification(&xml)?;
            ToastNotificationManager::CreateToastNotifier()?.Show(&toast)
        };
        show().is_ok()
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn is_packaged() -> bool {
        false
    }
    pub fn launched_at_startup() -> bool {
        false
    }
    pub fn startup_enabled() -> bool {
        false
    }
    pub fn set_startup(_enable: bool) -> Result<bool, ()> {
        Err(())
    }
    pub fn toast(_title: &str, _body: &str) -> bool {
        false
    }
}

pub use imp::*;
