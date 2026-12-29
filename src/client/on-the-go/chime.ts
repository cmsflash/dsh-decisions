/** Synthesized Web Audio cues confirming slow On the Go dictation commit or failure. */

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

const CUE_STEPS: Readonly<Record<DictationCueKind, readonly ToneStep[]>> = {
  committed: [
    { freq: 587.33, start: 0, duration: 0.09, gain: 0.12, type: 'sine' },
    { freq: 880, start: 0.065, duration: 0.14, gain: 0.12, type: 'sine' },
  ],
  error: [
    { freq: 330, start: 0, duration: 0.085, gain: 0.1, type: 'triangle' },
    { freq: 261.63, start: 0.09, duration: 0.11, gain: 0.1, type: 'triangle' },
  ],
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
        for (const step of CUE_STEPS[kind]) {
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
