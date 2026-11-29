// One-shot note preview (e.g. tapping a keyboard key). Uses a single shared
// AudioContext, lazily created on first use (a user gesture).

let ctx: AudioContext | null = null
let sfCtx: AudioContext | null = null
const instruments = new Map<string, Promise<{ play: (note: number, when?: number, options?: { gain?: number; duration?: number }) => unknown } | null>>()

export async function playPartTone(part: import('../types/score').Part | undefined, midi: number): Promise<void> {
  if (!part) return
  try {
    if (!sfCtx) sfCtx = new AudioContext()
    if (sfCtx.state === 'suspended') void sfCtx.resume()
    const { soundfontName } = await import('./player')
    const name = soundfontName(part)
    let loaded = instruments.get(name)
    if (!loaded) {
      loaded = import('soundfont-player').then((m: any) => (m.instrument ?? m.default?.instrument)(sfCtx!, name)).catch(() => null)
      instruments.set(name, loaded)
    }
    const inst = await loaded
    if (inst) { inst.play(midi, undefined, { gain: 0.75, duration: 0.6 }); return }
  } catch { /* oscillator fallback */ }
  playTone(440 * Math.pow(2, (midi - 69) / 12), 0.6)
}

export function playTone(freq: number, dur = 0.4): void {
  try {
    if (!ctx) ctx = new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const t0 = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.value = freq
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, t0)
    gain.gain.linearRampToValueAtTime(0.3, t0 + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + dur + 0.02)
  } catch {
    /* audio unavailable */
  }
}
