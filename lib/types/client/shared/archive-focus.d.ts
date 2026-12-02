import type { DecisionItemId } from '../../host/types.ts';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
/**
 * Focus the heading of one live item, making it programmatically focusable without adding a tab stop.
 * @param item - the item's article or global summary row.
 * @returns whether a heading existed and received focus.
 */
export declare function focusItemHeading(item: HTMLElement): boolean;
/**
 * Focus a restored item only after its live row exists; archived rows deliberately use another attribute.
 * @param itemId - the restored record's stable id.
 * @returns whether a live heading received focus.
 */
export declare function focusRestoredHeading(itemId: DecisionItemId): boolean;
/**
 * Track one request to focus the archive disclosure after the last live row leaves.
 * @returns the root ref and the callback an item calls when no other live item remains.
 */
export declare function useArchiveFocus(defaultSessionId?: SessionId): {
    readonly root: (node: HTMLElement | null) => void;
    readonly focusArchive: (sessionId?: SessionId) => void;
};
//# sourceMappingURL=archive-focus.d.ts.map