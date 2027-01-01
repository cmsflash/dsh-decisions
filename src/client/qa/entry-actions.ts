/** Follow-up send, archive and restore operations for entries inside a Q&A family. */
import { useState } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AttachedImage, DecisionItemId, QaFamilyRecord } from '../../host/types.ts'
import type { RestoreFollowUpResult } from '../archive/ArchivedFollowUps.tsx'
import type { DecisionsActions } from '../contract.ts'
import { archiveFailureCode } from '../shared/archive-failure.ts'
import { sendFailureText } from '../shared/images.tsx'
import { browserTimeZone } from '../shared/timeZone.ts'

/** Parameters for sending a follow-up question under one Q&A family. */
export interface SendQaFollowUpParams {
  readonly itemId: DecisionItemId
  readonly text: string
  readonly images: readonly AttachedImage[]
  readonly from: 'view' | 'page'
  readonly actions: DecisionsActions
  readonly t: TranslateNS<'decisions'>
  readonly onRecorded: (item: QaFamilyRecord) => void
  readonly onFailure: (message: string) => void
  readonly clearFailure: () => void
}

/**
 * Send a follow-up question under a Q&A family, updating local state or surfacing an error.
 * @param params - item id, trimmed text, optional attached images, surface, bound actions, translator and callbacks.
 * @returns resolves once recorded; rejects on failure so the inline input retains its draft.
 */
export async function sendQaFollowUp(params: SendQaFollowUpParams): Promise<void> {
  const { itemId, text, images, from, actions, t, onRecorded, onFailure, clearFailure } = params
  clearFailure()
  try {
    const result = await actions.followUp({
      itemId, text, ...images.length === 0 ? {} : { images }, from, clientTimeZone: browserTimeZone(),
    })
    if (result.ok && result.value.outcome === 'recorded') {
      if (result.value.item?.kind === 'qa') onRecorded(result.value.item)
      return
    }
    const explained = result.ok ? undefined : sendFailureText(result.error, t)
    onFailure(explained ?? (result.ok && result.value.outcome === 'archived' ? t('qa.archived') : t('qa.sendFailed')))
  } catch {
    onFailure(t('qa.sendFailed'))
  }
  throw new Error('the follow-up was not recorded')
}

/** State and handlers for archiving and restoring follow-ups of one Q&A family. */
export interface QaFollowUpArchiveState {
  readonly current: QaFamilyRecord
  readonly pendingIndex: number | undefined
  readonly setLatest: (record: QaFamilyRecord) => void
  readonly archiveEntry: (entryIndex: number, entryLabel: string) => Promise<boolean>
  readonly restoreEntry: (entryIndex: number) => Promise<RestoreFollowUpResult>
}

/**
 * Reconcile optimistic follow-up archive/restore responses with fetched family bodies.
 * @param item - latest fetched family record.
 * @param actions - bound Remote actions.
 * @param onArchiveError - surface a follow-up archive failure on the owning family.
 * @param clearError - clear any previous failure before starting a request.
 * @returns the latest family record, pending follow-up index and archive/restore callbacks.
 */
export function useQaFollowUpArchive(
  item: QaFamilyRecord,
  actions: DecisionsActions,
  onArchiveError: (code: string | undefined, entryLabel: string) => void,
  clearError: () => void,
): QaFollowUpArchiveState {
  const [latest, setLatest] = useState<QaFamilyRecord | null>(null)
  const [pendingIndex, setPendingIndex] = useState<number | undefined>()
  const current = latest !== null && latest.updatedAt >= item.updatedAt ? latest : item
  const archiveEntry = async (entryIndex: number, entryLabel: string): Promise<boolean> => {
    clearError()
    setPendingIndex(entryIndex)
    try {
      const answeredAt = entryIndex === 0 ? current.entries[0]?.answeredAt : undefined
      const result = await actions.archiveEntry({ itemId: current.id, entryIndex, ...answeredAt === undefined ? {} : { answeredAt } })
      if (!result.ok) {
        onArchiveError(result.error.code, entryLabel)
        return false
      }
      setLatest(result.value as QaFamilyRecord)
    } catch (error: unknown) {
      onArchiveError(archiveFailureCode(error), entryLabel)
      return false
    } finally {
      setPendingIndex(undefined)
    }
    return true
  }
  const restoreEntry = async (entryIndex: number): Promise<RestoreFollowUpResult> => {
    try {
      const result = await actions.restore({ itemId: current.id, entryIndex })
      if (!result.ok) return { ok: false, code: result.error.code }
      setLatest(result.value as QaFamilyRecord)
      return { ok: true }
    } catch (error: unknown) {
      return { ok: false, code: archiveFailureCode(error) }
    }
  }
  return { current, pendingIndex, setLatest, archiveEntry, restoreEntry }
}
