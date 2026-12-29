/** Shared paged On the Go topic deck (D1: Cockpit Split for Decisions, D2: Giant Play Orb for Follow-ups & Q&A). */
import { type ReactElement } from 'react';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { DecisionsActions } from '../contract.ts';
import { type OnTheGoPage } from './model.ts';
import type { StartRecorder } from './recorder.ts';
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
}
/**
 * Render one unified On the Go topic page at a time with swipe/Prev/Next paging, read-aloud, and 1-tap dictation.
 */
export declare function OnTheGoDeck(props: OnTheGoDeckProps): ReactElement;
//# sourceMappingURL=OnTheGoDeck.d.ts.map