/** Synthesized Web Audio cues: a crisp paper-slide swoosh on dictation send and a soft cue on failure. */

/** Outcome cue kind played after On the Go dictation settles. */
export type DictationCueKind = 'committed' | 'error'

/** Injectable cue player used by `OnTheGoDeck` and tests. */
export type PlayDictationCue = (kind: DictationCueKind) => void

/** Lifecycle handle for priming an AudioContext on user tap and playing delayed cues. */
export interface DictationAudioCues {
  /** Unlock or resume the AudioContext synchronously inside a tap handler before async STT waits. */
  prime(): void
  /** Play one short synthesized confirmation or error cue. */
  play(kind: DictationCueKind): void
  /** Close the owned AudioContext on unmount. */
  dispose(): void
}

interface ToneStep {
  readonly freq: number
  readonly start: number
  readonly duration: number
  readonly gain: number
  readonly type: OscillatorType
}

interface SwooshLayer {
  readonly duration: number
  readonly attack: number
  readonly peakGain: number
  readonly hpFreq: number
  readonly bpStart: number
  readonly bpMid: number
  readonly bpMidAt: number
  readonly bpEnd: number
  readonly q: number
  readonly smooth: number
}

// Highpass + Q-bandpass filtering attenuates the smoothed noise buffer by ~22 dB, so these
// makeup gains bring the rendered swoosh to ~-4.3 dBFS peak / ~-20.7 dBFS RMS with no clipping.
const SEND_SWOOSH_LAYERS: readonly SwooshLayer[] = [
  { duration: 0.16, attack: 0.042, peakGain: 3.36, hpFreq: 550, bpStart: 750, bpMid: 3100, bpMidAt: 0.12, bpEnd: 3800, q: 1.8, smooth: 0.48 },
  { duration: 0.12, attack: 0.03, peakGain: 1.4, hpFreq: 1800, bpStart: 2200, bpMid: 5200, bpMidAt: 0.09, bpEnd: 6000, q: 2.6, smooth: 0.25 },
]

const ERROR_STEPS: readonly ToneStep[] = [
  { freq: 330, start: 0, duration: 0.085, gain: 0.22, type: 'triangle' },
  { freq: 261.63, start: 0.09, duration: 0.11, gain: 0.22, type: 'triangle' },
]

function createSwooshBuffer(ctx: AudioContext, duration: number, smooth: number): AudioBuffer {
  const length = Math.max(2, Math.ceil(ctx.sampleRate * duration))
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const channel = buffer.getChannelData(0)
  let seed = 0x51a7f3c9
  let prev = 0
  for (let i = 0; i < length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const white = (seed / 0x7fffffff) - 1
    prev = smooth * prev + (1 - smooth) * white
    const taper = Math.sin((Math.PI * i) / (length - 1))
    channel[i] = prev * taper
  }
  return buffer
}

function scheduleSendSwoosh(ctx: AudioContext, base: number): void {
  for (const layer of SEND_SWOOSH_LAYERS) {
    const source = ctx.createBufferSource()
    source.buffer = createSwooshBuffer(ctx, layer.duration, layer.smooth)
    const highpass = ctx.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.setValueAtTime(layer.hpFreq, base)
    highpass.Q.setValueAtTime(0.7, base)
    const bandpass = ctx.createBiquadFilter()
    bandpass.type = 'bandpass'
    bandpass.Q.setValueAtTime(layer.q, base)
    bandpass.frequency.setValueAtTime(layer.bpStart, base)
    bandpass.frequency.exponentialRampToValueAtTime(layer.bpMid, base + layer.bpMidAt)
    bandpass.frequency.exponentialRampToValueAtTime(layer.bpEnd, base + layer.duration)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, base)
    gain.gain.linearRampToValueAtTime(layer.peakGain, base + layer.attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, base + layer.duration)
    source.connect(highpass)
    highpass.connect(bandpass)
    bandpass.connect(gain)
    gain.connect(ctx.destination)
    source.start(base)
    source.stop(base + layer.duration + 0.01)
  }
}

function scheduleErrorCue(ctx: AudioContext, base: number): void {
  for (const step of ERROR_STEPS) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = step.type
    osc.frequency.setValueAtTime(step.freq, base + step.start)
    gain.gain.setValueAtTime(0.0001, base + step.start)
    gain.gain.linearRampToValueAtTime(step.gain, base + step.start + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, base + step.start + step.duration)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(base + step.start)
    osc.stop(base + step.start + step.duration + 0.01)
  }
}

/**
 * Create a lazy, browser-safe Web Audio cue player owned by one mounted deck.
 * @returns handle supporting synchronous tap priming, cue playback, and disposal.
 */
export function createBrowserDictationCues(): DictationAudioCues {
  let audioCtx: AudioContext | null = null

  const ensureContext = (): AudioContext | null => {
    if (typeof AudioContext !== 'function') return null
    if (audioCtx === null || audioCtx.state === 'closed') {
      try {
        audioCtx = new AudioContext()
      } catch (error) {
        // AudioContext creation can fail in restricted environments; cues stay silent.
        void error
        return null
      }
    }
    if (audioCtx.state === 'suspended') {
      void Promise.resolve(audioCtx.resume()).catch(() => {})
    }
    return audioCtx
  }

  return {
    prime() {
      ensureContext()
    },
    play(kind) {
      const ctx = ensureContext()
      if (ctx === null) return
      try {
        const base = ctx.currentTime
        if (kind === 'committed') scheduleSendSwoosh(ctx, base)
        else scheduleErrorCue(ctx, base)
      } catch (error) {
        // Audio scheduling failures are non-fatal; visual confirmation remains intact.
        void error
      }
    },
    dispose() {
      const existing = audioCtx
      audioCtx = null
      if (existing !== null && existing.state !== 'closed') {
        void Promise.resolve(existing.close()).catch(() => {})
      }
    },
  }
}
