/** Finished-state rules shared by the Host archive and browser catalogs. */
import type { ArchiveReason, ItemRecord, ItemSummary } from './types.ts'

/**
 * Infer automatic archival without adding fields to released results.
 * @param item - a stored decision/question, or its catalog summary.
 * @returns why it finished, or `undefined` while it remains live.
 */
export function archiveReasonOf(item: ItemRecord | ItemSummary): ArchiveReason | undefined {
  if (item.kind === 'qa') return item.state === 'dropped' ? 'dropped' : undefined
  if (item.kind === 'log') return undefined
  if (item.state === 'dropped') return 'dropped'
  if (item.state === 'closed') return 'closed'
  if (item.state !== 'answered') return undefined
  if ('move' in item) return item.move === 'none' ? 'done' : undefined
  const owed = item.followUps.some(entry => entry.dropped === undefined && entry.answer === undefined)
  const unread = item.answers.some(answer => answer.delivery !== undefined && answer.delivery.stage !== 'read')
  return item.consequence?.status === 'done' && !owed && !unread ? 'done' : undefined
}
