/** Global Quiet tab: flat recency-sorted list of active root threads and detached reports with 0 decisions and 0 Q&A. */
import type { ReactElement } from 'react';
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client';
import type { SnapshotSelectorHook, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { QuietThreadRow } from '../on-the-go/model.ts';
/** Props of {@link QuietThreads}. */
export interface QuietThreadsProps {
    readonly rows: readonly QuietThreadRow[];
    readonly statuses: SnapshotSelectorHook<SessionStatusSnapshot>;
    readonly onOpen: (sessionId: SessionId) => void;
    readonly t: TranslateNS<'decisions'>;
}
/** Render the flat recency-sorted Quiet threads tab on the global Decisions page. */
export declare function QuietThreads({ rows, statuses, onOpen, t }: QuietThreadsProps): ReactElement;
//# sourceMappingURL=QuietThreads.d.ts.map