/** Shared paged On the Go topic deck with adaptive zero-scroll layout and animated finger-following swipe. */
import {
  useEffect, useMemo, useRef, useState, useSyncExternalStore,
  type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactElement, type TransitionEvent,
} from 'react'
import { IconLoadingOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { decisionMarkdown, decisionText, entryMarkdown, joined, questionVisible } from '../../host/markdown.ts'
import type { DecisionAnswerId, DecisionItemId } from '../../host/types.ts'
import type { DecisionsActions } from '../contract.ts'
import {
  decisionOptionReadAloudKey, decisionReadAloudKey, READ_ALOUD_SOURCE,
  type ReadAloudClientLink, type ReadAloudPlaybackView, type ReadAloudStatus,
} from '../data/read-aloud.ts'
import { ItemDocument, ItemMarkdown, itemMarkdownLabels, ItemMarkdownScope } from '../shared/ItemMarkdown.tsx'
import { useReadAloudSupport } from '../shared/read-aloud.tsx'
import { browserTimeZone } from '../shared/timeZone.ts'
import { decisionWords } from '../shared/words.ts'
import { DictateOverlay, type DictationTarget } from './DictateOverlay.tsx'
import { ChatIcon, FollowUpIcon, MicIcon, PauseIcon, PlayIcon, PlusQuestionIcon } from './icons.tsx'
import { shortOptionHint, type OnTheGoPage } from './model.ts'
import css from './on-the-go.module.css'
import type { StartRecorder } from './recorder.ts'
import {
  classifyMove, computeVelocity, decideSwipeTarget, prefersReducedMotion, rubberBandOffset,
  SWIPE_GAP_PX, SWIPE_SLOP_PX, SWIPE_SNAP_MS, type SwipeSample,
} from './swipe.ts'

/** Props of {@link OnTheGoDeck}. */
export interface OnTheGoDeckProps {
  readonly pages: readonly OnTheGoPage[]
  readonly from: 'view' | 'page'
  readonly requests: DecisionsActions
  readonly t: TranslateNS<'decisions'>
  readonly emptyMessage: string
  readonly archived?: boolean | undefined
  /** Resolve a thread's title on the global page; omitted inside a single thread view. */
  readonly threadTitleOf?: ((sessionId: SessionId) => string) | undefined
  readonly onOpenThread?: ((sessionId: SessionId) => void) | undefined
  readonly openFile?: ((sessionId: SessionId, path: string, options?: { line?: number }) => void) | undefined
  readonly openExternalLink: (url: string) => void
  readonly startRecorder?: StartRecorder | undefined
}

interface ToastState {
  readonly text: string
  readonly undo?: { readonly itemId: DecisionItemId; readonly answerId: DecisionAnswerId }
}

type SwipeState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'dragging'; readonly offsetPx: number; readonly neighbor: -1 | 0 | 1 }
  | { readonly phase: 'animating'; readonly offsetPx: number; readonly targetDelta: -1 | 0 | 1; readonly neighbor: -1 | 0 | 1 }

interface ActiveGesture {
  readonly pointerId: number
  readonly startX: number
  readonly startY: number
  lock: 'pending' | 'horizontal' | 'vertical'
  readonly samples: SwipeSample[]
}

const NOOP_SUBSCRIBE = (): (() => void) => () => {}
const IDLE_PLAYBACK: ReadAloudPlaybackView = { activeMessageId: undefined, status: 'idle', truncated: false }
const GET_IDLE_PLAYBACK = () => IDLE_PLAYBACK
const GET_NO_CLIENT = () => undefined
const MAX_VELOCITY_SAMPLES = 8
const LONG_PRESS_MS = 420

function speakingOptionOf(
  client: ReadAloudClientLink | undefined,
  view: ReadAloudPlaybackView,
  itemId: DecisionItemId,
): string | null {
  if (client === undefined || (view.status !== 'playing' && view.status !== 'loading')) return null
  const coreKey = client.sourceKey(READ_ALOUD_SOURCE, decisionReadAloudKey(itemId))
  if (view.activeMessageId === coreKey && view.partLabel !== undefined && view.partLabel.startsWith('option:')) {
    return view.partLabel.slice('option:'.length)
  }
  const optionPrefix = client.sourceKey(READ_ALOUD_SOURCE, `${itemId}:option:`)
  if (view.activeMessageId !== undefined && view.activeMessageId.startsWith(optionPrefix)) {
    return view.activeMessageId.slice(optionPrefix.length)
  }
  return null
}

function trySetPointerCapture(element: HTMLElement, pointerId: number): void {
  if (typeof element.setPointerCapture !== 'function') return
  try {
    element.setPointerCapture(pointerId)
  } catch (error) {
    // Synthetic or already-released pointers reject capture; drag tracking continues on the viewport.
    void error
  }
}

function tryReleasePointerCapture(element: HTMLElement, pointerId: number): void {
  if (typeof element.hasPointerCapture !== 'function' || !element.hasPointerCapture(pointerId)) return
  element.releasePointerCapture(pointerId)
}

function PlayControl({
  client, sessionId, itemId, entryIndex, variant, idleLabel, disabled, disabledLabel, preview, t,
}: {
  readonly client: ReadAloudClientLink | undefined
  readonly sessionId: SessionId
  readonly itemId: DecisionItemId
  readonly entryIndex?: number | undefined
  readonly variant: 'bar' | 'orb'
  readonly idleLabel: string
  readonly disabled?: boolean | undefined
  readonly disabledLabel?: string | undefined
  readonly preview: boolean
  readonly t: TranslateNS<'decisions'>
}): ReactElement {
  const partKey = decisionReadAloudKey(itemId, entryIndex)
  const store = client?.state(sessionId)
  const view = useSyncExternalStore(store ? store.subscribe : NOOP_SUBSCRIBE, store ? store.getSnapshot : GET_IDLE_PLAYBACK)
  const fullKey = client?.sourceKey(READ_ALOUD_SOURCE, partKey)
  const status: ReadAloudStatus = client !== undefined && view.activeMessageId === fullKey ? view.status : 'idle'
  const unavailable = disabled === true || client === undefined
  const label = disabled === true
    ? disabledLabel!
    : client === undefined
      ? t('otg.audioUnavailable')
      : status === 'loading'
        ? t('otg.loadingAudio')
        : status === 'playing'
          ? t('otg.pause')
          : status === 'paused'
            ? t('otg.resume')
            : status === 'error'
              ? t('otg.audioFailed')
              : idleLabel
  const toggle = (): void => {
    client!.toggleSource(sessionId, READ_ALOUD_SOURCE, partKey)
  }
  const icon = status === 'loading'
    ? <IconLoadingOutlineRegular className={css.spinner} />
    : status === 'playing' ? <PauseIcon /> : <PlayIcon />

  if (variant === 'orb') {
    return (
      <div className={css.orbStage}>
        <button
          type="button"
          className={status === 'playing' ? `${css.playOrb} ${css.playOrbPlaying}` : css.playOrb}
          disabled={unavailable}
          aria-label={label}
          aria-pressed={status === 'playing'}
          data-otg-play={preview ? undefined : 'orb'}
          tabIndex={preview ? -1 : undefined}
          onClick={toggle}
        >
          <span className={css.iconXl}>{icon}</span>
        </button>
        <span className={css.orbLabel}>{label}</span>
      </div>
    )
  }

  return (
    <button
      type="button"
      className={status === 'playing' ? `${css.playBar} ${css.playBarPlaying}` : css.playBar}
      disabled={unavailable}
      aria-pressed={status === 'playing'}
      data-otg-play={preview ? undefined : 'bar'}
      tabIndex={preview ? -1 : undefined}
      onClick={toggle}
    >
      <span className={css.iconMd}>{icon}</span>
      <span className={css.btnText}>{label}</span>
    </button>
  )
}

function OnTheGoSlide({
  page, preview, showPeek, onTogglePeek, disabledActions, readAloudClient,
  threadTitle, onOpenThread, openFile, openExternalLink, labels, words, t, onAnswer, onDictate, onDrop,
}: {
  readonly page: OnTheGoPage
  readonly preview: boolean
  readonly showPeek: boolean
  readonly onTogglePeek: () => void
  readonly disabledActions: boolean
  readonly readAloudClient: ReadAloudClientLink | undefined
  readonly threadTitle: string | undefined
  readonly onOpenThread: ((sessionId: SessionId) => void) | undefined
  readonly openFile: ((sessionId: SessionId, path: string, options?: { line?: number }) => void) | undefined
  readonly openExternalLink: (url: string) => void
  readonly labels: ReturnType<typeof itemMarkdownLabels>
  readonly words: ReturnType<typeof decisionWords>
  readonly t: TranslateNS<'decisions'>
  readonly onAnswer: (letter: string) => void
  readonly onDictate: (target: DictationTarget) => void
  readonly onDrop?: (() => void) | undefined
}): ReactElement {
  const playbackStore = readAloudClient?.state(page.sessionId)
  const playbackView = useSyncExternalStore(
    playbackStore ? playbackStore.subscribe : NOOP_SUBSCRIBE,
    playbackStore ? playbackStore.getSnapshot : GET_IDLE_PLAYBACK,
  )
  const speakingOption = page.kind === 'decision' ? speakingOptionOf(readAloudClient, playbackView, page.item.id) : null
  const followUpCount = page.kind === 'decision' ? page.item.followUps.filter(questionVisible).length : 0

  const longPressTimerRef = useRef<number | undefined>(undefined)
  const longPressOriginRef = useRef<{ readonly x: number; readonly y: number } | null>(null)
  const longPressedLetterRef = useRef<string | null>(null)

  const cancelLongPress = (): void => {
    window.clearTimeout(longPressTimerRef.current)
    longPressTimerRef.current = undefined
    longPressOriginRef.current = null
  }

  useEffect(() => () => { window.clearTimeout(longPressTimerRef.current) }, [])

  const startOptionLongPress = (letter: string, event: PointerEvent<HTMLButtonElement>): void => {
    if (preview || readAloudClient === undefined) return
    cancelLongPress()
    longPressOriginRef.current = { x: event.clientX, y: event.clientY }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = undefined
      longPressOriginRef.current = null
      longPressedLetterRef.current = letter
      readAloudClient.toggleSource(page.sessionId, READ_ALOUD_SOURCE, decisionOptionReadAloudKey(page.item.id, letter))
    }, LONG_PRESS_MS)
  }

  const moveOptionLongPress = (event: PointerEvent<HTMLButtonElement>): void => {
    const origin = longPressOriginRef.current
    if (origin === null) return
    if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) >= SWIPE_SLOP_PX) cancelLongPress()
  }

  const kindLabel = page.kind === 'decision'
    ? t('otg.kind.decision', { label: page.label })
    : page.kind === 'decision-followup'
      ? t('otg.kind.decisionFollowUp', { label: page.label })
      : page.kind === 'qa-root'
        ? t('otg.kind.qaRoot', { label: page.label })
        : t('otg.kind.qaFollowUp', { label: page.label })

  const interactiveDisabled = disabledActions
  const canDrop = onDrop !== undefined && (
    page.kind === 'decision-followup'
    || page.kind === 'qa-followup'
    || (page.kind === 'qa-root' && page.entry.answer !== undefined)
  )
  const openFileForSession = openFile === undefined ? undefined : (path: string, options?: { line?: number }): void => {
    openFile(page.sessionId, path, options)
  }

  const fullMarkdown = !preview && showPeek
    ? page.kind === 'decision'
      ? decisionText(decisionMarkdown(page.item, page.label, words))
      : (() => {
          const rendered = entryMarkdown(page.entry, page.label, words)
          return joined([rendered.question, rendered.answer])
        })()
    : null

  return (
    <div className={css.slideInner} data-otg-slide-kind={page.kind}>
      <div className={css.metaBar}>
        <div className={css.badgeGroup}>
          <span className={page.kind === 'decision' && page.item.urgency?.tier === 'now' ? `${css.kindBadge} ${css.urgentBadge}` : css.kindBadge}>
            {kindLabel}{page.kind === 'decision' && page.item.urgency?.tier === 'now' ? ` · ${t('otg.urgent')}` : ''}
          </span>
          {followUpCount > 0 && (
            <span
              className={css.followUpBadge}
              data-otg-followup-count={preview ? undefined : String(followUpCount)}
              aria-label={t('otg.followUpCount', { count: followUpCount })}
            >
              {followUpCount}
            </span>
          )}
          {threadTitle !== undefined && onOpenThread !== undefined && (
            <button
              type="button"
              className={css.threadJump}
              tabIndex={preview ? -1 : undefined}
              onClick={() => { onOpenThread(page.sessionId) }}
              aria-label={`${t('otg.openThread')}: ${threadTitle}`}
            >
              <span className={css.threadJumpText}>{threadTitle}</span>
              <span aria-hidden="true">↗</span>
            </button>
          )}
        </div>
        <div className={css.metaActions}>
          {canDrop && (
            <button
              type="button"
              className={css.dropBtn}
              disabled={interactiveDisabled}
              tabIndex={preview ? -1 : undefined}
              data-otg-action={preview ? undefined : 'drop'}
              onClick={onDrop}
            >
              {page.kind === 'qa-root' ? t('otg.dropAnswer') : t('otg.drop')}
            </button>
          )}
          <button
            type="button"
            className={css.peekBtn}
            tabIndex={preview ? -1 : undefined}
            aria-expanded={!preview && showPeek}
            onClick={onTogglePeek}
          >
            {!preview && showPeek ? t('otg.hideFullText') : t('otg.fullText')}
          </button>
        </div>
      </div>

      <div className={css.slideFrame}>
        {page.kind === 'decision' ? (
          <div className={css.decisionBody}>
            <h2 className={css.heroSummary} data-otg-summary={preview ? undefined : ''}>{page.summary}</h2>

            <div className={css.playSlot}>
              <PlayControl
                client={readAloudClient}
                sessionId={page.sessionId}
                itemId={page.item.id}
                variant="bar"
                idleLabel={t('otg.playDecision')}
                preview={preview}
                t={t}
              />
            </div>

            <div
              className={css.tileGrid}
              data-otg-tiles={String(page.item.options.length + 1)}
              role="group"
              aria-label={t('view.decisions')}
            >
              {page.item.options.map((option) => {
                const isRec = page.item.recommendation.option.toUpperCase() === option.letter
                const isSpeaking = speakingOption === option.letter
                const tileClasses = [
                  css.letterTile,
                  isRec ? css.letterTileRec : '',
                  isSpeaking ? css.letterTileSpeaking : '',
                ].filter(Boolean).join(' ')
                return (
                  <button
                    key={option.letter}
                    type="button"
                    className={tileClasses}
                    disabled={interactiveDisabled}
                    tabIndex={preview ? -1 : undefined}
                    data-otg-option={preview ? undefined : option.letter}
                    data-otg-option-speaking={isSpeaking && !preview ? 'true' : undefined}
                    onPointerDown={(event) => { startOptionLongPress(option.letter, event) }}
                    onPointerMove={moveOptionLongPress}
                    onPointerUp={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                    onContextMenu={(event) => { if (readAloudClient !== undefined) event.preventDefault() }}
                    onClick={() => {
                      if (longPressedLetterRef.current === option.letter) {
                        longPressedLetterRef.current = null
                        return
                      }
                      onAnswer(option.letter)
                    }}
                  >
                    {isRec && <span className={css.recTag}>{t('otg.recommended')}</span>}
                    {isSpeaking && (
                      <span className={css.speakingBars} aria-label={t('otg.optionPlaying', { letter: option.letter })}>
                        <span /><span /><span />
                      </span>
                    )}
                    <span className={css.bigLetter}>{option.letter}</span>
                    <span className={css.tileHint}>{shortOptionHint(option.text)}</span>
                  </button>
                )
              })}
              <button
                type="button"
                className={`${css.letterTile} ${css.customTile}`}
                disabled={interactiveDisabled}
                tabIndex={preview ? -1 : undefined}
                data-otg-action={preview ? undefined : 'custom'}
                onClick={() => { onDictate({ kind: 'custom', label: page.label, promptSummary: page.summary }) }}
              >
                <span className={css.iconMd}><MicIcon /></span>
                <span className={css.tileHint}>{t('otg.customOption')}</span>
              </button>
            </div>

            <div className={css.voiceRow}>
              <button
                type="button"
                className={css.voiceBtn}
                disabled={interactiveDisabled}
                tabIndex={preview ? -1 : undefined}
                data-otg-action={preview ? undefined : 'follow-up'}
                onClick={() => { onDictate({ kind: 'followUp', label: page.label, promptSummary: page.summary }) }}
              >
                <span className={css.iconSm}><FollowUpIcon /></span>
                <span className={css.btnText}>{t('otg.followUp')}</span>
              </button>
              <button
                type="button"
                className={`${css.voiceBtn} ${css.voiceBtnPrimary}`}
                disabled={interactiveDisabled}
                tabIndex={preview ? -1 : undefined}
                data-otg-action={preview ? undefined : 'chat'}
                onClick={() => { onDictate({ kind: 'chat', label: page.label, promptSummary: page.summary }) }}
              >
                <span className={css.iconSm}><ChatIcon /></span>
                <span className={css.btnText}>{t('otg.dictateChat')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className={css.orbBody}>
            <h2 className={`${css.heroSummary} ${css.heroCentered}`} data-otg-summary={preview ? undefined : ''}>{page.summary}</h2>

            <PlayControl
              client={readAloudClient}
              sessionId={page.sessionId}
              itemId={page.item.id}
              entryIndex={page.entry.index}
              variant="orb"
              idleLabel={page.kind === 'decision-followup' ? t('otg.playFollowUp') : t('otg.playQa')}
              disabled={page.entry.answer === undefined}
              disabledLabel={t('otg.waitingAnswer')}
              preview={preview}
              t={t}
            />

            <div className={css.voiceRow}>
              <button
                type="button"
                className={`${css.voiceBtn} ${css.voiceBtnTall}`}
                disabled={interactiveDisabled}
                tabIndex={preview ? -1 : undefined}
                data-otg-action={preview ? undefined : 'follow-up'}
                onClick={() => {
                  onDictate({
                    kind: 'followUp',
                    label: page.kind === 'qa-root' ? page.label : page.parentLabel,
                    promptSummary: page.summary,
                  })
                }}
              >
                <span className={css.iconMd}><FollowUpIcon /></span>
                <span className={css.btnText}>{page.kind === 'decision-followup' ? t('otg.moreFollowUp') : t('otg.followUp')}</span>
              </button>
              {page.kind === 'decision-followup' ? (
                <button
                  type="button"
                  className={`${css.voiceBtn} ${css.voiceBtnTall} ${css.voiceBtnPrimary}`}
                  disabled={interactiveDisabled}
                  tabIndex={preview ? -1 : undefined}
                  data-otg-action={preview ? undefined : 'chat'}
                  onClick={() => { onDictate({ kind: 'chat', label: page.label, promptSummary: page.summary }) }}
                >
                  <span className={css.iconMd}><ChatIcon /></span>
                  <span className={css.btnText}>{t('otg.dictateAgent')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className={`${css.voiceBtn} ${css.voiceBtnTall} ${css.voiceBtnPrimary}`}
                  disabled={interactiveDisabled}
                  tabIndex={preview ? -1 : undefined}
                  data-otg-action={preview ? undefined : 'ask'}
                  onClick={() => { onDictate({ kind: 'ask', label: page.label, promptSummary: page.summary }) }}
                >
                  <span className={css.iconMd}><PlusQuestionIcon /></span>
                  <span className={css.btnText}>{t('otg.separateQuestion')}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {fullMarkdown !== null && (
          <div className={css.peekOverlay} data-otg-peek="">
            <ItemMarkdownScope openFile={openFileForSession} openExternalLink={openExternalLink}>
              <ItemDocument><ItemMarkdown text={fullMarkdown} labels={labels} /></ItemDocument>
            </ItemMarkdownScope>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Render one unified On the Go topic page at a time with adaptive layout, animated swipe paging, read-aloud, and 1-tap dictation.
 */
export function OnTheGoDeck(props: OnTheGoDeckProps): ReactElement {
  const { pages, from, requests, t, emptyMessage, archived = false, threadTitleOf, onOpenThread, openFile, openExternalLink } = props
  const [index, setIndex] = useState(0)
  const [peekKey, setPeekKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<ToastState | null>(null)
  const [dictating, setDictating] = useState<DictationTarget | null>(null)
  const [swipe, setSwipeState] = useState<SwipeState>({ phase: 'idle' })

  const viewportRef = useRef<HTMLDivElement>(null)
  const gestureRef = useRef<ActiveGesture | null>(null)
  const swipeRef = useRef<SwipeState>(swipe)
  const suppressClickKeyRef = useRef<string | null>(null)
  const suppressTimerRef = useRef<number | undefined>(undefined)
  const snapTimerRef = useRef<number | null>(null)
  const rafRef = useRef<number | null>(null)

  const setSwipe = (next: SwipeState): void => {
    swipeRef.current = next
    setSwipeState(next)
  }

  const clearTimers = (): void => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current)
      snapTimerRef.current = null
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }

  useEffect(() => () => {
    clearTimers()
    window.clearTimeout(suppressTimerRef.current)
  }, [])

  const readAloudSupport = useReadAloudSupport()
  const readAloudClient = useSyncExternalStore(
    readAloudSupport ? readAloudSupport.client.subscribe : NOOP_SUBSCRIBE,
    readAloudSupport ? readAloudSupport.client.getSnapshot : GET_NO_CLIENT,
  )

  const clamped = pages.length === 0 ? 0 : Math.min(index, pages.length - 1)
  useEffect(() => {
    if (clamped !== index) setIndex(clamped)
  }, [clamped, index])

  useEffect(() => {
    if (pages.length < 2 && swipeRef.current.phase !== 'idle') {
      clearTimers()
      setSwipe({ phase: 'idle' })
    }
  }, [pages.length])

  const page = pages[clamped]

  const labels = useMemo(() => itemMarkdownLabels({
    copy: t('decisions.markdown.copy'), copied: t('decisions.markdown.copied'), code: t('decisions.markdown.code'),
    wrap: t('decisions.markdown.wrap'), unwrap: t('decisions.markdown.unwrap'), footnotes: t('decisions.markdown.footnotes'),
  }), [t])
  const words = useMemo(() => decisionWords(t), [t])

  const finishAnimation = (commitDelta: -1 | 0 | 1, fromIndex: number): void => {
    clearTimers()
    if (commitDelta !== 0) {
      setPeekKey(null)
      setIndex(Math.max(0, Math.min(fromIndex + commitDelta, pages.length - 1)))
    }
    setSwipe({ phase: 'idle' })
  }

  const startSnap = (targetDelta: -1 | 0 | 1, fallbackNeighbor: -1 | 0 | 1, width: number): void => {
    clearTimers()
    if (width <= 0 || prefersReducedMotion()) {
      finishAnimation(targetDelta, clamped)
      return
    }
    const travel = width + SWIPE_GAP_PX
    const offsetPx = targetDelta === 1 ? -travel : targetDelta === -1 ? travel : 0
    const neighbor = targetDelta !== 0 ? targetDelta : fallbackNeighbor
    setSwipe({ phase: 'animating', offsetPx, targetDelta, neighbor })
    snapTimerRef.current = window.setTimeout(() => { finishAnimation(targetDelta, clamped) }, SWIPE_SNAP_MS + 60)
  }

  const toastBanner = toast !== null && (
    <div className={css.toastBar} role="status">
      <span className={css.toastText}>{toast.text}</span>
      {toast.undo !== undefined && (
        <button
          type="button"
          className={css.toastUndo}
          onClick={() => {
            const undo = toast.undo!
            void requests.cancelAnswer(undo).then(() => { setToast(null) })
          }}
        >
          {t('otg.undo')}
        </button>
      )}
    </div>
  )

  if (page === undefined) {
    return (
      <div className={css.otgDeck} data-on-the-go-deck="">
        {toastBanner}
        <div className={css.emptyState} role="status">{emptyMessage}</div>
      </div>
    )
  }

  const clientTimeZone = browserTimeZone()
  const showPeek = peekKey === page.key
  const disabledActions = archived || busy

  const answerDecision = async (letter?: string, text?: string): Promise<boolean> => {
    const decision = page as Extract<OnTheGoPage, { kind: 'decision' }>
    setBusy(true)
    try {
      const result = await requests.answer({
        itemId: decision.item.id,
        revision: decision.item.revision,
        ...letter === undefined ? {} : { option: letter },
        ...text === undefined ? {} : { text },
        from,
        clientTimeZone,
      })
      if (!result.ok || result.value.outcome !== 'recorded') {
        setToast({ text: t('otg.sendFailed') })
        return false
      }
      setToast({
        text: t('otg.answered', { label: decision.label, choice: letter ?? text! }),
        undo: { itemId: decision.item.id, answerId: result.value.answerId },
      })
      return true
    } finally {
      setBusy(false)
    }
  }

  const submitDictation = async (text: string): Promise<boolean> => {
    const active = dictating!
    if (active.kind === 'custom') return await answerDecision(undefined, text)
    if (active.kind === 'followUp') {
      const result = await requests.followUp({ itemId: page.item.id, text, from, clientTimeZone })
      if (!result.ok || result.value.outcome !== 'recorded') return false
      setToast({ text: t('otg.sentFollowUp', { label: active.label }) })
      return true
    }
    if (active.kind === 'ask') {
      const result = await requests.ask({ sessionId: page.sessionId, text, from, clientTimeZone })
      if (!result.ok || result.value.outcome !== 'sent') return false
      setToast({ text: t('otg.sentQuestion') })
      return true
    }
    if (requests.sendChat === undefined) return false
    const result = await requests.sendChat({ sessionId: page.sessionId, text, from, clientTimeZone })
    if (!result.ok || result.value.outcome !== 'sent') return false
    setToast({ text: t('otg.sentChat') })
    return true
  }

  const dropCurrent = async (): Promise<void> => {
    const target = page as Exclude<OnTheGoPage, { kind: 'decision' }>
    setBusy(true)
    try {
      const isRootAnswer = target.kind === 'qa-root'
      const result = await requests.drop!(
        isRootAnswer
          ? { itemId: target.item.id, entryIndex: 0, answerOnly: true }
          : { itemId: target.item.id, entryIndex: target.entry.index },
      )
      if (!result.ok) {
        setToast({ text: t('otg.dropFailed') })
        return
      }
      readAloudSupport?.stopEntry(target.sessionId, target.item.id, target.entry.index)
      setToast({
        text: isRootAnswer
          ? t('otg.droppedAnswer', { label: target.label })
          : t('otg.dropped', { label: target.label }),
      })
    } finally {
      setBusy(false)
    }
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    suppressClickKeyRef.current = null
    if (pages.length < 2 || showPeek || dictating !== null) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (swipeRef.current.phase === 'animating') {
      finishAnimation(swipeRef.current.targetDelta, clamped)
      return
    }
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lock: 'pending',
      samples: [{ x: event.clientX, t: event.timeStamp }],
    }
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const gesture = gestureRef.current
    if (gesture === null || gesture.pointerId !== event.pointerId || gesture.lock === 'vertical') return
    const dx = event.clientX - gesture.startX
    const dy = event.clientY - gesture.startY
    if (gesture.lock === 'pending') {
      const axis = classifyMove(dx, dy)
      if (axis === 'pending') return
      gesture.lock = axis
      if (axis === 'vertical') return
      suppressClickKeyRef.current = page.key
      trySetPointerCapture(event.currentTarget, event.pointerId)
    }
    gesture.samples.push({ x: event.clientX, t: event.timeStamp })
    if (gesture.samples.length > MAX_VELOCITY_SAMPLES) gesture.samples.shift()
    const width = event.currentTarget.getBoundingClientRect().width
    const offsetPx = rubberBandOffset(dx, width, clamped > 0, clamped < pages.length - 1)
    const neighbor: -1 | 0 | 1 = offsetPx < 0 && clamped < pages.length - 1
      ? 1
      : offsetPx > 0 && clamped > 0
        ? -1
        : 0
    setSwipe({ phase: 'dragging', offsetPx, neighbor })
  }

  const finishPointer = (event: PointerEvent<HTMLDivElement>, cancelled: boolean): void => {
    const gesture = gestureRef.current
    if (gesture === null || gesture.pointerId !== event.pointerId) return
    gestureRef.current = null
    if (gesture.lock !== 'horizontal') return
    tryReleasePointerCapture(event.currentTarget, event.pointerId)
    window.clearTimeout(suppressTimerRef.current)
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickKeyRef.current = null
      suppressTimerRef.current = undefined
    }, 0)
    const dx = event.clientX - gesture.startX
    const width = event.currentTarget.getBoundingClientRect().width
    const velocity = computeVelocity(gesture.samples)
    const targetDelta = cancelled
      ? 0
      : decideSwipeTarget(dx, velocity, width, clamped > 0, clamped < pages.length - 1)
    const fallbackNeighbor = swipeRef.current.phase === 'idle' ? 0 : swipeRef.current.neighbor
    startSnap(targetDelta, fallbackNeighbor, width)
  }

  const onClickCapture = (event: MouseEvent<HTMLDivElement>): void => {
    if (suppressClickKeyRef.current !== page.key) return
    suppressClickKeyRef.current = null
    window.clearTimeout(suppressTimerRef.current)
    suppressTimerRef.current = undefined
    event.preventDefault()
    event.stopPropagation()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (showPeek || dictating !== null || pages.length < 2) return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    const delta: -1 | 1 = event.key === 'ArrowRight' ? 1 : -1
    if ((delta === -1 && clamped === 0) || (delta === 1 && clamped >= pages.length - 1)) return
    event.preventDefault()
    const width = viewportRef.current!.getBoundingClientRect().width
    if (width <= 0 || prefersReducedMotion()) {
      finishAnimation(delta, clamped)
      return
    }
    clearTimers()
    setSwipe({ phase: 'dragging', offsetPx: 0, neighbor: delta })
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null
      startSnap(delta, delta, width)
    })
  }

  const onTrackTransitionEnd = (event: TransitionEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget || event.propertyName !== 'transform') return
    if (swipeRef.current.phase === 'animating') finishAnimation(swipeRef.current.targetDelta, clamped)
  }

  const offsetPx = swipe.phase === 'idle' ? 0 : swipe.offsetPx
  const neighborDelta = swipe.phase === 'idle' ? 0 : swipe.neighbor
  const neighborPage = neighborDelta !== 0 ? pages[clamped + neighborDelta] : undefined
  const trackClass = swipe.phase === 'animating' ? `${css.swipeTrack} ${css.swipeTrackAnimating}` : css.swipeTrack
  const togglePeek = (): void => { setPeekKey(showPeek ? null : page.key) }
  const handleAnswer = (letter: string): void => { void answerDecision(letter) }
  const handleDrop = requests.drop === undefined ? undefined : (): void => { void dropCurrent() }

  return (
    <div
      className={css.otgDeck}
      data-on-the-go-deck=""
      data-otg-kind={page.kind}
      data-otg-swiping={swipe.phase !== 'idle' ? 'true' : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
    >
      {archived && <div className={css.archivedBanner} role="status">{t('otg.archived')}</div>}

      <div
        ref={viewportRef}
        className={css.swipeViewport}
        data-otg-swipe-viewport=""
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => { finishPointer(event, false) }}
        onPointerCancel={(event) => { finishPointer(event, true) }}
        onClickCapture={onClickCapture}
      >
        <div
          className={trackClass}
          data-otg-swipe-track=""
          style={{ transform: `translate3d(${offsetPx}px, 0, 0)` }}
          onTransitionEnd={onTrackTransitionEnd}
        >
          <div className={css.swipeSlide} data-otg-slide="active">
            <OnTheGoSlide
              page={page}
              preview={false}
              showPeek={showPeek}
              onTogglePeek={togglePeek}
              disabledActions={disabledActions}
              readAloudClient={readAloudClient}
              threadTitle={threadTitleOf?.(page.sessionId)}
              onOpenThread={onOpenThread}
              openFile={openFile}
              openExternalLink={openExternalLink}
              labels={labels}
              words={words}
              t={t}
              onAnswer={handleAnswer}
              onDictate={setDictating}
              onDrop={handleDrop}
            />
          </div>

          {neighborPage !== undefined && (
            <div
              className={neighborDelta < 0
                ? `${css.swipeSlide} ${css.swipeSlidePreview} ${css.swipeSlidePrev}`
                : `${css.swipeSlide} ${css.swipeSlidePreview} ${css.swipeSlideNext}`}
              data-otg-slide={neighborDelta < 0 ? 'prev' : 'next'}
              aria-hidden="true"
            >
              <OnTheGoSlide
                page={neighborPage}
                preview={true}
                showPeek={false}
                onTogglePeek={togglePeek}
                disabledActions={disabledActions}
                readAloudClient={readAloudClient}
                threadTitle={threadTitleOf?.(neighborPage.sessionId)}
                onOpenThread={onOpenThread}
                openFile={openFile}
                openExternalLink={openExternalLink}
                labels={labels}
                words={words}
                t={t}
                onAnswer={handleAnswer}
                onDictate={setDictating}
                onDrop={handleDrop}
              />
            </div>
          )}
        </div>
      </div>

      {toastBanner}

      <div className={css.pagerIndicator} aria-label={t('view.onTheGo')}>
        {pages.length > 1 && pages.length <= 9 && (
          <span className={css.pagerDots} aria-hidden="true">
            {pages.map((item, idx) => (
              <span key={item.key} className={idx === clamped ? `${css.pagerDot} ${css.pagerDotActive}` : css.pagerDot} />
            ))}
          </span>
        )}
        <span className={css.pagerCount}>{t('otg.pageOf', { current: clamped + 1, total: pages.length })}</span>
      </div>

      {dictating !== null && (
        <DictateOverlay
          target={dictating}
          requests={requests}
          t={t}
          onSubmit={submitDictation}
          onClose={() => { setDictating(null) }}
          startRecorder={props.startRecorder}
        />
      )}
    </div>
  )
}
