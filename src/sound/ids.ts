// Background sounds: ids and the pure rule for when one plays. No Web Audio here, so tests can import it.

export const NOISE_IDS = ['white', 'pink', 'brown', 'rain', 'waves', 'fan'] as const
export const MUSIC_IDS = ['ambient', 'piano', 'lofi', 'musicBox'] as const
export const SOUND_IDS = [...NOISE_IDS, ...MUSIC_IDS] as const

export type NoiseId = (typeof NOISE_IDS)[number]
export type MusicId = (typeof MUSIC_IDS)[number]
export type SoundId = (typeof SOUND_IDS)[number]

export function isSoundId(v: unknown): v is SoundId {
  return typeof v === 'string' && (SOUND_IDS as readonly string[]).includes(v)
}

export function isNoiseId(v: SoundId): v is NoiseId {
  return (NOISE_IDS as readonly string[]).includes(v)
}

export interface SoundState {
  phase: 'focus' | 'shortBreak' | 'longBreak'
  running: boolean
}

export interface SoundSettings {
  bgSound: 'off' | SoundId
  bgDuringBreaks: boolean
}

/** The sound that should be audible now, or null for silence. */
export function soundFor(state: SoundState | undefined, s: SoundSettings): SoundId | null {
  if (!state || !state.running || s.bgSound === 'off') return null
  if (state.phase !== 'focus' && !s.bgDuringBreaks) return null
  return s.bgSound
}
