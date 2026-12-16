// Stand-in for the Tauri runtime so the built UI can be rendered in a plain browser for Store
// screenshots (scripts/screenshots/shots.mjs). ?scene=<name>&lang=<code> picks the state shown.
;(() => {
  const q = new URLSearchParams(location.search)
  const scene = q.get('scene') ?? 'timer'
  const lang = q.get('lang') ?? 'en'
  const MIN = 60_000
  const snaps = {
    timer: { phase: 'focus', running: true, remainingMs: 18 * MIN + 42_000, durationMs: 25 * MIN, cyclePos: 2, longEvery: 4 },
    break: { phase: 'shortBreak', running: true, remainingMs: 3 * MIN + 15_000, durationMs: 5 * MIN, cyclePos: 3, longEvery: 4 },
    mini: { phase: 'focus', running: true, remainingMs: 12 * MIN + 8_000, durationMs: 25 * MIN, cyclePos: 1, longEvery: 4 },
    settings: { phase: 'focus', running: false, remainingMs: 25 * MIN, durationMs: 25 * MIN, cyclePos: 2, longEvery: 4 },
    tray: { phase: 'focus', running: true, remainingMs: 21 * MIN + 30_000, durationMs: 25 * MIN, cyclePos: 0, longEvery: 4 },
  }
  const snap = snaps[scene]
  const d = new Date()
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const store = {
    settings: { focusMin: 25, shortMin: 5, longMin: 15, longEvery: 4, autoStartBreaks: true, autoStartFocus: false, sound: true, lang },
    stats: { [today]: { sessions: 3, minutes: 75 } },
    trayHintDismissed: scene !== 'tray',
  }
  let next = 1
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
    transformCallback: () => next++,
    unregisterCallback: () => {},
    convertFileSrc: (p) => p,
    async invoke(cmd, args) {
      switch (cmd) {
        case 'plugin:store|load': return 1
        case 'plugin:store|get': return [store[args.key], args.key in store]
        case 'plugin:event|listen': return next++
        case 'plugin:window|set_effects': throw new Error('no effects in screenshots')
        case 'get_autostart': return true
        case 'get_state': case 'toggle': case 'reset': case 'skip': case 'set_phase': case 'set_config': return snap
        default: return null
      }
    },
  }
  // Open the view the scene shows once the app has loaded its state.
  const click = (id) => document.getElementById(id)?.click()
  addEventListener('load', () => setTimeout(() => {
    if (scene === 'settings') click('btn-settings')
    if (scene === 'mini') click('btn-mini')
    if (scene === 'tray') {
      click('btn-hint-open')
      document.activeElement?.blur() // no keyboard focus ring in the picture
    }
  }, 300))
})()
