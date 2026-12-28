import type { DecisionItemId } from '../../host/types.ts';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
/**
 * Focus the heading of one live item, making it programmatically focusable without adding a tab stop.
 * @param item - the item's article or global summary row.
 * @param options - prevent focus scrolling when the caller positions the row.
 * @returns whether a heading existed and received focus.
 */
export declare function focusItemHeading(item: HTMLElement, options?: FocusOptions): boolean;
/**
 * Focus a restored item only after its live row exists; archived rows deliberately use another attribute.
 * @param itemId - the restored record's stable id.
 * @returns whether a live heading received focus.
 */
export declare function focusRestoredHeading(itemId: DecisionItemId): boolean;
/**
 * Focus the heading of one live follow-up entry without adding a tab stop.
 * @param entry - the follow-up container.
 * @param options - prevent focus scrolling when the caller keeps the viewport in place.
 * @returns whether a question heading existed and received focus.
 */
export declare function focusEntryHeading(entry: HTMLElement, options?: FocusOptions): boolean;
/**
 * Focus a restored follow-up once its live entry exists.
 * @param itemId - owning item id.
 * @param entryIndex - restored follow-up index.
 * @returns whether the live entry received focus.
 */
export declare function focusRestoredEntry(itemId: DecisionItemId, entryIndex: number): boolean;
/**
 * Track focus moves when archiving the last live follow-up or restoring an archived follow-up.
 * @param itemId - owning decision or Q&A family id.
 * @returns callbacks to focus the inline archived follow-ups disclosure or a restored follow-up.
 */
export declare function useFollowUpFocus(itemId: DecisionItemId): {
    readonly focusArchive: () => void;
    readonly focusRestored: (entryIndex: number) => void;
};
/**
 * Track one request to focus the archive disclosure after the last live row leaves.
 * @returns the root ref and callbacks for archived disclosure and restored-item focus.
 */
export declare function useArchiveFocus(defaultSessionId?: SessionId): {
    readonly root: (node: HTMLElement | null) => void;
    readonly focusArchive: (sessionId?: SessionId) => void;
    readonly focusRestored: (itemId: DecisionItemId) => void;
};
//# sourceMappingURL=archive-focus.d.ts.map