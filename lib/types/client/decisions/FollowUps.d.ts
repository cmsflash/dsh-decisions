/** The follow-up questions under a decision, and the box that asks another. */
import type { ReactElement } from 'react';
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { DecisionMarkdown } from '../../host/markdown.ts';
import type { AttachedImage, DecisionRecord } from '../../host/types.ts';
import { type RestoreFollowUpResult } from '../archive/ArchivedFollowUps.tsx';
/** Props of the follow-ups of a decision. */
export interface FollowUpsProps {
    readonly item: DecisionRecord;
    /** The decision's label, for example `D8`. */
    readonly label: string;
    /** The decision's Markdown; its follow-ups are the ones shown. */
    readonly markdown: DecisionMarkdown;
    readonly t: TranslateNS<'decisions'>;
    readonly labels: MarkdownLabels;
    readonly draft: string;
    readonly onDraft: (value: string) => void;
    /** Storage suffix of the box's saved images. */
    readonly imagesKey: string;
    /** A request of the item is in flight. */
    readonly busy: boolean;
    /** The follow-up box's own request is in flight. */
    readonly sending?: boolean | undefined;
    /** Whether the owning thread is currently running. */
    readonly threadRunning?: boolean | undefined;
    /** Whether the owning thread is archived. */
    readonly threadArchived?: boolean | undefined;
    /** Resolves whether the question was recorded. */
    readonly onAsk: (text: string, images: readonly AttachedImage[]) => Promise<boolean>;
    /** Archive/restore callbacks when the Host supports follow-up archiving and the thread is live. */
    readonly archive?: {
        readonly pendingIndex: number | undefined;
        readonly onArchive: (entryIndex: number, entryLabel: string) => Promise<boolean>;
        readonly onRestore: (entryIndex: number) => Promise<RestoreFollowUpResult>;
    } | undefined;
}
/**
 * Render the follow-ups of a decision and the box that asks another.
 * @param props - the decision, its Markdown, the copy, the box's text and the ask callback.
 * @returns the label when there is a follow-up, each question and its answer as the file writes them, the box and any
 * archived follow-ups disclosure. A question the thread has not answered or dispatched has no answer line.
 */
export declare function FollowUps(props: FollowUpsProps): ReactElement;
//# sourceMappingURL=FollowUps.d.ts.map