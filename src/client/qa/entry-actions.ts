/** Archive and restore operations for follow-up entries inside a Q&A family. */
import { useState } from 'react'
import type { QaFamilyRecord } from '../../host/types.ts'
import type { RestoreFollowUpResult } from '../archive/ArchivedFollowUps.tsx'
import type { DecisionsActions } from '../contract.ts'
import { archiveFailureCode } from '../shared/archive-failure.ts'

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
