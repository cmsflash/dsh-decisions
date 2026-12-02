/** Stored Q&A records shared by the qa-view specs. */
import type { QaEntry, QaFamilyRecord } from '../../src/host/types.ts'
import { itemId, SID } from './view-read-fixtures.client.ts'

/**
 * Build one question entry.
 * @param index - zero for the family's first question, positive for a follow-up.
 * @param overrides - fields that differ from an unanswered question asked in chat.
 * @returns the entry.
 */
export function qaEntry(index: number, overrides: Partial<QaEntry> = {}): QaEntry {
  return {
    index, question: index === 0 ? `Question ${index}?` : `Follow-up ${index}?`,
    askedAt: '2026-11-28T11:00:00.000Z', askedIn: 'chat', ...overrides,
  }
}

/**
 * Build one stored Q&A family.
 * @param number - its number within the thread.
 * @param overrides - fields that differ from a live family with one unanswered question.
 * @returns the family.
 */
export function qaFamily(number: number, overrides: Partial<QaFamilyRecord> = {}): QaFamilyRecord {
  return {
    kind: 'qa', id: itemId(`dui_qa_${number}`), sessionId: SID, number,
    entries: [qaEntry(0)], state: 'live', links: {},
    raisedAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z', history: [], ...overrides,
  }
}
