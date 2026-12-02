import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { Delivery } from '../../src/host/delivery.ts'
import { readReportItems, reportSessionIds, REPORTS_UNAVAILABLE } from '../../src/host/reports.ts'
import type { ToolDeps } from '../../src/host/tools/deps.ts'
import { fixture, NOW, seedDecision, TIME_ZONE } from './tools-a.fixture.ts'

const rootId = SessionId('root')
const childId = SessionId('child')
const grandchildId = SessionId('grandchild')

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) }) })
afterEach(() => { vi.useRealTimers() })

async function setup(withTitles = true) {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId: rootId })).agent
  f.ctx.provide('workspaceRegistry', {
    sessionParents: {
      [childId]: rootId,
      [grandchildId]: childId,
      loopA: 'loopB',
      loopB: 'loopA',
    },
  } as never)
  const readTitleSnapshots = vi.fn(async (ids: readonly SessionId[]) => ids.map(id => ({
    sessionId: id,
    ...(id === childId
      ? { status: 'fulfilled', value: { session: {}, ...withTitles ? { title: { title: 'First Report' } } : {} } }
      : { status: 'rejected', reason: new Error('missing title') }),
  })))
  f.ctx.provide('sessionQuery', { readTitleSnapshots } as never)
  return { ...f, root, readTitleSnapshots, read: (args: object = {}) => f.run('read_decisions', args, root) }
}

it('walks descendants transitively, terminates cycles and treats a composition without a registry as having none', () => {
  const ctx = new Context()
  expect(reportSessionIds(ctx, rootId)).toEqual([])
  ctx.provide('workspaceRegistry', {
    sessionParents: { child: 'root', grandchild: 'child', loopA: 'loopB', loopB: 'loopA', orphan: 'elsewhere', root: 'root' },
  } as never)
  expect(reportSessionIds(ctx, rootId)).toEqual(['child', 'grandchild'])
  expect(reportSessionIds(ctx, SessionId('loopA'))).toEqual(['loopB'])
})

it('tells the model when this composition cannot read nested items', async () => {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId: rootId })).agent
  expect(await f.run('read_decisions', { scope: 'reports' }, root)).toBe(REPORTS_UNAVAILABLE)
  expect(f.store.thread(rootId)).toBeUndefined()
})

it('lists only open report items with titles or id fallbacks, filters, and pages without writing', async () => {
  const f = await setup()
  await seedDecision(f.store, childId)
  await seedDecision(f.store, childId, 'answered')
  const family = await f.store.askQuestion(childId, { question: 'Report question', askedIn: 'chat' })
  const dropped = await f.store.askQuestion(childId, { question: 'Dropped question', askedIn: 'chat' })
  await f.store.drop(dropped.id, 'thread')
  await f.store.log(childId, { entryKind: 'call', title: 'Call', text: 'Do work.' })
  await seedDecision(f.store, grandchildId)
  const before = f.store.allItems()
  const first = await f.read({ scope: 'reports', limit: 1 })
  expect(first).toContain('Report items 1 to 1 of 3.')
  expect(first).toContain('First Report D1 | Choice 1 | open | the user\'s move |')
  expect(first).not.toContain('D2 |')
  expect(first).toContain('cursor "1"')
  const second = await f.read({ scope: 'reports', cursor: '1', limit: 1 })
  expect(second).toContain('First Report Q1 | Report question | live | your move |')
  expect(second).toContain('cursor "2"')
  const third = await f.read({ scope: 'reports', cursor: '2', limit: 1 })
  expect(third).toContain('grandchild D1 | Choice 1 | open | the user\'s move |')
  expect(third).not.toContain('More:')
  expect(await f.read({ scope: 'reports', kind: 'qa' })).toContain('Report items 1 to 1 of 1.')
  expect(await f.read({ scope: 'reports', kind: 'log' })).toBe('No open items in nested threads.')
  expect(await f.read({ scope: 'reports', cursor: '3' })).toBe('No items from 4 on; 3 match.')
  await expect(f.read({ scope: 'reports', cursor: 'bad' })).rejects.toThrow('cursor is not one read_decisions returned.')
  expect(f.store.allItems()).toEqual(before)
  expect(f.readTitleSnapshots).toHaveBeenCalledWith([childId, grandchildId], expect.any(AbortSignal))
  expect(family.sessionId).toBe(childId)
})

it('returns an empty report list without requiring titles, and isolates title-read failures', async () => {
  const f = await setup(false)
  await f.ctx.agents.create({ sessionId: SessionId('empty') })
  expect(reportSessionIds(f.ctx, SessionId('empty'))).toEqual([])
  expect(await f.run('read_decisions', { scope: 'reports' }, f.ctx.agents.get(SessionId('empty')))).toBe('No open items in nested threads.')
  const deps: ToolDeps = { ctx: f.ctx, store: f.store, skill: 'decisions-md', timeZone: TIME_ZONE, userSpokeSince: async () => false }
  expect(await readReportItems(deps, rootId, new AbortController().signal, undefined, 0, 20)).toEqual({ text: '', total: 0 })
  await seedDecision(f.store, childId)
  f.readTitleSnapshots.mockResolvedValueOnce([])
  expect(await f.read({ scope: 'reports' })).toContain('child D1 | Choice 1 | open |')
})

it('delivers a question without a workspace registry', async () => {
  const f = await fixture()
  const root = (await f.ctx.agents.create({ sessionId: rootId })).agent
  const prompt = vi.fn(async () => {})
  f.ctx.provide('sessionController', {
    prompt,
    resolveAgent: async () => ({ agent: root }),
  } as never)
  let delivery!: Delivery
  await f.ctx.plugin({
    name: 'delivery-without-workspace-registry',
    inject: ['sessionController', 'sessions'],
    apply: (ctx) => { delivery = new Delivery(ctx, f.store, { retries: 0, retryDelayMs: 1 }) },
  })
  const result = await delivery.ask({ sessionId: rootId, text: 'Does this composition work?', from: 'page' })
  expect(result).toEqual({ outcome: 'sent', item: null })
  expect(prompt).toHaveBeenCalledOnce()
})
