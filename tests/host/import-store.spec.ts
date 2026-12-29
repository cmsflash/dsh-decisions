/** The import itself: a round trip, a dry run, every refusal, and the rollback of a failed write. */
import { expect, it } from 'vitest'
import type { ImportRequest, ImportedDecision, ImportedQuestion } from '../../src/host/types.ts'
import type { DecisionRecord, QaFamilyRecord } from '../../src/host/types.ts'
import { content, one, openStore, START, two } from './store.fixture.ts'
import { remoteRequestSchemas } from '../../src/host/remote-schemas.ts'

function importedDecision(number: number, overrides: Partial<ImportedDecision> = {}): ImportedDecision {
  return {
    number,
    title: 'Ship on Friday',
    context: 'The build is green.',
    options: [{ letter: 'A', text: 'Ship it.', draftReply: 'Shipped.' }, { letter: 'B', text: 'Wait.' }],
    recommendation: { option: 'A', reason: 'Verified.' },
    followUps: [],
    ...overrides,
  }
}

function importedQuestion(number: number, overrides: Partial<ImportedQuestion> = {}): ImportedQuestion {
  return {
    number,
    entries: [{ index: 0, question: 'What is ISTIO?', askedAt: '2026-11-20T05:14:00.000Z' }],
    ...overrides,
  }
}

function request(overrides: Partial<ImportRequest> = {}): ImportRequest {
  return {
    sessionId: one,
    next: { decision: 3, qa: 2, log: 1 },
    decisions: [importedDecision(1), importedDecision(2)],
    questions: [importedQuestion(1)],
    legacy: { migratedAt: '2026-11-29T09:02:54.000Z' },
    ...overrides,
  }
}

it('imports decisions with follow-ups and question families under the letters and numbers their files used', async () => {
  const { store } = await openStore()
  const result = await store.importThread(request({
    letters: { decision: 'T', qa: 'P' },
    next: { decision: 5, qa: 3, log: 9 },
    decisions: [
      importedDecision(3, {
        raisedAt: '2026-11-19T05:00:00.000Z',
        comment: { author: 'A reviewer', date: 'Nov 1', url: 'https://example.test/c/1', text: 'Risky.' },
        followUps: [
          { index: 1, question: 'Why Friday?', askedAt: '2026-11-20T05:00:00.000Z', answer: 'The freeze.' },
          { index: 2, question: 'Who told you?', dispatchedTo: 'Operations' },
        ],
        waitingOn: 'Operations', urgency: { tier: 'soon', reason: 'Launch window.' }, origin: { thread: 'Atlas rollout', label: 'Q10' },
      }),
      importedDecision(4, { waitingOn: '' }),
    ],
    questions: [
      importedQuestion(1, { entries: [{ index: 0, question: 'How old is this?' }] }),
      importedQuestion(2, {
        about: '#10342',
        origin: { thread: 'Atlas rollout', label: 'D4' },
        entries: [
          { index: 0, question: 'What is ISTIO?', askedAt: '2026-11-21T05:00:00.000Z', answer: 'A service mesh.' },
          { index: 1, question: 'And on ARM?', askedAt: '2026-11-22T05:00:00.000Z', dispatchedTo: 'Sandboxes' },
        ],
      }),
    ],
    legacy: {
      migratedAt: '2026-11-29T09:02:54.000Z',
      decisionsPath: '/workspaces/Atlas rollout/decisions.md', qaPath: '/workspaces/Atlas rollout/qa.md', logPath: '/workspaces/Atlas rollout/decision_log.md',
    },
  }))
  expect(result).toEqual({ outcome: 'imported', labels: ['T3', 'T4', 'P1', 'P2'], problems: [] })
  expect(store.thread(one)).toMatchObject({
    enabled: false,
    letters: { decision: 'T', qa: 'P', log: 'S' },
    next: { decision: 5, qa: 3, log: 9 },
    notices: [],
    legacy: { migratedAt: '2026-11-29T09:02:54.000Z' },
  })
  const shipped = store.resolve(one, 't3')?.item as DecisionRecord
  expect(shipped).toMatchObject({
    kind: 'decision', sessionId: one, number: 3, revision: 1, state: 'open', waitingOn: 'Operations',
    title: 'Ship on Friday', context: 'The build is green.',
    comment: { author: 'A reviewer', date: 'Nov 1', url: 'https://example.test/c/1', text: 'Risky.' },
    options: [{ letter: 'A', text: 'Ship it.', draftReply: 'Shipped.' }, { letter: 'B', text: 'Wait.' }],
    recommendation: { option: 'A', reason: 'Verified.' },
    urgency: { tier: 'soon', reason: 'Launch window.' },
    links: { origin: { thread: 'Atlas rollout', label: 'Q10' } },
    answers: [],
    raisedAt: '2026-11-19T05:00:00.000Z', updatedAt: START,
    history: [{ at: START, by: 'host', what: 'imported' }],
  })
  expect(shipped.followUps).toEqual([
    { index: 1, question: 'Why Friday?', summary: 'Why Friday?', askedAt: '2026-11-20T05:00:00.000Z', askedIn: 'import', answer: 'The freeze.', answeredAt: START },
    { index: 2, question: 'Who told you?', summary: 'Who told you?', askedAt: START, askedIn: 'import', dispatchedTo: 'Operations' },
  ])
  expect(store.resolve(one, 'T3.1')?.entryIndex).toBe(1)
  const plain = store.resolve(one, 'T4')?.item as DecisionRecord
  expect(plain.waitingOn).toBeUndefined()
  const family = store.resolve(one, 'P2')?.item as QaFamilyRecord
  expect(family).toMatchObject({ kind: 'qa', sessionId: one, number: 2, state: 'live', about: '#10342', links: { origin: { thread: 'Atlas rollout', label: 'D4' } }, raisedAt: '2026-11-21T05:00:00.000Z', updatedAt: START })
  expect(family.entries).toEqual([
    { index: 0, question: 'What is ISTIO?', summary: 'What is ISTIO?', askedAt: '2026-11-21T05:00:00.000Z', askedIn: 'import', answer: 'A service mesh.', answeredAt: START },
    { index: 1, question: 'And on ARM?', summary: 'And on ARM?', askedAt: '2026-11-22T05:00:00.000Z', askedIn: 'import', dispatchedTo: 'Sandboxes' },
  ])
  const undone = store.resolve(one, 'P1')?.item as QaFamilyRecord
  expect(undone.raisedAt).toBe(START)
  expect(undone.entries).toEqual([{ index: 0, question: 'How old is this?', summary: 'How old is this?', askedAt: START, askedIn: 'import' }])
  expect((await store.raiseDecision(one, content(), {})).number).toBe(5)
  expect((await store.askQuestion(one, { question: 'New?', askedIn: 'chat' })).number).toBe(3)
  expect((await store.log(one, { entryKind: 'call', title: 'Rebased', text: 'Rebased.' })).number).toBe(9)
})

it('imports into an enabled thread without switching the tools off', async () => {
  const { store } = await openStore()
  await store.enable(one, 'view')
  await store.importThread(request())
  expect(store.thread(one)).toMatchObject({ enabled: true, enabledAt: START, enabledBy: 'view' })
})

it('imports the counters and the legacy record of a thread whose files held nothing open', async () => {
  const { store } = await openStore()
  const result = await store.importThread({
    sessionId: one, next: { decision: 179, qa: 18, log: 4 }, decisions: [], questions: [],
    legacy: { migratedAt: '2026-11-29T09:02:54.000Z', decisionsPath: '/workspaces/Atlas rollout/decisions.md' },
  })
  expect(result).toEqual({ outcome: 'imported', labels: [], problems: [] })
  expect(store.items(one)).toEqual([])
  expect(store.thread(one)).toMatchObject({
    enabled: false, letters: { decision: 'D', qa: 'Q', log: 'S' }, next: { decision: 179, qa: 18, log: 4 },
    legacy: { decisionsPath: '/workspaces/Atlas rollout/decisions.md' },
  })
})

it('refuses a thread that was imported before, or already holds items', async () => {
  const { store } = await openStore()
  await store.importThread(request())
  expect(await store.importThread(request())).toEqual({
    outcome: 'refused', labels: [], problems: ['This thread was imported before.'],
  })
  await store.raiseDecision(two, content(), {})
  expect(await store.importThread(request({ sessionId: two }))).toEqual({
    outcome: 'refused', labels: [], problems: ['This thread already holds items.'],
  })
})

it('validates and reports on a dry run without writing anything', async () => {
  const { store } = await openStore()
  expect(await store.importThread(request({ dryRun: true }))).toEqual({
    outcome: 'dry_run', labels: ['D1', 'D2', 'Q1'], problems: [],
  })
  expect(store.thread(one)).toBeUndefined()
  expect(store.items(one)).toEqual([])
})

it('refuses an invalid request with its problems, writing nothing', async () => {
  const { store } = await openStore()
  expect(await store.importThread(request({ next: { decision: 2, qa: 2, log: 1 } }))).toEqual({
    outcome: 'refused', labels: [], problems: ['The next decision number 2 is not above D2.'],
  })
  expect(store.thread(one)).toBeUndefined()
  expect(store.items(one)).toEqual([])
})

it('ignores request fields added by a newer client instead of rejecting or storing them', async () => {
  const { store } = await openStore()
  const input = JSON.parse(JSON.stringify(request()))
  input.unexpected = 'later request field'
  input.next.unexpected = 99
  input.decisions[0].unexpected = 'later decision field'
  input.decisions[0].options[0].unexpected = 'later option field'
  input.decisions[0].recommendation.unexpected = 'later recommendation field'
  const result = await store.importThread(remoteRequestSchemas.import.parse(input) as never)
  expect(result).toEqual({ outcome: 'imported', labels: ['D1', 'D2', 'Q1'], problems: [] })
  const record = store.resolve(one, 'D1')!.item
  if (record.kind !== 'decision') throw new Error('expected a decision')
  expect(Object.hasOwn(record, 'unexpected')).toBe(false)
  expect(Object.hasOwn(record.options[0]!, 'unexpected')).toBe(false)
  expect(Object.hasOwn(record.recommendation, 'unexpected')).toBe(false)
  expect(store.thread(one)?.next).not.toHaveProperty('unexpected')
})

it('rolls back a failed import, restoring a thread record that existed before it', async () => {
  const { store } = await openStore()
  const enabled = await store.enable(one, 'view')
  store.onChange((change) => { if (change.thread?.legacy !== undefined) throw new Error('listener failed') })
  await expect(store.importThread(request())).rejects.toThrow('listener failed')
  expect(store.items(one)).toEqual([])
  expect(store.thread(one)).toEqual(enabled)
})

it('rolls back a failed import that had no thread record before it', async () => {
  const { store } = await openStore()
  store.onChange((change) => { if (change.item !== undefined) throw new Error('listener failed') })
  await expect(store.importThread(request())).rejects.toThrow('listener failed')
  expect(store.items(one)).toEqual([])
  expect(store.thread(one)).toBeUndefined()
})
