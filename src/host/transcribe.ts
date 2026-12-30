/** Speech-to-text transcription over any OpenAI-compatible `/audio/transcriptions` route (e.g. LiteLLM Voxtral). */
import { Buffer } from 'node:buffer'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type { TranscribeRequest, TranscribeResult } from './types.ts'

/** Default cooldown after HTTP 402 quota/billing exhaustion (15 minutes). */
export const DEFAULT_STT_QUOTA_COOLDOWN_MS = 900_000
/** Default cooldown after HTTP 429, 5xx, or transport failures (60 seconds). */
export const DEFAULT_STT_TRANSIENT_COOLDOWN_MS = 60_000

/** Resolved STT deployment settings. */
export interface TranscribeOptions {
  readonly model: string
  readonly fallbackModels?: readonly string[]
  readonly baseUrl: string
  readonly apiKeyEnv: string
  readonly timeoutMs: number
  readonly maxAudioBytes: number
  readonly cooldowns?: Map<string, number>
  readonly quotaCooldownMs?: number
  readonly transientCooldownMs?: number
  readonly now?: () => number
  readonly log?: (message: string) => void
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

type AttemptOutcome =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly error: RemoteError; readonly retryable: boolean; readonly cooldownMs: number }

function orderedModels(
  primary: string,
  fallbacks: readonly string[],
  cooldowns: Map<string, number> | undefined,
  nowMs: number,
): string[] {
  const unique = [...new Set([primary, ...fallbacks])]
  const active: string[] = []
  const cooled: string[] = []
  for (const model of unique) {
    if ((cooldowns?.get(model) ?? 0) > nowMs) cooled.push(model)
    else active.push(model)
  }
  return [...active, ...cooled]
}

async function attemptModel(
  model: string,
  blob: Blob,
  filename: string,
  language: string | undefined,
  url: string,
  apiKey: string,
  timeoutMs: number,
  fetchFn: typeof fetch,
  quotaCooldownMs: number,
  transientCooldownMs: number,
): Promise<AttemptOutcome> {
  const form = new FormData()
  form.set('model', model)
  form.set('file', blob, filename)
  if (language !== undefined) form.set('language', language)
  let response: Response
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error: unknown) {
    return {
      ok: false,
      error: new RemoteError('gateway/internal', `Speech transcription request failed: ${String(error)}`, {}, { cause: error }),
      retryable: true,
      cooldownMs: transientCooldownMs,
    }
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 200)
    const error = new RemoteError('gateway/internal', `Speech transcription failed with HTTP ${response.status}${detail === '' ? '' : `: ${detail}`}`, {})
    if (response.status === 402) return { ok: false, error, retryable: true, cooldownMs: quotaCooldownMs }
    if (response.status === 429 || response.status >= 500) return { ok: false, error, retryable: true, cooldownMs: transientCooldownMs }
    return { ok: false, error, retryable: false, cooldownMs: 0 }
  }
  let payload: unknown
  try {
    payload = await response.json()
  } catch (error: unknown) {
    return {
      ok: false,
      error: new RemoteError('gateway/internal', 'Speech transcription returned invalid JSON.', {}, { cause: error }),
      retryable: false,
      cooldownMs: 0,
    }
  }
  const text = typeof payload === 'object' && payload !== null && 'text' in payload && typeof payload.text === 'string'
    ? payload.text.trim()
    : undefined
  if (text === undefined) {
    return {
      ok: false,
      error: new RemoteError('gateway/internal', 'Speech transcription response omitted text.', {}),
      retryable: false,
      cooldownMs: 0,
    }
  }
  return { ok: true, text }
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
  const blob = new Blob([bytes], { type: mime })
  const filename = `dictation.${extensionFor(mime)}`
  const language = request.language !== undefined && request.language.trim() !== '' ? request.language.trim() : undefined
  const url = `${options.baseUrl.replace(/\/+$/u, '')}/audio/transcriptions`
  const fetchFn = options.fetchImpl ?? fetch
  const nowFn = options.now ?? Date.now
  const quotaCooldownMs = options.quotaCooldownMs ?? DEFAULT_STT_QUOTA_COOLDOWN_MS
  const transientCooldownMs = options.transientCooldownMs ?? DEFAULT_STT_TRANSIENT_COOLDOWN_MS
  const models = orderedModels(options.model, options.fallbackModels ?? [], options.cooldowns, nowFn())

  for (let i = 0; ; i++) {
    const model = models[i]!
    const outcome = await attemptModel(
      model, blob, filename, language, url, apiKey, options.timeoutMs, fetchFn, quotaCooldownMs, transientCooldownMs,
    )
    if (outcome.ok) {
      options.cooldowns?.delete(model)
      return { text: outcome.text }
    }
    if (outcome.cooldownMs > 0) options.cooldowns?.set(model, nowFn() + outcome.cooldownMs)
    const next = models[i + 1]
    if (outcome.retryable && next !== undefined) {
      const cooldownNote = outcome.cooldownMs > 0 ? ` (cooling down ${Math.round(outcome.cooldownMs / 1000)}s)` : ''
      options.log?.(`stt: ${model} failed${cooldownNote}, falling back to ${next}: ${outcome.error.message}`)
      continue
    }
    options.log?.(`stt: ${model} failed: ${outcome.error.message}`)
    throw outcome.error
  }
}
