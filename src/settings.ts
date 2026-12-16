import type { Lang } from './i18n.ts'

export interface Settings {
  focusMin: number
  shortMin: number
  longMin: number
  longEvery: number
  autoStartBreaks: boolean
  autoStartFocus: boolean
  sound: boolean
  lang: 'auto' | Lang
}

export const DEFAULTS: Settings = {
  focusMin: 25,
  shortMin: 5,
  longMin: 15,
  longEvery: 4,
  autoStartBreaks: true,
  autoStartFocus: false,
  sound: true,
  lang: 'auto',
}

/** Shape sent to the native `set_config` command. */
export interface TimerConfig {
  focusMs: number
  shortMs: number
  longMs: number
  longEvery: number
  autoStartBreaks: boolean
  autoStartFocus: boolean
}

function int(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback
}

/** Accept anything read from disk and return valid settings. */
export function sanitize(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    focusMin: int(r.focusMin, 1, 180, DEFAULTS.focusMin),
    shortMin: int(r.shortMin, 1, 180, DEFAULTS.shortMin),
    longMin: int(r.longMin, 1, 180, DEFAULTS.longMin),
    longEvery: int(r.longEvery, 1, 12, DEFAULTS.longEvery),
    autoStartBreaks: bool(r.autoStartBreaks, DEFAULTS.autoStartBreaks),
    autoStartFocus: bool(r.autoStartFocus, DEFAULTS.autoStartFocus),
    sound: bool(r.sound, DEFAULTS.sound),
    lang: r.lang === 'tr' || r.lang === 'en' ? r.lang : 'auto',
  }
}

export function toTimerConfig(s: Settings): TimerConfig {
  return {
    focusMs: s.focusMin * 60_000,
    shortMs: s.shortMin * 60_000,
    longMs: s.longMin * 60_000,
    longEvery: s.longEvery,
    autoStartBreaks: s.autoStartBreaks,
    autoStartFocus: s.autoStartFocus,
  }
}
