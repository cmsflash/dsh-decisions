/** Optional read-aloud context and per-item / per-entry Play/Pause button. */
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactElement, type ReactNode } from 'react'
import { IconLoadingOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DecisionItemId } from '../../host/types.ts'
import {
  decisionReadAloudKey,
  READ_ALOUD_SOURCE,
  type ReadAloudClientLink,
  type ReadAloudStatus,
  type ReadAloudSupport,
} from '../data/read-aloud.ts'
import css from './ReadAloudButton.module.css'

interface ReadAloudContextValue {
  readonly support: ReadAloudSupport
  readonly t: TranslateNS<'decisions'>
}

const ReadAloudContext = createContext<ReadAloudContextValue | undefined>(undefined)

function PlayOutlineIcon(): ReactElement {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" strokeWidth="1.35" aria-hidden="true">
      <path
        vectorEffect="non-scaling-stroke"
        d="M4.4 3.15C4.4 2.58 5.02 2.23 5.52 2.52L13.05 7.36C13.52 7.66 13.52 8.34 13.05 8.64L5.52 13.48C5.02 13.77 4.4 13.42 4.4 12.85V3.15Z"
        stroke="currentColor"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function PauseOutlineIcon(): ReactElement {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" strokeWidth="1.35" aria-hidden="true">
      <rect vectorEffect="non-scaling-stroke" x="3.5" y="2.25" width="2.9" height="11.5" rx="1.1" stroke="currentColor" />
      <rect vectorEffect="non-scaling-stroke" x="9.6" y="2.25" width="2.9" height="11.5" rx="1.1" stroke="currentColor" />
    </svg>
  )
}

/**
 * Provide optional read-aloud support to items and entries rendered below.
 * @param props.support - reactive handle to `dsh-read-aloud`; when absent, buttons render nothing.
 * @param props.t - namespace translator.
 * @param props.children - view subtree.
 * @returns provider wrapping the subtree.
 */
export function ReadAloudProvider(props: {
  readonly support: ReadAloudSupport | undefined
  readonly t: TranslateNS<'decisions'>
  readonly children: ReactNode
}): ReactElement {
  const { support, t } = props
  const value = useMemo(() => support === undefined ? undefined : { support, t }, [support, t])
  return <ReadAloudContext.Provider value={value}>{props.children}</ReadAloudContext.Provider>
}

/** Return the active read-aloud support handle when available, or `undefined` when absent. */
export function useReadAloudSupport(): ReadAloudSupport | undefined {
  return useContext(ReadAloudContext)?.support
}

/** Props of one decision or follow-up / Q&A entry read-aloud button. */
export interface ReadAloudButtonProps {
  readonly sessionId: SessionId
  readonly itemId: DecisionItemId
  /** Omitted for a decision's core pitch; non-negative integer for a follow-up or Q&A entry. */
  readonly entryIndex?: number | undefined
  readonly label: string
}

function ActiveReadAloudButton({ client, t, sessionId, itemId, entryIndex, label }: ReadAloudButtonProps & {
  readonly client: ReadAloudClientLink
  readonly t: TranslateNS<'decisions'>
}): ReactElement {
  const partKey = decisionReadAloudKey(itemId, entryIndex)
  const fullKey = client.sourceKey(READ_ALOUD_SOURCE, partKey)
  const store = client.state(sessionId)
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const status: ReadAloudStatus = view.activeMessageId === fullKey ? view.status : 'idle'
  const text = status === 'loading'
    ? t('readAloud.loading', { label })
    : status === 'playing'
      ? t('readAloud.pause', { label })
      : status === 'paused'
        ? t('readAloud.resume', { label })
        : status === 'error'
          ? t('readAloud.failed', { label })
          : t('readAloud.play', { label })
  const variant = status === 'playing'
    ? css.active
    : status === 'paused'
      ? css.paused
      : status === 'loading'
        ? css.loading
        : status === 'error' ? css.failed : undefined
  const className = variant === undefined ? css.control : `${css.control} ${variant}`
  return (
    <button
      type="button"
      className={className}
      data-read-aloud-control={entryIndex === undefined ? itemId : undefined}
      data-read-aloud-entry-control={entryIndex === undefined ? undefined : `${itemId}:${entryIndex}`}
      data-read-aloud-state={status}
      title={text}
      aria-label={text}
      aria-pressed={status === 'playing'}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        client.toggleSource(sessionId, READ_ALOUD_SOURCE, partKey)
      }}
    >
      {status === 'loading'
        ? <IconLoadingOutlineRegular className={css.spinner} />
        : status === 'playing' ? <PauseOutlineIcon /> : <PlayOutlineIcon />}
    </button>
  )
}

/**
 * Render one item's or entry's read-aloud control, or nothing when `@dsh-external/dsh-read-aloud` is absent.
 * @param props - owning session, item id, optional entry index, and human-readable label.
 * @returns Play/Pause icon button, or `null` when read-aloud is unavailable.
 */
export function ReadAloudButton(props: ReadAloudButtonProps): ReactElement | null {
  const context = useContext(ReadAloudContext)
  if (context === undefined) return null
  return <SubscribedReadAloudButton {...props} support={context.support} t={context.t} />
}

function SubscribedReadAloudButton(props: ReadAloudButtonProps & {
  readonly support: ReadAloudSupport
  readonly t: TranslateNS<'decisions'>
}): ReactElement | null {
  const client = useSyncExternalStore(props.support.client.subscribe, props.support.client.getSnapshot)
  if (client === undefined) return null
  return <ActiveReadAloudButton {...props} client={client} />
}
