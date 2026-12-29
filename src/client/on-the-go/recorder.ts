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
}

/** Injectable recorder factory used by `DictateOverlay` and tests. */
export type StartRecorder = () => Promise<ActiveRecorder>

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
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  })
  recorder.start()
  return {
    stop: () => new Promise<RecordedClip>((resolve, reject) => {
      if (settled) { reject(new Error('Recorder already stopped.')); return }
      settled = true
      recorder.addEventListener('stop', () => {
        stopTracks(stream)
        const mimeType = recorder.mimeType || preferred || 'audio/webm'
        const blob = new Blob(chunks, { type: mimeType })
        void blob.arrayBuffer().then(
          buffer => { resolve({ audioBase64: bytesToBase64(new Uint8Array(buffer)), mimeType }) },
          reject,
        )
      }, { once: true })
      recorder.addEventListener('error', () => {
        stopTracks(stream)
        reject(new Error('Audio recording failed.'))
      }, { once: true })
      recorder.stop()
    }),
    cancel() {
      if (settled) return
      settled = true
      if (recorder.state !== 'inactive') recorder.stop()
      stopTracks(stream)
    },
  }
}
