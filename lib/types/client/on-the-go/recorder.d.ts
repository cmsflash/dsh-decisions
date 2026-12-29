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
}
/** Injectable recorder factory used by `DictateOverlay` and tests. */
export type StartRecorder = () => Promise<ActiveRecorder>;
/**
 * Start capturing microphone audio via `MediaRecorder` over HTTPS / loopback.
 * @returns active handle whose `stop()` flushes final chunks and releases all tracks.
 */
export declare function startBrowserRecorder(): Promise<ActiveRecorder>;
//# sourceMappingURL=recorder.d.ts.map