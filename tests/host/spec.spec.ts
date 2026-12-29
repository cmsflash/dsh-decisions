/** Stored records pass their schemas unchanged; unknown fields are rejected. */
import { expect, it } from 'vitest'
import { archivedItemSchema, decisionsDomain, itemSchema, threadSchema } from '../../src/host/spec.ts'

const at = '2026-11-29T09:02:54.000Z'
const id = `dui_${'0123456789abcdef'.repeat(2)}`
const delivery = { requestId: 'dui-7c1f', stage: 'read', sentAt: at, readAt: at }
const entry = {
  index: 1, question: 'Why is it a problem?', askedAt: at, askedIn: 'view', answer: 'Only when the policy collapses.',
  answeredAt: at, delivery,
}
const content = {
  title: 'Where the arm64 base images are stored',
  comment: { author: 'Rin', date: 'Nov 4', url: 'https://example.com/pull/7913#r1', text: 'is not effective' },
  context: 'The fix is pushed.',
  options: [
    { letter: 'A', text: 'Post the reply.', draftReply: 'Done.', irreversible: true },
    { letter: 'B', text: 'Leave it.' },
  ],
  recommendation: { option: 'A', reason: 'The fix is verified.' },
}
const decision = {
  kind: 'decision', id, sessionId: 'session-one', number: 12, ...content, revision: 2,
  followUps: [entry, { index: 2, question: 'And on ARM?', askedAt: at, askedIn: 'chat', dispatchedTo: 'Sandboxes', dropped: { at, by: 'user' } }],
  waitingOn: 'Atlas rollout', state: 'answered', closeReason: 'moot', stateNote: 'No longer needed.',
  answers: [{
    id: `dua_${'0123456789abcdef'.repeat(2)}`, at, words: 'B, and restack', options: ['B'], revision: 2, givenIn: 'relay',
    relayedFrom: 'Billing example', delivery, cancel: { at, kind: 'stop', delivery: { requestId: 'dui-7c1f:cancel', stage: 'sent', sentAt: at } },
  }],
  consequence: { status: 'acting', text: 'Restacking.', at },
  urgency: { tier: 'soon', reason: 'Review is waiting.' },
  links: { origin: { thread: 'Atlas rollout', label: 'Q10' }, supersedes: [3, 4], supersededBy: 13 },
  raisedAt: at, updatedAt: at, closedAt: at,
  history: [{ at, by: 'thread', what: 'rewritten', note: 'D12', previous: content }, { at, by: 'host', what: 'history_trimmed' }],
}
const family = {
  kind: 'qa', id, sessionId: 'session-one', number: 3,
  entries: [{ index: 0, question: 'What is ISTIO?', askedAt: at, askedIn: 'page' }, entry],
  about: '#10342', state: 'live', links: {}, raisedAt: at, updatedAt: at, history: [{ at, by: 'user', what: 'raised' }],
}
const log = {
  kind: 'log', id, sessionId: 'session-one', number: 14, entryKind: 'call', title: 'Rebased on main', text: 'Rebased.',
  reason: 'The base moved.', at, replaces: 9, loggedAt: at,
}
const thread = {
  sessionId: 'session-one', enabled: true, enabledAt: at, enabledBy: 'skill', letters: { decision: 'D', qa: 'Q', log: 'S' },
  next: { decision: 13, qa: 4, log: 15 }, notices: [{ at, what: 'dropped', labels: ['Q3', 'Q3.1'] }], qaSeenAt: at,
  legacy: { migratedAt: at, decisionsPath: '/w/decisions.md', qaPath: '/w/qa.md', logPath: '/w/decision_log.md' },
}

it('keeps a record of each kind and a thread record unchanged', () => {
  for (const record of [decision, family, log]) expect(itemSchema.parse(record)).toEqual(record)
  expect(threadSchema.parse(thread)).toEqual(thread)
  const bare = { sessionId: 'session-two', enabled: false, letters: { decision: 'T', qa: 'P', log: 'S' }, next: { decision: 1, qa: 1, log: 1 }, notices: [] }
  expect(threadSchema.parse(bare)).toEqual(bare)
  for (const record of [decision, family, log]) {
    const archived = { ...record, archivedAt: at, archivedReason: 'user' }
    expect(archivedItemSchema.parse(archived)).toEqual(archived)
  }
  expect(archivedItemSchema.safeParse({ ...decision, archivedAt: at }).success).toBe(false)
  expect(archivedItemSchema.safeParse({ ...decision, archivedAt: at, archivedReason: 'removed' }).success).toBe(false)
})

it('rejects a record with an unknown field, at the top and nested', () => {
  for (const record of [decision, family, log]) expect(itemSchema.safeParse({ ...record, extra: 1 }).success).toBe(false)
  expect(threadSchema.safeParse({ ...thread, extra: 1 }).success).toBe(false)
  expect(itemSchema.safeParse({ ...decision, links: { extra: 1 } }).success).toBe(false)
  expect(itemSchema.safeParse({ ...family, entries: [{ ...entry, extra: 1 }] }).success).toBe(false)
})

it('rejects an unknown kind, an id that is not a file-safe key, a time without milliseconds and a family without its question', () => {
  expect(itemSchema.safeParse({ ...log, kind: 'note' }).success).toBe(false)
  expect(itemSchema.safeParse({ ...log, id: '../escape' }).success).toBe(false)
  expect(itemSchema.safeParse({ ...log, at: '2026-11-29T09:02:54Z' }).success).toBe(false)
  expect(itemSchema.safeParse({ ...family, entries: [] }).success).toBe(false)
  expect(threadSchema.safeParse({ ...thread, letters: { decision: 'DD', qa: 'Q', log: 'S' } }).success).toBe(false)
})

it('stores one file per record and moves an invalid record aside instead of failing to open', () => {
  expect(decisionsDomain).toMatchObject({
    name: 'decisions', version: 5, compatibleVersions: [1, 2, 3, 4], layout: 'per-record', invalidRecords: 'backup-and-skip',
  })
  expect(Object.keys(decisionsDomain.tables)).toEqual(['threads', 'items', 'archive'])
})
