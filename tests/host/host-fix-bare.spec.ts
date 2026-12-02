/**
 * A thread reads only what the user would type. What the store recorded reaches it in the notices of its next tool
 * result, and it acts on every item by id: no tool compares a question's text.
 */
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { ToolExecutionToken, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { expect, it, vi } from 'vitest'
import type { DecisionRecord, QaFamilyRecord } from '../../src/host/index.ts'
import { summaryOf } from '../../src/host/summary.ts'
import { deliveryFixture, thread, type DeliveryFixture } from './delivery.fixture.ts'

const TIME = String.raw`\([A-Z][a-z]{2} \d+, \d+:\d\d [AP]M P[SD]T\)`
const ASKED_AT = '2026-11-28T21:14:00-08:00'
let calls = 0

/** Call a tool as the thread's model would; the thread is live after its first delivered message. */
async function call(f: DeliveryFixture, name: string, args: object): Promise<string> {
  const tool = f.ctx.tools.get(name, f.agent())
  const callId = ToolCallId(`bare-call-${++calls}`)
  const exec: ToolRunContext = {
    callId, rootCallId: callId, name, arguments: args, signal: new AbortController().signal,
    token: Symbol('call') as ToolExecutionToken, agent: f.agent(), deferContext: () => undefined, concludeTurn: () => undefined,
  }
  return (await tool!.execute(args, exec) as { text: string }).text
}

/** The result sentence without the notices. */
async function sentence(f: DeliveryFixture, name: string, args: object): Promise<string> {
  return (await call(f, name, args)).split('\n\n')[0]!
}

async function answeredInView(text?: string, from: 'view' | 'page' = 'view'): Promise<{ f: DeliveryFixture; item: DecisionRecord }> {
  const f = await deliveryFixture()
  const item = await f.raise()
  const request = text === undefined ? { option: 'A' } : { text }
  expect(await f.service.answer({ itemId: item.id, revision: 1, from, ...request })).toMatchObject({ outcome: 'recorded' })
  await f.settle()
  return { f, item }
}

it('tells the thread in its next tool result what the user did in a view, once', async () => {
  const { f, item } = await answeredInView()
  await f.service.followUp({ itemId: item.id, text: 'Why is it a problem?', from: 'view' })
  await f.service.ask({ sessionId: thread, text: 'What is ISTIO?', from: 'page' })
  const family = await f.store.askQuestion(thread, { question: 'What is ISTIO?', askedIn: 'chat', answer: 'A mesh.' })
  await f.service.followUp({ itemId: family.id, text: 'And on ARM?', from: 'view' })
  await f.settle()
  expect(f.model.userTexts()).toEqual(['D1: A', 'D1 follow-up: "Why is it a problem?"', 'QA: "What is ISTIO?"', 'Q1 follow-up: "And on ARM?"'])
  const [read, notices] = (await call(f, 'read_decisions', { id: 'D1' })).split('\n\nSince your last call: ')
  expect(read).toContain('State: answered')
  expect(read).toMatch(/\*\*Answers\.\*\*\n- [^\n]+: "A" \(option A\), given in the Decisions view$/u)
  expect(read).toContain('D1.1 (')
  expect(notices).toMatch(new RegExp(
    `^the user answered D1 in the Decisions view \\("A", option A: "Post the reply\\."\\) ${TIME}; `
    + `the user asked follow-up D1\\.1 "Why is it a problem\\?" ${TIME}; the user asked follow-up Q1\\.1 "And on ARM\\?" ${TIME}\\.$`, 'u',
  ))
  expect(await call(f, 'read_decisions', {})).not.toContain('Since your last call')
})

it('names typed words, several letters and the page in the notice, and falls back to the label for an answer it cannot find', async () => {
  const { f, item } = await answeredInView('Use GitHub directly', 'page')
  const other = await f.raise()
  const several = await f.store.recordAnswer(other.id, { words: 'A and B', options: ['A', 'B'], givenIn: 'view' })
  await f.store.tell(thread, { what: 'answered', labels: ['D2'], answerId: several.answer.id })
  await f.store.tell(thread, { what: 'answered', labels: ['D9'] })
  await f.store.tell(thread, { what: 'retracted', labels: ['D1'] })
  const notices = (await call(f, 'read_decisions', {})).split('Since your last call: ')[1]!
  expect(notices).toMatch(new RegExp(
    `^the user answered D1 in the Decisions page \\("Use GitHub directly"\\) ${TIME}; `
    + `the user answered D2 in the Decisions view \\("A and B", options A, B\\) ${TIME}; `
    + `the user answered D9 ${TIME}; the user retracted D1 ${TIME}\\.$`, 'u',
  ))
  expect(f.decision(item).answers).toHaveLength(1)
  expect(await call(f, 'read_decisions', { id: 'D1' })).toContain('"Use GitHub directly", given on the Decisions page')
})

it('tells the thread of a retraction it read, and never of an answer it was not told about', async () => {
  const { f, item } = await answeredInView()
  await f.service.cancelAnswer({ itemId: item.id, answerId: f.decision(item).answers[0]!.id })
  await f.settle()
  expect(f.model.userTexts()).toEqual(['D1: A', 'D1 retracted from A'])
  expect((await call(f, 'read_decisions', {})).split('Since your last call: ')[1]).toMatch(new RegExp(
    `^the user answered D1 in the Decisions view \\("A", option A: "Post the reply\\."\\) ${TIME}; the user retracted the answer "A" to D1 ${TIME}\\.$`, 'u',
  ))

  const [second, third] = [await f.raise(), await f.raise()]
  const release = f.model.hold()
  await f.chat('Start the long job.')
  await vi.waitFor(() => { expect(f.model.requests).toHaveLength(3) })
  const unread = await f.service.answer({ itemId: second.id, revision: 1, option: 'B', from: 'view' })
  if (unread.outcome !== 'recorded') throw new Error(unread.outcome)
  expect(await f.service.cancelAnswer({ itemId: second.id, answerId: unread.answerId })).toMatchObject({ outcome: 'undone' })
  expect(f.store.thread(thread)?.notices).toEqual([])
  const told = await f.service.answer({ itemId: third.id, revision: 1, option: 'B', from: 'view' })
  if (told.outcome !== 'recorded') throw new Error(told.outcome)
  expect(await call(f, 'read_decisions', {})).toContain('the user answered D3 in the Decisions view ("B", option B: "Leave it.")')
  expect(await f.service.cancelAnswer({ itemId: third.id, answerId: told.answerId })).toMatchObject({ outcome: 'undone' })
  expect(await call(f, 'read_decisions', {})).toContain('Since your last call: the user retracted the answer "B" to D3 (')
  release()
  await f.settle()
})

it('changes nothing when the thread records again a letter answer the user gave in a view', async () => {
  const { f, item } = await answeredInView()
  const before = f.decision(item)
  const same = 'D1: already recorded from the Decisions view ("A", option A). Nothing changed.'
  expect(await call(f, 'record_answer', { id: 'D1', words: 'D1: A', options: ['a'] })).toMatch(new RegExp(
    '^D1: already recorded from the Decisions view \\("A", option A\\)\\. Nothing changed\\.\n\n'
    + `Since your last call: the user answered D1 in the Decisions view \\("A", option A: "Post the reply\\."\\) ${TIME}\\.$`, 'u',
  ))
  expect(await call(f, 'record_answer', { id: 'D1', words: 'He picked the first one', options: ['A'] })).toBe(same)
  expect(f.decision(item)).toEqual(before)
  await call(f, 'update_decision', { id: 'D1', action: 'acting', consequence: 'Posting the reply.' })
  expect(await call(f, 'record_answer', { id: 'D1', words: 'D1: A', options: ['A'] })).toBe(same)
  await expect(call(f, 'record_answer', { id: 'D1', words: 'D1: A' })).rejects.toThrow('call update_decision with action reopen first.')
  await expect(call(f, 'record_answer', { id: 'D1', words: 'B actually', options: ['B'] }))
    .rejects.toThrow('To record a new answer, call update_decision with action reopen first.')
})

it('recognises a typed answer only by the stored words or the delivered message, and records anything else as a correction', async () => {
  const { f, item } = await answeredInView('Use GitHub directly', 'page')
  const same = 'D1: already recorded from the Decisions page ("Use GitHub directly"). Nothing changed.'
  expect(await sentence(f, 'record_answer', { id: 'D1', words: 'D1: "Use GitHub directly"' })).toBe(same)
  expect(await call(f, 'record_answer', { id: 'D1', words: '"Use GitHub directly"' })).toBe(same)
  expect(await call(f, 'record_answer', { id: 'D1', words: ' Use GitHub directly ' })).toBe(same)
  expect(f.decision(item).answers).toHaveLength(1)
  expect(await call(f, 'record_answer', { id: 'D1', words: 'd1: use github directly' }))
    .toBe('D1: answer recorded ("d1: use github directly"). It replaces the answer "Use GitHub directly", which stays in the history.')
  expect(await call(f, 'record_answer', { id: 'D1', words: 'B actually', options: ['B'] }))
    .toBe('D1: answer recorded ("B actually", option B). It replaces the answer "d1: use github directly", which stays in the history.')
  expect(await call(f, 'record_answer', { id: 'D1', words: 'B actually', options: ['B'] })).toContain('It replaces the answer "B actually"')
  expect(f.decision(item).answers.map(answer => answer.givenIn)).toEqual(['page', 'chat', 'chat', 'chat'])
})

it('still refuses to record again an answer the user retracted after the thread read it', async () => {
  const { f, item } = await answeredInView()
  await f.service.cancelAnswer({ itemId: item.id, answerId: f.decision(item).answers[0]!.id })
  await f.settle()
  await expect(call(f, 'record_answer', { id: 'D1', words: 'D1: A', options: ['A'] }))
    .rejects.toMatchObject({ code: 'DECISIONS_ANSWER_CANCELLED' })
  expect(f.decision(item)).toMatchObject({ state: 'open', answers: [{ cancel: { kind: 'stop' } }] })
})

it('answers a follow-up by the id its message names when it is the only one unanswered there, and by its own id always', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const family = await f.store.askQuestion(thread, { question: 'What is ISTIO?', askedIn: 'chat' })
  await f.service.followUp({ itemId: item.id, text: 'Why is it a problem?', from: 'page' })
  await f.service.followUp({ itemId: family.id, text: 'And on ARM?', from: 'view' })
  await f.settle()
  expect(f.model.userTexts()).toEqual(['D1 follow-up: "Why is it a problem?"', 'Q1 follow-up: "And on ARM?"'])
  expect((await call(f, 'read_decisions', {})).split('\n\n')[0]).toMatch(new RegExp(
    '^Items 1 to 2 of 2\\.\nD1 \\| [^\n]+ \\| unanswered: D1\\.1\nQ1 \\| What is ISTIO\\? \\| live \\| your move \\| [^|]+ \\| unanswered: Q1, Q1\\.1$', 'u',
  ))
  expect(await call(f, 'answer_question', { id: 'd1', answer: 'It blocks the merge.' })).toBe('D1.1 answered.')
  expect(await call(f, 'answer_question', { id: 'Q1', answer: 'A service mesh.' }), 'a family id is its own question while that is unanswered').toBe(
    'Q1 answered (the question itself). Still unanswered: Q1.1 "And on ARM?". '
    + 'If this was meant for it, call answer_question again with id Q1.1 and re-answer Q1.',
  )
  expect(await call(f, 'answer_question', { id: 'Q1', dispatched_to: 'Sandboxes' })).toBe('Q1.1 marked as dispatched to "Sandboxes".')
  expect(await call(f, 'answer_question', { id: 'Q1', answer: 'Yes.' })).toBe('Q1.1 answered.')
  expect(await call(f, 'answer_question', { id: 'Q1', answer: 'A service mesh, rewritten.' }), 'nothing unanswered: the family id is its own question')
    .toBe('Q1 answered.')
  expect(await call(f, 'answer_question', { id: 'D1.1', answer: 'It blocks the merge queue.' })).toBe('D1.1 answered.')
  expect(f.decision(item).followUps).toMatchObject([{ index: 1, answer: 'It blocks the merge queue.' }])
  expect((f.store.item(family.id) as QaFamilyRecord).entries).toMatchObject([{ answer: 'A service mesh, rewritten.' }, { index: 1, answer: 'Yes.' }])
  expect(await call(f, 'read_decisions', {})).not.toContain('unanswered')
  await expect(call(f, 'answer_question', { id: 'D1', answer: 'x' })).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'D1 has no unanswered follow-up. To change an answer, give the follow-up\'s own id.',
  })
})

it('says which follow-ups still wait when a question\'s own id answered the question itself', async () => {
  const f = await deliveryFixture()
  const family = await f.store.askQuestion(thread, { question: 'What is ISTIO?', askedIn: 'chat' })
  await f.service.followUp({ itemId: family.id, text: 'And on ARM?', from: 'view' })
  await f.settle()
  expect(f.model.userTexts()).toEqual(['Q1 follow-up: "And on ARM?"'])
  expect(await sentence(f, 'answer_question', { id: 'Q1', answer: 'Yes, on ARM too.' })).toBe(
    'Q1 answered (the question itself). Still unanswered: Q1.1 "And on ARM?". '
    + 'If this was meant for it, call answer_question again with id Q1.1 and re-answer Q1.',
  )
  expect(await call(f, 'answer_question', { id: 'Q1.1', answer: 'Yes, on ARM too.' })).toBe('Q1.1 answered.')
  expect(await call(f, 'answer_question', { id: 'Q1', answer: 'A service mesh.' })).toBe('Q1 answered.')

  const second = await f.store.askQuestion(thread, { question: 'Who owns it?', askedIn: 'chat' })
  await f.store.addFollowUp(second.id, { question: 'Since when?', askedIn: 'chat' })
  await f.store.addFollowUp(second.id, { question: 'Dropped?', askedIn: 'chat' })
  await f.store.addFollowUp(second.id, { question: 'And who pays?', askedIn: 'chat' })
  await f.store.drop(second.id, 'thread', 2)
  expect(await call(f, 'answer_question', { id: 'Q2', dispatched_to: 'Sandboxes' })).toBe(
    'Q2 marked as dispatched to "Sandboxes" (the question itself). Still unanswered: Q2.1 "Since when?", Q2.3 "And who pays?". '
    + 'If this was meant for one of them, call answer_question again with its id and re-answer Q2.',
  )
  expect(await call(f, 'answer_question', { id: 'Q2.1', answer: 'March.' })).toBe('Q2.1 answered.')
  expect((f.store.item(family.id) as QaFamilyRecord).entries.map(entry => entry.answer)).toEqual(['A service mesh.', 'Yes, on ARM too.'])
})

it('refuses a parent id that has several unanswered follow-ups, naming each with its text, and tells of each in the notices', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const family = await f.store.askQuestion(thread, { question: 'What is ISTIO?', askedIn: 'chat', answer: 'A mesh.' })
  await f.service.followUp({ itemId: item.id, text: 'Why is it a problem?', from: 'view' })
  await f.service.followUp({ itemId: item.id, text: 'And what does it cost?', from: 'view' })
  await f.service.followUp({ itemId: family.id, text: 'And on ARM?', from: 'view' })
  await f.service.followUp({ itemId: family.id, text: 'And on Intel?', from: 'view' })
  await f.settle()
  await expect(call(f, 'answer_question', { id: 'D1', answer: 'x' })).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL',
    message: 'D1 has 2 unanswered follow-ups: D1.1 "Why is it a problem?", D1.2 "And what does it cost?". Answer each with its own id.',
  })
  await expect(call(f, 'answer_question', { id: 'Q1', answer: 'x' })).rejects.toThrow(
    'Q1 has 2 unanswered follow-ups: Q1.1 "And on ARM?", Q1.2 "And on Intel?". Answer each with its own id.',
  )
  expect((await call(f, 'read_decisions', { id: 'D1' })).split('Since your last call: ')[1]).toMatch(new RegExp(
    `^the user asked follow-up D1\\.1 "Why is it a problem\\?" ${TIME}; the user asked follow-up D1\\.2 "And what does it cost\\?" ${TIME}; `
    + `the user asked follow-up Q1\\.1 "And on ARM\\?" ${TIME}; the user asked follow-up Q1\\.2 "And on Intel\\?" ${TIME}\\.$`, 'u',
  ))
  expect(await call(f, 'answer_question', { id: 'D1.2', answer: 'An hour.' })).toBe('D1.2 answered.')
  expect(await call(f, 'answer_question', { id: 'D1', answer: 'It blocks.' })).toBe('D1.1 answered.')
  await f.service.drop({ itemId: family.id, entryIndex: 2 })
  expect((await call(f, 'answer_question', { id: 'Q1', answer: 'Yes.' })).split('\n\n')[0]).toBe('Q1.1 answered.')
  await f.store.tell(thread, { what: 'asked', labels: ['S9'] })
  await f.store.tell(thread, { what: 'asked', labels: ['D1.7'] })
  expect(await call(f, 'read_decisions', {})).toMatch(/the user asked follow-up S9 \([^)]+\); the user asked follow-up D1\.7 \(/u)
}, 20_000)

it('refuses an unknown id with the ids still unanswered, and an id that is not a question', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  await f.store.askQuestion(thread, { question: 'What is ISTIO?', askedIn: 'chat' })
  await f.store.log(thread, { entryKind: 'call', title: 'Rebased', text: 'Rebased on main.' })
  await f.service.followUp({ itemId: item.id, text: 'Why is it a problem?', from: 'view' })
  await f.settle()
  await expect(call(f, 'answer_question', { id: ' Q9 ', answer: 'x' })).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'Q9 does not exist in this thread. The unanswered questions of this thread are D1.1, Q1.',
  })
  await expect(call(f, 'answer_question', { id: 'What is ISTIO?', answer: 'x' })).rejects.toThrow('The unanswered questions of this thread are D1.1, Q1.')
  await expect(call(f, 'answer_question', { id: 'S1', answer: 'x' })).rejects.toThrow('S1 is not a question or follow-up. List items with read_decisions.')
  await expect(call(f, 'answer_question', { id: 'Q1' })).rejects.toThrow('Give answer or dispatched_to.')
  await expect(call(f, 'answer_question', { id: 'Q1', answer: 'x', dispatched_to: 'y' })).rejects.toThrow('Give answer or dispatched_to, not both.')
  await call(f, 'answer_question', { id: 'Q1', answer: 'A mesh.' })
  await call(f, 'answer_question', { id: 'D1.1', answer: 'It blocks.' })
  await expect(call(f, 'answer_question', { id: 'Q9', answer: 'x' })).rejects.toThrow('Q9 does not exist in this thread. This thread has no unanswered question.')
  await f.service.drop({ itemId: item.id })
  await expect(call(f, 'answer_question', { id: 'D1', answer: 'x' })).rejects.toMatchObject({ code: 'DECISIONS_ARCHIVED' })
})

it('records each question of a QA message as the thread splits it, lights the Q&A dot, and names the view follow-ups still unanswered', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  await f.service.markSeen(thread)
  expect(await f.service.ask({ sessionId: thread, text: 'What is ISTIO? And who owns it?', from: 'view' })).toEqual({ outcome: 'sent', item: null })
  await f.service.followUp({ itemId: item.id, text: 'Why is it a problem?', from: 'page' })
  await f.settle()
  expect(f.model.userTexts()).toEqual(['QA: "What is ISTIO? And who owns it?"', 'D1 follow-up: "Why is it a problem?"'])
  expect(f.store.items(thread).map(candidate => candidate.kind)).toEqual(['decision'])
  const fresh = { asked_at: ASKED_AT }
  expect(await sentence(f, 'record_question', { ...fresh, words: 'What is ISTIO?', answer: 'A service mesh.' }))
    .toBe('Q1 recorded with its answer. Unanswered follow-ups from the views: D1.1. Answer those with answer_question.')
  expect(await call(f, 'record_question', { ...fresh, words: 'And who owns it?' }))
    .toBe('Q2 recorded. Unanswered follow-ups from the views: D1.1. Answer those with answer_question.')
  const dot = (label: string): boolean | undefined =>
    summaryOf(f.store.resolve(thread, label)!.item, f.store.threadOrDefault(thread)).unseenAnswer
  expect([dot('Q1'), dot('Q2')]).toEqual([true, false])
  await call(f, 'answer_question', { id: 'Q2', answer: 'The platform team.' })
  expect(dot('Q2')).toBe(true)
  await f.service.markSeen(thread)
  expect([dot('Q1'), dot('Q2')]).toEqual([false, false])
  await call(f, 'answer_question', { id: 'D1', answer: 'It blocks the merge.' })
  expect(await call(f, 'record_question', { ...fresh, under: 'd1', words: 'And the cost?', dispatched_to: 'Sandboxes' })).toBe('D1.2 recorded.')
  expect(await call(f, 'record_question', { ...fresh, under: 'Q1', words: 'And on ARM?' })).toBe('Q1.1 recorded.')
  expect(f.decision(item).followUps).toMatchObject([{ askedIn: 'page' }, { askedIn: 'chat', dispatchedTo: 'Sandboxes' }])
  await expect(call(f, 'record_question', { ...fresh, under: 'S1', words: 'x' })).rejects.toThrow('S1 does not exist in this thread.')
}, 20_000)

it('keeps a dropped follow-up idempotent and refuses whole items once they are archived', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const family = await f.store.askQuestion(thread, { question: 'What is ISTIO?', askedIn: 'chat' })
  await f.store.askQuestion(thread, { question: 'Who owns it?', askedIn: 'chat' })
  await f.service.followUp({ itemId: family.id, text: 'And on ARM?', from: 'view' })
  await f.settle()
  expect(await sentence(f, 'drop_items', { ids: ['Q1.1'], words: 'Drop Q1.1' })).toBe('Dropped Q1.1.')
  expect(await sentence(f, 'drop_items', { ids: ['Q1.1'], words: 'Drop Q1.1' })).toBe('Q1.1 was already dropped. Nothing changed.')
  expect(await sentence(f, 'drop_items', { ids: ['Q1', 'Q1.1', 'D1'], words: 'Drop Q1 and D1' }))
    .toBe('Dropped Q1 and D1. Q1.1 was already dropped. Nothing changed there.')
  const dropped = f.decision(item)
  await expect(sentence(f, 'drop_items', { ids: ['Q1', 'D1'], words: 'Drop them' }))
    .rejects.toThrow('Q1 is archived; restore it from the Archived list before changing it.')
  expect(f.decision(item)).toEqual(dropped)
  expect(await sentence(f, 'drop_items', { ids: ['Q2'], words: 'Drop Q2' })).toBe('Dropped Q2.')
})
