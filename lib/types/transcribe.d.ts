import type { TranscribeRequest, TranscribeResult } from './types.ts';
/** Resolved STT deployment settings. */
export interface TranscribeOptions {
    readonly model: string;
    readonly baseUrl: string;
    readonly apiKeyEnv: string;
    readonly timeoutMs: number;
    readonly maxAudioBytes: number;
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