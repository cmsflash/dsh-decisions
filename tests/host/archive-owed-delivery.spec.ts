/** Done and closed still stay live for questions and in-flight delivery, then finish after the last owed update. */
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import { expect, it } from 'vitest'
import { archiveReasonOf } from '../../src/host/archive.ts'
import { moveOf } from '../../src/host/summary.ts'
import { content, one, openStore } from './store.fixture.ts'

it('keeps a done decision live until its last unanswered follow-up is answered', async () => {
  const { store } = await openStore()
  const item = await store.raiseDecision(one, content(), {})
  await store.addFollowUp(item.id, { question: 'Does the final build work?', askedIn: 'view' })
  await store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'view' })
  const done = await store.setConsequence(item.id, 'done', 'Posted.')
  expect(moveOf(done)).toBe('thread')
  expect(store.archivedItem(item.id)).toBeUndefined()
  expect(store.item(item.id)).toBeDefined()
  const answered = await store.answerEntry(item.id, 1, { answer: 'Yes.' })
  expect(moveOf(answered)).toBe('none')
  expect(store.item(item.id)).toBeUndefined()
  expect(store.archivedItem(item.id)).toMatchObject({ archivedReason: 'done' })
})

it('keeps a closed decision live until its last unanswered follow-up is dropped', async () => {
  const { store } = await openStore()
  const item = await store.raiseDecision(one, content(), {})
  await store.addFollowUp(item.id, { question: 'Can it still be answered?', askedIn: 'view' })
  await store.closeDecision(item.id, 'moot', 'No longer relevant.')
  expect(store.archivedItem(item.id)).toBeUndefined()
  await store.drop(item.id, 'thread', 1)
  expect(store.archivedItem(item.id)).toMatchObject({ archivedReason: 'closed' })
  expect(store.item(item.id)).toBeUndefined()
})

it('keeps done work live during migration while an unanswered follow-up remains', async () => {
  const { store, domain } = await openStore()
  const item = await store.raiseDecision(one, content(), {})
  await store.addFollowUp(item.id, { question: 'Must not strand this question', askedIn: 'view' })
  await store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'view' })
  await store.setConsequence(item.id, 'done', 'Posted.')
  await domain.global.set({ archiveMigration: 0 })
  await store.migrate()
  expect(store.archivedItem(item.id)).toBeUndefined()
  await store.answerEntry(item.id, 1, { answer: 'Safely answered.' })
  expect(store.archivedItem(item.id)).toMatchObject({ archivedReason: 'done' })
})

it('keeps a done decision live while an answer or its cancellation has unfinished delivery', async () => {
  const { store } = await openStore()
  const delivery = { requestId: brandString<SessionRequestId>('dui-recorded'), stage: 'recorded' as const }
  const item = await store.raiseDecision(one, content(), {})
  const { answer } = await store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'view', delivery })
  await store.setConsequence(item.id, 'done', 'Posted.')
  expect(archiveReasonOf(store.readableItem(item.id)!)).toBeUndefined()
  expect(store.archivedItem(item.id)).toBeUndefined()
  await store.setAnswerDelivery(item.id, answer.id, { ...delivery, stage: 'read' })
  expect(store.archivedItem(item.id)).toMatchObject({ archivedReason: 'done' })

  const other = await store.raiseDecision(one, content(), {})
  const { answer: stopped } = await store.recordAnswer(other.id, { words: 'B', options: ['B'], givenIn: 'view' })
  await store.cancelAnswer(other.id, stopped.id, { at: stopped.at, kind: 'stop', delivery: { ...delivery, requestId: brandString<SessionRequestId>('dui-cancel') } })
  await store.setConsequence(other.id, 'done', 'Settles the stop as too late.')
  expect(store.archivedItem(other.id)).toBeUndefined()
  await store.cancelAnswer(other.id, stopped.id, { at: stopped.at, kind: 'stop', delivery: { ...delivery, requestId: brandString<SessionRequestId>('dui-cancel:read'), stage: 'read' } })
  expect(store.archivedItem(other.id)).toMatchObject({ archivedReason: 'done' })
})
