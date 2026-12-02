import type { ArchiveListState } from '../contract.ts'

/** Empty source used before a keyed archive snapshot has mounted. */
export const EMPTY: ArchiveListState = {
  status: 'idle', total: 0, items: [], loadingMore: false, loadError: null, errorPage: null,
  restoring: new Set(), restoreErrors: new Map(),
}
