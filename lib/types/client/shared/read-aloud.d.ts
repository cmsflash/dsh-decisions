/** Optional read-aloud context and per-item / per-entry Play/Pause button. */
import { type ReactElement, type ReactNode } from 'react';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { DecisionItemId } from '../../host/types.ts';
import { type ReadAloudSupport } from '../data/read-aloud.ts';
/**
 * Provide optional read-aloud support to items and entries rendered below.
 * @param props.support - reactive handle to `dsh-read-aloud`; when absent, buttons render nothing.
 * @param props.t - namespace translator.
 * @param props.children - view subtree.
 * @returns provider wrapping the subtree.
 */
export declare function ReadAloudProvider(props: {
    readonly support: ReadAloudSupport | undefined;
    readonly t: TranslateNS<'decisions'>;
    readonly children: ReactNode;
}): ReactElement;
/** Return the active read-aloud support handle when available, or `undefined` when absent. */
export declare function useReadAloudSupport(): ReadAloudSupport | undefined;
/** Props of one decision or follow-up / Q&A entry read-aloud button. */
export interface ReadAloudButtonProps {
    readonly sessionId: SessionId;
    readonly itemId: DecisionItemId;
    /** Omitted for a decision's core pitch; non-negative integer for a follow-up or Q&A entry. */
    readonly entryIndex?: number | undefined;
    readonly label: string;
}
/**
 * Render one item's or entry's read-aloud control, or nothing when `@dsh-external/dsh-read-aloud` is absent.
 * @param props - owning session, item id, optional entry index, and human-readable label.
 * @returns Play/Pause icon button, or `null` when read-aloud is unavailable.
 */
export declare function ReadAloudButton(props: ReadAloudButtonProps): ReactElement | null;
//# sourceMappingURL=read-aloud.d.ts.map