/** Shared paged On the Go topic deck with adaptive zero-scroll layout, animated swipe, and inline waveform dictation. */
import { type ReactElement } from 'react';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { DecisionsActions } from '../contract.ts';
import { type PlayDictationCue } from './chime.ts';
import { type OnTheGoPage } from './model.ts';
import { type StartRecorder } from './recorder.ts';
/** Props of {@link OnTheGoDeck}. */
export interface OnTheGoDeckProps {
    readonly pages: readonly OnTheGoPage[];
    readonly from: 'view' | 'page';
    readonly requests: DecisionsActions;
    readonly t: TranslateNS<'decisions'>;
    readonly emptyMessage: string;
    readonly archived?: boolean | undefined;
    /** Resolve a thread's title on the global page; omitted inside a single thread view. */
    readonly threadTitleOf?: ((sessionId: SessionId) => string) | undefined;
    readonly onOpenThread?: ((sessionId: SessionId) => void) | undefined;
    readonly openFile?: ((sessionId: SessionId, path: string, options?: {
        line?: number;
    }) => void) | undefined;
    readonly openExternalLink: (url: string) => void;
    readonly startRecorder?: StartRecorder | undefined;
    readonly playCue?: PlayDictationCue | undefined;
}
/**
 * Render one unified On the Go topic page at a time with adaptive layout, animated swipe paging, read-aloud, and inline live-waveform dictation.
 */
export declare function OnTheGoDeck(props: OnTheGoDeckProps): ReactElement;
//# sourceMappingURL=OnTheGoDeck.d.ts.map