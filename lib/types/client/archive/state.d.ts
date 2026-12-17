import type { ArchiveListState } from '../contract.ts';
/** Empty source used before a keyed archive snapshot has mounted. */
export declare const EMPTY: ArchiveListState;
/**
 * @param state - a thread or global archive snapshot.
 * @returns `undefined` until support is confirmed, so even an empty archive brings back the live buttons.
 */
export declare function hasArchivedItems(state: ArchiveListState | undefined): boolean | undefined;
//# sourceMappingURL=state.d.ts.map