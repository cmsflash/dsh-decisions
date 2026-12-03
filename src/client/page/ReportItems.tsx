/** Open items of nested Reports below a Manager's own Decisions view. */
import { useState, type ReactElement } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DecisionItemId } from '../../host/types.ts'
import type { ViewExtensionProps, ViewExtensionRuntime } from '../contract.ts'
import { ExpandedDecision } from './DecisionRows.tsx'
import { ItemDocument } from '../shared/ItemMarkdown.tsx'
import { ArchivedItems } from '../archive/ArchivedItems.tsx'
import { useArchiveFocus } from '../shared/archive-focus.ts'
import { pageThreadTitle, reportGroups, seenWith } from './model.ts'
import css from './page.module.css'

function face(runtime: ViewExtensionRuntime) {
  return {
    bodies: runtime.bodies, statuses: runtime.statuses,
    requests: runtime.requests, refresh: runtime.refresh, focusArchive: runtime.focusArchive,
    openItem: runtime.openItem, openFile: runtime.openFile,
    openExternalLink: runtime.openExternalLink, t: runtime.t,
  }
}

function ReportArchive({ runtime, sessionId, letter, localFocus }: {
  readonly runtime: ViewExtensionRuntime
  readonly sessionId: SessionId
  readonly letter: string
  readonly localFocus: (itemId: DecisionItemId) => void
}): ReactElement | null {
  const hasArchives = runtime.archives(sessionId, state => (state?.total ?? 0) > 0)
  if (!runtime.requests.archivedSupported || !hasArchives) return null
  return (
    <div className={css.expanded}><ItemDocument>
      <ArchivedItems scope={{ kind: 'decision', sessionId }} supported
        useArchive={selector => runtime.archives(sessionId, selector)}
        open={() => { runtime.openArchive(sessionId) }} close={() => { runtime.closeArchive(sessionId) }}
        more={() => { runtime.moreArchive(sessionId) }} restore={itemId => runtime.restoreArchive(sessionId, itemId)}
        t={runtime.t} letterFor={() => letter}
        openItem={runtime.openItem} openFile={runtime.openFile} openExternalLink={runtime.openExternalLink}
        focusRestored={runtime.focusRestored ?? localFocus} />
    </ItemDocument></div>
  )
}

function ReportPanel({ sessionId, runtime }: {
  readonly sessionId: SessionId
  readonly runtime: ViewExtensionRuntime
}): ReactElement | null {
  const enabled = runtime.includeReports(preferences => preferences[sessionId] === true)
  const workspaces = runtime.workspaces(state => state)
  const catalog = runtime.catalog(state => state)
  const sessions = runtime.sessions(state => state)
  const localFocus = useArchiveFocus().focusRestored
  const [listedSessions, setListedSessions] = useState<ReadonlySet<SessionId>>(new Set())
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set())
  if (!enabled) return null
  if (workspaces.sessionParents === undefined) return <div className={css.notice}>{runtime.t('page.reportsUnavailable')}</div>
  const groups = reportGroups(catalog, sessions, workspaces.sessionParents, new Set(workspaces.archivedSessionIds), sessionId, seen)
  const nowSeen = seenWith(seen, groups)
  if (nowSeen !== seen) setSeen(nowSeen)
  const sessionIds = new Set([...listedSessions, ...groups.map(group => group.sessionId)])
  if (sessionIds.size !== listedSessions.size) setListedSessions(sessionIds)
  if (sessionIds.size === 0) return <div className={css.empty} role="status">{runtime.t('page.noReportItems')}</div>
  return (
    <section className={css.reportPanel} aria-label={runtime.t('page.reportItems')}>
      <h2 className={css.sectionTitle}>{runtime.t('page.reportItems')}</h2>
      {[...sessionIds].map((sessionId) => {
        const group = groups.find(candidate => candidate.sessionId === sessionId) ?? {
          sessionId, title: pageThreadTitle(sessions, sessionId), depth: 0, items: [],
        }
        return (
          <section key={group.sessionId} className={css.threadGroup}>
            <h3 className={css.threadTitle}>{group.title}</h3>
            {group.items.map(item => (
              <ExpandedDecision key={item.id} summary={item} {...face(runtime)}
                focusArchive={() => { runtime.focusArchive(group.sessionId) }} />
            ))}
            <ReportArchive runtime={runtime} sessionId={group.sessionId}
              letter={catalog.threads.get(group.sessionId)?.letters.decision ?? 'D'} localFocus={localFocus} />
          </section>
        )
      })}
    </section>
  )
}

/**
 * Render nested Reports' open decisions while Include Reports is on.
 * @param props - owning Manager thread and the runtime its Decisions view supplies.
 * @returns report groups, an unavailable-composition sentence, or nothing while the switch is off.
 */
export function ReportItems({ sessionId, view, runtime }: ViewExtensionProps): ReactElement | null {
  if (view !== 'decisions' || runtime === undefined) return null
  return <ReportPanel sessionId={sessionId} runtime={runtime} />
}
