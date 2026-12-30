import type { TranscribeRequest, TranscribeResult } from './types.ts';
/** Default cooldown after HTTP 402 quota/billing exhaustion (15 minutes). */
export declare const DEFAULT_STT_QUOTA_COOLDOWN_MS = 900000;
/** Default cooldown after HTTP 429, 5xx, or transport failures (60 seconds). */
export declare const DEFAULT_STT_TRANSIENT_COOLDOWN_MS = 60000;
/** Resolved STT deployment settings. */
export interface TranscribeOptions {
    readonly model: string;
    readonly fallbackModels?: readonly string[];
    readonly baseUrl: string;
    readonly apiKeyEnv: string;
    readonly timeoutMs: number;
    readonly maxAudioBytes: number;
    readonly cooldowns?: Map<string, number>;
    readonly quotaCooldownMs?: number;
    readonly transientCooldownMs?: number;
    readonly now?: () => number;
    readonly log?: (message: string) => void;
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly fetchImpl?: typeof fetch;
}
/**
 * Transcribe one recorded audio clip through the configured `/audio/transcriptions` endpoint.
 * @param request - base64-encoded audio bytes, MIME type, and optional language hint.
 * @param options - validated deployment settings and optional test seams.
 * @returns trimmed transcript text.
 */
export declare function transcribeAudio(request: TranscribeRequest, options: TranscribeOptions): Promise<TranscribeResult>;
//# sourceMappingURL=transcribe.d.ts.map