/** Archiving and restoring individual follow-ups under decisions and Q&A families. */
import { expect, it, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import { exportMarkdown } from '../../src/host/export.ts'
import { summaryOf } from '../../src/host/summary.ts'
import type { DecisionItemId, DecisionRecord, QaFamilyRecord } from '../../src/host/types.ts'
import { deliveryFixture } from './delivery.fixture.ts'
import { fixture, seedDecision } from './tools-a.fixture.ts'

const sessionId = SessionId('root')

it('keeps a reviewed root live for follow-ups and shows only a new revision again', async () => {
  const { ctx, store, clock, run } = await fixture()
  const agent = (await ctx.agents.create({ sessionId })).agent
  const family = await store.askQuestion(sessionId, { question: 'Which run?', askedIn: 'chat', answer: 'Reviewed.' })
  const revision = family.entries[0]!.answeredAt!
  clock.advance(1000)
  const hidden = await store.archiveEntry(family.id, 0, revision)
  expect(await store.archiveEntry(family.id, 0, revision)).toEqual(hidden)
  expect(summaryOf(hidden, store.threadOrDefault(sessionId))).toMatchObject({ state: 'live', move: 'none', unseenAnswer: false })
  expect(store.archivedItem(family.id)).toBeUndefined()
  expect(store.archiveCount({ sessionId }).qa).toBe(1)
  expect(store.archiveCount({ sessionId: SessionId('other') }).qa).toBe(0)
  expect(await run('read_decisions', { id: 'Q1' }, agent)).toContain('Answer archived')
  await store.addFollowUp(family.id, { question: 'Which step?', askedIn: 'chat' })
  expect(await run('answer_question', { id: 'Q1', answer: 'Step 3.' }, agent)).toBe('Q1.1 answered.')
  const text = exportMarkdown(store, { sessionId, what: 'qa' }, 'America/Los_Angeles')
  expect(text).toContain('Which run?')
  expect(text).toContain('Step 3.')
  expect(text).not.toContain('Reviewed.')
  expect(store.archiveList({ kind: 'qa' })).toMatchObject({ total: 1, items: [
    { id: family.id, answerOnly: true, entries: [{ index: 0, answer: 'Reviewed.' }] },
  ] })
  await store.archive(family.id)
  expect(store.archiveList({ kind: 'qa' }).items.map(item => item.answerOnly)).toEqual([undefined])
  await expect(store.restoreAnswer(family.id)).rejects.toMatchObject({ code: 'DECISIONS_ARCHIVED' })
  await store.restore(family.id, 'user')
  expect(store.archiveList({}).items[0]?.answerOnly).toBe(true)
  clock.advance(1000)
  await run('answer_question', { id: 'Q1', answer: 'Revised.' }, agent)
  expect(store.archiveCount({}).qa).toBe(0)
  expect(exportMarkdown(store, { sessionId, what: 'qa' }, 'America/Los_Angeles')).toContain('Revised.')
  await expect(store.archiveEntry(family.id, 0, revision)).rejects.toMatchObject({ code: 'DECISIONS_INVALID_CONTENT' })
})

it('restores a root answer independently over Remote without a notice', async () => {
  const f = await deliveryFixture()
  const { sessionId } = await f.raise()
  const family = await f.store.askQuestion(sessionId, { question: 'Ready?', askedIn: 'chat' })
  const request = { itemId: family.id, entryIndex: 0 }
  await expect(f.service.archiveEntry(request)).rejects.toMatchObject({ code: 'DECISIONS_INVALID_CONTENT' })
  const answered = await f.store.answerEntry(family.id, 0, { answer: 'Yes.' }) as QaFamilyRecord
  await f.service.archiveEntry({ ...request, answeredAt: answered.entries[0]!.answeredAt! })
  expect(await f.service.archivedCount({ kind: 'qa' })).toMatchObject({ qa: 1 })
  const restored = await f.service.restore({ itemId: family.id, answerOnly: true })
  expect(restored).toMatchObject({ entries: answered.entries })
  expect(await f.store.restoreAnswer(family.id)).toEqual(restored)
  expect(f.store.thread(sessionId)?.notices ?? []).toEqual([])
})

it('archives and restores decision and Q&A follow-ups, keeping parents live and excluding them from pending/export/unseen', async () => {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId })).agent
  const decision = await seedDecision(f.store, sessionId)
  await f.store.addFollowUp(decision.id, { question: 'Why now?', askedIn: 'chat' })
  await f.store.addFollowUp(decision.id, { question: 'What about ARM?', askedIn: 'chat' })
  const family = await f.store.askQuestion(sessionId, { question: 'What is ISTIO?', askedIn: 'chat', answer: 'A mesh.' })
  await f.store.addFollowUp(family.id, { question: 'And Envoy?', askedIn: 'chat', answer: 'The proxy.' })
  await f.store.addFollowUp(family.id, { question: 'And ARM?', askedIn: 'chat' })
  await f.store.markQaSeen(sessionId)

  // Archive D1.1 (no notice, idempotent)
  const archivedD1 = await f.store.archiveEntry(decision.id, 1) as DecisionRecord
  expect(archivedD1.followUps[0]?.archivedAt).toBeTypeOf('string')
  expect(archivedD1.followUps[1]?.archivedAt).toBeUndefined()
  expect(f.store.thread(sessionId)?.notices ?? []).toEqual([])
  expect(await f.store.archiveEntry(decision.id, 1)).toEqual(archivedD1)

  // Archive Q1.1 and Q1.2
  const archivedQ = await f.store.archiveEntry(family.id, 1) as QaFamilyRecord
  expect(archivedQ.entries[1]?.archivedAt).toBeTypeOf('string')
  await f.store.archiveEntry(family.id, 2)
  const thread = f.store.threadOrDefault(sessionId)
  const qaNow = f.store.item(family.id) as QaFamilyRecord
  expect(summaryOf(qaNow, thread).move).toBe('none')
  expect(summaryOf(qaNow, thread).unseenAnswer).toBe(false)

  // Export omits archived follow-ups
  const exportedDecisions = exportMarkdown(f.store, { sessionId, what: 'decisions' }, 'America/Los_Angeles')
  expect(exportedDecisions).not.toContain('Why now?')
  expect(exportedDecisions).toContain('What about ARM?')
  const exportedQa = exportMarkdown(f.store, { sessionId, what: 'qa' }, 'America/Los_Angeles')
  expect(exportedQa).toContain('What is ISTIO?')
  expect(exportedQa).not.toContain('And Envoy?')
  expect(exportedQa).not.toContain('And ARM?')

  // read_decisions shows Archived (user) on D1.1 and omits D1.1 from unanswered
  const listText = await f.run('read_decisions', {}, root)
  expect(listText).toContain('unanswered: D1.2')
  expect(listText).not.toContain('D1.1')
  const fullDecision = await f.run('read_decisions', { id: 'D1' }, root)
  expect(fullDecision).toContain('Why now? Archived ')
  expect(fullDecision).toContain('(user).')

  // answer_question refuses explicit archived follow-up, skips archived when using parent id
  await expect(f.run('answer_question', { id: 'D1.1', answer: 'No.' }, root))
    .rejects.toThrow('D1.1 is archived. Use restore_question only on explicit user request.')
  await expect(f.store.answerEntry(decision.id, 1, { answer: 'Direct' }))
    .rejects.toThrow('D1.1 is archived. Use restore_question only on explicit user request.')
  expect(await f.run('answer_question', { id: 'D1', answer: 'Supported.' }, root)).toBe('D1.2 answered.')
  expect(summaryOf(f.store.item(decision.id)!, thread).move).toBe('user')

  // stillWaiting on Q&A skips archived follow-ups
  const family2 = await f.store.askQuestion(sessionId, { question: 'Root unanswered?', askedIn: 'chat' })
  await f.store.addFollowUp(family2.id, { question: 'Archived follow-up?', askedIn: 'chat' })
  await f.store.archiveEntry(family2.id, 1)
  expect(await f.run('answer_question', { id: 'Q2', answer: 'Root answer.' }, root)).toBe('Q2 answered.')

  // drop_items treats archived follow-up as already archived; dropping whole family excludes archived follow-up labels
  expect(await f.run('drop_items', { ids: ['D1.1'], words: 'Drop D1.1' }, root))
    .toBe('D1.1 was already archived. Nothing changed.')
  expect(await f.store.drop(decision.id, 'user', 1)).toEqual(f.store.item(decision.id))
  expect(await f.run('drop_items', { ids: ['Q2'], words: 'Drop Q2' }, root)).toBe('Dropped Q2.')

  // Restore archived follow-up removes archivedAt and sends restored notice
  const restoredD = await f.store.restore(decision.id, 'user', 1) as DecisionRecord
  expect(restoredD.followUps[0]?.archivedAt).toBeUndefined()
  expect(f.store.thread(sessionId)?.notices.at(-1)).toMatchObject({ what: 'restored', labels: ['D1.1'] })
  // Second restore is idempotent
  expect(await f.store.restore(decision.id, 'user', 1)).toEqual(restoredD)
})

it('validates archiveEntry refusals and settles a done decision when its last unanswered follow-up is archived', async () => {
  const f = await fixture()
  const decision = await seedDecision(f.store, sessionId)
  await f.store.addFollowUp(decision.id, { question: 'Blocking?', askedIn: 'chat' })
  await f.store.recordAnswer(decision.id, { words: 'A', options: ['A'], givenIn: 'chat' })
  await f.store.setConsequence(decision.id, 'done', 'Shipped.')
  expect(f.store.item(decision.id)).toBeDefined()

  await f.store.archiveEntry(decision.id, 1)
  expect(f.store.item(decision.id)).toBeUndefined()
  expect(f.store.archivedItem(decision.id)).toMatchObject({ archivedReason: 'done' })

  const open = await seedDecision(f.store, sessionId)
  await f.store.addFollowUp(open.id, { question: 'Dropped entry?', askedIn: 'chat' })
  await f.store.drop(open.id, 'user', 1)
  await expect(f.store.archiveEntry(open.id, 0)).rejects.toMatchObject({ code: 'DECISIONS_INVALID_CONTENT' })
  await expect(f.store.archiveEntry(open.id, 1.5)).rejects.toMatchObject({ code: 'DECISIONS_INVALID_CONTENT' })
  await expect(f.store.archiveEntry(open.id, 1)).rejects.toMatchObject({ code: 'DECISIONS_DROPPED' })
  await expect(f.store.archiveEntry(open.id, 99)).rejects.toMatchObject({ code: 'DECISIONS_UNKNOWN_LABEL' })

  const droppedParent = await seedDecision(f.store, sessionId)
  await f.store.addFollowUp(droppedParent.id, { question: 'Under dropped', askedIn: 'chat' })
  await f.store.drop(droppedParent.id, 'user')
  // Move dropped parent back to live table briefly to exercise dropped-state guard on archiveEntry
  const domain = Reflect.get(f.store, 'domain')
  const droppedCopy = f.store.archivedItem(droppedParent.id)!
  await domain.table('archive').delete(droppedParent.id)
  const { archivedAt: _a, archivedReason: _r, ...liveDropped } = droppedCopy
  await domain.table('items').put(droppedParent.id, liveDropped)
  await expect(f.store.archiveEntry(droppedParent.id, 1)).rejects.toMatchObject({ code: 'DECISIONS_DROPPED' })

  const log = await f.store.log(sessionId, { entryKind: 'call', title: 'Log', text: 'Call.' })
  await expect(f.store.archiveEntry(log.id, 1)).rejects.toMatchObject({ code: 'DECISIONS_UNKNOWN_LABEL' })
  const missing = brandString<DecisionItemId>(`dui_${'0'.repeat(32)}`)
  await expect(f.store.archiveEntry(missing, 1)).rejects.toMatchObject({ code: 'DECISIONS_UNKNOWN_LABEL' })
})

it('exposes decisions/archiveEntry over Remote and stops retrying archived follow-up deliveries', async () => {
  const f = await deliveryFixture({ retries: 2, retryDelayMs: 60 })
  const item = await f.raise()
  const prompt = vi.spyOn(f.ctx.sessionController, 'prompt').mockRejectedValue(new Error('offline'))
  await f.service.followUp({ itemId: item.id, text: 'Retry me?', from: 'view' })
  expect(prompt).toHaveBeenCalledTimes(1)

  const archived = await f.service.archiveEntry({ itemId: item.id, entryIndex: 1 })
  expect(archived.kind).toBe('decision')
  if (archived.kind !== 'decision') throw new Error('expected decision')
  expect(archived.followUps[0]?.archivedAt).toBeTypeOf('string')

  // Waiting past retry window does not retry the archived follow-up
  await new Promise(resolve => setTimeout(resolve, 140))
  expect(prompt).toHaveBeenCalledTimes(1)

  // Already-read event still advances the archived entry's delivery stage to read
  const requestId = archived.followUps[0]!.delivery!.requestId as SessionRequestId
  const read = await f.store.setEntryDelivery(item.id, 1, { requestId, stage: 'read', readAt: archived.updatedAt })
  if (read.kind !== 'decision') throw new Error('expected decision')
  expect(read.followUps[0]?.delivery?.stage).toBe('read')

  // Restoring via Remote brings it back
  const restored = await f.service.restore({ itemId: item.id, entryIndex: 1 })
  if (restored.kind !== 'decision') throw new Error('expected decision')
  expect(restored.followUps[0]?.archivedAt).toBeUndefined()

  // Refuses invalid entryIndex and archived threads
  await expect(f.service.archiveEntry({ itemId: item.id, entryIndex: 0 })).rejects.toMatchObject({ code: 'DECISIONS_INVALID_CONTENT' })
  f.archived.push(item.sessionId)
  await expect(f.service.archiveEntry({ itemId: item.id, entryIndex: 1 })).rejects.toMatchObject({ code: 'gateway/bad-request' })
})
