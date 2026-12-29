/** Speech-to-text transcription over any OpenAI-compatible `/audio/transcriptions` route (e.g. LiteLLM Voxtral). */
import { Buffer } from 'node:buffer'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type { TranscribeRequest, TranscribeResult } from './types.ts'

/** Resolved STT deployment settings. */
export interface TranscribeOptions {
  readonly model: string
  readonly baseUrl: string
  readonly apiKeyEnv: string
  readonly timeoutMs: number
  readonly maxAudioBytes: number
  readonly env?: Readonly<Record<string, string | undefined>>
  readonly fetchImpl?: typeof fetch
}

const MIME_EXT: Readonly<Record<string, string>> = {
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
}

function baseMime(mimeType: string): string {
  return mimeType.split(';', 1)[0]!.trim().toLowerCase()
}

function extensionFor(mimeType: string): string {
  return MIME_EXT[baseMime(mimeType)] ?? 'webm'
}

/**
 * Transcribe one recorded audio clip through the configured `/audio/transcriptions` endpoint.
 * @param request - base64-encoded audio bytes, MIME type, and optional language hint.
 * @param options - validated deployment settings and optional test seams.
 * @returns trimmed transcript text.
 */
export async function transcribeAudio(request: TranscribeRequest, options: TranscribeOptions): Promise<TranscribeResult> {
  const mime = baseMime(request.mimeType)
  if (!mime.startsWith('audio/')) {
    throw new RemoteError('gateway/bad-request', 'Expected an audio MIME type for transcription.', {})
  }
  const bytes = Buffer.from(request.audioBase64, 'base64')
  if (bytes.byteLength === 0) {
    throw new RemoteError('gateway/bad-request', 'The recording is empty.', {})
  }
  if (bytes.byteLength > options.maxAudioBytes) {
    throw new RemoteError('gateway/bad-request', `The recording exceeds the ${options.maxAudioBytes}-byte limit.`, {})
  }
  const env = options.env ?? process.env
  const apiKey = env[options.apiKeyEnv]?.trim() ?? ''
  if (apiKey === '') {
    throw new RemoteError('gateway/internal', `Speech transcription is not configured (${options.apiKeyEnv} is empty).`, {})
  }
  const form = new FormData()
  form.set('model', options.model)
  form.set('file', new Blob([bytes], { type: mime }), `dictation.${extensionFor(mime)}`)
  if (request.language !== undefined && request.language.trim() !== '') {
    form.set('language', request.language.trim())
  }
  const url = `${options.baseUrl.replace(/\/+$/u, '')}/audio/transcriptions`
  const fetchFn = options.fetchImpl ?? fetch
  let response: Response
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(options.timeoutMs),
    })
  } catch (error: unknown) {
    throw new RemoteError('gateway/internal', `Speech transcription request failed: ${String(error)}`, {}, { cause: error })
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 200)
    throw new RemoteError('gateway/internal', `Speech transcription failed with HTTP ${response.status}${detail === '' ? '' : `: ${detail}`}`, {})
  }
  let payload: unknown
  try {
    payload = await response.json()
  } catch (error: unknown) {
    throw new RemoteError('gateway/internal', 'Speech transcription returned invalid JSON.', {}, { cause: error })
  }
  const text = typeof payload === 'object' && payload !== null && 'text' in payload && typeof payload.text === 'string'
    ? payload.text.trim()
    : undefined
  if (text === undefined) {
    throw new RemoteError('gateway/internal', 'Speech transcription response omitted text.', {})
  }
  return { text }
}
