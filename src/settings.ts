import { isLang, type Lang } from './i18n.ts'
import { isSoundId, type SoundId } from './sound/ids.ts'

export interface Settings {
  focusMin: number
  shortMin: number
  longMin: number
  longEvery: number
  autoStartBreaks: boolean
  autoStartFocus: boolean
  sound: boolean
  lang: 'auto' | Lang
  /** Background sound during focus, or 'off'. */
  bgSound: 'off' | SoundId
  /** The last sound chosen, so the tray switch can turn it back on. */
  bgLast: SoundId
  /** 0-100 */
  bgVolume: number
  bgDuringBreaks: boolean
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
  bgSound: 'off',
  bgLast: 'rain',
  bgVolume: 40,
  bgDuringBreaks: false,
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
    lang: isLang(r.lang) ? r.lang : 'auto',
    bgSound: isSoundId(r.bgSound) ? r.bgSound : 'off',
    bgLast: isSoundId(r.bgSound) ? r.bgSound : isSoundId(r.bgLast) ? r.bgLast : DEFAULTS.bgLast,
    bgVolume: int(r.bgVolume, 0, 100, DEFAULTS.bgVolume),
    bgDuringBreaks: bool(r.bgDuringBreaks, DEFAULTS.bgDuringBreaks),
  }
}

/** The tray switch: turn the background sound off, or back on with the last one chosen. */
export function toggleBgSound(s: Settings): Settings {
  return { ...s, bgSound: s.bgSound === 'off' ? s.bgLast : 'off' }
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
