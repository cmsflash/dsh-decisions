import { expect, it } from 'vitest'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { QaFamilyRecord } from '../../src/host/types.ts'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CatalogState } from '../../src/client/contract.ts'
import { urgencyRank } from '../../src/client/data/catalog.ts'
import {
  archivedGroups, archivedItemGroups, decisionGroups, nestedSessionIds, openAge, openTotals, qaMatches, qaSessionIds, qaTotals, reportGroups, seenWith, waitingOnUserCount,
} from '../../src/client/page/model.ts'
import { archivedDecision } from './archive-fixtures.client.ts'
import { OTHER, SID, summary } from './view-read-fixtures.client.ts'

const THIRD = SessionId('session-three')
const FOURTH = SessionId('session-four')

function catalog(...entries: ReturnType<typeof summary>[]): CatalogState {
  const itemsBySession = new Map<SessionId, ReturnType<typeof summary>[]>()
  for (const entry of entries) {
    const items = itemsBySession.get(entry.sessionId) ?? []
    items.push(entry)
    itemsBySession.set(entry.sessionId, items)
  }
  return { status: 'ready', threads: new Map(), itemsBySession }
}

function sessions(ids = [SID, OTHER, THIRD, FOURTH], title = true): SessionListState {
  return {
    ids,
    byId: Object.fromEntries(ids.map(id => [id, {
      id,
      ...(title && id === SID ? { title: ' Manager ' } : {}),
      displayTitle: id === OTHER ? 'Report title' : '',
      running: false, blank: false, updatedAt: 0, retainedBy: {},
    }])),
    phase: 'ready', projectionsBySession: {},
  } as never
}

const open = (id = SID, number = 1, overrides: Parameters<typeof summary>[1] = {}) => summary(number, { sessionId: id, ...overrides })
const liveQa = (id = SID, number = 1) => open(id, number, { kind: 'qa', state: 'live', label: `Q${number}`, title: 'Question' })

it('counts all non-archived decisions independently of filters and ranks urgency', () => {
  const state = catalog(
    open(SID, 1), open(SID, 2, { move: 'report' }), open(OTHER, 1), liveQa(SID),
    open(THIRD, 1, { kind: 'log', state: 'logged', label: 'S1' }), open(FOURTH, 1),
  )
  expect(openTotals(state, new Set([FOURTH]))).toEqual({ decisions: 3, threads: 2, reports: 1 })
  expect(urgencyRank('now')).toBeLessThan(urgencyRank(undefined))
})

it('counts only non-archived open decisions whose move is user', () => {
  const state = catalog(
    open(SID, 1),
    open(SID, 2, { move: 'report' }),
    open(SID, 3, { move: 'thread' }),
    open(SID, 4, { state: 'answered', move: 'thread' }),
    open(SID, 5, { state: 'closed', move: 'none' }),
    open(SID, 6, { state: 'dropped', move: 'none' }),
    open(OTHER, 1),
    open(OTHER, 2),
    liveQa(SID),
    open(THIRD, 1, { kind: 'log', state: 'logged', label: 'S1', move: 'none' }),
    open(FOURTH, 1),
  )
  expect(waitingOnUserCount(state, new Set([FOURTH]))).toBe(3)
  expect(waitingOnUserCount(catalog(), new Set())).toBe(0)
})

it('groups by move, urgency then oldest age, and nests in sidebar order', () => {
  const state = catalog(
    open(SID, 4, { urgency: 'low', raisedAt: '2026-11-28T10:00:00.000Z' }),
    open(SID, 3, { urgency: 'now', raisedAt: '2026-11-28T12:00:00.000Z' }),
    open(SID, 2, { urgency: 'now', raisedAt: '2026-11-28T11:00:00.000Z' }),
    open(SID, 5, { move: 'thread' }), open(OTHER, 1), open(THIRD, 1),
  )
  const parents = { [OTHER]: SID, [THIRD]: OTHER }
  expect(decisionGroups(state, sessions(), parents, new Set(), 'waiting')).toEqual([
    { sessionId: SID, title: 'Manager', depth: 0, items: [open(SID, 2, { urgency: 'now', raisedAt: '2026-11-28T11:00:00.000Z' }), open(SID, 3, { urgency: 'now', raisedAt: '2026-11-28T12:00:00.000Z' }), open(SID, 4, { urgency: 'low' })] },
    { sessionId: OTHER, title: 'Report title', depth: 1, items: [open(OTHER, 1)] },
    { sessionId: THIRD, title: THIRD, depth: 2, items: [open(THIRD, 1)] },
  ])
  expect(decisionGroups(state, sessions(), parents, new Set(), 'all')[0]?.items.map(item => item.number)).toEqual([2, 3, 4, 5])
  expect(decisionGroups(state, sessions(), parents, new Set([OTHER]), 'all').map(group => [group.sessionId, group.depth])).toEqual([[SID, 0], [THIRD, 0]])
})

it('keeps siblings in their sidebar order under one parent', () => {
  const state = catalog(open(SID, 1), open(OTHER, 1), open(THIRD, 1))
  const ids = decisionGroups(state, sessions(), { [OTHER]: SID, [THIRD]: SID }, new Set(), 'all').map(group => group.sessionId)
  expect(ids).toEqual([SID, OTHER, THIRD])
})

it('keeps missing parents, unknown sessions and cycles reachable at top level', () => {
  const state = catalog(open(SID, 1), open(OTHER, 1), open(THIRD, 1))
  const cycled = { [SID]: OTHER, [OTHER]: SID, [THIRD]: SessionId('absent') }
  const groups = decisionGroups(state, sessions([SID]), cycled, new Set(), 'all')
  expect(new Set(groups.map(group => group.sessionId))).toEqual(new Set([SID, OTHER, THIRD]))
  expect(groups.every(group => group.depth === 0)).toBe(true)
  expect(groups.find(group => group.sessionId === OTHER)?.title).toBe(OTHER)
})

it('lists archived open decisions and live questions only', () => {
  const state = catalog(
    open(SID, 1), liveQa(SID, 2), open(SID, 3, { state: 'answered' }),
    open(SID, 4, { kind: 'log', state: 'logged' }), open(OTHER, 1),
  )
  expect(archivedGroups(state, new Set([SID])).map(group => group.items)).toEqual([[open(SID, 1), open(SID, 2, { kind: 'qa', state: 'live', label: 'Q2', title: 'Question' })]])
  expect(archivedGroups(state, new Set([OTHER]))[0]?.items).toEqual([open(OTHER, 1)])
  expect(archivedGroups(state, new Set([THIRD]))).toEqual([])
  expect(archivedGroups(catalog(open(SID, 1, { state: 'answered' })), new Set([SID]))).toEqual([])
})

it('finds report groups transitively, removes archives and bounds cycles', () => {
  const parents = { [OTHER]: SID, [THIRD]: OTHER, [FOURTH]: THIRD, loopA: 'loopB', loopB: 'loopA' } as never
  expect(nestedSessionIds(parents, SID)).toEqual([OTHER, THIRD, FOURTH])
  expect(nestedSessionIds(parents, SessionId('loopA'))).toEqual(['loopB'])
  const state = catalog(open(OTHER, 1), open(THIRD, 1, { move: 'report' }), open(FOURTH, 1))
  expect(reportGroups(state, sessions(), parents, new Set([THIRD]), SID).map(group => group.sessionId)).toEqual([OTHER, FOURTH])
  expect(reportGroups(catalog(), sessions(), {}, new Set(), SID)).toEqual([])
})

it('selects live Q&A threads and matches questions or answers case-insensitively', () => {
  const state = catalog(liveQa(SID), liveQa(OTHER), open(THIRD, 1, { kind: 'qa', state: 'dropped' }), open(FOURTH, 1))
  expect(qaSessionIds(state, new Set([OTHER]))).toEqual([SID])
  const item: QaFamilyRecord = {
    kind: 'qa', id: 'dui_q', sessionId: SID, number: 1,
    entries: [{ index: 0, question: 'What is ISTIO?', askedAt: 'x', askedIn: 'chat', answer: 'A Service Mesh.' }],
    state: 'live', links: {}, raisedAt: 'x', updatedAt: 'x', history: [],
  } as never
  expect(qaMatches(item, ' service mesh ')).toBe(true)
  expect(qaMatches(item, 'istio')).toBe(true)
  expect(qaMatches(item, '')).toBe(true)
  expect(qaMatches(item, 'arm')).toBe(false)
})

it('counts live families once per thread, excluding dropped and archived items, and reuses their unseen flags', () => {
  expect(qaTotals(catalog(), new Set())).toEqual({ questions: 0, threads: 0, withNewAnswers: 0 })
  expect(qaTotals(catalog(liveQa(SID)), new Set())).toEqual({ questions: 1, threads: 1, withNewAnswers: 0 })
  const state = catalog(
    liveQa(SID, 1), open(SID, 2, { kind: 'qa', state: 'dropped', unseenAnswer: true }),
    open(OTHER, 1, { kind: 'qa', state: 'live', unseenAnswer: true }),
    open(THIRD, 1, { label: 'D3.1' }), liveQa(FOURTH, 1),
  )
  expect(qaTotals(state, new Set([FOURTH]))).toEqual({ questions: 2, threads: 2, withNewAnswers: 1 })
  expect(qaTotals(state, new Set())).toEqual({ questions: 3, threads: 3, withNewAnswers: 1 })
})

it('formats open ages at each unit boundary and clamps future dates', () => {
  const now = Date.parse('2026-11-29T12:00:00.000Z')
  expect(openAge('2026-11-29T13:00:00.000Z', now)).toEqual({ unit: 'minutes', count: 0 })
  expect(openAge('2026-11-29T11:00:01.000Z', now)).toEqual({ unit: 'minutes', count: 59 })
  expect(openAge('2026-11-29T11:00:00.000Z', now + 60_000)).toEqual({ unit: 'hours', count: 1 })
  expect(openAge('2026-11-27T12:00:00.000Z', now)).toEqual({ unit: 'days', count: 2 })
})

it('keeps a decision the visit already listed in its place once it is answered or handed to the thread, and lets a dropped one go', () => {
  const answered = open(SID, 2, { state: 'answered', move: 'none', urgency: 'now' })
  const dropped = open(SID, 3, { state: 'dropped', move: 'none' })
  const asked = open(SID, 4, { move: 'thread' })
  const closed = open(SID, 5, { state: 'closed', move: 'none' })
  const state = catalog(open(SID, 1), answered, dropped, asked, closed, open(OTHER, 1, { state: 'answered', move: 'none' }))
  const numbers = (seen?: ReadonlySet<string>) => decisionGroups(state, sessions(), {}, new Set(), 'waiting', seen).flatMap(group => group.items.map(item => `${group.sessionId}:${item.number}`))
  expect(numbers()).toEqual([`${SID}:1`])
  const seen = new Set([answered.id, dropped.id, asked.id, closed.id])
  expect(numbers(seen)).toEqual([`${SID}:2`, `${SID}:1`, `${SID}:4`])
  const parents = { [OTHER]: SID }
  const reports = catalog(open(OTHER, 1, { state: 'answered', move: 'none' }), open(OTHER, 2, { state: 'dropped', move: 'none' }), open(OTHER, 3))
  expect(reportGroups(reports, sessions(), parents, new Set(), SID)[0]?.items.map(item => item.number)).toEqual([3])
  expect(reportGroups(reports, sessions(), parents, new Set(), SID, new Set(['dui_1']))[0]?.items.map(item => item.number)).toEqual([1, 3])
  const archived = catalog(open(SID, 1, { state: 'dropped' }), liveQa(SID, 2), open(SID, 3, { state: 'answered' }))
  expect(archivedGroups(archived, new Set([SID]), new Set(['dui_1', 'dui_3']))[0]?.items.map(item => item.number)).toEqual([1, 2])
})

it('adds newly listed ids to what a visit has seen, and returns the same set when nothing is new', () => {
  const groups = decisionGroups(catalog(open(SID, 1), open(OTHER, 2)), sessions(), {}, new Set(), 'all')
  const seen = seenWith(new Set(), groups)
  expect([...seen]).toEqual(['dui_1', 'dui_2'])
  expect(seenWith(seen, groups)).toBe(seen)
  expect(seenWith(seen, [])).toBe(seen)
})

it('groups loaded archive records by sidebar order and nesting without sorting within a thread', () => {
  const first = archivedDecision(1)
  const second = archivedDecision(2, { sessionId: OTHER })
  expect(archivedItemGroups([second, first], sessions(), { [OTHER]: SID })).toEqual([
    { sessionId: SID, title: 'Manager', depth: 0, items: [first] },
    { sessionId: OTHER, title: 'Report title', depth: 1, items: [second] },
  ])
})
