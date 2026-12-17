import type { ArchiveListState } from '../contract.ts'

/** Empty source used before a keyed archive snapshot has mounted. */
export const EMPTY: ArchiveListState = {
  supported: false, status: 'idle', total: 0, items: [], loadingMore: false, loadError: null, errorPage: null,
  restoring: new Set(), restoreErrors: new Map(),
}

/**
 * @param state - a thread or global archive snapshot.
 * @returns `undefined` until support is confirmed, so even an empty archive brings back the live buttons.
 */
export function hasArchivedItems(state: ArchiveListState | undefined): boolean | undefined {
  return state?.supported ? state.total > 0 : undefined
}
