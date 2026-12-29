/** Thread-level On the Go tab unifying Decisions, Decision Follow-ups, Root Q&A, and Q&A Follow-ups. */
import { useEffect, useMemo, type ReactElement } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { CatalogState, DecisionsActions, ThreadBodiesState } from '../contract.ts'
import { ReadAloudProvider } from '../shared/read-aloud.tsx'
import { threadOnTheGoPages } from './model.ts'
import { OnTheGoDeck } from './OnTheGoDeck.tsx'
import css from './on-the-go.module.css'
import type { PlayDictationCue } from './chime.ts'
import type { StartRecorder } from './recorder.ts'

/** What the On the Go area injects into one thread's tab. */
export interface OnTheGoViewInjected {
  readonly hooks: {
    readonly catalog: ObservableSnapshot<CatalogState>
    readonly bodies: ObservableSnapshot<ThreadBodiesState>
  }
  readonly openFile: ((path: string, options?: { line?: number }) => void) | undefined
  readonly openExternalLink: (url: string) => void
  readonly requests: DecisionsActions
  readonly startRecorder?: StartRecorder | undefined
  readonly playCue?: PlayDictationCue | undefined
}

/** Full props of {@link OnTheGoView}. */
export type OnTheGoViewProps = ConvViewProps & InjectFace<OnTheGoViewInjected> & PropsLocale<'decisions'>

/** Render the unified thread-level On the Go tab. */
export function OnTheGoView(props: OnTheGoViewProps): ReactElement {
  const { t, sessionId, requests } = props
  const bodies = props.useBodies(state => state)
  const archived = props.useWorkspaces(state => state.archivedSessionIds.includes(sessionId))
  const unseenQa = props.useCatalog(state => (state.itemsBySession.get(sessionId) ?? []).some(item => item.unseenAnswer === true))
  const pages = useMemo(
    () => bodies.view === undefined ? [] : threadOnTheGoPages(bodies.view.items, bodies.view.thread?.letters),
    [bodies.view],
  )
  useEffect(() => {
    if (unseenQa) void requests.markSeen(sessionId)
  }, [requests, sessionId, unseenQa])

  return (
    <ReadAloudProvider support={requests.readAloud} t={t}>
      <section className={css.otgRoot} aria-label={t('view.onTheGo')} data-on-the-go-view="" data-conversation-composer-overlay="">
        {bodies.status === 'loading' && bodies.view === undefined ? (
          <div className={css.emptyState} role="status" aria-label={t('otg.loading')}><StateDot state="ongoing" /></div>
        ) : (
          <OnTheGoDeck
            key={sessionId}
            pages={pages}
            from="view"
            requests={requests}
            t={t}
            emptyMessage={t('otg.empty')}
            archived={archived}
            openFile={props.openFile === undefined ? undefined : (_id, p, o) => { props.openFile!(p, o) }}
            openExternalLink={props.openExternalLink}
            startRecorder={props.startRecorder}
            playCue={props.playCue}
          />
        )}
      </section>
    </ReadAloudProvider>
  )
}
