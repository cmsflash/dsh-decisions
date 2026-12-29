/** Global Quiet tab: flat recency-sorted list of active root threads and detached reports with 0 decisions and 0 Q&A. */
import type { ReactElement } from 'react'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SnapshotSelectorHook, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { DetachedPersonIcon } from '../on-the-go/icons.tsx'
import type { QuietThreadRow } from '../on-the-go/model.ts'
import css from '../on-the-go/on-the-go.module.css'

/** Props of {@link QuietThreads}. */
export interface QuietThreadsProps {
  readonly rows: readonly QuietThreadRow[]
  readonly statuses: SnapshotSelectorHook<SessionStatusSnapshot>
  readonly onOpen: (sessionId: SessionId) => void
  readonly t: TranslateNS<'decisions'>
}

function QuietRow({ row, statuses, onOpen, t }: {
  readonly row: QuietThreadRow
  readonly statuses: SnapshotSelectorHook<SessionStatusSnapshot>
  readonly onOpen: (sessionId: SessionId) => void
  readonly t: TranslateNS<'decisions'>
}): ReactElement {
  const running = statuses(state => state.get(row.sessionId)?.running === true)
  const roleLabel = row.detached ? t('page.quietDetached') : t('page.quietRoot')
  const stateLabel = running ? t('page.quietRunning') : t('page.quietIdle')
  return (
    <li>
      <button type="button" className={css.quietRow} data-quiet-session={row.sessionId} onClick={() => { onOpen(row.sessionId) }}>
        <span className={running ? `${css.quietDot} ${css.quietDotRun}` : css.quietDot} aria-hidden="true" />
        <span className={css.quietMain}>
          <span className={css.quietTitle}>
            {row.detached && <span className={css.detachedIcon} aria-label={t('page.quietDetached')}><DetachedPersonIcon /></span>}
            <span className={css.quietTitleText}>{row.title}</span>
          </span>
          <span className={css.quietMeta}>{roleLabel} · {stateLabel}</span>
        </span>
      </button>
    </li>
  )
}

/** Render the flat recency-sorted Quiet threads tab on the global Decisions page. */
export function QuietThreads({ rows, statuses, onOpen, t }: QuietThreadsProps): ReactElement {
  return (
    <div id="decisions-page-quiet-panel" role="tabpanel" aria-labelledby="decisions-page-quiet" data-quiet-panel="">
      <p className={css.quietSummary}>{t('page.quietSummary', { count: rows.length })}</p>
      {rows.length === 0 ? (
        <div className={css.emptyState} role="status">{t('page.quietEmpty')}</div>
      ) : (
        <ul className={css.quietList}>
          {rows.map(row => <QuietRow key={row.sessionId} row={row} statuses={statuses} onOpen={onOpen} t={t} />)}
        </ul>
      )}
    </div>
  )
}
