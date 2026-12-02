/** The follow-up questions under a decision, and the box that asks another. */
import type { ReactElement } from 'react';
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import { type DecisionMarkdown } from '../../host/markdown.ts';
import type { DecisionRecord } from '../../host/types.ts';
/** Props of the follow-ups of a decision. */
export interface FollowUpsProps {
    readonly item: DecisionRecord;
    /** The decision's Markdown; its follow-ups are the ones shown. */
    readonly markdown: DecisionMarkdown;
    readonly t: TranslateNS<'decisions'>;
    readonly labels: MarkdownLabels;
    readonly draft: string;
    readonly onDraft: (value: string) => void;
    /** A request of the item is in flight. */
    readonly busy: boolean;
    readonly onAsk: (text: string) => void;
}
/**
 * Render the follow-ups of a decision and the box that asks another.
 * @param props - the decision, its Markdown, the copy, the box's text and the ask callback.
 * @returns the label when there is a follow-up, each question and its answer as the file writes them, and the box. A
 * question the thread has not answered or dispatched has no answer line.
 */
export declare function FollowUps(props: FollowUpsProps): ReactElement;
//# sourceMappingURL=FollowUps.d.ts.map