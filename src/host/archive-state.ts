/** Finished-state rules shared by the Host archive and browser catalogs. */
import type { ArchiveReason, ItemRecord, ItemSummary } from './types.ts'
import { moveOf } from './item-move.ts'

function unfinishedDelivery(item: ItemRecord): boolean {
  return item.kind === 'decision' && item.answers.some(answer =>
    answer.delivery !== undefined && answer.delivery.stage !== 'read'
    || answer.cancel?.delivery !== undefined && answer.cancel.delivery.stage !== 'read')
}

/**
 * Decide why an item is finished, without claiming that the Host has stored it in the archive.
 * @param item - a stored decision/question, or its catalog summary.
 * @returns why it finished, or `undefined` while follow-ups or delivery remain outstanding.
 */
export function archiveReasonOf(item: ItemRecord | ItemSummary): ArchiveReason | undefined {
  if (item.kind === 'qa') return item.state === 'dropped' ? 'dropped' : undefined
  if (item.kind === 'log' || (item.state !== 'closed' && item.state !== 'answered' && item.state !== 'dropped')) return undefined
  if (item.state === 'dropped') return 'dropped'
  if (!('move' in item) && unfinishedDelivery(item)) return undefined
  if (moveOf(item) !== 'none') return undefined
  if (item.state === 'closed') return 'closed'
  return 'move' in item || item.consequence?.status === 'done' ? 'done' : undefined
}
