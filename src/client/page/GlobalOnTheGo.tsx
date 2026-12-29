/** Global On the Go view with a big top Decisions / Q&A toggle and the shared On the Go deck. */
import { useEffect, useMemo, useState, type ReactElement } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ThreadView } from '../../host/types.ts'
import { threadOnTheGoPages, type OnTheGoPage } from '../on-the-go/model.ts'
import { OnTheGoDeck } from '../on-the-go/OnTheGoDeck.tsx'
import css from '../on-the-go/on-the-go.module.css'
import { EMPTY_THREAD_BODIES, type PageItemFace } from './shared.ts'

/** Props of {@link GlobalOnTheGo}. */
export interface GlobalOnTheGoProps {
  readonly decisionSessionIds: readonly SessionId[]
  readonly qaSessionIds: readonly SessionId[]
  readonly decisionCount: number
  readonly qaCount: number
  readonly titleOf: (sessionId: SessionId) => string
  readonly face: PageItemFace
}

function BodyCollector({ sessionId, face, onBody }: {
  readonly sessionId: SessionId
  readonly face: PageItemFace
  readonly onBody: (sessionId: SessionId, view: ThreadView | undefined) => void
}): null {
  const bodies = face.bodies(sessionId, state => state ?? EMPTY_THREAD_BODIES)
  useEffect(() => {
    onBody(sessionId, bodies.view)
  }, [sessionId, bodies.view, onBody])
  return null
}

type GlobalOnTheGoMode = 'decisions' | 'qa'
const GLOBAL_OTG_MODE_STORAGE_KEY = 'dsh.decisions.otg.mode.v1'

function readGlobalOtgMode(): GlobalOnTheGoMode {
  try {
    return sessionStorage.getItem(GLOBAL_OTG_MODE_STORAGE_KEY) === 'qa' ? 'qa' : 'decisions'
  } catch {
    return 'decisions'
  }
}

function writeGlobalOtgMode(next: GlobalOnTheGoMode): void {
  try {
    sessionStorage.setItem(GLOBAL_OTG_MODE_STORAGE_KEY, next)
  } catch {
    // Storage refusal only drops cross-reload mode persistence; in-memory state stays updated.
  }
}

/** Render Global On the Go with the giant Decisions / Q&A top toggle (D3: A). */
export function GlobalOnTheGo({
  decisionSessionIds, qaSessionIds, decisionCount, qaCount, titleOf, face,
}: GlobalOnTheGoProps): ReactElement {
  const { t } = face
  const [mode, setMode] = useState<GlobalOnTheGoMode>(readGlobalOtgMode)
  const [views, setViews] = useState<ReadonlyMap<SessionId, ThreadView>>(() => new Map())
  const selectMode = (next: GlobalOnTheGoMode): void => {
    setMode(next)
    writeGlobalOtgMode(next)
  }

  const activeSessionIds = mode === 'decisions' ? decisionSessionIds : qaSessionIds

  const recordBody = useMemo(() => (sessionId: SessionId, view: ThreadView | undefined): void => {
    if (view === undefined) return
    setViews((current) => {
      if (current.get(sessionId) === view) return current
      const next = new Map(current)
      next.set(sessionId, view)
      return next
    })
  }, [])

  const pages = useMemo<OnTheGoPage[]>(() => {
    const result: OnTheGoPage[] = []
    for (const sessionId of activeSessionIds) {
      const view = views.get(sessionId)
      if (view === undefined) continue
      result.push(...threadOnTheGoPages(view.items, view.thread?.letters, mode))
    }
    return result
  }, [activeSessionIds, views, mode])

  const waitingForFirst = activeSessionIds.length > 0 && pages.length === 0 && activeSessionIds.some(id => !views.has(id))

  return (
    <div id="decisions-page-on-the-go-panel" role="tabpanel" aria-labelledby="decisions-page-on-the-go" className={css.globalWrap} data-global-on-the-go="">
      {activeSessionIds.map(id => <BodyCollector key={id} sessionId={id} face={face} onBody={recordBody} />)}

      <div className={css.modeBar} role="group" aria-label={t('otg.globalModeLabel')}>
        <button
          type="button"
          className={mode === 'decisions' ? `${css.modeBtn} ${css.modeBtnActive}` : css.modeBtn}
          aria-pressed={mode === 'decisions'}
          data-otg-mode="decisions"
          onClick={() => { selectMode('decisions') }}
        >
          <span>{t('otg.globalDecisions')}</span>
          <span className={css.modeCount}>{decisionCount}</span>
        </button>
        <button
          type="button"
          className={mode === 'qa' ? `${css.modeBtn} ${css.modeBtnActive}` : css.modeBtn}
          aria-pressed={mode === 'qa'}
          data-otg-mode="qa"
          onClick={() => { selectMode('qa') }}
        >
          <span>{t('otg.globalQa')}</span>
          <span className={css.modeCount}>{qaCount}</span>
        </button>
      </div>

      {waitingForFirst ? (
        <div className={css.emptyState} role="status" aria-label={t('otg.loading')}><StateDot state="ongoing" /></div>
      ) : (
        <OnTheGoDeck
          key={mode}
          pages={pages}
          from="page"
          requests={face.requests}
          t={t}
          emptyMessage={mode === 'decisions' ? t('otg.emptyDecisions') : t('otg.emptyQa')}
          threadTitleOf={titleOf}
          onOpenThread={face.openItem}
          openFile={face.openFile}
          openExternalLink={face.openExternalLink}
        />
      )}
    </div>
  )
}
