/** Classify whose move an item is from stored state, without depending on the Host store or Node APIs. */
import type { ItemRecord, ItemSummary, Move, QaEntry } from './types.ts'

function pending(entries: readonly QaEntry[]): readonly QaEntry[] {
  return entries.filter(entry => entry.dropped === undefined && entry.archivedAt === undefined && entry.answer === undefined)
}

/**
 * Decide whose move an item is, not whether it is archived. A frame projecting this value cannot represent an
 * unfinished delivery: learn archive state from the existing item { withArchive: true } result or archive count.
 * @param item - a stored body or a projected catalog row.
 * @returns whose move it is; a projected row's existing move.
 */
export function moveOf(item: ItemRecord | ItemSummary): Move {
  if (item.kind === 'log') return 'none'
  if ('move' in item) return item.move
  switch (item.kind) {
    case 'decision': {
      if (item.state === 'dropped') return 'none'
      const waiting = pending(item.followUps)
      if (item.state === 'answered') return item.consequence?.status === 'done' && waiting.length === 0 ? 'none' : 'thread'
      if (item.state === 'closed') return waiting.length === 0 ? 'none' : 'thread'
      if (item.waitingOn !== undefined || waiting.some(entry => entry.dispatchedTo !== undefined)) return 'report'
      return waiting.length > 0 ? 'thread' : 'user'
    }
    case 'qa': {
      if (item.state === 'dropped') return 'none'
      const waiting = pending(item.entries)
      if (waiting.length === 0) return 'none'
      return waiting.every(entry => entry.dispatchedTo !== undefined) ? 'report' : 'thread'
    }
  }
}
