/** Searchable Q&A bodies loaded twenty threads at a time on the global page. */
import { type ReactElement } from 'react';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import { type PageItemFace } from './shared.ts';
/** Q&A browser props. */
export interface QaResultsProps {
    readonly sessionIds: readonly SessionId[];
    readonly titleOf: (sessionId: SessionId) => string;
    readonly face: PageItemFace;
}
/**
 * Render every live Q&A family matching a text query, fetching bodies in batches of twenty threads.
 * @param props - live threads, their titles and the shared item face.
 * @returns the search controls, families and loading/error states.
 */
export declare function QaResults({ sessionIds, titleOf, face }: QaResultsProps): ReactElement;
//# sourceMappingURL=QaResults.d.ts.map