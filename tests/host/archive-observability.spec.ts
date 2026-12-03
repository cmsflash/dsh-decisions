/** Counter repair and the thread's observable archive notices. */
import { expect, it } from 'vitest'
import { content, one, openStore } from './store.fixture.ts'

it('raises an out-of-date counter above every live and archived label on open', async () => {
  const fixture = await openStore()
  const { store, domain } = fixture
  const first = await store.raiseDecision(one, content(), {})
  await store.archive(first.id)
  const second = await store.raiseDecision(one, content(), {})
  await store.archive(second.id)
  await store.restore(second.id, 'user')

  await domain.table('threads').update(one, thread => ({ ...thread, next: { ...thread.next, decision: 1 } }))
  const restarted = await fixture.reopen()
  expect(restarted.store.thread(one)?.next.decision).toBe(3)
  expect((await restarted.store.raiseDecision(one, content(), {})).number).toBe(3)
})

it('shows an archived untaken decision only by id or archive listing, without waking the thread', async () => {
  const { store } = await openStore()
  const item = await store.raiseDecision(one, content(), {})
  const archived = await store.archive(item.id)
  expect(store.item(item.id)).toBeUndefined()
  expect(store.archivedItem(item.id)).toBe(archived)
  expect(store.readableItem(item.id)).toMatchObject({ state: 'open', archivedReason: 'user' })
  expect(store.archiveCount({ sessionId: one })).toEqual({ decision: 1, qa: 0, log: 0 })
  expect(store.archiveList({ sessionId: one }).items).toEqual([archived])
  expect(store.items(one)).toEqual([])
  expect(await store.takeNotices(one)).toEqual([])
})
