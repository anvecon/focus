// Generative music without lyrics, made with Web Audio (no sound files): four styles whose notes are
// picked as they play and scheduled a little ahead on the audio clock. See docs/plans/sound-prototype.html.
import type { MusicId } from './ids.ts'

/** How far ahead notes are scheduled. A hidden window may run timers only about once a second. */
const LOOKAHEAD = 1.6
const TICK_MS = 200

const irCache = new WeakMap<BaseAudioContext, AudioBuffer>()

/** A generated stereo room: decaying noise, 3.5 s. */
function reverbIr(ctx: BaseAudioContext): AudioBuffer {
  let ir = irCache.get(ctx)
  if (ir) return ir
  const len = Math.floor(ctx.sampleRate * 3.5)
  ir = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3)
  }
  irCache.set(ctx, ir)
  return ir
}

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12)
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]

interface NoteOpts {
  type?: OscillatorType
  vel?: number
  attack?: number
  cut?: number
  wet?: number
  detune?: number
}

class Voices {
  private ctx: AudioContext
  private out: AudioNode
  private rev: AudioNode

  constructor(ctx: AudioContext, out: AudioNode, rev: AudioNode) {
    this.ctx = ctx
    this.out = out
    this.rev = rev
  }

  private gain(v: number): GainNode {
    const g = this.ctx.createGain()
    g.gain.value = v
    return g
  }

  private filt(type: BiquadFilterType, f: number): BiquadFilterNode {
    const x = this.ctx.createBiquadFilter()
    x.type = type
    x.frequency.value = f
    return x
  }

  note(m: number, t: number, dur: number, o: NoteOpts = {}): void {
    const { ctx } = this
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = o.type ?? 'triangle'
    osc.frequency.value = mtof(m)
    if (o.detune) osc.detune.value = o.detune
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(o.vel ?? 0.2, t + (o.attack ?? 0.01))
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(this.filt('lowpass', o.cut ?? 2500)).connect(g)
    g.connect(this.out)
    if (o.wet !== 0) g.connect(this.gain(o.wet ?? 0.5)).connect(this.rev)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  hit(t: number, kind: 'hat' | 'snare'): void {
    const { ctx } = this
    const len = Math.floor(ctx.sampleRate * 0.3)
    const b = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = b.getChannelData(0)
    const decay = kind === 'hat' ? 400 : 2500
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / decay)
    const s = ctx.createBufferSource()
    s.buffer = b
    s.connect(kind === 'hat' ? this.filt('highpass', 7000) : this.filt('bandpass', 1800))
      .connect(this.gain(kind === 'hat' ? 0.05 : 0.12))
      .connect(this.out)
    s.start(t)
  }

  kick(t: number): void {
    const { ctx } = this
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.frequency.setValueAtTime(120, t)
    o.frequency.exponentialRampToValueAtTime(45, t + 0.25)
    g.gain.setValueAtTime(0.35, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35)
    o.connect(g).connect(this.out)
    o.start(t)
    o.stop(t + 0.4)
  }
}

interface Style {
  /** Seconds between steps. */
  step: number
  run(v: Voices, t: number, n: number): void
}

const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]]
const PENTA = [60, 62, 64, 67, 69, 72, 74, 76, 79]
const LOFI_CHORDS = [[50, 53, 57, 60], [55, 58, 62, 65], [48, 52, 55, 59], [45, 48, 52, 55]]
const BOX_PHRASE = [72, 76, 79, 76, 74, 77, 81, 77, 72, 76, 79, 84, 83, 79, 76, 74]

const STYLES: Record<MusicId, Style> = {
  // Slow pads over four chords.
  ambient: {
    step: 6,
    run(v, t, n) {
      const c = CHORDS[n % 4]
      c.forEach((m, i) => {
        v.note(m, t + i * 0.15, 7.5, { type: 'sine', vel: 0.07, attack: 2.5, cut: 1200, wet: 0.9, detune: 6 })
        v.note(m + 12, t + i * 0.15, 7.5, { type: 'sine', vel: 0.025, attack: 3, wet: 0.9, detune: -6 })
      })
      v.note(c[0] - 12, t, 7.5, { type: 'sine', vel: 0.08, attack: 2, cut: 400, wet: 0.4 })
    },
  },
  // Sparse notes from a pentatonic scale, an occasional low note.
  piano: {
    step: 0.9,
    run(v, t, n) {
      if (Math.random() < 0.65) v.note(pick(PENTA), t, 3.2, { vel: 0.16, cut: 1800, wet: 0.6 })
      if (n % 8 === 0) v.note(pick([45, 48, 50, 43]), t, 6, { type: 'sine', vel: 0.12, cut: 600, wet: 0.5 })
    },
  },
  // 16 steps at 80 BPM: chords, soft drums, bass.
  lofi: {
    step: 0.375,
    run(v, t, n) {
      const s = n % 16
      const c = LOFI_CHORDS[Math.floor(n / 16) % 4]
      if (s === 0) c.forEach((m) => v.note(m + 12, t, 5.5, { vel: 0.05, attack: 0.05, cut: 900, wet: 0.4, detune: Math.random() * 14 - 7 }))
      if (s === 0 || s === 10) v.kick(t)
      if (s === 4 || s === 12) v.hit(t, 'snare')
      if (s % 2 === 0) v.hit(t + (s % 4 === 2 ? 0.04 : 0), 'hat')
      if (s === 0 || s === 8) v.note(c[0] - 12, t, 1.4, { type: 'sine', vel: 0.16, cut: 300, wet: 0 })
      if (Math.random() < 0.12) v.note(pick(PENTA), t, 1.2, { type: 'sine', vel: 0.05, wet: 0.6 })
    },
  },
  // A 16-note phrase with a little randomness.
  musicBox: {
    step: 0.32,
    run(v, t, n) {
      const m = BOX_PHRASE[n % 16]
      if (Math.random() < 0.85) v.note(m + (Math.random() < 0.1 ? 12 : 0), t, 1.6, { type: 'sine', vel: 0.1, attack: 0.005, wet: 0.6 })
      if (n % 8 === 0) v.note(m - 24, t, 2.4, { type: 'sine', vel: 0.06, wet: 0.5 })
    },
  },
}

/** Starts a music style into `out`; returns a function that stops it. */
export function startMusic(ctx: AudioContext, out: AudioNode, id: MusicId): () => void {
  const rev = ctx.createConvolver()
  rev.buffer = reverbIr(ctx)
  const revOut = ctx.createGain()
  revOut.gain.value = 0.6
  rev.connect(revOut).connect(out)
  const voices = new Voices(ctx, out, rev)
  const style = STYLES[id]
  let n = 0
  let next = ctx.currentTime + 0.1
  const tick = () => {
    // After a long stall, skip the missed steps instead of playing them all at once.
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05
    while (next < ctx.currentTime + LOOKAHEAD) {
      style.run(voices, next, n++)
      next += style.step
    }
  }
  tick()
  const timer = setInterval(tick, TICK_MS)
  return () => {
    clearInterval(timer)
    // Notes already scheduled end on their own; the caller disconnects `out`.
    rev.disconnect()
  }
}
