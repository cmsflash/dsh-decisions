/** Fullscreen 1-tap voice dictation overlay (D4: A + D5: C) with 1-tap keyboard / Wispr escape sheet. */
import { type ReactElement } from 'react';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { DecisionsActions } from '../contract.ts';
import { type StartRecorder } from './recorder.ts';
/** What the dictated text will be submitted as once transcribed (or typed). */
export interface DictationTarget {
    readonly kind: 'custom' | 'followUp' | 'chat' | 'ask';
    readonly label: string;
    readonly promptSummary: string;
}
/** Props of {@link DictateOverlay}. */
export interface DictateOverlayProps {
    readonly target: DictationTarget;
    readonly requests: Pick<DecisionsActions, 'transcribe'>;
    readonly t: TranslateNS<'decisions'>;
    readonly onSubmit: (text: string) => Promise<boolean>;
    readonly onClose: () => void;
    /** Injectable recorder factory for tests; defaults to {@link startBrowserRecorder}. */
    readonly startRecorder?: StartRecorder | undefined;
}
/**
 * Start recording immediately in mic mode, transcribe via `decisions/transcribe`, and auto-send on Stop (D5: C),
 * while offering a 1-tap switch to a focused keyboard / Wispr Flow textarea sheet.
 */
export declare function DictateOverlay(props: DictateOverlayProps): ReactElement;
//# sourceMappingURL=DictateOverlay.d.ts.map