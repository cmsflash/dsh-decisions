/** The one-click archive control shown beside an open item's heading. */
import { type ReactElement } from 'react';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { DecisionItemId } from '../../host/types.ts';
/** Props of one item's or follow-up's archive control. */
export interface ArchiveButtonProps {
    readonly itemId: DecisionItemId;
    /** Positive follow-up index when archiving a follow-up instead of the whole item. */
    readonly entryIndex?: number | undefined;
    readonly label: string;
    readonly t: TranslateNS<'decisions'>;
    readonly pending: boolean;
    readonly onArchive: () => Promise<boolean>;
    readonly onEmpty: () => void;
}
/** Resolve the list whose controls need the removal guard. @param element - the clicked control. @returns the containing view or page, or the element itself. */
export declare function archiveRootOf(element: HTMLElement): HTMLElement;
/**
 * Render the shared archive glyph as an always-visible button, guarding the list against the row that moves under the pointer.
 * @param props - the item or follow-up identity, accessible label, pending state and callbacks.
 * @returns the control; success focuses the next peer or the archive disclosure when none remains.
 */
export declare function ArchiveButton(props: ArchiveButtonProps): ReactElement;
//# sourceMappingURL=ArchiveButton.d.ts.map