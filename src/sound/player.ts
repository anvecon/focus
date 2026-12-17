// Background sound player: one AudioContext, a master volume, and soft fades between sounds.
// The caller says which sound should be audible (or none) with `play`; the player fades.
import { isNoiseId, type SoundId } from './ids.ts'
import { startMusic } from './music.ts'
import { startNoise } from './noise.ts'

const FADE_IN = 1.2
const FADE_OUT = 1

interface Session {
  id: SoundId
  bus: GainNode
  stop: () => void
}

let ctx: AudioContext | undefined
let master: GainNode | undefined
let current: Session | undefined
let volume = 40
let suspendTimer: ReturnType<typeof setTimeout> | undefined

/** Volume slider (0-100) to gain: a square curve feels even across the range. */
export function volumeToGain(v: number): number {
  const x = Math.min(100, Math.max(0, v)) / 100
  return x * x * 0.85
}

function ensure(): { ctx: AudioContext; master: GainNode } {
  if (!ctx || !master) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = volumeToGain(volume)
    master.connect(ctx.destination)
  }
  return { ctx, master }
}

function fadeOut(s: Session): void {
  const c = ctx!
  const g = s.bus.gain
  g.cancelScheduledValues(c.currentTime)
  g.setValueAtTime(g.value, c.currentTime)
  g.linearRampToValueAtTime(0, c.currentTime + FADE_OUT)
  setTimeout(() => {
    s.stop()
    s.bus.disconnect()
  }, FADE_OUT * 1000 + 150)
}

/** Fade to `id`, or to silence with null. Calling again with the same id does nothing. */
export function play(id: SoundId | null): void {
  if ((current?.id ?? null) === id) return
  if (!id && !ctx) return
  const { ctx: c, master: m } = ensure()
  if (current) fadeOut(current)
  current = undefined
  clearTimeout(suspendTimer)
  if (!id) {
    // Let the fade finish, then stop the audio device while nothing plays.
    suspendTimer = setTimeout(() => {
      if (!current) void c.suspend()
    }, FADE_OUT * 1000 + 300)
    return
  }
  void c.resume()
  const bus = c.createGain()
  bus.gain.setValueAtTime(0, c.currentTime)
  bus.gain.linearRampToValueAtTime(1, c.currentTime + FADE_IN)
  bus.connect(m)
  const stop = isNoiseId(id) ? startNoise(c, bus, id) : startMusic(c, bus, id)
  current = { id, bus, stop }
}

export function setVolume(v: number): void {
  volume = v
  if (ctx && master) master.gain.setTargetAtTime(volumeToGain(v), ctx.currentTime, 0.05)
}
