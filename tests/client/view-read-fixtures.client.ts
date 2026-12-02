/** Records and catalog rows the view-read specs share. */
import type {
  DecisionItemId, DecisionRecord, ItemSummary, QaEntry, ThreadSummary,
} from '../../src/host/types.ts'
import { SessionId } from '@deepseek-ai/dsh-session/types'

/** The thread every fixture belongs to unless it says otherwise. */
export const SID = SessionId('session-one')

/** Another thread. */
export const OTHER = SessionId('session-two')

/**
 * Brand an item id.
 * @param value - the raw id.
 * @returns the id as the store types it.
 */
export function itemId(value: string): DecisionItemId {
  return value as DecisionItemId
}

/**
 * Build a catalog row of a thread.
 * @param overrides - fields that differ from an enabled thread with the default letters.
 * @returns the row.
 */
export function threadSummary(overrides: Partial<ThreadSummary> = {}): ThreadSummary {
  return { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' }, ...overrides }
}

/**
 * Build a catalog row of an item.
 * @param number - the item's number; its id and label derive from it.
 * @param overrides - fields that differ from an open decision that is the user's move.
 * @returns the row.
 */
export function summary(number: number, overrides: Partial<ItemSummary> = {}): ItemSummary {
  return {
    id: itemId(`dui_${number}`), sessionId: SID, kind: 'decision', number, label: `D${number}`, title: `Decision ${number}`,
    state: 'open', move: 'user', raisedAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z', ...overrides,
  }
}

/**
 * Build a follow-up.
 * @param index - its index under the decision.
 * @param overrides - fields that differ from an unanswered question asked in the view.
 * @returns the entry.
 */
export function followUp(index: number, overrides: Partial<QaEntry> = {}): QaEntry {
  return { index, question: `Question ${index}?`, askedAt: '2026-11-28T11:00:00.000Z', askedIn: 'view', ...overrides }
}

/**
 * Build a stored decision.
 * @param number - the decision's number; its id derives from it.
 * @param overrides - fields that differ from an open decision with two options.
 * @returns the record.
 */
export function decision(number: number, overrides: Partial<DecisionRecord> = {}): DecisionRecord {
  return {
    kind: 'decision', id: itemId(`dui_${number}`), sessionId: SID, number, revision: 1, title: `Decision ${number}`,
    context: `Context of ${number}.`,
    options: [{ letter: 'A', text: 'First option' }, { letter: 'B', text: 'Second option' }],
    recommendation: { option: 'B', reason: 'It is cheaper.' },
    followUps: [], state: 'open', answers: [], links: {},
    raisedAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z', history: [], ...overrides,
  }
}
