/** Shared click-to-record dictation state machine, level-filled mic icon, context provider, and inline textarea control. */
import { type ReactElement, type ReactNode, type RefObject } from 'react';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { DecisionsActions } from '../contract.ts';
import { type StartRecorder } from '../on-the-go/recorder.ts';
/** Phase of one dictation session. */
export type DictationPhase = 'idle' | 'requesting' | 'recording' | 'transcribing' | 'error';
/** Selection span inside a plain textarea. */
export interface TextareaSelection {
    readonly start: number;
    readonly end: number;
}
/**
 * Hollow outline microphone whose capsule fills upward proportionally to the detected audio level (`0..1`).
 * @param props.size - pixel size of the square SVG.
 * @param props.level - normalized fill level in `[0, 1]`; `0` renders a pure hollow outline.
 * @returns inline SVG element.
 */
export declare function MicLevelIcon({ size, level }: {
    readonly size: number;
    readonly level?: number;
}): ReactElement;
/**
 * Insert a transcribed clip at the captured selection with word-boundary spacing between adjacent Latin/digit tokens.
 * @param current - current textarea text.
 * @param selection - selection range where the clip belongs.
 * @param spoken - trimmed non-empty transcript.
 * @returns merged text and the caret index right after the inserted clip.
 */
export declare function mergeTranscript(current: string, selection: TextareaSelection, spoken: string): {
    readonly text: string;
    readonly caret: number;
};
/** Options of {@link useDictationSession}. */
export interface DictationSessionOptions {
    readonly transcribe: DecisionsActions['transcribe'];
    readonly t: TranslateNS<'decisions'> | undefined;
    readonly startRecorder?: StartRecorder | undefined;
    /** Resets and cancels any in-flight dictation when changed (e.g. session or composer mode switch). */
    readonly resetKey?: string | undefined;
    /** Called with the trimmed non-empty transcript; return `null` when inserted or an error string otherwise. */
    readonly onTranscript: (spoken: string) => string | null;
    /** Called synchronously right before recording begins. */
    readonly onStart?: (() => void) | undefined;
    /** Called whenever a dictation resets or cancels. */
    readonly onReset?: (() => void) | undefined;
}
/** Reactive state and actions of one click-to-record dictation session. */
export interface DictationSession {
    readonly phase: DictationPhase;
    readonly level: number;
    readonly error: string | null;
    readonly start: () => void;
    readonly stop: () => void;
    readonly cancel: () => void;
    readonly dismissError: () => void;
}
/**
 * Own one click-to-record -> transcribe -> insert lifecycle with live audio level, Escape, tab-hide, resetKey, and unmount cleanup.
 * @param options - transcription remote, translator, optional recorder seam, and transcript receiver.
 * @returns current phase, audio level, error text, and control callbacks.
 */
export declare function useDictationSession(options: DictationSessionOptions): DictationSession;
/**
 * Provide optional STT dictation support to `OptionBox` and `InlineInput` descendants.
 * @param props.transcribe - Host transcription callback; when absent, boxes render no dictation button.
 * @param props.t - namespace translator.
 * @param props.startRecorder - optional recorder seam for tests.
 * @param props.children - view subtree.
 * @returns provider wrapping the subtree.
 */
export declare function DictationProvider(props: {
    readonly transcribe: DecisionsActions['transcribe'];
    readonly t: TranslateNS<'decisions'>;
    readonly startRecorder?: StartRecorder | undefined;
    readonly children: ReactNode;
}): ReactElement;
/** What {@link useInlineDictation} contributes to an inline textarea box. */
export interface InlineDictationResult {
    readonly blocking: boolean;
    readonly button: ReactNode;
    readonly notice: ReactNode;
}
/**
 * Bind an in-place hollow/level-filled mic button to a textarea inside a {@link DictationProvider}.
 * @param options - textarea ref, current draft value, setter, and disabled flag.
 * @returns blocking state, mic button, and optional error notice.
 */
export declare function useInlineDictation(options: {
    readonly area: RefObject<HTMLTextAreaElement | null>;
    readonly value: string;
    readonly onChange: (next: string) => void;
    readonly disabled: boolean;
}): InlineDictationResult;
//# sourceMappingURL=dictation.d.ts.map