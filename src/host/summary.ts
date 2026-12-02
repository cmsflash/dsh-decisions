/** Catalog rows and whose move an item is, derived from stored records. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { formatLabel } from './labels.ts'
import type { DecisionStore } from './store.ts'
import type {
  DecisionRecord, Instant, ItemRecord, ItemSummary, Move, QaEntry, QaFamilyRecord, ThreadRecord, ThreadSummary, ThreadView,
} from './types.ts'

const TITLE_LENGTH = 160

function pending(entries: readonly QaEntry[]): readonly QaEntry[] {
  return entries.filter(entry => entry.dropped === undefined && entry.answer === undefined)
}

/** An imported item whose file gave no time has the import's own time as `raisedAt`. */
function importedAtOf(item: DecisionRecord | QaFamilyRecord): { importedAt?: Instant } {
  const [first] = item.history
  return first?.what === 'imported' && first.at === item.raisedAt ? { importedAt: first.at } : {}
}

/**
 * Decide whose move an item is.
 * @param item - a stored item.
 * @returns whose move it is.
 */
export function moveOf(item: ItemRecord): Move {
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
    case 'log':
      return 'none'
  }
}

/**
 * Project an item to its catalog row.
 * @param item - a stored item.
 * @param thread - the owning thread's record, for its letters and `qaSeenAt`.
 * @returns the item's catalog row.
 */
export function summaryOf(item: ItemRecord, thread: ThreadRecord): ItemSummary {
  const base = {
    id: item.id,
    sessionId: item.sessionId,
    kind: item.kind,
    number: item.number,
    label: formatLabel(thread.letters[item.kind], item.number),
    move: moveOf(item),
  }
  switch (item.kind) {
    case 'decision':
      return {
        ...base,
        title: item.title,
        state: item.state,
        ...item.urgency === undefined ? {} : { urgency: item.urgency.tier },
        raisedAt: item.raisedAt,
        ...importedAtOf(item),
        updatedAt: item.updatedAt,
      }
    case 'qa': {
      const seenAt = thread.qaSeenAt
      const unseen = item.state === 'live' && item.entries.some(entry =>
        entry.dropped === undefined && entry.answeredAt !== undefined && (seenAt === undefined || entry.answeredAt > seenAt))
      return {
        ...base,
        title: item.entries.slice(0, 1).map(entry => entry.question).join('').replaceAll(/\s+/gu, ' ').trim().slice(0, TITLE_LENGTH),
        state: item.state,
        unseenAnswer: unseen,
        raisedAt: item.raisedAt,
        ...importedAtOf(item),
        updatedAt: item.updatedAt,
      }
    }
    case 'log':
      return { ...base, title: item.title, state: 'logged', raisedAt: item.loggedAt, updatedAt: item.loggedAt }
  }
}

/**
 * Project a thread record to its catalog row.
 * @param thread - a stored thread record.
 * @returns the thread's catalog row.
 */
export function threadSummaryOf(thread: ThreadRecord): ThreadSummary {
  return {
    sessionId: thread.sessionId,
    enabled: thread.enabled,
    letters: thread.letters,
    ...thread.qaSeenAt === undefined ? {} : { qaSeenAt: thread.qaSeenAt },
    ...thread.legacy === undefined ? {} : { legacy: thread.legacy },
  }
}

/**
 * The body behind `decisions/thread`.
 * @param store - the store.
 * @param sessionId - the thread.
 * @returns the thread's catalog row, `null` when it has no record, and every item body in number order per kind.
 */
export function threadView(store: DecisionStore, sessionId: SessionId): ThreadView {
  const thread = store.thread(sessionId)
  return { thread: thread === undefined ? null : threadSummaryOf(thread), items: store.items(sessionId) }
}
