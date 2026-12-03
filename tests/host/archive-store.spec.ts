/** Archive lifecycle, restores, paging and compatibility frames over the real store. */
import { brandString } from '@deepseek-ai/dsh-brand'
import { expect, it } from 'vitest'
import { archivePage, legacyCopy } from '../../src/host/archive.ts'
import { followFrames } from '../../src/host/feed.ts'
import type { DecisionItemId, DecisionsFollowFrame, LogEntryRecord } from '../../src/host/types.ts'
import { content, one, openStore, START, two } from './store.fixture.ts'

async function take(frames: AsyncIterator<DecisionsFollowFrame>, count: number): Promise<DecisionsFollowFrame[]> {
  const result: DecisionsFollowFrame[] = []
  for (let index = 0; index < count; index++) {
    const next = await frames.next()
    if (next.done === true) break
    result.push(next.value)
  }
  return result
}

it('moves only finished states automatically and archives logs only on an explicit user request', async () => {
  const { store } = await openStore()
  const acting = await store.raiseDecision(one, content(), {})
  await store.recordAnswer(acting.id, { words: 'A', options: ['A'], givenIn: 'chat' })
  await store.setConsequence(acting.id, 'acting', 'Posting.')
  const done = await store.raiseDecision(two, content(), {})
  await store.recordAnswer(done.id, { words: 'A', options: ['A'], givenIn: 'chat' })
  const archivedDone = await store.setConsequence(done.id, 'done', 'Posted.')
  const closed = await store.raiseDecision(one, content(), {})
  const archivedClosed = await store.closeDecision(closed.id, 'handed_over', 'Another thread owns it.')
  expect(archivedClosed.state).toBe('closed')
  const dropped = await store.raiseDecision(one, content(), {})
  const archivedDropped = await store.drop(dropped.id, 'thread')
  const answeredFamily = await store.askQuestion(one, { question: 'Answered but still live', askedIn: 'chat', answer: 'Yes.' })
  const droppedFamily = await store.askQuestion(one, { question: 'Dropped family', askedIn: 'chat' })
  const archivedFamily = await store.drop(droppedFamily.id, 'thread')
  const liveLog = await store.log(one, { entryKind: 'call', title: 'Log stays live', text: 'No automatic move.' })
  const explicitlyArchived = await store.archive(answeredFamily.id)
  const archivedLog = await store.archive(liveLog.id)

  expect(store.item(done.id)).toBeUndefined()
  expect(store.archivedItem(done.id)).toBe(archivedDone)
  expect(archivedDone).toMatchObject({ archivedReason: 'done' })
  expect(archivedDropped).toMatchObject({ archivedReason: 'dropped' })
  expect(archivedFamily).toMatchObject({ archivedReason: 'dropped' })
  expect(explicitlyArchived).toMatchObject({ archivedReason: 'user' })
  expect(archivedLog).toMatchObject({ archivedReason: 'user' })
  expect(store.items(one).map(item => item.id)).not.toEqual(expect.arrayContaining([done.id, dropped.id, droppedFamily.id, answeredFamily.id, liveLog.id]))
  expect(store.archiveCount({ sessionId: one })).toEqual({ decision: 2, qa: 2, log: 1 })
  expect(store.archiveCount({ sessionId: one, kind: 'decision' })).toEqual({ decision: 2, qa: 0, log: 0 })
  expect(store.archiveCount({ sessionId: two })).toEqual({ decision: 1, qa: 0, log: 0 })
  await expect(store.archive(done.id)).rejects.toMatchObject({ code: 'DECISIONS_ARCHIVED' })
  expect(store.readableItem(done.id)).toBe(archivedDone)
})

it('restores done, closed, dropped and explicitly archived records with kind-specific state and stable counters', async () => {
  const { store } = await openStore()
  const done = await store.raiseDecision(one, content(), {})
  await store.recordAnswer(done.id, { words: 'A', options: ['A'], givenIn: 'chat' })
  await store.setConsequence(done.id, 'done', 'Posted.')
  const closed = await store.raiseDecision(one, content(), {})
  await store.closeDecision(closed.id, 'moot', 'Moot.')
  const dropped = await store.raiseDecision(one, content(), {})
  await store.recordAnswer(dropped.id, { words: 'B', options: ['B'], givenIn: 'view' })
  await store.drop(dropped.id, 'user')
  const family = await store.askQuestion(one, { question: 'Dropped family', askedIn: 'chat' })
  await store.drop(family.id, 'user')
  const explicit = await store.raiseDecision(two, content(), {})
  const archivedExplicit = await store.archive(explicit.id)
  const log = await store.log(two, { entryKind: 'call', title: 'Explicit log', text: 'Explicitly archived.' })
  const archivedLog = await store.archive(log.id)
  const expectedNext = structuredClone(store.threadOrDefault(one).next)

  const restoredDone = await store.restore(done.id, 'user')
  expect(restoredDone).toMatchObject({ state: 'open', stateNote: 'Restored from the archive.' })
  expect(restoredDone).not.toHaveProperty('consequence')
  expect(restoredDone.kind === 'decision' ? restoredDone.answers : []).toHaveLength(1)
  expect(restoredDone.kind === 'decision' ? restoredDone.history.at(-1)?.what : []).toBe('restored')
  expect(restoredDone).not.toHaveProperty('archivedAt')
  expect(restoredDone.kind === 'decision').toBe(true)
  const restoredClosed = await store.restore(closed.id, 'user')
  expect(restoredClosed).toMatchObject({ state: 'open' })
  expect(restoredClosed).not.toHaveProperty('closeReason')
  expect(restoredClosed).not.toHaveProperty('closedAt')
  const restoredDropped = await store.restore(dropped.id, 'user')
  expect(restoredDropped).toMatchObject({ state: 'answered' })
  expect(restoredDropped).not.toHaveProperty('droppedFrom')
  expect(await store.restore(family.id, 'user')).toMatchObject({ state: 'live' })
  expect(await store.restore(explicit.id, 'user')).toEqual(explicit)
  expect(await store.restore(log.id, 'user')).toEqual(log)
  expect(store.threadOrDefault(one).next).toEqual(expectedNext)
  expect(store.threadOrDefault(two).next).toEqual({ decision: 2, qa: 1, log: 2 })
  expect(store.archivedItem(explicit.id)).toBeUndefined()
  expect(archivedExplicit.archivedReason).toBe('user')
  expect(archivedLog.archivedReason).toBe('user')
  await expect(store.restore(explicit.id, 'user', 2)).rejects.toThrow('D1.2 does not exist in this thread.')
  const droppedAgain = await store.archive(explicit.id)
  await expect(store.restore(explicit.id, 'user', 2)).rejects.toThrow('Restore the archived item itself, not one of its follow-ups.')
  expect(store.archivedItem(explicit.id)).toEqual(droppedAgain)
})

it('pages newest archive records first, filters and counts totals, and refuses bad cursors', async () => {
  const { store } = await openStore()
  const baseDecision = await store.raiseDecision(one, content(), {})
  const baseLog = await store.log(two, { entryKind: 'call', title: 'Page log', text: 'Page.' })
  const records = Array.from({ length: 55 }, (_, index) => {
    const at = new Date(Date.parse(START) + index * 1000).toISOString()
    const item: LogEntryRecord = {
      ...baseLog, id: brandString<DecisionItemId>(`dui_${String(index + 1).padStart(32, '0')}`), number: index + 1, at, loggedAt: at,
    }
    return { ...item, archivedAt: at, archivedReason: 'user' as const }
  })
  const decision = { ...baseDecision, archivedAt: new Date(Date.parse(START) + 55_000).toISOString(), archivedReason: 'user' as const }
  const all = [...records, decision]
  const first = archivePage(all, { limit: 2 })
  expect(first.items.map(item => item.number)).toEqual([1, 55])
  expect(first.total).toBe(56)
  expect(first.nextCursor).toBeDefined()
  const second = archivePage(all, { limit: 2, cursor: first.nextCursor! })
  expect(second.items.map(item => item.number)).toEqual([54, 53])
  expect(second.total).toBe(56)
  expect(second.nextCursor).toBeDefined()
  expect(archivePage(all, {}).items).toHaveLength(20)
  expect(archivePage(all, { limit: 500 }).items).toHaveLength(50)
  expect(archivePage(all, { limit: 0 }).items).toHaveLength(1)
  expect(archivePage(all, { kind: 'decision' }).items).toEqual([decision])
  expect(archivePage(all, { sessionId: two, kind: 'log' }).total).toBe(55)
  expect(archivePage(all, { sessionId: two, kind: 'decision' }).total).toBe(0)
  const tied = archivePage(records.slice(0, 2).map(item => ({ ...item, archivedAt: START })), {})
  expect(tied.items.map(item => item.id)).toEqual([records[1]!.id, records[0]!.id])
  expect(archivePage(all, { cursor: second.nextCursor! }).items).toHaveLength(20)
  expect(() => archivePage(all, { cursor: 'not-json' })).toThrow('The archive cursor is invalid. Omit it to start from the newest item.')
  expect(() => archivePage(all, { cursor: Buffer.from('{"offset":-1}').toString('base64url') })).toThrow('The archive cursor is invalid.')
})

it('uses migration time when a finished record lacks its matching history stamp', async () => {
  const { store, domain, clock } = await openStore()
  const item = await store.raiseDecision(one, content(), {})
  await store.recordAnswer(item.id, { words: 'A', options: ['A'], givenIn: 'chat' })
  const finished = await store.setConsequence(item.id, 'done', 'Done earlier.')
  await domain.table('items').put(item.id, { ...legacyCopy(finished), history: [] })
  await domain.table('archive').delete(item.id)
  await domain.global.set({ archiveMigration: 0 })
  const migratedAt = clock.advance(1000)
  await store.migrate()
  expect(store.archivedItem(item.id)).toMatchObject({ archivedAt: migratedAt, archivedReason: 'done' })
})

it('restores legacy dropped decision and question records before the open migration pass archives them', async () => {
  const { store, domain } = await openStore()
  const decision = await store.raiseDecision(one, content(), {})
  await domain.table('items').put(decision.id, { ...decision, state: 'dropped' })
  await expect(store.reopenDecision(decision.id, 'Too late.')).rejects.toMatchObject({ code: 'DECISIONS_DROPPED' })
  await expect(store.addFollowUp(decision.id, { question: 'Too late?', askedIn: 'chat' })).rejects.toMatchObject({ code: 'DECISIONS_DROPPED' })
  expect(await store.drop(decision.id, 'user')).toMatchObject({ state: 'dropped' })
  expect(store.archivedItem(decision.id)).toBeUndefined()
  const restoredDecision = await store.restore(decision.id, 'host')
  expect(restoredDecision).toMatchObject({ kind: 'decision', state: 'open' })
  const family = await store.askQuestion(one, { question: 'Legacy dropped family', askedIn: 'chat' })
  await domain.table('items').put(family.id, { ...family, state: 'dropped' })
  const restoredFamily = await store.restore(family.id, 'host')
  expect(restoredFamily).toMatchObject({ kind: 'qa', state: 'live' })
})

it('rejects an invalid archive write before changing the live record', async () => {
  const { store, domain } = await openStore()
  const log = await store.log(one, { entryKind: 'call', title: 'Invalid archive', text: 'Bad timestamp.' })
  await domain.table('items').put(log.id, { ...log, at: 'not-an-instant' })
  await expect(store.archive(log.id)).rejects.toMatchObject({ code: 'DECISIONS_INVALID_CONTENT', message: expect.stringContaining('at:') })
  expect(store.readableItem(log.id)).toMatchObject({ kind: 'log', at: 'not-an-instant' })
  expect(store.archivedItem(log.id)).toBeUndefined()
})

it('uses released frames for finished moves, item-removed for user archive and a live item frame on restore', async () => {
  const { store } = await openStore()
  const decisions = [] as Awaited<ReturnType<typeof store.raiseDecision>>[]
  for (let index = 0; index < 4; index++) decisions.push(await store.raiseDecision(one, content({ title: `D${index + 1}` }), {}))
  await store.recordAnswer(decisions[0]!.id, { words: 'A', options: ['A'], givenIn: 'view' })
  const abort = new AbortController()
  const frames = followFrames(store, abort.signal)[Symbol.asyncIterator]()
  const baseline = (await frames.next()).value
  expect(baseline).toMatchObject({ type: 'baseline', items: decisions.map(item => ({ id: item.id })) })
  await store.setConsequence(decisions[0]!.id, 'done', 'Posted.')
  await store.closeDecision(decisions[1]!.id, 'moot', 'Moot.')
  await store.drop(decisions[2]!.id, 'thread')
  await store.archive(decisions[3]!.id)
  await store.restore(decisions[3]!.id, 'user')

  const moved = await take(frames, 6)
  expect(moved.map(frame => frame.type)).toEqual(['item', 'item', 'item', 'item-removed', 'item', 'thread'])
  for (const frame of moved) {
    expect(frame).not.toHaveProperty('archived')
    if (frame.type === 'item') {
      expect(frame.item).not.toHaveProperty('archivedAt')
      expect(frame.item).not.toHaveProperty('archivedReason')
    }
  }
  expect(moved.slice(0, 3).map(frame => frame.type === 'item' ? frame.item.state : '')).toEqual(['answered', 'closed', 'dropped'])
  expect(moved[3]).toEqual({ type: 'item-removed', id: decisions[3]!.id, sessionId: one })
  expect(moved[4]).toMatchObject({ type: 'item', item: { id: decisions[3]!.id, state: 'open' } })
  abort.abort()

  const fresh = followFrames(store, new AbortController().signal)[Symbol.asyncIterator]()
  const after = (await fresh.next()).value
  expect(after).toMatchObject({ type: 'baseline', items: [{ id: decisions[3]!.id, state: 'open' }] })
  expect(after).not.toHaveProperty('archived')
  await fresh.return?.()
})
