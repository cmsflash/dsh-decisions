/** Delivery locators and archived-stage writes for dropped, user-archived and logged-call records. */
import { brandString } from '@deepseek-ai/dsh-brand'
import type { DecisionItemId } from '../../src/host/types.ts'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import { expect, it } from 'vitest'
import { deliveryFixture } from './delivery.fixture.ts'

const delivery = { requestId: brandString<SessionRequestId>('dui-archive-delivery'), stage: 'recorded' as const }

it('ignores live dropped locators and completes delivery stages for an explicitly archived family', async () => {
  const f = await deliveryFixture()
  const item = await f.raise()
  const { answer } = await f.store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'view', delivery })
  await f.store.addFollowUp(item.id, { question: 'Why?', askedIn: 'view', delivery })
  const dropped = await f.store.drop(item.id, 'user')
  const domain = Reflect.get(f.store, 'domain')
  await domain.table('archive').delete(item.id)
  const deliveryOwner = Reflect.get(f.service, 'delivery')
  const locate = Reflect.get(deliveryOwner, 'locateStored')
  expect(Reflect.apply(locate, deliveryOwner, [{ kind: 'answer', itemId: item.id, answerId: answer.id }])).toBeUndefined()
  expect(Reflect.apply(locate, deliveryOwner, [{ kind: 'entry', itemId: item.id, entryIndex: 1 }])).toBeUndefined()

  await domain.table('archive').put(dropped.id, dropped)
  const family = await f.store.askQuestion(item.sessionId, { question: 'Archived family', askedIn: 'view', delivery })
  await f.store.archive(family.id)
  const read = await f.store.setEntryDelivery(family.id, 0, { requestId: delivery.requestId, stage: 'read', readAt: answer.at })
  if (read.kind !== 'qa') throw new Error('expected the question family')
  expect(read.entries[0]?.delivery?.stage).toBe('read')
  expect(f.store.archivedItem(family.id)).toMatchObject({ state: 'live', archivedReason: 'user' })
  const log = await f.store.log(item.sessionId, { entryKind: 'call', title: 'Not a question', text: 'No entry delivery.' })
  await expect(f.store.setEntryDelivery(log.id, 0, delivery)).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'S1 is a logged call, not a decision or a question.',
  })
  await expect(f.store.setAnswerDelivery(log.id, answer.id, delivery)).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL', message: 'S1 is not a decision.',
  })
  const missing = brandString<DecisionItemId>(`dui_${'0'.repeat(32)}`)
  await expect(f.store.setAnswerDelivery(missing, answer.id, delivery)).rejects.toMatchObject({
    code: 'DECISIONS_UNKNOWN_LABEL', message: `No item has the id ${missing}.`,
  })
})
