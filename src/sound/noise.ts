// Noise and nature sounds, generated with Web Audio (no sound files).
// Each sound is a few looping noise buffers through filters; see docs/plans/sound-prototype.html.
import type { NoiseId } from './ids.ts'

type Kind = 'white' | 'pink' | 'brown' | 'drops'

const BUFFER_SECONDS = 8
const cache = new WeakMap<BaseAudioContext, Map<Kind, AudioBuffer>>()

function makeBuffer(ctx: BaseAudioContext, kind: Kind): AudioBuffer {
  const len = ctx.sampleRate * BUFFER_SECONDS
  const b = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = b.getChannelData(0)
  if (kind === 'drops') {
    // Sparse, quickly decaying bursts: rain drops on top of the rain hiss.
    for (let n = 0; n < 900; n++) {
      const p = Math.floor(Math.random() * (len - 400))
      const a = Math.random() * 0.6
      for (let k = 0; k < 300; k++) d[p + k] += (Math.random() * 2 - 1) * a * Math.exp(-k / 40)
    }
    return b
  }
  // Pink noise: Paul Kellet's filter. Brown noise: leaky integrated white noise.
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1
    if (kind === 'white') d[i] = w * 0.5
    else if (kind === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179
      b1 = 0.99332 * b1 + w * 0.0750759
      b2 = 0.969 * b2 + w * 0.153852
      b3 = 0.8665 * b3 + w * 0.3104856
      b4 = 0.55 * b4 + w * 0.5329522
      b5 = -0.7616 * b5 - w * 0.016898
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
      b6 = w * 0.115926
    } else {
      last = (last + 0.02 * w) / 1.02
      d[i] = last * 3.5
    }
  }
  return b
}

function buffer(ctx: BaseAudioContext, kind: Kind): AudioBuffer {
  let m = cache.get(ctx)
  if (!m) cache.set(ctx, (m = new Map()))
  let b = m.get(kind)
  if (!b) m.set(kind, (b = makeBuffer(ctx, kind)))
  return b
}

/** Starts a noise sound into `out`; returns a function that stops it. */
export function startNoise(ctx: AudioContext, out: AudioNode, id: NoiseId): () => void {
  const sources: AudioScheduledSourceNode[] = []
  const src = (kind: Kind) => {
    const s = ctx.createBufferSource()
    s.buffer = buffer(ctx, kind)
    s.loop = true
    // Different start offsets so two loops of the same buffer never line up.
    s.start(0, Math.random() * BUFFER_SECONDS)
    sources.push(s)
    return s
  }
  const filt = (type: BiquadFilterType, f: number) => {
    const x = ctx.createBiquadFilter()
    x.type = type
    x.frequency.value = f
    return x
  }
  const gain = (v: number) => {
    const g = ctx.createGain()
    g.gain.value = v
    return g
  }
  const lfo = (rate: number, depth: number, target: AudioParam, base: number) => {
    const o = ctx.createOscillator()
    o.frequency.value = rate
    target.value = base
    o.connect(gain(depth)).connect(target)
    o.start()
    sources.push(o)
  }

  switch (id) {
    case 'white':
      src('white').connect(gain(0.35)).connect(out)
      break
    case 'pink':
      src('pink').connect(gain(0.8)).connect(out)
      break
    case 'brown':
      src('brown').connect(gain(0.9)).connect(out)
      break
    case 'rain':
      src('pink').connect(filt('highpass', 400)).connect(filt('lowpass', 6000)).connect(gain(0.7)).connect(out)
      src('drops').connect(filt('highpass', 1800)).connect(gain(0.25)).connect(out)
      break
    case 'waves': {
      const lp = filt('lowpass', 500)
      const g = gain(0.5)
      src('brown').connect(lp).connect(g).connect(out)
      lfo(0.08, 0.45, g.gain, 0.5)
      lfo(0.08, 350, lp.frequency, 600)
      break
    }
    case 'fan': {
      src('brown').connect(filt('lowpass', 420)).connect(gain(1.1)).connect(out)
      const o = ctx.createOscillator()
      o.frequency.value = 110
      o.connect(gain(0.012)).connect(out)
      o.start()
      sources.push(o)
      break
    }
  }

  return () => {
    for (const s of sources) {
      try {
        s.stop()
      } catch {
        // Already stopped.
      }
      s.disconnect()
    }
  }
}
