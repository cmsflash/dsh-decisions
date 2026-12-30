/** Synthesized Web Audio cues: a crisp paper-slide swoosh on dictation send and a soft cue on failure. */
/** Outcome cue kind played after On the Go dictation settles. */
export type DictationCueKind = 'committed' | 'error';
/** Injectable cue player used by `OnTheGoDeck` and tests. */
export type PlayDictationCue = (kind: DictationCueKind) => void;
/** Lifecycle handle for priming an AudioContext on user tap and playing delayed cues. */
export interface DictationAudioCues {
    /** Unlock or resume the AudioContext synchronously inside a tap handler before async STT waits. */
    prime(): void;
    /** Play one short synthesized confirmation or error cue. */
    play(kind: DictationCueKind): void;
    /** Close the owned AudioContext on unmount. */
    dispose(): void;
}
/**
 * Create a lazy, browser-safe Web Audio cue player owned by one mounted deck.
 * @returns handle supporting synchronous tap priming, cue playback, and disposal.
 */
export declare function createBrowserDictationCues(): DictationAudioCues;
//# sourceMappingURL=chime.d.ts.map