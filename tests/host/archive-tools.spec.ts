/** Model-facing archive reads and refusal of every mutation path on an archived item. */
import { expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { content } from './store.fixture.ts'
import { fixture, seedDecision, T0 } from './tools-a.fixture.ts'

const sessionId = SessionId('root')

it('refuses every tool mutation of an archived item and marks both-table reads as archived', async () => {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  const open = await seedDecision(f.store, sessionId)
  const answered = await seedDecision(f.store, sessionId, 'answered')
  const done = await seedDecision(f.store, sessionId, 'answered')
  await f.store.setConsequence(done.id, 'done', 'Posted.')
  await seedDecision(f.store, sessionId, 'closed')
  const family = await f.store.askQuestion(sessionId, { question: 'Question in archive', askedIn: 'chat' })
  const log = await f.store.log(sessionId, { entryKind: 'call', title: 'Log in archive', text: 'Explicitly archived.' })
  for (const item of [open, answered, family, log]) await f.store.archive(item.id)

  const calls: [string, object, string][] = [
    ['revise_decision', { id: 'D1', context: 'Changed.' }, 'D1'],
    ['record_answer', { id: 'D2', words: 'B', options: ['B'] }, 'D2'],
    ['update_decision', { id: 'D3', action: 'reopen', consequence: 'Reopen.' }, 'D3'],
    ['answer_question', { id: 'Q1', answer: 'No.' }, 'Q1'],
    ['record_question', { under: 'Q1', words: 'Follow-up?', asked_at: T0 }, 'Q1'],
    ['drop_items', { ids: ['D1'], words: 'Drop D1' }, 'D1'],
    ['drop_items', { ids: ['S1'], words: 'Drop S1' }, 'S1'],
    ['log_call', { kind: 'call', title: 'Correction', text: 'Corrected.', replaces: 1 }, 'S1'],
    ['raise_decision', {
      ...content(), options: [{ text: 'First option.' }, { text: 'Second option.' }], replaces: ['D1'],
    }, 'D1'],
  ]
  for (const [name, args, id] of calls) {
    const expected = id === 'D3'
      ? `${id} is archived; call update_decision with action reopen first to change it.`
      : `${id} is archived: the user removed it. Only the user can restore it.`
    await expect(f.run(name, args, root), name).rejects.toThrow(expected)
  }
  await expect(f.run('update_decision', { id: 'D4', action: 'close', reason: 'moot', consequence: 'Again.' }, root))
    .rejects.toThrow('D4 is archived; call update_decision with action reopen first to change it.')
  expect(f.store.thread(sessionId)?.notices ?? []).toEqual([])

  expect(await f.run('read_decisions', {}, root)).toBe('No items match in this thread.')
  const all = await f.run('read_decisions', { state: 'all' }, root)
  for (const id of ['D1', 'D2', 'D3', 'D4', 'Q1', 'S1']) expect(all).toContain(`${id} | `)
  for (const reason of ['done', 'closed', 'user']) expect(all).toContain(` | archived ${reason} `)
  const answeredText = await f.run('read_decisions', { state: 'answered' }, root)
  expect(answeredText).toContain('D2 | ')
  expect(answeredText).toContain('D3 | ')
  expect(answeredText).not.toContain('D1 | ')
  const closedText = await f.run('read_decisions', { state: 'closed' }, root)
  expect(closedText).toContain('D4 | ')
  expect(closedText).not.toContain('D1 | ')
  expect(await f.run('read_decisions', { kind: 'log', state: 'all' }, root)).toContain('S1 | ')
  expect(await f.run('read_decisions', { id: 'D1' }, root)).toContain('Archived ')
  expect(await f.run('read_decisions', { id: 'D1' }, root)).toContain('(user).')
  expect(await f.run('read_decisions', { id: 'D3' }, root)).toContain('(done).')
  expect(await f.run('read_decisions', { id: 'Q1' }, root)).toContain('(user).')
  expect(await f.run('read_decisions', { id: 'S1' }, root)).toContain('(user).')
})
