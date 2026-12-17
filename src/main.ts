import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow, Effect } from '@tauri-apps/api/window'
import { LogicalSize } from '@tauri-apps/api/dpi'
import { load, type Store } from '@tauri-apps/plugin-store'
import { PRODUCT_NAME } from './brand.ts'
import { fill, formatMs } from './format.ts'
import { dicts, LANGUAGES, resolveLang, type Dict, type Key } from './i18n.ts'
import { icons } from './icons.ts'
import { DEFAULTS, sanitize, toTimerConfig, type Settings } from './settings.ts'
import { chime } from './sound.ts'
import { recordFocus, today, type Stats } from './stats.ts'

type Phase = 'focus' | 'shortBreak' | 'longBreak'

interface Snapshot {
  phase: Phase
  running: boolean
  remainingMs: number
  durationMs: number
  cyclePos: number
  longEvery: number
}

interface Completed {
  phase: Phase
  durationMs: number
  next: Phase
}

const NORMAL_SIZE = { w: 360, h: 540, minW: 320, minH: 480 }
const MINI_SIZE = { w: 248, h: 72 }
const RING_LEN = 2 * Math.PI * 108

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const win = getCurrentWindow()

let store: Store
let settings: Settings = DEFAULTS
let stats: Stats = {}
let t: Dict = dicts.en
let snap: Snapshot | undefined
let mini = false

// ---------- rendering ----------

function applyTexts(): void {
  document.documentElement.lang = resolveLang(settings.lang, navigator.languages)
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t[el.dataset.i18n as Key]
  // Long phase names may be cut off in narrow languages; the full name stays in the tooltip.
  for (const chip of document.querySelectorAll<HTMLElement>('.chip')) chip.title = chip.textContent ?? ''
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n-title]')) {
    const label = t[el.dataset.i18nTitle as Key]
    el.title = label
    el.setAttribute('aria-label', label)
  }
  $('brand').textContent = PRODUCT_NAME
  const sel = $<HTMLSelectElement>('set-lang')
  sel.innerHTML = ''
  sel.append(new Option(t.langAuto, 'auto'))
  for (const l of LANGUAGES) sel.append(new Option(l.nativeName, l.code))
  sel.value = settings.lang
  renderToday()
  if (snap) render(snap)
}

function render(s: Snapshot): void {
  snap = s
  const app = $('app')
  app.dataset.phase = s.phase
  app.classList.toggle('running', s.running)
  $('time').textContent = formatMs(s.remainingMs)
  $('phase-label').textContent = t[s.phase]
  const done = s.durationMs > 0 ? 1 - s.remainingMs / s.durationMs : 0
  $('progress').style.strokeDashoffset = String(RING_LEN * (1 - done))
  for (const chip of document.querySelectorAll<HTMLElement>('.chip')) {
    chip.classList.toggle('active', chip.dataset.phase === s.phase)
    chip.setAttribute('aria-selected', String(chip.dataset.phase === s.phase))
  }
  const toggle = $('btn-toggle')
  const label = s.running ? t.pause : s.remainingMs < s.durationMs ? t.resume : t.start
  toggle.innerHTML = `${s.running ? icons.pause : icons.play}<span>${label}</span>`
  toggle.setAttribute('aria-label', label)

  const dots = $('dots')
  dots.innerHTML = ''
  for (let i = 0; i < s.longEvery; i++) {
    const d = document.createElement('span')
    d.className = 'dot' + (i < s.cyclePos ? ' filled' : '')
    dots.append(d)
  }
  dots.title = fill(t.cycle, { pos: s.cyclePos, total: s.longEvery })
  document.title = s.running ? `${formatMs(s.remainingMs)} · ${PRODUCT_NAME}` : PRODUCT_NAME
}

function renderToday(): void {
  const d = today(stats, new Date())
  $('today').textContent = fill(t.today, { sessions: d.sessions, minutes: d.minutes })
}

// ---------- settings ----------

async function sendTexts(): Promise<void> {
  const keys = [
    'focus', 'shortBreak', 'longBreak', 'paused', 'focusDoneTitle', 'focusDoneBody',
    'breakDoneTitle', 'breakDoneBody', 'trayShow', 'trayToggle', 'trayQuit', 'hiddenTitle', 'hiddenBody',
  ] as const
  await invoke('set_texts', { texts: Object.fromEntries(keys.map((k) => [k, t[k]])) })
}

async function applySettings(next: Settings, persist: boolean): Promise<void> {
  const langChanged = next.lang !== settings.lang || t !== dicts[resolveLang(next.lang, navigator.languages)]
  settings = next
  t = dicts[resolveLang(settings.lang, navigator.languages)]
  render(await invoke<Snapshot>('set_config', { config: toTimerConfig(settings) }))
  if (langChanged) {
    applyTexts()
    await sendTexts()
  }
  if (persist) {
    await store.set('settings', settings)
    await store.save()
  }
}

function fillSettingsForm(): void {
  for (const k of ['focusMin', 'shortMin', 'longMin', 'longEvery'] as const) $<HTMLInputElement>(`set-${k}`).value = String(settings[k])
  for (const k of ['autoStartBreaks', 'autoStartFocus', 'sound'] as const) $<HTMLInputElement>(`set-${k}`).checked = settings[k]
  $<HTMLSelectElement>('set-lang').value = settings.lang
}

function readSettingsForm(): Settings {
  const num = (k: string) => Number($<HTMLInputElement>(`set-${k}`).value)
  const chk = (k: string) => $<HTMLInputElement>(`set-${k}`).checked
  return sanitize({
    focusMin: num('focusMin'),
    shortMin: num('shortMin'),
    longMin: num('longMin'),
    longEvery: num('longEvery'),
    autoStartBreaks: chk('autoStartBreaks'),
    autoStartFocus: chk('autoStartFocus'),
    sound: chk('sound'),
    lang: $<HTMLSelectElement>('set-lang').value,
  })
}

function showView(name: 'timer' | 'settings'): void {
  $('view-timer').hidden = name !== 'timer'
  $('view-settings').hidden = name !== 'settings'
  if (name === 'settings') fillSettingsForm()
}

/** How to keep the tray badge next to the clock: before/after preview and steps. */
function showTrayModal(open: boolean): void {
  $('tray-modal').hidden = !open
  if (open) $('btn-modal-open').focus()
}

/** One-time tip on first launch: where to keep the tray icon visible. */
async function dismissTrayHint(): Promise<void> {
  $('tray-hint').hidden = true
  await store.set('trayHintDismissed', true)
  await store.save()
}

// ---------- window ----------

async function setMini(on: boolean): Promise<void> {
  mini = on
  $('app').classList.toggle('mini', on)
  if (on) {
    showView('timer')
    await win.setMinSize(null)
    await win.setSize(new LogicalSize(MINI_SIZE.w, MINI_SIZE.h))
    await win.setAlwaysOnTop(true)
  } else {
    await win.setAlwaysOnTop(false)
    await win.setSize(new LogicalSize(NORMAL_SIZE.w, NORMAL_SIZE.h))
    await win.setMinSize(new LogicalSize(NORMAL_SIZE.minW, NORMAL_SIZE.minH))
  }
}

/** Windows 11 gets the Mica backdrop; Windows 10 keeps the solid background. */
async function tryMica(): Promise<void> {
  const uad = (navigator as Navigator & { userAgentData?: { getHighEntropyValues(h: string[]): Promise<{ platform?: string; platformVersion?: string }> } }).userAgentData
  if (!uad) return
  const v = await uad.getHighEntropyValues(['platformVersion'])
  if (v.platform !== 'Windows' || Number(v.platformVersion?.split('.')[0]) < 13) return
  try {
    await win.setEffects({ effects: [Effect.Mica] })
    document.documentElement.classList.add('mica')
  } catch {
    // Effect not available: the solid background stays.
  }
}

// ---------- wiring ----------

function wire(): void {
  $('btn-reset').innerHTML = icons.reset
  $('btn-skip').innerHTML = icons.skip
  $('btn-settings').innerHTML = icons.settings
  $('btn-back').innerHTML = icons.back
  $('btn-mini').innerHTML = icons.mini
  $('btn-min').innerHTML = icons.minimize
  $('btn-close').innerHTML = icons.close
  $('btn-expand').innerHTML = icons.expand
  $('btn-hint-close').innerHTML = icons.close

  $('btn-toggle').onclick = async () => render(await invoke<Snapshot>('toggle'))
  $('btn-reset').onclick = async () => render(await invoke<Snapshot>('reset'))
  $('btn-skip').onclick = async () => render(await invoke<Snapshot>('skip'))
  for (const chip of document.querySelectorAll<HTMLElement>('.chip')) {
    chip.onclick = async () => render(await invoke<Snapshot>('set_phase', { phase: chip.dataset.phase }))
  }
  $('btn-tray-settings').onclick = () => showTrayModal(true)
  $('btn-hint-open').onclick = () => {
    showTrayModal(true)
    void dismissTrayHint()
  }
  $('btn-modal-close').onclick = () => showTrayModal(false)
  $('btn-modal-open').onclick = () => {
    void invoke('open_tray_settings')
    showTrayModal(false)
  }
  $('tray-modal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) showTrayModal(false)
  })
  $('btn-hint-close').onclick = () => void dismissTrayHint()
  $('btn-settings').onclick = () => showView('settings')
  $('btn-back').onclick = () => showView('timer')
  $('btn-mini').onclick = () => void setMini(true)
  $('btn-expand').onclick = () => void setMini(false)
  $('btn-min').onclick = () => void win.minimize()
  // Goes through CloseRequested, which hides to the tray (and shows the one-time tip).
  $('btn-close').onclick = () => void win.close()

  $('view-settings').addEventListener('change', async (e) => {
    const target = e.target as HTMLInputElement
    if (target.id === 'set-autostart') {
      target.checked = await invoke<boolean>('set_autostart', { enable: target.checked })
      return
    }
    await applySettings(readSettingsForm(), true)
    fillSettingsForm()
  })

  document.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
    if (e.code === 'Space') {
      e.preventDefault()
      $('btn-toggle').click()
    } else if (e.key === 'Escape') {
      if (!$('tray-modal').hidden) showTrayModal(false)
      else if (mini) void setMini(false)
      else showView('timer')
    }
  })
}

async function main(): Promise<void> {
  wire()
  void tryMica()
  store = await load('focus.json', { defaults: {}, autoSave: false })
  settings = sanitize(await store.get('settings'))
  stats = ((await store.get('stats')) as Stats | undefined) ?? {}
  t = dicts[resolveLang(settings.lang, navigator.languages)]
  applyTexts()
  await sendTexts()
  render(await invoke<Snapshot>('set_config', { config: toTimerConfig(settings) }))
  $<HTMLInputElement>('set-autostart').checked = await invoke<boolean>('get_autostart').catch(() => false)
  $('tray-hint').hidden = (await store.get('trayHintDismissed')) === true

  await listen<Snapshot>('timer:state', (e) => render(e.payload))
  await listen<Completed>('timer:completed', async (e) => {
    // The next phase may wait stopped; show it right away.
    render(await invoke<Snapshot>('get_state'))
    if (e.payload.phase === 'focus') {
      stats = recordFocus(stats, new Date(), Math.round(e.payload.durationMs / 60_000))
      renderToday()
      await store.set('stats', stats)
      await store.save()
    }
    if (settings.sound) chime(e.payload.phase === 'focus' ? 'focusDone' : 'breakDone')
  })
  // The day may change while the app sits in the tray.
  setInterval(renderToday, 60_000)
}

void main()
