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
    ['answer_question', { id: 'Q1', answer: 'No.' }, 'Q1'],
    ['record_question', { under: 'Q1', words: 'Follow-up?', asked_at: T0 }, 'Q1'],
    ['drop_items', { ids: ['S1'], words: 'Drop S1' }, 'S1'],
    ['log_call', { kind: 'call', title: 'Correction', text: 'Corrected.', replaces: 1 }, 'S1'],
    ['raise_decision', {
      ...content(), options: [{ text: 'First option.' }, { text: 'Second option.' }], replaces: ['D1'],
    }, 'D1'],
  ]
  for (const [name, args, id] of calls) {
    const expected = id === 'Q1' ? 'Q1 is archived. Use restore_question only on explicit user request.' : `${id} is archived: the user removed it. Only the user can restore it.`
    await expect(f.run(name, args, root), name).rejects.toThrow(expected)
  }
  expect(await f.run('update_decision', { id: 'D4', action: 'close', reason: 'moot', consequence: 'Again.' }, root))
    .toBe('D4: closed (moot).')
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
  expect(await f.run('drop_items', { ids: ['D1'], words: 'Drop D1' }, root)).toBe('D1 was already archived. Nothing changed.')
  expect(await f.run('update_decision', { id: 'D3', action: 'reopen', consequence: 'Reopen.' }, root)).toBe('D3: open again.')
})

it.each(['archive', 'drop'])('restores a question after %s without replacing its family', async (action) => {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  const restore = (id: string, words = `Restore ${id}`) => f.run('restore_question', { id, words }, root)
  const q = await f.store.askQuestion(sessionId, { question: 'Why?', askedIn: 'chat' })
  await f.store.answerEntry(q.id, 0, { answer: 'Because.' })
  await f.store.addFollowUp(q.id, { question: 'How?', askedIn: 'chat' })
  await f.store.drop(q.id, 'thread', 1)
  const before = f.store.resolve(sessionId, 'Q1')!.item
  if (action === 'archive') await f.store.archive(q.id)
  else await f.store.drop(q.id, 'thread')
  await expect(restore('Q1', ' ')).rejects.toThrow('explicit restore request')
  await expect(restore('Q1.1')).rejects.toThrow('Q1')
  expect(await restore('Q1')).toBe(action === 'archive' ? 'Unarchived Q1.' : 'Undid the drop of Q1.')
  if (before.kind !== 'qa') throw new Error('Expected a question')
  expect(f.store.resolve(sessionId, 'Q1')!.item).toMatchObject({ id: q.id, state: 'live', entries: before.entries })
  expect(await restore('Q1')).toContain('already live')
  expect(await restore('Q1.1')).toBe('Undid the drop of Q1.1.')
  expect(await restore('Q1.1')).toBe('Q1.1 is already live. Nothing changed.')
  expect(await f.run('answer_question', { id: 'Q1.1', answer: 'Like this.' }, root)).toContain('answered')
  const d = await seedDecision(f.store, sessionId)
  await expect(restore('D1')).rejects.toThrow('not a decision')
  await f.store.addFollowUp(d.id, { question: 'When?', askedIn: 'chat' })
  await f.store.archiveEntry(d.id, 1)
  expect(await restore('D1.1')).toBe('Unarchived D1.1.')
})
