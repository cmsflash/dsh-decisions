/** Browser microphone capture helper for On the Go 1-tap dictation. */
/** One completed recording ready for `decisions/transcribe`. */
export interface RecordedClip {
    readonly audioBase64: string;
    readonly mimeType: string;
}
/** Active recording session with explicit stop (returning audio) and cancel (discarding audio). */
export interface ActiveRecorder {
    stop(): Promise<RecordedClip>;
    cancel(): void;
    /** Optional live normalized audio waveform bar heights in `[0.18, 1]`. */
    readonly readLevels?: () => readonly number[];
}
/** Injectable recorder factory used by `OnTheGoDeck` and tests. */
export type StartRecorder = () => Promise<ActiveRecorder>;
/** Number of live waveform bars rendered inside an active dictation button. */
export declare const WAVE_BAR_COUNT = 8;
/** Calm baseline bar heights shown before Web Audio samples arrive or when Web Audio is unavailable. */
export declare const IDLE_WAVE_BARS: readonly number[];
/**
 * Start capturing microphone audio via `MediaRecorder` over HTTPS / loopback.
 * @returns active handle whose `stop()` flushes final chunks and releases all tracks.
 */
export declare function startBrowserRecorder(): Promise<ActiveRecorder>;
//# sourceMappingURL=recorder.d.ts.map