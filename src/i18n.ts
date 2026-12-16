export type Lang = 'tr' | 'en'

const tr = {
  focus: 'Odak',
  shortBreak: 'Kısa mola',
  longBreak: 'Uzun mola',
  start: 'Başlat',
  pause: 'Duraklat',
  resume: 'Sürdür',
  reset: 'Sıfırla',
  skip: 'Atla',
  settings: 'Ayarlar',
  back: 'Geri',
  miniMode: 'Mini mod',
  expand: 'Büyüt',
  minimize: 'Simge durumuna küçült',
  hideToTray: 'Tepsiye gizle',
  today: 'Bugün: {sessions} odak · {minutes} dk',
  cycle: '{pos}/{total} — sonra uzun mola',
  durations: 'Süreler (dakika)',
  focusMinutes: 'Odak',
  shortMinutes: 'Kısa mola',
  longMinutes: 'Uzun mola',
  longEvery: 'Uzun mola her',
  longEveryUnit: 'odakta bir',
  behaviour: 'Davranış',
  autoStartBreaks: 'Molaları kendiliğinden başlat',
  autoStartFocus: 'Odağı kendiliğinden başlat',
  sound: 'Bitince ses çal',
  launchAtLogin: 'Windows açılınca tepside başlat',
  language: 'Dil',
  langAuto: 'Sistem dili',
  shortcutHint: 'Başlat / duraklat: Ctrl+Alt+P',
  paused: 'duraklatıldı',
  focusDoneTitle: 'Odak bitti',
  focusDoneBody: 'Mola zamanı.',
  breakDoneTitle: 'Mola bitti',
  breakDoneBody: 'Odaklanma zamanı.',
  trayShow: 'Göster',
  trayToggle: 'Başlat / Duraklat',
  trayQuit: 'Çık',
}

export type Dict = typeof tr
export type Key = keyof Dict

const en: Dict = {
  focus: 'Focus',
  shortBreak: 'Short break',
  longBreak: 'Long break',
  start: 'Start',
  pause: 'Pause',
  resume: 'Resume',
  reset: 'Reset',
  skip: 'Skip',
  settings: 'Settings',
  back: 'Back',
  miniMode: 'Mini mode',
  expand: 'Expand',
  minimize: 'Minimize',
  hideToTray: 'Hide to tray',
  today: 'Today: {sessions} focus · {minutes} min',
  cycle: '{pos}/{total} — then a long break',
  durations: 'Durations (minutes)',
  focusMinutes: 'Focus',
  shortMinutes: 'Short break',
  longMinutes: 'Long break',
  longEvery: 'Long break every',
  longEveryUnit: 'focus sessions',
  behaviour: 'Behaviour',
  autoStartBreaks: 'Start breaks automatically',
  autoStartFocus: 'Start focus automatically',
  sound: 'Play a sound when done',
  launchAtLogin: 'Start in the tray when Windows starts',
  language: 'Language',
  langAuto: 'System language',
  shortcutHint: 'Start / pause: Ctrl+Alt+P',
  paused: 'paused',
  focusDoneTitle: 'Focus session done',
  focusDoneBody: 'Time for a break.',
  breakDoneTitle: 'Break is over',
  breakDoneBody: 'Time to focus.',
  trayShow: 'Show',
  trayToggle: 'Start / Pause',
  trayQuit: 'Quit',
}

export const dicts: Record<Lang, Dict> = { tr, en }

/** Language names are shown in their own language. */
export const langNames: Record<Lang, string> = { tr: 'Türkçe', en: 'English' }

export function resolveLang(pref: 'auto' | Lang, navigatorLang: string): Lang {
  if (pref !== 'auto') return pref
  return navigatorLang.toLowerCase().startsWith('tr') ? 'tr' : 'en'
}
