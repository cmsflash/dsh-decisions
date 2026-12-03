/** Reopen/idempotent tool behavior by archive reason. */
import { expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { fixture, seedDecision } from './tools-a.fixture.ts'
import { deliveryFixture, thread } from './delivery.fixture.ts'

const sessionId = SessionId('root')

async function tools() {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  return { ...f, root, update: (args: object) => f.run('update_decision', args, root) }
}

it('reopens done and closed records as the released tool does, and keeps repeats harmless', async () => {
  const f = await tools()
  const item = await seedDecision(f.store, sessionId, 'answered')
  expect(await f.update({ id: 'D1', action: 'done', consequence: 'Posted.' })).toBe('D1: done.')
  expect(await f.update({ id: 'D1', action: 'done', consequence: 'Posted twice.' })).toBe('D1: done.')
  await expect(f.run('revise_decision', { id: 'D1', context: 'Changed.' }, f.root)).rejects.toThrow(
    'D1 is archived; call update_decision with action reopen first to change it.',
  )
  expect(await f.update({ id: 'D1', action: 'reopen', consequence: 'Mistaken double completion.' })).toBe('D1: open again.')
  expect(f.store.item(item.id)).toMatchObject({ state: 'open' })
  expect(f.store.item(item.id)).not.toHaveProperty('consequence')
  expect(f.store.item(item.id)).not.toHaveProperty('archivedAt')
  expect((f.store.item(item.id) as { history: readonly { what: string; by: string }[] }).history.at(-1)).toMatchObject({ what: 'restored', by: 'thread' })
  expect(await f.run('record_answer', { id: 'D1', words: 'B, and restack', options: ['B'] }, f.root))
    .toBe('D1: answer recorded ("B, and restack", option B).')

  await seedDecision(f.store, sessionId, 'closed')
  expect(await f.update({ id: 'D2', action: 'close', reason: 'moot', consequence: 'Still moot.' })).toBe('D2: closed (moot).')
  expect(await f.update({ id: 'D2', action: 'reopen', consequence: 'Reconsidering this one too.' })).toBe('D2: open again.')
  expect(f.store.resolve(sessionId, 'D2')?.item).toMatchObject({ state: 'open' })

  const userArchived = await seedDecision(f.store, sessionId)
  await f.store.archive(userArchived.id)
  await seedDecision(f.store, sessionId, 'dropped')
  await expect(f.update({ id: 'D3', action: 'reopen', consequence: 'User removed.' })).rejects.toThrow(
    'D3 is archived: the user removed it. Only the user can restore it.',
  )
  await expect(f.update({ id: 'D4', action: 'reopen', consequence: 'User removed.' })).rejects.toThrow(
    'D4 is archived: the user removed it. Only the user can restore it.',
  )
})

it('sets an archived decision aside for done-closed writes until the thread reopens', async () => {
  const f = await tools()
  for (const kind of ['answered', 'closed'] as const) {
    const item = await seedDecision(f.store, sessionId)
    await f.store.addFollowUp(item.id, { question: 'One clarification?', askedIn: 'view', answer: 'Existing.' })
    if (kind === 'answered') {
      await f.store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'view' })
      await f.store.setConsequence(item.id, 'done', 'Posted.')
    } else {
      await f.store.closeDecision(item.id, 'moot', 'Moot.')
    }
    await expect(f.run('answer_question', { id: `D${item.number}.1`, answer: 'Reconsider.' }, f.root)).rejects.toThrow(
      `D${item.number}.1 is archived; call update_decision with action reopen first to change it.`,
    )
    if (kind === 'closed') {
      await expect(f.run('record_answer', { id: `D${item.number}`, words: 'B', options: ['B'] }, f.root)).rejects.toThrow(
        `D${item.number} is archived; call update_decision with action reopen first to change it.`,
      )
    }
  }
})

it('continues a mixed drop list after already dropped records', async () => {
  const f = await tools()
  const first = await f.store.askQuestion(sessionId, { question: 'First family', askedIn: 'chat' })
  const second = await f.store.askQuestion(sessionId, { question: 'Second family', askedIn: 'chat' })
  await f.store.drop(first.id, 'thread')
  await f.store.drop(second.id, 'thread')
  expect(await f.run('drop_items', { ids: ['Q1', 'Q2'], words: 'Drop both again' }, f.root))
    .toBe('Q1 and Q2 were already dropped. Nothing changed.')

  await seedDecision(f.store, sessionId)
  await f.store.askQuestion(sessionId, { question: 'Third family', askedIn: 'chat' })
  expect(await f.run('drop_items', { ids: ['Q1', 'D1', 'Q3'], words: 'Drop the rest' }, f.root))
    .toBe('Dropped D1 and Q3. Q1 was already dropped. Nothing changed there.')
})

it('keeps a direct repeated done idempotent after archival', async () => {
  const f = await tools()
  const item = await seedDecision(f.store, sessionId, 'answered')
  await f.store.setConsequence(item.id, 'done', 'Posted.')
  const archived = f.store.archivedItem(item.id)
  expect(archived?.kind).toBe('decision')
  expect(await f.store.setConsequence(item.id, 'done', 'Posted again.')).toBe(archived)
})

it('returns an already archived item and not_open without enabling its thread', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const archived = await f.service.archive({ itemId: item.id })
  const again = await f.service.archive({ itemId: item.id })
  expect(again).toEqual(archived)
  const answer = await f.service.answer({ itemId: item.id, revision: 1, option: 'A', from: 'view' })
  expect(answer).toMatchObject({ outcome: 'not_open', item: { state: 'open' } })
  const followUp = await f.service.followUp({ itemId: item.id, text: 'Why?', from: 'view' })
  expect(followUp).toMatchObject({ outcome: 'not_open', item: { state: 'open' } })
  expect(f.store.thread(thread)?.enabled).toBe(false)
  expect(f.model.requests).toEqual([])
  f.archived.push(thread)
  await expect(f.service.archive({ itemId: item.id })).rejects.toThrow('Restore the thread before restoring its archived items.')
})

it('returns not_open for a live answered decision and a durable dropped Q&A without an archive copy', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  await f.service.answer({ itemId: item.id, revision: item.revision, option: 'A', from: 'view' })
  expect(await f.service.answer({ itemId: item.id, revision: item.revision, option: 'A', from: 'view' }))
    .toMatchObject({ outcome: 'not_open', item: { state: 'answered' } })
  const question = await f.store.askQuestion(thread, { question: 'Earlier dropped', askedIn: 'chat' })
  const dropped = await f.store.drop(question.id, 'thread')
  const domain = f.ctx.storageDomain.get('decisions')!
  await domain.table('archive').delete(question.id)
  await domain.table('items').put(question.id, dropped)
  expect(f.store.archivedItem(question.id)).toBeUndefined()
  expect(await f.service.followUp({ itemId: question.id, text: 'Still need an answer', from: 'view' }))
    .toMatchObject({ outcome: 'not_open', item: { state: 'dropped' } })
})
