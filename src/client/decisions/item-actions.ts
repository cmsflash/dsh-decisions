/** The requests one decision sends, and how each outcome changes what the item shows. */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AttachedImage, DecisionAnswerId, DecisionRecord } from '../../host/types.ts'
import type { RestoreFollowUpResult } from '../archive/ArchivedFollowUps.tsx'
import type { DecisionsActions } from '../contract.ts'
import { browserTimeZone } from '../shared/timeZone.ts'
import { sendFailureText } from '../shared/images.tsx'
import type { ItemUi } from './view-store.ts'
import { archiveFailureCode } from '../shared/archive-failure.ts'

/** What the item operations need from where the item is mounted. */
export interface ItemActionDeps {
  readonly actions: DecisionsActions
  /** The surface the item is on. */
  readonly from: 'view' | 'page'
  /** Change the item's view state. */
  readonly onUi: (patch: Partial<ItemUi>) => void
  /** The copy, for failures the Host explains. */
  readonly t: TranslateNS<'decisions'>
}

/** The operations of one decision. Each settles once the item's view state says what happened. */
export interface ItemOperations {
  /** @returns whether the answer was recorded. */
  answerOption(letter: string): Promise<boolean>
  /** @returns whether the answer was recorded, so the box may be cleared. */
  answerText(text: string, images: readonly AttachedImage[]): Promise<boolean>
  /** @returns whether the question was recorded. */
  followUp(text: string, images: readonly AttachedImage[]): Promise<boolean>
  /** Retract an answer; the item is drawn from the record the Host returns, whatever the Host did about the thread. */
  retract(answerId: DecisionAnswerId): Promise<void>
  /** Archive an open item without creating a marker. */
  archive(): Promise<boolean>
  /** Archive one follow-up entry under this decision. */
  archiveFollowUp(entryIndex: number, entryLabel: string): Promise<boolean>
  /** Restore one archived follow-up entry under this decision. */
  restoreFollowUp(entryIndex: number): Promise<RestoreFollowUpResult>
}

/**
 * Bind the operations of one decision.
 * @param item - the decision as the item shows it.
 * @param deps - the actions, the surface and the item's view state setter.
 * @returns the operations.
 */
export function itemOperations(item: DecisionRecord, deps: ItemActionDeps): ItemOperations {
  const { actions, from, onUi } = deps
  const answer = async (pending: string, choice: { option: string } | { text: string; images?: readonly AttachedImage[] }): Promise<boolean> => {
    onUi({ pending, notice: null, noticeText: undefined })
    const result = await actions.answer({ itemId: item.id, revision: item.revision, from, clientTimeZone: browserTimeZone(), ...choice })
    if (!result.ok) {
      onUi({ pending: null, notice: 'failed', noticeText: sendFailureText(result.error, deps.t) })
      return false
    }
    const { outcome } = result.value
    onUi({ pending: null, record: result.value.item, notice: outcome === 'stale' || outcome === 'archived' ? outcome : null })
    return outcome === 'recorded'
  }
  return {
    answerOption: letter => answer(`option:${letter}`, { option: letter }),
    answerText: (text, images) => answer('text', { text, ...images.length === 0 ? {} : { images } }),
    followUp: async (text, images) => {
      onUi({ pending: 'followUp', notice: null, noticeText: undefined })
      const result = await actions.followUp({
        itemId: item.id, text, ...images.length === 0 ? {} : { images }, from, clientTimeZone: browserTimeZone(),
      })
      if (!result.ok) {
        onUi({ pending: null, notice: 'failed', noticeText: sendFailureText(result.error, deps.t) })
        return false
      }
      const { outcome } = result.value
      const record = result.value.item?.kind === 'decision' ? { record: result.value.item } : {}
      onUi({ pending: null, ...record, notice: outcome === 'archived' ? 'archived' : null })
      return outcome === 'recorded'
    },
    retract: async (answerId) => {
      onUi({ pending: 'retract', notice: null })
      const result = await actions.cancelAnswer({ itemId: item.id, answerId })
      onUi(result.ok ? { pending: null, record: result.value.item } : { pending: null, notice: 'failed' })
    },
    archive: async () => {
      onUi({ pending: 'archive', notice: null, noticeText: undefined, noticeLabel: undefined })
      try {
        const result = await actions.archive({ itemId: item.id })
        if (!result.ok) {
          onUi({ pending: null, notice: 'archive-failed', noticeText: result.error.code })
          return false
        }
      } catch (error: unknown) {
        onUi({ pending: null, notice: 'archive-failed', noticeText: archiveFailureCode(error) })
        return false
      }
      onUi({ pending: null })
      return true
    },
    archiveFollowUp: async (entryIndex, entryLabel) => {
      onUi({ pending: `archiveFollowUp:${entryIndex}`, notice: null, noticeText: undefined, noticeLabel: undefined })
      try {
        const result = await actions.archiveEntry({ itemId: item.id, entryIndex })
        if (!result.ok) {
          onUi({ pending: null, notice: 'archive-failed', noticeText: result.error.code, noticeLabel: entryLabel })
          return false
        }
        onUi({ pending: null, record: result.value as DecisionRecord })
      } catch (error: unknown) {
        onUi({ pending: null, notice: 'archive-failed', noticeText: archiveFailureCode(error), noticeLabel: entryLabel })
        return false
      }
      return true
    },
    restoreFollowUp: async (entryIndex) => {
      try {
        const result = await actions.restore({ itemId: item.id, entryIndex })
        if (!result.ok) return { ok: false, code: result.error.code }
        onUi({ pending: null, record: result.value as DecisionRecord })
        return { ok: true }
      } catch (error: unknown) {
        return { ok: false, code: archiveFailureCode(error) }
      }
    },
  }
}
