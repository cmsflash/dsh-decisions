/** Click-to-record dictation button for `conversation.input.activity` (Main Chat, Hero, Sidechat, and Q&A composer). */
import { type ReactElement } from 'react';
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { DecisionsActions } from '../contract.ts';
import type { StartRecorder } from '../on-the-go/recorder.ts';
/** Host transcription action injected into the composer voice button. */
export interface ComposerVoiceInputInjected {
    readonly transcribe: NonNullable<DecisionsActions['transcribe']>;
    readonly startRecorder?: StartRecorder | undefined;
    readonly onStartDictation?: (() => void) | undefined;
}
/** Props of {@link ComposerVoiceInput}. */
export type ComposerVoiceInputProps = Pick<PropsRuntime<'conversation.input.activity'>, 'sessionId' | 'inputActions' | 'locked' | 'onActiveChange' | 'activeInputActions' | 'composerModeId'> & PropsLocale<'decisions'> & InjectFace<ComposerVoiceInputInjected>;
/**
 * Render an in-place hollow microphone button whose capsule fills with the detected audio level while recording,
 * inserting editable text into the active draft (Chat, Sidechat, or resident composer mode such as Q&A).
 * Expands the toolbar slot only to surface recoverable transcription or draft-conflict errors.
 */
export declare function ComposerVoiceInput({ sessionId, inputActions, activeInputActions, composerModeId, locked, onActiveChange, transcribe, startRecorder, onStartDictation, t, }: ComposerVoiceInputProps): ReactElement;
//# sourceMappingURL=ComposerVoiceInput.d.ts.map