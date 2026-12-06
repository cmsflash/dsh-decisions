/** Per-thread state of the Decisions view that is not stored on the Host: requests in flight and their outcomes. */
import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-store'
import type { DecisionRecord } from '../../host/types.ts'

/** The line an item shows after a request did not do what was asked. */
export type ItemNotice = 'stale' | 'archived' | 'failed' | 'archive-failed'

/** View state of one decision. */
export interface ItemUi {
  /** The request in flight: `option:A`, `text`, `followUp` or `retract`. */
  readonly pending: string | null
  readonly notice: ItemNotice | null
  /** The latest record a request returned; shown until the fetched body is newer. */
  readonly record: DecisionRecord | null
  /** Stable Remote error code used by the archive failure mapper. */
  readonly noticeText?: string | undefined
  /** Label of the follow-up whose archive request failed; omitted uses the decision's own label. */
  readonly noticeLabel?: string | undefined
}

/** View state of a decision nothing was done to. */
export const IDLE_ITEM: ItemUi = { pending: null, notice: null, record: null }

/** View state by item id. */
export interface DecisionsViewState {
  items: Record<string, ItemUi>
}

/** Declared write set of the view store. */
type DecisionsViewActions = {
  setItem: (draft: DecisionsViewState, itemId: string, patch: Partial<ItemUi>) => void
}

/**
 * Declare the per-thread store of the Decisions view.
 * @returns the store handle.
 */
export function createDecisionsViewStore(): EngineStoreHandle<DecisionsViewState, DecisionsViewActions> {
  return defineStore({
    init: (): DecisionsViewState => ({ items: {} }),
    actions: {
      setItem: (draft, itemId: string, patch: Partial<ItemUi>) => {
        draft.items[itemId] = { ...IDLE_ITEM, ...draft.items[itemId], ...patch }
      },
    },
  })
}

/**
 * Pick the version of a decision to draw.
 * @param fetched - the body the thread fetch returned.
 * @param returned - the record the latest request returned, if any.
 * @returns the one updated last; the returned record on a tie.
 */
export function latestRecord(fetched: DecisionRecord, returned: DecisionRecord | null | undefined): DecisionRecord {
  return returned !== null && returned !== undefined && returned.updatedAt >= fetched.updatedAt ? returned : fetched
}
