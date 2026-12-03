/** Restored formerly finished records stay live across the idempotent-open repair pass. */
import { expect, it } from 'vitest'
import { content, one, openStore } from './store.fixture.ts'

it('does not migrate dropped-from-closed or dropped-from-done records back to archive on restart', async () => {
  const fixture = await openStore()
  const { store, domain } = fixture
  for (const finished of ['closed', 'done'] as const) {
    const item = await store.raiseDecision(one, content({ title: finished }), {})
    if (finished === 'closed') {
      await store.closeDecision(item.id, 'moot', 'Closed before the legacy drop.')
    } else {
      await store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'chat' })
      await store.setConsequence(item.id, 'done', 'Done before the legacy drop.')
    }
    const archived = store.archivedItem(item.id)!
    if (archived.kind !== 'decision') throw new Error('expected a decision')
    await domain.table('archive').put(item.id, {
      ...archived, state: 'dropped', droppedFrom: finished === 'closed' ? 'closed' : 'answered', archivedReason: 'dropped',
    })
    const restored = await store.restore(item.id, 'user')
    expect(restored.kind).toBe('decision')
    expect(store.item(item.id)).toBeDefined()
    expect(store.archivedItem(item.id)).toBeUndefined()
    expect(restored).toMatchObject(finished === 'closed'
      ? { state: 'closed', closeReason: 'moot' }
      : { state: 'answered', consequence: { status: 'done' } })
  }

  const restarted = await fixture.reopen()
  for (const item of restarted.store.items(one)) {
    expect(item.kind).toBe('decision')
    expect(restarted.store.archivedItem(item.id)).toBeUndefined()
    expect(restarted.store.readableItem(item.id)).toEqual(restarted.store.item(item.id))
    expect(item).toMatchObject(item.number === 1
      ? { state: 'closed', closeReason: 'moot' }
      : { state: 'answered', consequence: { status: 'done' } })
  }
  expect(restarted.store.items(one)).toHaveLength(2)
  expect(restarted.store.allArchived()).toHaveLength(0)
})
