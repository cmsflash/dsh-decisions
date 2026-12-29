/** Pure catalog derivations for the page across threads. */
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { questionVisible } from '../../host/markdown.ts'
import type { ArchivedItemRecord, ItemSummary, QaFamilyRecord } from '../../host/types.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CatalogState } from '../contract.ts'
import { liveQuestions, newAnswerCount, urgencyRank } from '../data/catalog.ts'
import { keepsItsPlace } from '../decisions/format.ts'

/** Which open decisions the page lists. */
export type DecisionFilter = 'waiting' | 'all'

/** One thread heading and the open decisions below it. */
export interface DecisionGroup {
  readonly sessionId: SessionId
  readonly title: string
  readonly depth: number
  readonly items: readonly ItemSummary[]
}

/** Loaded archived records grouped under the same thread nesting as live rows. */
export interface ArchiveRecordGroup {
  readonly sessionId: SessionId
  readonly title: string
  readonly depth: number
  readonly items: readonly ArchivedItemRecord[]
}

/** Exact open-decision totals for the page heading. */
export interface OpenTotals {
  readonly decisions: number
  readonly threads: number
  readonly reports: number
}

function open(item: ItemSummary): boolean {
  return item.kind !== 'log' && (item.state === 'open' || item.state === 'live')
}

function openDecision(item: ItemSummary): boolean {
  return item.kind === 'decision' && item.state === 'open'
}

const NONE_SEEN: ReadonlySet<string> = new Set()

function listedDecision(item: ItemSummary, filter: DecisionFilter, seen: ReadonlySet<string>): boolean {
  if (item.kind !== 'decision') return false
  if (item.state === 'open') return filter === 'all' || item.move === 'user' || seen.has(item.id)
  return keepsItsPlace(item, seen)
}

function byUrgencyThenAge(a: ItemSummary, b: ItemSummary): number {
  return urgencyRank(a.urgency) - urgencyRank(b.urgency)
    || Date.parse(a.raisedAt) - Date.parse(b.raisedAt)
    || a.number - b.number
}

function allItems(state: CatalogState): ItemSummary[] {
  return [...state.itemsBySession.values()].flatMap(items => [...items])
}

/**
 * Add the listed items to what a visit has seen.
 * @param seen - ids seen so far.
 * @param groups - the groups now listed.
 * @returns `seen` itself when nothing is new, so a caller can store the result without looping.
 */
export function seenWith(seen: ReadonlySet<string>, groups: readonly DecisionGroup[]): ReadonlySet<string> {
  const ids = groups.flatMap(group => group.items.map(item => item.id))
  return ids.every(id => seen.has(id)) ? seen : new Set([...seen, ...ids])
}

/**
 * Count every non-archived open decision and how many wait on a Report.
 * @param state - the shared catalog.
 * @param archived - archived thread ids.
 * @returns totals independently of the current list filter.
 */
export function openTotals(state: CatalogState, archived: ReadonlySet<SessionId>): OpenTotals {
  const items = allItems(state).filter(item => openDecision(item) && !archived.has(item.sessionId))
  return {
    decisions: items.length,
    threads: new Set(items.map(item => item.sessionId)).size,
    reports: items.filter(item => item.move === 'report').length,
  }
}

/**
 * Count non-archived open decisions waiting on the user across every thread.
 * @param state - the shared catalog.
 * @param archived - archived thread ids.
 * @returns individual decisions whose move is `user` outside archived threads.
 */
export function waitingOnUserCount(state: CatalogState, archived: ReadonlySet<SessionId>): number {
  let count = 0
  for (const [sessionId, items] of state.itemsBySession) {
    if (archived.has(sessionId)) continue
    for (const item of items) {
      if (openDecision(item) && item.move === 'user') count += 1
    }
  }
  return count
}

/**
 * Resolve one thread's display title without inventing a stored value.
 * @param sessions - session list snapshot.
 * @param sessionId - the thread.
 * @returns explicit title, fallback display title, then the id.
 */
export function pageThreadTitle(sessions: SessionListState, sessionId: SessionId): string {
  const summary = sessions.byId[sessionId]
  return summary?.title?.trim() || summary?.displayTitle || sessionId
}

function orderedIds(sessions: SessionListState, wanted: ReadonlySet<SessionId>): SessionId[] {
  const known = sessions.ids.filter(id => wanted.has(id))
  for (const id of wanted) if (!sessions.ids.includes(id)) known.push(id)
  return known
}

function nestGroups<T>(
  items: ReadonlyMap<SessionId, readonly T[]>, sessions: SessionListState, parents: Readonly<Record<SessionId, SessionId>>,
): { sessionId: SessionId; title: string; depth: number; items: readonly T[] }[] {
  const children = new Map<SessionId | undefined, SessionId[]>()
  for (const id of orderedIds(sessions, new Set(items.keys()))) {
    const parent = parents[id]
    const owner = parent !== undefined && parent !== id && items.has(parent) ? parent : undefined
    const siblings = children.get(owner)
    if (siblings === undefined) children.set(owner, [id])
    else siblings.push(id)
  }
  const groups: { sessionId: SessionId; title: string; depth: number; items: readonly T[] }[] = []
  const visited = new Set<SessionId>()
  const walk = (id: SessionId, depth: number): void => {
    visited.add(id)
    groups.push({ sessionId: id, title: pageThreadTitle(sessions, id), depth, items: items.get(id) as readonly T[] })
    for (const child of children.get(id) ?? []) walk(child, depth + 1)
  }
  for (const id of children.get(undefined) ?? []) walk(id, 0)
  for (const id of items.keys()) {
    if (!visited.has(id)) groups.push({ sessionId: id, title: pageThreadTitle(sessions, id), depth: 0, items: items.get(id) as readonly T[] })
  }
  return groups
}

/**
 * Group loaded archive pages by thread without changing their within-thread order.
 * @param records - the loaded records, newest first.
 * @param sessions - sidebar order and titles.
 * @param parents - sidebar child-to-parent links.
 * @returns one group per thread, nested whenever its parent also has loaded records.
 */
export function archivedItemGroups(
  records: readonly ArchivedItemRecord[], sessions: SessionListState, parents: Readonly<Record<SessionId, SessionId>>,
): ArchiveRecordGroup[] {
  const items = new Map<SessionId, ArchivedItemRecord[]>()
  for (const record of records) items.set(record.sessionId, [...items.get(record.sessionId) ?? [], record])
  return nestGroups(items, sessions, parents)
}

/**
 * Group open decisions under their threads, retaining sidebar order and parent nesting where both rows have items.
 * @param state - the shared catalog.
 * @param sessions - session order and titles.
 * @param parents - sidebar child-to-parent links.
 * @param archived - archived thread ids.
 * @param filter - user-move items only, or every open item.
 * @param seen - ids of the decisions this visit already listed under the filter; they keep their rows once answered,
 *   dropped or handed to the thread.
 * @returns groups in flattened depth-first display order; cycles and missing parents stay at the top level.
 */
export function decisionGroups(
  state: CatalogState,
  sessions: SessionListState,
  parents: Readonly<Record<SessionId, SessionId>>,
  archived: ReadonlySet<SessionId>,
  filter: DecisionFilter,
  seen: ReadonlySet<string> = NONE_SEEN,
): DecisionGroup[] {
  const items = new Map<SessionId, ItemSummary[]>()
  for (const [sessionId, summaries] of state.itemsBySession) {
    if (archived.has(sessionId)) continue
    const selected = summaries.filter(item => listedDecision(item, filter, seen)).sort(byUrgencyThenAge)
    if (selected.length > 0) items.set(sessionId, selected)
  }
  return nestGroups(items, sessions, parents)
}

/**
 * Find every descendant of one Manager in child-to-parent links, with cycles bounded.
 * @param parents - sidebar child-to-parent links.
 * @param sessionId - Manager whose descendants are wanted.
 * @returns descendants in link order, each once.
 */
export function nestedSessionIds(parents: Readonly<Record<SessionId, SessionId>>, sessionId: SessionId): SessionId[] {
  const links = Object.entries(parents) as [SessionId, SessionId][]
  const result: SessionId[] = []
  const seen = new Set<SessionId>([sessionId])
  const pending = [sessionId]
  for (let current = pending.shift(); current !== undefined; current = pending.shift()) {
    for (const [child, parent] of links) {
      if (parent !== current || seen.has(child)) continue
      seen.add(child)
      result.push(child)
      pending.push(child)
    }
  }
  return result
}

/**
 * Build the open-decision groups a Manager's Include Reports panel renders.
 * @param state - the shared catalog.
 * @param sessions - thread titles.
 * @param parents - sidebar child-to-parent links.
 * @param archived - archived thread ids excluded from the panel.
 * @param sessionId - the Manager.
 * @param seen - ids of the decisions this visit already listed; they keep their places once answered or dropped.
 * @returns one group per Report holding listed decisions.
 */
export function reportGroups(
  state: CatalogState,
  sessions: SessionListState,
  parents: Readonly<Record<SessionId, SessionId>>,
  archived: ReadonlySet<SessionId>,
  sessionId: SessionId,
  seen: ReadonlySet<string> = NONE_SEEN,
): DecisionGroup[] {
  return nestedSessionIds(parents, sessionId).flatMap((id) => {
    if (archived.has(id)) return []
    const items = (state.itemsBySession.get(id) ?? []).filter(item => listedDecision(item, 'all', seen)).sort(byUrgencyThenAge)
    return items.length === 0 ? [] : [{ sessionId: id, title: pageThreadTitle(sessions, id), depth: 0, items }]
  })
}

/**
 * List archived threads' open decisions and live Q&A summaries.
 * @param state - the shared catalog.
 * @param archived - archived thread ids.
 * @param seen - ids of the items this visit already listed; they keep their rows once dropped.
 * @returns archived open items grouped under their thread heading in catalog order.
 */
export function archivedGroups(
  state: CatalogState, archived: ReadonlySet<SessionId>, seen: ReadonlySet<string> = NONE_SEEN,
): DecisionGroup[] {
  const groups: DecisionGroup[] = []
  for (const [sessionId, items] of state.itemsBySession) {
    if (!archived.has(sessionId)) continue
    const selected = items.filter(item => open(item) || (seen.has(item.id) && item.state === 'dropped')).sort(byUrgencyThenAge)
    if (selected.length > 0) groups.push({ sessionId, title: sessionId, depth: 0, items: selected })
  }
  return groups
}

/**
 * List non-archived threads holding live question families.
 * @param state - the shared catalog.
 * @param archived - archived thread ids.
 * @returns session ids in catalog order.
 */
export function qaSessionIds(state: CatalogState, archived: ReadonlySet<SessionId>): SessionId[] {
  return [...state.itemsBySession].flatMap(([sessionId, items]) =>
    !archived.has(sessionId) && items.some(item => item.kind === 'qa' && item.state === 'live') ? [sessionId] : [])
}

/** Exact live-question totals for the Q&A page heading. */
export interface QaTotals {
  readonly questions: number
  readonly threads: number
  readonly withNewAnswers: number
}

/**
 * Count all non-archived live families and those with an answer the user has not opened, independently of text filtering.
 * @param state - the shared catalog.
 * @param archived - archived thread ids.
 * @returns one entry per thread with live families, with families counted once rather than their follow-ups.
 */
export function qaTotals(state: CatalogState, archived: ReadonlySet<SessionId>): QaTotals {
  const ids = qaSessionIds(state, archived)
  return {
    questions: ids.reduce((total, id) => total + liveQuestions(state, id).length, 0),
    threads: ids.length,
    withNewAnswers: ids.reduce((total, id) => total + newAnswerCount(state, id), 0),
  }
}

/**
 * Test a whole Q&A family against the page's text filter.
 * @param item - one live family.
 * @param query - user-entered text; surrounding whitespace and case are ignored.
 * @returns whether any question or answer contains the query.
 */
export function qaMatches(item: QaFamilyRecord, query: string): boolean {
  const normalized = query.trim().toLocaleLowerCase()
  if (normalized === '') return true
    return item.entries.some(entry => questionVisible(entry)
      && (entry.question.toLocaleLowerCase().includes(normalized)
      || (entry.archivedAt === undefined && entry.dropped === undefined && entry.answer?.toLocaleLowerCase().includes(normalized) === true)))
}

/**
 * Summarize how long an item has been open in the units shown beside its row.
 * @param raisedAt - item creation instant.
 * @param now - current epoch milliseconds.
 * @returns a whole-compact-unit age; negative intervals read as zero minutes.
 */
export function openAge(raisedAt: string, now: number): { readonly unit: 'minutes' | 'hours' | 'days'; readonly count: number } {
  const minutes = Math.max(0, Math.floor((now - Date.parse(raisedAt)) / 60_000))
  if (minutes < 60) return { unit: 'minutes', count: minutes }
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return { unit: 'hours', count: hours }
  return { unit: 'days', count: Math.floor(hours / 24) }
}
