/** A decision from raise to close: rewrites, answers, cancels, consequences, history and its retention. */
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import { expect, it } from 'vitest'
import { DecisionsError, type DecisionsRefusal } from '../../src/host/errors.ts'
import { validateDecisionContent } from '../../src/host/validate.ts'
import type { DecisionAnswerId, DecisionItemId, DecisionRecord } from '../../src/host/types.ts'
import { content, DAY_MS, one, openStore, START, two } from './store.fixture.ts'

async function refusal(work: Promise<unknown>): Promise<[DecisionsRefusal, string]> {
  const error = await work.then(() => { throw new Error('expected a refusal') }, (thrown: unknown) => thrown)
  if (!(error instanceof DecisionsError)) throw error
  return [error.code, error.message]
}

const requestId = (value: string) => brandString<SessionRequestId>(value)
const what = (item: DecisionRecord) => item.history.map(entry => entry.what)

it('says what is wrong with a decision in one sentence per problem', () => {
  expect(validateDecisionContent(content())).toEqual([])
  expect(validateDecisionContent(content({ recommendation: { option: ' b ', reason: '' } }))).toEqual([])
  const comment = { author: 'Rin', date: 'Nov 4', url: 'https://example.com/pull/7913#r1', text: 'is not effective' }
  expect(validateDecisionContent(content({ comment }))).toEqual([])
  expect(validateDecisionContent(content({
    title: '  ',
    options: [{ text: 'Only one.' }],
    recommendation: { option: 'B', reason: 'It is better.' },
    comment: { ...comment, url: '', text: ' ' },
  }))).toEqual([
    'The title is empty.',
    'Give at least two options.',
    'The recommendation names option "B", which is not one of the options.',
    'The comment has no url, text.',
  ])
  expect(validateDecisionContent(content({ options: [{ text: 'Post.' }, { text: ' ' }] }))).toEqual(['Option B has no text.'])
  const many = Array.from({ length: 27 }, (_, index) => ({ text: `Option ${index}` }))
  expect(validateDecisionContent(content({ options: many }))).toEqual(['Give at most 26 options.'])
})

it('raises an open decision at revision 1 with lettered options', async () => {
  const { store } = await openStore()
  const decision = await store.raiseDecision(one, content({ recommendation: { option: ' b', reason: 'Safer.' } }), {
    waitingOn: 'Atlas rollout', urgency: { tier: 'soon', reason: 'Review is waiting.' }, origin: { thread: 'Atlas rollout', label: 'Q10' },
  })
  expect(decision).toEqual({
    kind: 'decision', id: decision.id, sessionId: one, number: 1,
    title: 'Where the arm64 base images are stored', context: 'The fix is pushed.',
    options: [{ letter: 'A', text: 'Post the reply.', draftReply: 'Done.', irreversible: true }, { letter: 'B', text: 'Leave it.' }],
    recommendation: { option: 'B', reason: 'Safer.' },
    revision: 1, followUps: [], waitingOn: 'Atlas rollout', state: 'open', answers: [],
    urgency: { tier: 'soon', reason: 'Review is waiting.' }, links: { origin: { thread: 'Atlas rollout', label: 'Q10' } },
    raisedAt: START, updatedAt: START, history: [{ at: START, by: 'thread', what: 'raised' }],
  })
  expect((await store.raiseDecision(one, content(), { waitingOn: '' })).waitingOn).toBeUndefined()
})

it('refuses invalid content before a number is taken', async () => {
  const { store } = await openStore()
  expect(await refusal(store.raiseDecision(one, content({ title: '', options: [] }), {}))).toEqual([
    'DECISIONS_INVALID_CONTENT',
    'The title is empty. Give at least two options. The recommendation names option "A", which is not one of the options.',
  ])
  expect(store.thread(one)).toBeUndefined()
})

it('closes the decisions a new one replaces as superseded and links both ways', async () => {
  const { store, clock } = await openStore()
  const first = await store.raiseDecision(one, content(), {})
  const second = await store.raiseDecision(one, content(), {})
  const later = clock.advance(60_000)
  const third = await store.raiseDecision(one, content({ title: 'Split: storage' }), { replaces: ['D1', 'd2', 'D1'] })
  expect(third.links).toEqual({ supersedes: [1, 2] })
  for (const replaced of [first, second]) {
    expect(store.readableItem(replaced.id)).toMatchObject({
      state: 'closed', closeReason: 'superseded', closedAt: later, links: { supersededBy: 3 },
      history: [{ what: 'raised' }, { at: later, by: 'thread', what: 'closed', note: 'superseded by D3' }],
    })
  }
  const fourth = await store.raiseDecision(one, content(), {})
  const rewritten = await store.rewriteDecision(third.id, {}, { replaces: ['D4'] })
  expect(rewritten).toMatchObject({ revision: 1, links: { supersedes: [1, 2, 4] } })
  expect(store.readableItem(fourth.id)).toMatchObject({ state: 'closed', links: { supersededBy: 3 } })
  await store.raiseDecision(one, content(), {})
  const sixth = await store.raiseDecision(one, content(), {})
  expect((await store.rewriteDecision(sixth.id, {}, { replaces: ['D5'] })).links).toEqual({ supersedes: [5] })
})

it('refuses to replace a label that is unknown, a follow-up, not a decision, not open or the decision itself', async () => {
  const { store } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  await store.addFollowUp(decision.id, { question: 'Why?', askedIn: 'chat' })
  await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  const closed = await store.raiseDecision(one, content(), {})
  await store.closeDecision(closed.id, 'moot', 'No longer needed.')
  const raise = (label: string) => refusal(store.raiseDecision(one, content(), { replaces: [label] }))
  expect(await raise('D9')).toEqual(['DECISIONS_UNKNOWN_LABEL', 'D9 does not exist in this thread. List items with read_decisions.'])
  expect(await raise('D1.1')).toEqual(['DECISIONS_UNKNOWN_LABEL', 'D1.1 does not exist in this thread. List items with read_decisions.'])
  expect(await raise('Q1')).toEqual(['DECISIONS_UNKNOWN_LABEL', 'Q1 is not a decision.'])
  expect(await raise('D2')).toEqual(['DECISIONS_ARCHIVED', 'D2 is archived; restore it from the Archived list before changing it.'])
  expect(await refusal(store.rewriteDecision(decision.id, {}, { replaces: ['D1'] }))).toEqual(['DECISIONS_INVALID_CONTENT', 'D1 cannot replace itself.'])
  expect(store.thread(one)?.next.decision).toBe(3)
})

it('finds answered and dropped decisions with the same title, for the re-raise notice', async () => {
  const { store } = await openStore()
  const answered = await store.raiseDecision(one, content({ title: 'Merge the stack' }), {})
  await store.recordAnswer(answered.id, { words: 'A', options: ['A'], givenIn: 'view' })
  const dropped = await store.raiseDecision(one, content({ title: ' merge the STACK ' }), {})
  await store.drop(dropped.id, 'user')
  await store.raiseDecision(one, content({ title: 'Merge the stack' }), {})
  await store.raiseDecision(two, content({ title: 'Merge the stack' }), {})
  await store.askQuestion(one, { question: 'Merge the stack', askedIn: 'chat' })
  expect(store.findSameTitle(one, 'Merge the Stack ').map(item => item.number)).toEqual([1, 2])
  expect(store.findSameTitle(one, 'Something else')).toEqual([])
})

it('keeps what a rewrite replaced and raises the revision only when the content changed', async () => {
  const { store, clock } = await openStore()
  const raised = await store.raiseDecision(one, content(), {})
  const original = {
    title: raised.title, context: raised.context, options: raised.options, recommendation: raised.recommendation,
  }
  const second = clock.advance(1000)
  const retitled = await store.rewriteDecision(raised.id, { title: 'Where the images go' }, {})
  expect(retitled).toMatchObject({ title: 'Where the images go', context: 'The fix is pushed.', revision: 2, updatedAt: second })
  expect(retitled.history).toEqual([
    { at: START, by: 'thread', what: 'raised' }, { at: second, by: 'thread', what: 'rewritten', previous: original },
  ])
  const comment = { author: 'Rin', date: 'Nov 4', url: 'https://example.com/pull/7913#r1', text: 'is not effective' }
  const reoptioned = await store.rewriteDecision(raised.id, {
    options: [{ text: 'Leave it.' }, { text: 'Post the reply.' }, { text: 'Ask Rin.' }], comment, recommendation: { option: 'c', reason: 'Ask.' },
  }, {})
  expect(reoptioned).toMatchObject({
    revision: 3, comment, recommendation: { option: 'C', reason: 'Ask.' },
    options: [{ letter: 'A', text: 'Leave it.' }, { letter: 'B', text: 'Post the reply.' }, { letter: 'C', text: 'Ask Rin.' }],
  })
  expect(reoptioned.history.at(-1)?.previous).toEqual({ ...original, title: 'Where the images go' })
  const same = await store.rewriteDecision(raised.id, { title: 'Where the images go', comment }, {})
  expect(same).toBe(reoptioned)
  const third = clock.advance(1000)
  const beside = await store.rewriteDecision(raised.id, {}, {
    waitingOn: 'Atlas rollout', urgency: { tier: 'now' }, origin: { thread: 'Atlas rollout', label: 'Q24' },
  })
  expect(beside).toMatchObject({ revision: 3, waitingOn: 'Atlas rollout', urgency: { tier: 'now' }, links: { origin: { thread: 'Atlas rollout', label: 'Q24' } } })
  expect(beside.history.slice(3)).toEqual([
    { at: third, by: 'thread', what: 'waiting_on', note: 'Atlas rollout' }, { at: third, by: 'thread', what: 'urgency', note: 'now' },
  ])
  expect(await store.rewriteDecision(raised.id, {}, { waitingOn: 'Atlas rollout', urgency: { tier: 'now' } })).toBe(beside)
  const cleared = await store.rewriteDecision(raised.id, {}, { waitingOn: '' })
  expect(cleared.waitingOn).toBeUndefined()
  expect(cleared.history.at(-1)).toEqual({ at: third, by: 'thread', what: 'waiting_on' })
  expect(await store.rewriteDecision(raised.id, {}, { waitingOn: '' })).toBe(cleared)
  expect(what(cleared)).toEqual(['raised', 'rewritten', 'rewritten', 'waiting_on', 'urgency', 'waiting_on'])
})

it('refuses a rewrite of what is not an open decision, and one that leaves the content invalid', async () => {
  const { store } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  expect(await refusal(store.rewriteDecision(decision.id, { recommendation: { option: 'C', reason: '' } }, {}))).toEqual([
    'DECISIONS_INVALID_CONTENT', 'The recommendation names option "C", which is not one of the options.',
  ])
  await store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'view' })
  expect(await refusal(store.rewriteDecision(decision.id, { title: 'New' }, {}))).toEqual([
    'DECISIONS_NOT_OPEN', 'D1 is not open: it is answered. Read it with read_decisions.',
  ])
  const dropped = await store.raiseDecision(one, content(), {})
  await store.drop(dropped.id, 'user')
  expect(await refusal(store.rewriteDecision(dropped.id, { title: 'New' }, {}))).toEqual([
    'DECISIONS_ARCHIVED', 'D2 is archived; restore it from the Archived list before changing it.',
  ])
  const family = await store.askQuestion(one, { question: 'What is ISTIO?', askedIn: 'chat' })
  expect(await refusal(store.rewriteDecision(family.id, {}, {}))).toEqual(['DECISIONS_UNKNOWN_LABEL', 'Q1 is not a decision.'])
  const missing = brandString<DecisionItemId>(`dui_${'0'.repeat(32)}`)
  expect(await refusal(store.rewriteDecision(missing, {}, {}))).toEqual(['DECISIONS_UNKNOWN_LABEL', `No item has the id ${missing}.`])
})

it('records an answer against the current revision and refuses a stale one', async () => {
  const { store, clock } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  await store.rewriteDecision(decision.id, { context: 'The fix is merged.' }, {})
  expect(await refusal(store.recordAnswer(decision.id, { words: 'A', options: ['A'], revision: 1, givenIn: 'view' }))).toEqual([
    'DECISIONS_STALE_REVISION', 'D1 was rewritten: it is at revision 2, and the answer was given against revision 1.',
  ])
  expect(store.readableItem(decision.id)).toMatchObject({ state: 'open', answers: [] })
  const later = clock.advance(5000)
  const delivery = { requestId: requestId('dui-7c1f'), stage: 'recorded' as const }
  const { item, answer } = await store.recordAnswer(decision.id, { words: 'A', options: ['A'], revision: 2, givenIn: 'view', delivery })
  expect(answer).toEqual({ id: answer.id, at: later, words: 'A', options: ['A'], revision: 2, givenIn: 'view', delivery })
  expect(answer.id).toMatch(/^dua_[0-9a-f]{32}$/u)
  expect(item).toMatchObject({ state: 'answered', answers: [answer], updatedAt: later })
  expect(item.history.at(-1)).toEqual({ at: later, by: 'user', what: 'answered', note: 'A' })
  expect(await refusal(store.recordAnswer(decision.id, { words: 'B', options: ['B'], givenIn: 'chat' }))).toEqual([
    'DECISIONS_NOT_OPEN', 'D1 is not open: it is answered. Read it with read_decisions.',
  ])
  const sent = await store.setAnswerDelivery(decision.id, answer.id, { ...delivery, stage: 'sent', sentAt: later })
  expect(sent.answers[0]?.delivery).toEqual({ ...delivery, stage: 'sent', sentAt: later })
  expect(what(sent)).toEqual(what(item))
  const unknown = brandString<DecisionAnswerId>(`dua_${'0'.repeat(32)}`)
  expect(await refusal(store.setAnswerDelivery(decision.id, unknown, delivery))).toEqual([
    'DECISIONS_UNKNOWN_LABEL', `D1 has no answer with the id ${unknown}.`,
  ])
})

it('records a chat answer with its own time and the thread it was relayed from, and clears an earlier consequence', async () => {
  const { store } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  await store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'chat' })
  await store.setConsequence(decision.id, 'done', 'Posted.')
  await store.restore(decision.id, 'thread')
  const at = '2026-11-28T05:14:00.000Z'
  const { item, answer } = await store.recordAnswer(decision.id, {
    words: 'B, and restack', options: ['B'], givenIn: 'relay', relayedFrom: 'Billing example', at,
  })
  expect(answer).toMatchObject({ at, givenIn: 'relay', relayedFrom: 'Billing example', revision: 1 })
  expect(answer.delivery).toBeUndefined()
  expect(item.answers).toHaveLength(2)
  expect(item.consequence).toBeUndefined()
})

it('records acting and done on an answered decision only', async () => {
  const { store, clock } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  expect(await refusal(store.setConsequence(decision.id, 'acting', 'Posting.'))).toEqual([
    'DECISIONS_NOT_OPEN', 'D1 has no answer to act on: it is open.',
  ])
  const { answer } = await store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'view' })
  const later = clock.advance(1000)
  const acting = await store.setConsequence(decision.id, 'acting', 'Posting the reply.')
  expect(acting.consequence).toEqual({ status: 'acting', text: 'Posting the reply.', at: later })
  expect(acting.history.at(-1)).toEqual({ at: later, by: 'thread', what: 'acting', note: 'Posting the reply.' })
  expect(await refusal(store.cancelAnswer(decision.id, answer.id, { at: later, kind: 'stop' }))).toEqual([
    'DECISIONS_NOT_OPEN', 'D1: the thread already recorded acting. The answer can no longer be cancelled.',
  ])
  const done = await store.setConsequence(decision.id, 'done', 'Posted: https://example.com/c/1')
  expect(done).toMatchObject({ state: 'answered', consequence: { status: 'done', text: 'Posted: https://example.com/c/1' } })
  expect(what(done).slice(-2)).toEqual(['acting', 'done'])
})

it('opens the decision again when an unread answer is undone, and refuses acting on it', async () => {
  const { store, clock } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  const { answer } = await store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'view' })
  const later = clock.advance(1000)
  const undone = await store.cancelAnswer(decision.id, answer.id, { at: later, kind: 'undone' })
  expect(undone).toMatchObject({ state: 'open', answers: [{ id: answer.id, cancel: { at: later, kind: 'undone' } }] })
  expect(undone.history.at(-1)).toEqual({ at: later, by: 'user', what: 'answer_cancelled', note: 'undone' })
  for (const status of ['acting', 'done'] as const) {
    expect(await refusal(store.setConsequence(decision.id, status, 'Posting.'))).toEqual([
      'DECISIONS_ANSWER_CANCELLED', 'D1: the answer was cancelled. Do not act on it.',
    ])
  }
  const { answer: second } = await store.recordAnswer(decision.id, { words: 'B', options: ['B'], givenIn: 'view' })
  const unknown = brandString<DecisionAnswerId>(`dua_${'f'.repeat(32)}`)
  expect(await refusal(store.cancelAnswer(decision.id, unknown, { at: later, kind: 'undone' }))).toEqual([
    'DECISIONS_UNKNOWN_LABEL', `D1 has no answer with the id ${unknown}.`,
  ])
  expect((await store.setConsequence(decision.id, 'acting', 'Leaving it.')).answers.at(-1)?.id).toBe(second.id)
})

it('refuses to cancel an answer that is not the one in effect', async () => {
  const { store, clock } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  const { answer: first } = await store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'view' })
  await store.reopenDecision(decision.id, 'The user asked again.')
  expect(await refusal(store.cancelAnswer(decision.id, first.id, { at: clock.now(), kind: 'undone' }))).toEqual([
    'DECISIONS_NOT_OPEN', 'D1 has no answer in effect to cancel: it is open.',
  ])
  await store.recordAnswer(decision.id, { words: 'B', options: ['B'], givenIn: 'view' })
  expect(await refusal(store.cancelAnswer(decision.id, first.id, { at: clock.now(), kind: 'undone' }))).toEqual([
    'DECISIONS_NOT_OPEN', 'D1 has no answer in effect to cancel: it is answered.',
  ])
})

it('tracks the stop order of a read answer, and turns it too late when the thread reports an irreversible step', async () => {
  const { store, clock } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  const { answer } = await store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'view' })
  const at = clock.advance(1000)
  const order = { requestId: requestId('dui-stop'), stage: 'recorded' as const }
  const stopped = await store.cancelAnswer(decision.id, answer.id, { at, kind: 'stop', delivery: order })
  expect(stopped).toMatchObject({ state: 'open', answers: [{ cancel: { at, kind: 'stop', delivery: order } }] })
  const sent = await store.cancelAnswer(decision.id, answer.id, { at, kind: 'stop', delivery: { ...order, stage: 'sent', sentAt: at } })
  expect(sent).toMatchObject({ state: 'open', answers: [{ cancel: { delivery: { stage: 'sent' } } }] })
  expect(what(sent)).toEqual(what(stopped))
  expect(await refusal(store.setConsequence(decision.id, 'acting', 'Posting.'))).toEqual([
    'DECISIONS_ANSWER_CANCELLED', 'D1: the answer was cancelled. Do not act on it.',
  ])
  const later = clock.advance(1000)
  const done = await store.setConsequence(decision.id, 'done', 'Already posted before the stop order.')
  expect(done).toMatchObject({
    state: 'answered',
    consequence: { status: 'done', text: 'Already posted before the stop order.', at: later },
    answers: [{ cancel: { at, kind: 'too_late', delivery: { stage: 'sent' } } }],
  })
  expect(done.history.at(-1)).toEqual({ at: later, by: 'thread', what: 'done', note: 'Already posted before the stop order.' })
  expect(await refusal(store.setConsequence(decision.id, 'done', 'Linked it.'))).toEqual([
    'DECISIONS_ARCHIVED', 'D1 is archived; restore it from the Archived list before changing it.',
  ])
})

it('stores a cancel that is too late as given, leaving the decision answered', async () => {
  const { store, clock } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  const { answer } = await store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'view' })
  await store.setConsequence(decision.id, 'done', 'Posted.')
  const late = await store.cancelAnswer(decision.id, answer.id, { at: clock.now(), kind: 'too_late' })
  expect(late).toMatchObject({ state: 'answered', consequence: { status: 'done' }, answers: [{ cancel: { kind: 'too_late' } }] })
  expect(late.history.at(-1)).toMatchObject({ what: 'answer_cancelled', note: 'too_late' })
})

it('closes an open decision with a reason and opens an answered or closed one again', async () => {
  const { store, clock } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  const closedAt = clock.advance(1000)
  const closed = await store.closeDecision(decision.id, 'handed_over', 'Atlas rollout owns it now.')
  expect(closed).toMatchObject({ state: 'closed', closeReason: 'handed_over', stateNote: 'Atlas rollout owns it now.', closedAt })
  expect(closed.history.at(-1)).toEqual({ at: closedAt, by: 'thread', what: 'closed', note: 'handed_over: Atlas rollout owns it now.' })
  expect(await refusal(store.closeDecision(decision.id, 'moot', 'Again.'))).toEqual([
    'DECISIONS_ARCHIVED', 'D1 is archived; restore it from the Archived list before changing it.',
  ])
  const reopened = await store.restore(decision.id, 'thread') as DecisionRecord
  expect(reopened).toMatchObject({ state: 'open', stateNote: 'Restored from the archive.' })
  expect(reopened.closeReason).toBeUndefined()
  expect(reopened.closedAt).toBeUndefined()
  expect(reopened.history.at(-1)).toMatchObject({ what: 'restored', note: 'Restored from the archive.' })
  expect(await refusal(store.reopenDecision(decision.id, 'Again.'))).toEqual(['DECISIONS_NOT_OPEN', 'D1 is already open.'])
  await store.drop(decision.id, 'user')
  expect(await refusal(store.reopenDecision(decision.id, 'Again.'))).toEqual([
    'DECISIONS_ARCHIVED', 'D1 is archived; restore it from the Archived list before changing it.',
  ])
})

it('trims the content of middle rewrites once a settled decision is older than the retention, and says so once', async () => {
  const { store, clock } = await openStore({ historyRetentionDays: 30 })
  const decision = await store.raiseDecision(one, content(), {})
  for (const title of ['Second', 'Third', 'Fourth', 'Fifth']) await store.rewriteDecision(decision.id, { title }, {})
  await store.addFollowUp(decision.id, { question: 'Why?', askedIn: 'chat' })
  clock.advance(40 * DAY_MS)
  const open = await store.rewriteDecision(decision.id, {}, { waitingOn: 'Atlas rollout' })
  expect(open.history.filter(entry => entry.previous !== undefined)).toHaveLength(4)
  const young = await store.answerEntry(decision.id, 1, { answer: 'Because.' })
  expect(young.history.filter(entry => entry.previous !== undefined)).toHaveLength(4)
  await store.closeDecision(decision.id, 'moot', 'No longer needed.')
  const trimmedAt = clock.advance(31 * DAY_MS)
  const trimmed = await store.setEntryDelivery(decision.id, 1, { requestId: requestId('dui-trim'), stage: 'sent', sentAt: trimmedAt })
  expect(trimmed.history.map(entry => `${entry.what}${entry.previous === undefined ? '' : `:${entry.previous.title}`}`)).toEqual([
    'raised', 'rewritten:Where the arm64 base images are stored', 'rewritten', 'rewritten', 'rewritten:Fourth',
    'follow_up_asked', 'waiting_on', 'follow_up_answered', 'closed', 'history_trimmed',
  ])
  expect(trimmed.history.at(-1)).toEqual({ at: trimmedAt, by: 'host', what: 'history_trimmed' })
  await store.restore(decision.id, 'thread')
  for (const title of ['Sixth', 'Seventh']) await store.rewriteDecision(decision.id, { title }, {})
  await store.drop(decision.id, 'thread')
  clock.advance(31 * DAY_MS)
  const again = await store.restore(decision.id, 'thread') as DecisionRecord
  expect(again.history.filter(entry => entry.previous !== undefined).map(entry => entry.previous?.title)).toEqual([
    'Where the arm64 base images are stored', 'Sixth',
  ])
  expect(what(again).filter(entry => entry === 'history_trimmed')).toHaveLength(1)
})

it('trims an answered decision only once the thread reported done', async () => {
  const { store, clock } = await openStore({ historyRetentionDays: 1 })
  const decision = await store.raiseDecision(one, content(), {})
  for (const title of ['Second', 'Third', 'Fourth']) await store.rewriteDecision(decision.id, { title }, {})
  const { answer } = await store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'view' })
  clock.advance(2 * DAY_MS)
  const acting = await store.setConsequence(decision.id, 'acting', 'Posting.')
  expect(acting.history.filter(entry => entry.previous !== undefined)).toHaveLength(3)
  await store.setConsequence(decision.id, 'done', 'Posted.')
  clock.advance(2 * DAY_MS)
  const read = await store.setAnswerDelivery(decision.id, answer.id, { requestId: requestId('dui-1'), stage: 'read' })
  expect(read.history.filter(entry => entry.previous !== undefined)).toHaveLength(2)
  expect(what(read).at(-1)).toBe('history_trimmed')
})
