/** Browser microphone capture helper for On the Go 1-tap dictation. */

/** One completed recording ready for `decisions/transcribe`. */
export interface RecordedClip {
  readonly audioBase64: string
  readonly mimeType: string
}

/** Active recording session with explicit stop (returning audio) and cancel (discarding audio). */
export interface ActiveRecorder {
  stop(): Promise<RecordedClip>
  cancel(): void
  /** Optional live normalized audio waveform bar heights in `[0.18, 1]`. */
  readonly readLevels?: () => readonly number[]
}

/** Injectable recorder factory used by `OnTheGoDeck` and tests. */
export type StartRecorder = () => Promise<ActiveRecorder>

/** Number of live waveform bars rendered inside an active dictation button. */
export const WAVE_BAR_COUNT = 8

/** Calm baseline bar heights shown before Web Audio samples arrive or when Web Audio is unavailable. */
export const IDLE_WAVE_BARS: readonly number[] = [0.22, 0.3, 0.24, 0.34, 0.26, 0.32, 0.24, 0.22]

const PREFERRED_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
] as const

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return undefined
  return PREFERRED_MIMES.find(mime => MediaRecorder.isTypeSupported(mime))
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk))
  }
  return btoa(binary)
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop()
}

interface AudioMeter {
  readLevels(): readonly number[]
  close(): void
}

function createAudioMeter(stream: MediaStream): AudioMeter | undefined {
  if (typeof AudioContext !== 'function') return undefined
  try {
    const audioCtx = new AudioContext()
    const source = audioCtx.createMediaStreamSource(stream)
    const analyser = audioCtx.createAnalyser()
    analyser.fftSize = 64
    analyser.smoothingTimeConstant = 0.65
    source.connect(analyser)
    const samples = new Uint8Array(analyser.fftSize)
    const bucketSize = Math.max(1, Math.floor(samples.length / WAVE_BAR_COUNT))
    return {
      readLevels() {
        analyser.getByteTimeDomainData(samples)
        const bars: number[] = []
        for (let bar = 0; bar < WAVE_BAR_COUNT; bar += 1) {
          let peak = 0
          const start = bar * bucketSize
          for (let offset = 0; offset < bucketSize; offset += 1) {
            const deviation = Math.abs(samples[start + offset]! - 128) / 128
            if (deviation > peak) peak = deviation
          }
          bars.push(Math.max(0.18, Math.min(1, peak * 3.2)))
        }
        return bars
      },
      close() {
        void audioCtx.close()
      },
    }
  } catch (error) {
    // Web Audio metering is visual-only; recording still succeeds if AudioContext creation fails.
    void error
    return undefined
  }
}

/**
 * Start capturing microphone audio via `MediaRecorder` over HTTPS / loopback.
 * @returns active handle whose `stop()` flushes final chunks and releases all tracks.
 */
export async function startBrowserRecorder(): Promise<ActiveRecorder> {
  if (typeof navigator === 'undefined' || navigator.mediaDevices?.getUserMedia === undefined || typeof MediaRecorder === 'undefined') {
    throw new Error('Microphone recording is not supported in this browser.')
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const preferred = pickMimeType()
  let recorder: MediaRecorder
  try {
    recorder = preferred === undefined ? new MediaRecorder(stream) : new MediaRecorder(stream, { mimeType: preferred })
  } catch (error: unknown) {
    stopTracks(stream)
    throw error
  }
  const chunks: Blob[] = []
  let settled = false
  const meter = createAudioMeter(stream)
  const release = (): void => {
    meter?.close()
    stopTracks(stream)
  }
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  })
  recorder.start()
  return {
    ...meter === undefined ? {} : { readLevels: meter.readLevels },
    stop: () => new Promise<RecordedClip>((resolve, reject) => {
      if (settled) { reject(new Error('Recorder already stopped.')); return }
      settled = true
      recorder.addEventListener('stop', () => {
        release()
        const mimeType = recorder.mimeType || preferred || 'audio/webm'
        const blob = new Blob(chunks, { type: mimeType })
        void blob.arrayBuffer().then(
          buffer => { resolve({ audioBase64: bytesToBase64(new Uint8Array(buffer)), mimeType }) },
          reject,
        )
      }, { once: true })
      recorder.addEventListener('error', () => {
        release()
        reject(new Error('Audio recording failed.'))
      }, { once: true })
      recorder.stop()
    }),
    cancel() {
      if (settled) return
      settled = true
      if (recorder.state !== 'inactive') recorder.stop()
      release()
    },
  }
}
