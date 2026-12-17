// A short two-note chime made with Web Audio, so no sound file ships with the app.
let ctx: AudioContext | undefined

export function chime(kind: 'focusDone' | 'breakDone'): void {
  ctx ??= new AudioContext()
  void ctx.resume()
  const notes = kind === 'focusDone' ? [784, 523] : [523, 784]
  const t0 = ctx.currentTime + 0.02
  notes.forEach((freq, i) => {
    const osc = ctx!.createOscillator()
    const gain = ctx!.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    const start = t0 + i * 0.22
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6)
    osc.connect(gain).connect(ctx!.destination)
    osc.start(start)
    osc.stop(start + 0.65)
  })
}
