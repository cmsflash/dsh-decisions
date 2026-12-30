/** Pure derivations for On the Go topic pages and the global Quiet threads list. */
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { questionVisible } from '../../host/markdown.ts'
import { displaySummaryOf } from '../../host/text-summary.ts'
import type { AgentThreadSnapshot, DecisionRecord, ItemRecord, QaEntry, QaFamilyRecord, ThreadRecord } from '../../host/types.ts'
import type { CatalogState } from '../contract.ts'
import { urgencyRank } from '../data/catalog.ts'
import { pageThreadTitle } from '../page/model.ts'

/** One unified topic page in On the Go mode. */
export type OnTheGoPage =
  | {
    readonly kind: 'decision'
    readonly key: string
    readonly sessionId: SessionId
    readonly label: string
    readonly summary: string
    readonly item: DecisionRecord
  }
  | {
    readonly kind: 'decision-followup'
    readonly key: string
    readonly sessionId: SessionId
    readonly label: string
    readonly parentLabel: string
    readonly summary: string
    readonly item: DecisionRecord
    readonly entry: QaEntry
  }
  | {
    readonly kind: 'qa-root'
    readonly key: string
    readonly sessionId: SessionId
    readonly label: string
    readonly summary: string
    readonly item: QaFamilyRecord
    readonly entry: QaEntry
  }
  | {
    readonly kind: 'qa-followup'
    readonly key: string
    readonly sessionId: SessionId
    readonly label: string
    readonly parentLabel: string
    readonly summary: string
    readonly item: QaFamilyRecord
    readonly entry: QaEntry
  }
  | {
    readonly kind: 'agent'
    readonly key: string
    readonly sessionId: SessionId
    readonly label: string
    readonly summary: string
    readonly running: boolean
    readonly detached: boolean
    readonly sortAt: number
    readonly question?: string | undefined
    readonly answer?: string | undefined
    readonly answerKey?: string | undefined
    readonly errorType?: string | undefined
  }

/** One active root thread or detached report with zero open decisions and zero live Q&A. */
export interface QuietThreadRow {
  readonly sessionId: SessionId
  readonly title: string
  readonly detached: boolean
  readonly updatedAt: number
}

/** Localized labels used when building Agents-deck pages. */
export interface AgentPageLabels {
  readonly running: string
  readonly stopped: string
  readonly noQuestion: string
}

const DEFAULT_LETTERS: ThreadRecord['letters'] = { decision: 'D', qa: 'Q', log: 'S' }

function byUrgencyThenAge(a: DecisionRecord, b: DecisionRecord): number {
  return urgencyRank(a.urgency?.tier) - urgencyRank(b.urgency?.tier)
    || Date.parse(a.raisedAt) - Date.parse(b.raisedAt)
    || a.number - b.number
}

/**
 * Flatten one thread's live items into On the Go topic pages.
 * @param items - full item bodies of the thread.
 * @param letters - thread label letters; defaults to D/Q/S.
 * @param category - optional filter (`decisions` includes decisions + their follow-ups; `qa` includes root + follow-up Q&As).
 * @returns ordered topic pages for the thread.
 */
export function threadOnTheGoPages(
  items: readonly ItemRecord[],
  letters: ThreadRecord['letters'] = DEFAULT_LETTERS,
  category: 'all' | 'decisions' | 'qa' = 'all',
): OnTheGoPage[] {
  const pages: OnTheGoPage[] = []
  if (category === 'all' || category === 'decisions') {
    const decisions = items
      .filter((item): item is DecisionRecord => item.kind === 'decision' && item.state === 'open')
      .sort(byUrgencyThenAge)
    for (const item of decisions) {
      const label = `${letters.decision}${item.number}`
      pages.push({
        kind: 'decision',
        key: `${item.id}:core`,
        sessionId: item.sessionId,
        label,
        summary: displaySummaryOf(item.title, item.summary),
        item,
      })
      for (const entry of item.followUps) {
        if (!questionVisible(entry)) continue
        pages.push({
          kind: 'decision-followup',
          key: `${item.id}:entry:${entry.index}`,
          sessionId: item.sessionId,
          label: `${label}.${entry.index}`,
          parentLabel: label,
          summary: displaySummaryOf(entry.question, entry.summary),
          item,
          entry,
        })
      }
    }
  }
  if (category === 'all' || category === 'qa') {
    const families = items
      .filter((item): item is QaFamilyRecord => item.kind === 'qa' && item.state === 'live')
      .sort((a, b) => a.number - b.number)
    for (const item of families) {
      const parentLabel = `${letters.qa}${item.number}`
      for (const entry of item.entries) {
        if (!questionVisible(entry)) continue
        if (entry.index === 0) {
          if (entry.archivedAt !== undefined) continue
          pages.push({
            kind: 'qa-root',
            key: `${item.id}:entry:0`,
            sessionId: item.sessionId,
            label: parentLabel,
            summary: displaySummaryOf(entry.question, entry.summary),
            item,
            entry,
          })
        } else {
          pages.push({
            kind: 'qa-followup',
            key: `${item.id}:entry:${entry.index}`,
            sessionId: item.sessionId,
            label: `${parentLabel}.${entry.index}`,
            parentLabel,
            summary: displaySummaryOf(entry.question, entry.summary),
            item,
            entry,
          })
        }
      }
    }
  }
  return pages
}

/**
 * Extract a short 2–3 word hint for a Cockpit Split letter tile from option Markdown.
 * @param text - option Markdown text.
 * @returns concise plain-text hint.
 */
export function shortOptionHint(text: string): string {
  const plain = text
    .replaceAll(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
    .replaceAll(/[*_`#~>]/gu, '')
    .replaceAll(/\s+/gu, ' ')
    .trim()
  const lead = plain.split(/\s+[—–-]\s+|\.\s+/u, 1)[0]!.trim()
  const words = lead.split(' ').slice(0, 3).join(' ')
  return words.length > 22 ? `${words.slice(0, 21).trimEnd()}…` : words
}

/**
 * Format elapsed recording seconds as `m:ss`.
 * @param seconds - whole elapsed seconds.
 * @returns formatted clock string.
 */
export function formatElapsed(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${secs < 10 ? `0${secs}` : secs}`
}

/**
 * Format a compact relative age label (`now`, `5m`, `2h`, `3d`) for an Agents card timestamp.
 * @param timestampMs - event epoch milliseconds; non-positive values produce an empty string.
 * @param nowMs - current epoch milliseconds.
 * @returns concise relative age label.
 */
export function formatRelativeAge(timestampMs: number, nowMs: number): string {
  if (timestampMs <= 0) return ''
  const seconds = Math.max(0, Math.floor((nowMs - timestampMs) / 1000))
  if (seconds < 60) return 'now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.floor(hours / 24)}d`
}

/**
 * List every active (non-archived, non-blank) top-level thread and detached Report.
 * @param sessions - session list snapshot.
 * @param parents - child-to-parent workspace links.
 * @param detachedIds - detached report ids.
 * @param archived - archived session ids.
 * @returns eligible active rows sorted newest-updated first.
 */
export function eligibleAgentSessions(
  sessions: SessionListState,
  parents: Readonly<Record<SessionId, SessionId>>,
  detachedIds: readonly SessionId[],
  archived: ReadonlySet<SessionId>,
): QuietThreadRow[] {
  const detached = new Set(detachedIds)
  const rows: QuietThreadRow[] = []
  for (const sessionId of sessions.ids) {
    if (archived.has(sessionId)) continue
    const summary = sessions.byId[sessionId]
    if (summary === undefined || summary.blank === true) continue
    const isDetached = detached.has(sessionId)
    if (parents[sessionId] !== undefined && !isDetached) continue
    rows.push({
      sessionId,
      title: pageThreadTitle(sessions, sessionId),
      detached: isDetached,
      updatedAt: summary.updatedAt ?? 0,
    })
  }
  return rows.sort((a, b) => b.updatedAt - a.updatedAt)
}

/**
 * Build On the Go Agents-deck pages sorted most recent first by each thread's effective timestamp:
 * - stopped: arrival of last agent turn, falling back to `updatedAt` (D3: B);
 * - running: last non-agent-drafted human turn, falling back to `updatedAt` (D3: B).
 * @param eligible - active top-level threads and detached Reports.
 * @param snapshots - Host-extracted per-thread turn snapshots.
 * @param statuses - live session running states.
 * @param labels - localized status and empty-question labels.
 * @returns sorted `kind: 'agent'` pages.
 */
export function agentOnTheGoPages(
  eligible: readonly QuietThreadRow[],
  snapshots: ReadonlyMap<SessionId, AgentThreadSnapshot>,
  statuses: SessionStatusSnapshot,
  labels: AgentPageLabels,
): Extract<OnTheGoPage, { readonly kind: 'agent' }>[] {
  const entries = eligible.map((row) => {
    const snapshot = snapshots.get(row.sessionId)
    const running = statuses.get(row.sessionId)?.running ?? snapshot?.running ?? false
    const sortAt = running
      ? (snapshot?.lastHumanTurnAt ?? row.updatedAt)
      : (snapshot?.lastAgentTurnAt ?? row.updatedAt)
    const summary = snapshot?.question === undefined
      ? labels.noQuestion
      : displaySummaryOf(snapshot.question)
    const page: Extract<OnTheGoPage, { readonly kind: 'agent' }> = {
      kind: 'agent',
      key: `agent:${row.sessionId}`,
      sessionId: row.sessionId,
      label: running ? labels.running : labels.stopped,
      summary,
      running,
      detached: row.detached,
      sortAt,
      ...snapshot?.question === undefined ? {} : { question: snapshot.question },
      ...snapshot?.answer === undefined ? {} : { answer: snapshot.answer },
      ...snapshot?.answerKey === undefined ? {} : { answerKey: snapshot.answerKey },
      ...snapshot?.errorType === undefined ? {} : { errorType: snapshot.errorType },
    }
    return { page, updatedAt: row.updatedAt }
  })
  entries.sort((a, b) =>
    b.page.sortAt - a.page.sortAt
    || b.updatedAt - a.updatedAt
    || a.page.sessionId.localeCompare(b.page.sessionId))
  return entries.map(entry => entry.page)
}

/**
 * List active root-level threads and detached reports that currently have zero open decisions and zero live Q&A.
 * @param catalog - shared decision catalog.
 * @param sessions - session list snapshot.
 * @param parents - child-to-parent workspace links.
 * @param detachedIds - detached report ids.
 * @param archived - archived session ids.
 * @returns flat list sorted newest-updated first.
 */
export function quietThreads(
  catalog: CatalogState,
  sessions: SessionListState,
  parents: Readonly<Record<SessionId, SessionId>>,
  detachedIds: readonly SessionId[],
  archived: ReadonlySet<SessionId>,
): QuietThreadRow[] {
  return eligibleAgentSessions(sessions, parents, detachedIds, archived).filter((row) => {
    const items = catalog.itemsBySession.get(row.sessionId) ?? []
    const hasOpenOrLive = items.some(item =>
      (item.kind === 'decision' && item.state === 'open') || (item.kind === 'qa' && item.state === 'live'))
    return !hasOpenOrLive
  })
}
