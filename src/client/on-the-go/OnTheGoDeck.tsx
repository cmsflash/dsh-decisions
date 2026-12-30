/** Shared paged On the Go topic deck with adaptive zero-scroll layout, animated swipe, and inline waveform dictation. */
import {
  useEffect, useMemo, useRef, useState, useSyncExternalStore,
  type AnimationEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactElement, type TransitionEvent,
} from 'react'
import { IconLoadingOutlineMedium, IconLoadingOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { decisionMarkdown, decisionText, entryMarkdown, joined, questionVisible } from '../../host/markdown.ts'
import { displaySummaryOf } from '../../host/text-summary.ts'
import type { DecisionItemId } from '../../host/types.ts'
import type { DecisionsActions } from '../contract.ts'
import {
  decisionOptionReadAloudKey, decisionReadAloudKey, READ_ALOUD_SOURCE,
  type ReadAloudClientLink, type ReadAloudPlaybackView, type ReadAloudStatus,
} from '../data/read-aloud.ts'
import { ItemDocument, ItemMarkdown, itemMarkdownLabels, ItemMarkdownScope } from '../shared/ItemMarkdown.tsx'
import { useReadAloudSupport } from '../shared/read-aloud.tsx'
import { browserTimeZone } from '../shared/timeZone.ts'
import { decisionWords } from '../shared/words.ts'
import { createBrowserDictationCues, type DictationAudioCues, type DictationCueKind, type PlayDictationCue } from './chime.ts'
import { ArchiveIcon, ChatIcon, CloseIcon, ContinuousPlayIcon, DetachedPersonIcon, FollowUpIcon, MicIcon, PauseIcon, PlayIcon, PlusQuestionIcon } from './icons.tsx'
import { formatElapsed, formatRelativeAge, shortOptionHint, type OnTheGoPage } from './model.ts'
import css from './on-the-go.module.css'
import { IDLE_WAVE_BARS, startBrowserRecorder, type ActiveRecorder, type StartRecorder } from './recorder.ts'
import {
  classifyMove, computeVelocity, CONTINUOUS_PLAY_DELAY_MS, decideSwipeTarget, prefersReducedMotion, rubberBandOffset,
  DISMISS_ENTER_MS, DISMISS_EXIT_MS, SWIPE_GAP_PX, SWIPE_SLOP_PX, SWIPE_SNAP_MS, type SwipeSample,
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
  readonly playCue?: PlayDictationCue | undefined
}

type DictationKind = 'custom' | 'followUp' | 'chat' | 'ask'

interface DictationTarget {
  readonly kind: DictationKind
}

interface InlineDictation {
  readonly target: DictationTarget
  readonly page: OnTheGoPage
  readonly phase: 'starting' | 'recording' | 'transcribing' | 'sending'
  readonly elapsed: number
  readonly bars: readonly number[]
}

function isThreadDictation(kind: DictationKind): boolean {
  return kind === 'chat' || kind === 'ask'
}

function pageRevision(page: OnTheGoPage): number | undefined {
  return page.kind === 'decision' || page.kind === 'decision-followup' ? page.item.revision : undefined
}

function agentReadAloudKey(page: Extract<OnTheGoPage, { readonly kind: 'agent' }>): string {
  return page.answerKey === undefined ? `agent:${page.sessionId}` : `agent:${page.answerKey}`
}

function agentPeekMarkdown(page: Extract<OnTheGoPage, { readonly kind: 'agent' }>, emptyAnswer: string): string {
  const sections: string[] = []
  if (page.question !== undefined) {
    sections.push(`**Q.** ${page.question === '' ? displaySummaryOf('') : page.question}`)
  }
  sections.push(`**A.**\n\n${page.answer ?? emptyAnswer}`)
  return joined(sections)
}

function slidePlaybackKey(page: OnTheGoPage): string | undefined {
  if (page.kind === 'decision') return decisionReadAloudKey(page.item.id)
  if (page.kind === 'agent') return page.answer === undefined ? undefined : agentReadAloudKey(page)
  return page.entry.answer === undefined ? undefined : decisionReadAloudKey(page.item.id, page.entry.index)
}

function findNextPlayableIndex(pages: readonly OnTheGoPage[], fromIndex: number): number {
  for (let i = fromIndex + 1; i < pages.length; i += 1) {
    if (slidePlaybackKey(pages[i]!) !== undefined) return i
  }
  return -1
}

type SwipeState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'dragging'; readonly offsetPx: number; readonly neighbor: -1 | 0 | 1; readonly neighborKey?: string | undefined }
  | {
    readonly phase: 'animating'
    readonly offsetPx: number
    readonly targetDelta: -1 | 0 | 1
    readonly targetKey: string | undefined
    readonly neighbor: -1 | 0 | 1
  }

interface DeckAnchor {
  readonly key: string | null
  readonly fallbackIndex: number
}

function resolveActiveIndex(pages: readonly OnTheGoPage[], anchor: DeckAnchor): number {
  if (pages.length === 0) return 0
  if (anchor.key !== null) {
    const found = pages.findIndex(item => item.key === anchor.key)
    if (found !== -1) return found
  }
  return Math.min(anchor.fallbackIndex, pages.length - 1)
}

type DismissalPhase = 'submitting' | 'exiting' | 'entering'
type DismissalKind = 'resolve' | 'archive'
type DismissalEnterFrom = 'right' | 'left' | 'empty'

interface DismissalVisual {
  readonly kind: DismissalKind
  readonly phase: DismissalPhase
  readonly letter?: string | undefined
}

interface DismissalBase {
  readonly kind: DismissalKind
  readonly page: OnTheGoPage
  readonly letter?: string | undefined
  readonly fromIndex: number
}

type DismissalState =
  | (DismissalBase & { readonly phase: 'submitting' | 'exiting' })
  | (DismissalBase & {
    readonly phase: 'entering'
    readonly nextPage: OnTheGoPage | undefined
    readonly nextIndex: number
    readonly enterFrom: DismissalEnterFrom
  })

function remainingAfterDismiss(pages: readonly OnTheGoPage[], dismissed: DismissalBase): readonly OnTheGoPage[] {
  return dismissed.kind === 'resolve'
    ? pages.filter(item => !item.key.startsWith(`${(dismissed.page as Extract<OnTheGoPage, { kind: 'decision' }>).item.id}:`))
    : pages.filter(item => item.key !== dismissed.page.key)
}

interface ActiveGesture {
  readonly pointerId: number
  readonly startX: number
  readonly startY: number
  readonly startControl: HTMLElement | null
  lock: 'pending' | 'horizontal' | 'vertical'
  readonly samples: SwipeSample[]
}

interface SuppressedClick {
  readonly until: number
  readonly control: HTMLElement | null
}

const NOOP_SUBSCRIBE = (): (() => void) => () => {}
const IDLE_PLAYBACK: ReadAloudPlaybackView = { activeMessageId: undefined, status: 'idle', truncated: false }
const GET_IDLE_PLAYBACK = () => IDLE_PLAYBACK
const GET_NO_CLIENT = () => undefined
const MAX_VELOCITY_SAMPLES = 8
const LONG_PRESS_MS = 420
const LONG_PRESS_CLICK_SUPPRESS_MS = 400
const METER_INTERVAL_MS = 65
const SWIPE_CLICK_SUPPRESS_MS = 400

type OptionAudioStatus = 'loading' | 'playing' | 'paused'

interface OptionAudioState {
  readonly letter: string
  readonly status: OptionAudioStatus
  readonly source: 'option' | 'core'
}

function optionAudioStateOf(
  client: ReadAloudClientLink | undefined,
  view: ReadAloudPlaybackView,
  itemId: DecisionItemId,
): OptionAudioState | null {
  if (client === undefined || (view.status !== 'playing' && view.status !== 'loading' && view.status !== 'paused')) return null
  const optionPrefix = client.sourceKey(READ_ALOUD_SOURCE, `${itemId}:option:`)
  if (view.activeMessageId !== undefined && view.activeMessageId.startsWith(optionPrefix)) {
    return { letter: view.activeMessageId.slice(optionPrefix.length), status: view.status, source: 'option' }
  }
  const coreKey = client.sourceKey(READ_ALOUD_SOURCE, decisionReadAloudKey(itemId))
  if (view.activeMessageId === coreKey && view.status !== 'paused' && view.partLabel !== undefined && view.partLabel.startsWith('option:')) {
    return { letter: view.partLabel.slice('option:'.length), status: view.status, source: 'core' }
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

function LiveWaveContent({ dictation, t }: {
  readonly dictation: InlineDictation
  readonly t: TranslateNS<'decisions'>
}): ReactElement {
  const busy = dictation.phase === 'transcribing' || dictation.phase === 'sending'
  return (
    <>
      {busy ? (
        <span className={css.recSpinner} aria-hidden="true">
          <IconLoadingOutlineRegular className={css.spinner} />
        </span>
      ) : (
        <span className={css.liveWave} data-otg-waveform="" aria-hidden="true">
          <span className={css.recDot} />
          {dictation.bars.map((level, idx) => (
            <span key={idx} className={css.liveWaveBar} style={{ transform: `scaleY(${level.toFixed(2)})` }} />
          ))}
        </span>
      )}
      <span className={css.recSub}>
        {busy ? t('otg.dictate.transcribing') : t('otg.dictate.tapToSend', { time: formatElapsed(dictation.elapsed) })}
      </span>
    </>
  )
}

function PlayControl({
  client, sessionId, partKey, variant, idleLabel, disabled, disabledLabel, dimmed, preview, leftCornerAction, cornerAction, onPlayTap, t,
}: {
  readonly client: ReadAloudClientLink | undefined
  readonly sessionId: SessionId
  readonly partKey: string
  readonly variant: 'bar' | 'orb'
  readonly idleLabel: string
  readonly disabled?: boolean | undefined
  readonly disabledLabel?: string | undefined
  readonly dimmed: boolean
  readonly preview: boolean
  readonly leftCornerAction?: ReactElement | undefined
  readonly cornerAction?: ReactElement | undefined
  readonly onPlayTap?: (() => void) | undefined
  readonly t: TranslateNS<'decisions'>
}): ReactElement {
  const store = client?.state(sessionId)
  const view = useSyncExternalStore(store ? store.subscribe : NOOP_SUBSCRIBE, store ? store.getSnapshot : GET_IDLE_PLAYBACK)
  const fullKey = client?.sourceKey(READ_ALOUD_SOURCE, partKey)
  const status: ReadAloudStatus = client !== undefined && view.activeMessageId === fullKey ? view.status : 'idle'
  const unavailable = dimmed || disabled === true || client === undefined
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
    onPlayTap?.()
    client!.toggleSource(sessionId, READ_ALOUD_SOURCE, partKey)
  }
  const icon = status === 'loading'
    ? (variant === 'orb'
      ? <IconLoadingOutlineMedium className={css.spinner} />
      : <IconLoadingOutlineRegular className={css.spinner} />)
    : status === 'playing' ? <PauseIcon /> : <PlayIcon />

  if (variant === 'orb') {
    return (
      <div className={dimmed ? `${css.orbStage} ${css.dimmed}` : css.orbStage}>
        {leftCornerAction}
        {cornerAction}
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
  continuousPlay, onToggleContinuousPlay, onSlideInteract,
  threadTitle, onOpenThread, openFile, openExternalLink, labels, words, t, onAnswer,
  dictation, onStartDictation, onStopDictation, onCancelDictation, onDrop, dismissal,
}: {
  readonly page: OnTheGoPage
  readonly preview: boolean
  readonly showPeek: boolean
  readonly onTogglePeek: () => void
  readonly disabledActions: boolean
  readonly readAloudClient: ReadAloudClientLink | undefined
  readonly continuousPlay: boolean
  readonly onToggleContinuousPlay: () => void
  readonly onSlideInteract: () => void
  readonly threadTitle: string | undefined
  readonly onOpenThread: ((sessionId: SessionId) => void) | undefined
  readonly openFile: ((sessionId: SessionId, path: string, options?: { line?: number }) => void) | undefined
  readonly openExternalLink: (url: string) => void
  readonly labels: ReturnType<typeof itemMarkdownLabels>
  readonly words: ReturnType<typeof decisionWords>
  readonly t: TranslateNS<'decisions'>
  readonly onAnswer: (letter: string) => void
  readonly dictation: InlineDictation | null
  readonly onStartDictation: (target: DictationTarget) => void
  readonly onStopDictation: () => void
  readonly onCancelDictation: () => void
  readonly onDrop?: (() => void) | undefined
  readonly dismissal?: DismissalVisual | undefined
}): ReactElement {
  const playbackStore = readAloudClient?.state(page.sessionId)
  const playbackView = useSyncExternalStore(
    playbackStore ? playbackStore.subscribe : NOOP_SUBSCRIBE,
    playbackStore ? playbackStore.getSnapshot : GET_IDLE_PLAYBACK,
  )
  const optionAudio = page.kind === 'decision' ? optionAudioStateOf(readAloudClient, playbackView, page.item.id) : null
  const followUpCount = page.kind === 'decision' ? page.item.followUps.filter(questionVisible).length : 0

  const longPressTimerRef = useRef<number | undefined>(undefined)
  const longPressOriginRef = useRef<{ readonly x: number; readonly y: number } | null>(null)
  const longPressedLetterRef = useRef<string | null>(null)
  const longPressClearTimerRef = useRef<number | undefined>(undefined)

  const clearLongPressSuppression = (): void => {
    window.clearTimeout(longPressClearTimerRef.current)
    longPressClearTimerRef.current = undefined
    longPressedLetterRef.current = null
  }

  const cancelLongPress = (): void => {
    window.clearTimeout(longPressTimerRef.current)
    longPressTimerRef.current = undefined
    longPressOriginRef.current = null
  }

  const releaseLongPress = (): void => {
    cancelLongPress()
    if (longPressedLetterRef.current === null) return
    window.clearTimeout(longPressClearTimerRef.current)
    longPressClearTimerRef.current = window.setTimeout(() => {
      longPressedLetterRef.current = null
      longPressClearTimerRef.current = undefined
    }, LONG_PRESS_CLICK_SUPPRESS_MS)
  }

  useEffect(() => {
    cancelLongPress()
    clearLongPressSuppression()
    return () => {
      window.clearTimeout(longPressTimerRef.current)
      window.clearTimeout(longPressClearTimerRef.current)
    }
  }, [page.key])

  const activeDictation = !preview && dictation !== null && dictation.page.key === page.key ? dictation : null
  const isRecording = activeDictation !== null
  const recordingKind = activeDictation?.target.kind ?? null
  const recordingBusy = activeDictation !== null && (activeDictation.phase === 'transcribing' || activeDictation.phase === 'sending')
  const isExiting = !preview && dismissal?.phase === 'exiting'
  const isResolveExiting = isExiting && dismissal.kind === 'resolve'
  const isSubmitting = !preview && dismissal?.phase === 'submitting'
  const isDismissing = isSubmitting || isExiting

  const startOptionLongPress = (itemId: DecisionItemId, letter: string, event: PointerEvent<HTMLButtonElement>): void => {
    clearLongPressSuppression()
    if (preview || isRecording || readAloudClient === undefined) return
    cancelLongPress()
    longPressOriginRef.current = { x: event.clientX, y: event.clientY }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = undefined
      longPressOriginRef.current = null
      longPressedLetterRef.current = letter
      onSlideInteract()
      const optionKey = decisionOptionReadAloudKey(itemId, letter)
      const latest = optionAudioStateOf(readAloudClient, readAloudClient.state(page.sessionId).getSnapshot(), itemId)
      if (latest !== null && latest.source === 'option' && latest.letter === letter) {
        readAloudClient.stopSource(page.sessionId, READ_ALOUD_SOURCE, optionKey)
      } else {
        readAloudClient.toggleSource(page.sessionId, READ_ALOUD_SOURCE, optionKey)
      }
    }, LONG_PRESS_MS)
  }

  const handleOptionClick = (itemId: DecisionItemId, letter: string): void => {
    if (longPressedLetterRef.current === letter) {
      clearLongPressSuppression()
      return
    }
    if (readAloudClient !== undefined) {
      const latest = optionAudioStateOf(readAloudClient, readAloudClient.state(page.sessionId).getSnapshot(), itemId)
      if (latest !== null && latest.source === 'option' && latest.letter === letter) {
        onSlideInteract()
        const optionKey = decisionOptionReadAloudKey(itemId, letter)
        if (latest.status === 'loading') readAloudClient.stopSource(page.sessionId, READ_ALOUD_SOURCE, optionKey)
        else readAloudClient.toggleSource(page.sessionId, READ_ALOUD_SOURCE, optionKey)
        return
      }
    }
    onAnswer(letter)
  }

  const moveOptionLongPress = (event: PointerEvent<HTMLButtonElement>): void => {
    const origin = longPressOriginRef.current
    if (origin === null) return
    if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) >= SWIPE_SLOP_PX) cancelLongPress()
  }

  const agentAge = page.kind === 'agent' ? formatRelativeAge(page.sortAt, Date.now()) : ''
  const kindLabel = page.kind === 'agent'
    ? (agentAge === '' ? page.label : `${page.label} · ${agentAge}`)
    : page.kind === 'decision'
    ? t('otg.kind.decision', { label: page.label })
    : page.kind === 'decision-followup'
      ? t('otg.kind.decisionFollowUp', { label: page.label })
      : page.kind === 'qa-root'
        ? t('otg.kind.qaRoot', { label: page.label })
        : t('otg.kind.qaFollowUp', { label: page.label })

  const interactiveDisabled = disabledActions || isRecording
  const canDrop = onDrop !== undefined && (
    page.kind === 'decision-followup'
    || page.kind === 'qa-followup'
    || (page.kind === 'qa-root' && page.entry.answer !== undefined)
  )
  const dropLabel = page.kind === 'qa-root' ? t('otg.dropAnswer') : t('otg.drop')
  const dropControl = canDrop ? (
    <button
      type="button"
      className={css.dropBtn}
      disabled={interactiveDisabled}
      tabIndex={preview ? -1 : undefined}
      aria-label={dropLabel}
      title={dropLabel}
      data-otg-action={preview ? undefined : 'drop'}
      onClick={onDrop}
    >
      <span className={css.dropIcon}><ArchiveIcon /></span>
    </button>
  ) : undefined
  const continuousLabel = continuousPlay ? t('otg.continuousPlayOn') : t('otg.continuousPlayOff')
  const continuousBtnClass = [
    css.continuousBtn,
    page.kind === 'decision' ? css.continuousBarBtn : css.continuousOrbBtn,
    continuousPlay ? css.continuousBtnActive : '',
  ].filter(Boolean).join(' ')
  const continuousControl = (
    <button
      type="button"
      className={continuousBtnClass}
      disabled={readAloudClient === undefined || isRecording || isDismissing}
      tabIndex={preview ? -1 : undefined}
      aria-label={continuousLabel}
      aria-pressed={continuousPlay}
      title={continuousLabel}
      data-otg-action={preview ? undefined : 'continuous-play'}
      data-otg-continuous={continuousPlay ? 'true' : 'false'}
      onClick={onToggleContinuousPlay}
    >
      <span className={page.kind === 'decision' ? css.iconMd : css.dropIcon}><ContinuousPlayIcon /></span>
    </button>
  )
  const openFileForSession = openFile === undefined ? undefined : (path: string, options?: { line?: number }): void => {
    openFile(page.sessionId, path, options)
  }

  const fullMarkdown = !preview && showPeek
    ? page.kind === 'decision'
      ? decisionText(decisionMarkdown(page.item, page.label, words))
      : page.kind === 'agent'
        ? agentPeekMarkdown(page, t('otg.agentNoAnswer'))
      : (() => {
          const rendered = entryMarkdown(page.entry, page.label, words)
          return joined([rendered.question, rendered.answer])
        })()
    : null

  const renderVoiceRow = ({
    tall, leftLabel, leftTarget, rightLabel, rightAction, rightIcon, rightTarget,
  }: {
    readonly tall: boolean
    readonly leftLabel: string
    readonly leftTarget: DictationTarget
    readonly rightLabel: string
    readonly rightAction: 'chat' | 'ask'
    readonly rightIcon: ReactElement
    readonly rightTarget: DictationTarget
  }): ReactElement => {
    const baseBtn = tall ? `${css.voiceBtn} ${css.voiceBtnTall}` : css.voiceBtn
    const iconCls = tall ? css.iconMd : css.iconSm
    if (recordingKind === 'custom') {
      return (
        <div className={css.voiceRow}>
          <button
            type="button"
            className={`${css.voiceBtn} ${css.voiceBtnCancelFull}`}
            disabled={recordingBusy}
            data-otg-action="cancel-dictation"
            onClick={onCancelDictation}
          >
            <span className={css.iconSm}><CloseIcon /></span>
            <span className={css.btnText}>{t('otg.dictate.cancelRecording')}</span>
          </button>
        </div>
      )
    }

    const leftActive = recordingKind === 'followUp'
    const rightActive = recordingKind === 'chat' || recordingKind === 'ask'

    return (
      <div className={css.voiceRow}>
        {rightActive ? (
          <button
            type="button"
            className={`${baseBtn} ${css.voiceBtnCancel}`}
            disabled={recordingBusy}
            data-otg-action="cancel-dictation"
            onClick={onCancelDictation}
          >
            <span className={iconCls}><CloseIcon /></span>
            <span className={css.btnText}>{t('otg.dictate.cancel')}</span>
          </button>
        ) : leftActive ? (
          <button
            type="button"
            className={`${baseBtn} ${css.voiceBtnRecording}`}
            disabled={activeDictation!.phase !== 'recording'}
            data-otg-action="follow-up"
            data-otg-recording="true"
            onClick={onStopDictation}
          >
            <LiveWaveContent dictation={activeDictation!} t={t} />
          </button>
        ) : (
          <button
            type="button"
            className={baseBtn}
            disabled={disabledActions}
            tabIndex={preview ? -1 : undefined}
            data-otg-action={preview ? undefined : 'follow-up'}
            onClick={() => { onStartDictation(leftTarget) }}
          >
            <span className={iconCls}><FollowUpIcon /></span>
            <span className={css.btnText}>{leftLabel}</span>
          </button>
        )}

        {leftActive ? (
          <button
            type="button"
            className={`${baseBtn} ${css.voiceBtnCancel}`}
            disabled={recordingBusy}
            data-otg-action="cancel-dictation"
            onClick={onCancelDictation}
          >
            <span className={iconCls}><CloseIcon /></span>
            <span className={css.btnText}>{t('otg.dictate.cancel')}</span>
          </button>
        ) : rightActive ? (
          <button
            type="button"
            className={`${baseBtn} ${css.voiceBtnRecording}`}
            disabled={activeDictation!.phase !== 'recording'}
            data-otg-action={rightAction}
            data-otg-recording="true"
            onClick={onStopDictation}
          >
            <LiveWaveContent dictation={activeDictation!} t={t} />
          </button>
        ) : (
          <button
            type="button"
            className={`${baseBtn} ${css.voiceBtnPrimary}`}
            disabled={disabledActions}
            tabIndex={preview ? -1 : undefined}
            data-otg-action={preview ? undefined : rightAction}
            onClick={() => { onStartDictation(rightTarget) }}
          >
            <span className={iconCls}>{rightIcon}</span>
            <span className={css.btnText}>{rightLabel}</span>
          </button>
        )}
      </div>
    )
  }

  return (
    <div className={css.slideInner} data-otg-slide-kind={page.kind} data-otg-slide-committing={isResolveExiting ? 'true' : undefined}>
      <div className={isRecording ? `${css.metaBar} ${css.dimmed}` : css.metaBar}>
        <div className={css.badgeGroup}>
          <span
            className={
              (page.kind === 'decision' && page.item.urgency?.tier === 'now') || (page.kind === 'agent' && page.errorType !== undefined)
                ? `${css.kindBadge} ${css.urgentBadge}`
                : page.kind === 'agent' && page.running
                  ? `${css.kindBadge} ${css.agentRunningBadge}`
                  : css.kindBadge
            }
          >
            {page.kind === 'agent' && (
              <span className={page.running ? `${css.agentStatusDot} ${css.agentStatusDotRun}` : css.agentStatusDot} aria-hidden="true" />
            )}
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
              disabled={isRecording}
              tabIndex={preview ? -1 : undefined}
              onClick={() => { onSlideInteract(); onOpenThread(page.sessionId) }}
              aria-label={`${t('otg.openThread')}: ${threadTitle}`}
            >
              <span className={css.threadJumpPill}>
                {page.kind === 'agent' && page.detached && (
                  <span className={css.detachedPillIcon} aria-label={t('otg.agentDetached')}><DetachedPersonIcon /></span>
                )}
                <span className={css.threadJumpText}>{threadTitle}</span>
                <span className={css.threadJumpArrow} aria-hidden="true">↗</span>
              </span>
            </button>
          )}
        </div>
        <div className={css.metaActions}>
          <button
            type="button"
            className={css.peekBtn}
            disabled={isRecording}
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

            <div className={isRecording ? `${css.playSlot} ${css.dimmed}` : css.playSlot}>
              {continuousControl}
              <PlayControl
                client={readAloudClient}
                sessionId={page.sessionId}
                partKey={decisionReadAloudKey(page.item.id)}
                variant="bar"
                idleLabel={t('otg.playDecision')}
                dimmed={isRecording}
                preview={preview}
                onPlayTap={onSlideInteract}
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
                const isChosen = isDismissing && dismissal!.letter === option.letter
                const isChosenExiting = isResolveExiting && isChosen
                const isSubmittingTile = isSubmitting && isChosen
                const isFadedTile = isResolveExiting && !isChosen
                const optionState = optionAudio !== null && optionAudio.source === 'option' && optionAudio.letter === option.letter
                  ? optionAudio.status
                  : 'idle'
                const isCoreSpeaking = optionAudio !== null && optionAudio.source === 'core' && optionAudio.letter === option.letter
                const isSpeaking = optionState === 'playing' || optionState === 'loading' || isCoreSpeaking
                const isPaused = optionState === 'paused'
                const isOptionAudio = optionState !== 'idle'
                const tileClasses = [
                  css.letterTile,
                  isRec ? css.letterTileRec : '',
                  isSpeaking ? css.letterTileSpeaking : '',
                  isPaused ? css.letterTilePaused : '',
                  isSubmittingTile ? css.letterTileSubmitting : '',
                  isChosenExiting ? css.letterTileChosen : '',
                  isFadedTile ? css.letterTileFadeOut : '',
                  isRecording ? css.dimmed : '',
                ].filter(Boolean).join(' ')
                const optionAriaLabel = optionState === 'playing'
                  ? t('otg.optionPause', { letter: option.letter })
                  : optionState === 'paused'
                    ? t('otg.optionResume', { letter: option.letter })
                    : optionState === 'loading'
                      ? t('otg.optionLoading', { letter: option.letter })
                      : undefined
                return (
                  <button
                    key={option.letter}
                    type="button"
                    className={tileClasses}
                    disabled={interactiveDisabled}
                    tabIndex={preview ? -1 : undefined}
                    aria-label={optionAriaLabel}
                    data-otg-option={preview ? undefined : option.letter}
                    data-otg-option-speaking={isSpeaking && !preview ? 'true' : undefined}
                    data-otg-option-chosen={isChosenExiting ? 'true' : undefined}
                    data-otg-option-audio={isOptionAudio && !preview ? optionState : undefined}
                    onPointerDown={(event) => { startOptionLongPress(page.item.id, option.letter, event) }}
                    onPointerMove={moveOptionLongPress}
                    onPointerUp={releaseLongPress}
                    onPointerCancel={releaseLongPress}
                    onContextMenu={(event) => { if (readAloudClient !== undefined) event.preventDefault() }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') clearLongPressSuppression()
                    }}
                    onClick={() => { handleOptionClick(page.item.id, option.letter) }}
                  >
                    {isRec && <span className={css.recTag}>{t('otg.recommended')}</span>}
                    {isSpeaking && (
                      <span className={css.speakingBars} aria-label={t('otg.optionPlaying', { letter: option.letter })}>
                        <span /><span /><span />
                      </span>
                    )}
                    <span className={css.letterBadge} data-otg-option-glyph={isOptionAudio ? optionState : 'letter'}>
                      <span
                        className={isOptionAudio ? `${css.bigLetter} ${css.letterGlyphHidden}` : css.bigLetter}
                        aria-hidden={isOptionAudio ? 'true' : undefined}
                      >
                        {option.letter}
                      </span>
                      <span
                        className={isOptionAudio ? `${css.transportGlyph} ${css.transportGlyphVisible}` : css.transportGlyph}
                        aria-hidden="true"
                      >
                        {isOptionAudio && (
                          <span
                            key={optionState}
                            className={isPaused
                              ? `${css.transportCircle} ${css.transportCirclePaused}`
                              : `${css.transportCircle} ${css.transportCirclePlaying}`}
                          >
                            {optionState === 'loading'
                              ? <span className={css.transportSpinner}><IconLoadingOutlineRegular className={css.spinner} /></span>
                              : optionState === 'playing'
                                ? <span className={css.transportIcon}><PauseIcon /></span>
                                : <span className={`${css.transportIcon} ${css.transportIconPlay}`}><PlayIcon /></span>}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className={css.tileHint}>{shortOptionHint(option.text)}</span>
                  </button>
                )
              })}
              {recordingKind === 'custom' ? (
                <button
                  type="button"
                  className={`${css.letterTile} ${css.customTile} ${css.letterTileRecording}`}
                  disabled={activeDictation!.phase !== 'recording'}
                  data-otg-action="custom"
                  data-otg-recording="true"
                  onClick={onStopDictation}
                >
                  <LiveWaveContent dictation={activeDictation!} t={t} />
                </button>
              ) : (
                (() => {
                  const isCustomChosen = isDismissing && dismissal!.letter === undefined
                  const isCustomChosenExiting = isResolveExiting && isCustomChosen
                  const isCustomFaded = isResolveExiting && !isCustomChosen
                  const customClasses = [
                    css.letterTile,
                    css.customTile,
                    isCustomChosenExiting ? css.letterTileChosen : '',
                    isCustomFaded ? css.letterTileFadeOut : '',
                    isRecording ? css.dimmed : '',
                  ].filter(Boolean).join(' ')
                  return (
                    <button
                      type="button"
                      className={customClasses}
                      disabled={interactiveDisabled}
                      tabIndex={preview ? -1 : undefined}
                      data-otg-action={preview ? undefined : 'custom'}
                      data-otg-option-chosen={isCustomChosenExiting ? 'true' : undefined}
                      onClick={() => { onStartDictation({ kind: 'custom' }) }}
                    >
                      <span className={css.iconMd}><MicIcon /></span>
                      <span className={css.tileHint}>{t('otg.customOption')}</span>
                    </button>
                  )
                })()
              )}
            </div>

            {renderVoiceRow({
              tall: false,
              leftLabel: t('otg.followUp'),
              leftTarget: { kind: 'followUp' },
              rightLabel: t('otg.dictateChat'),
              rightAction: 'chat',
              rightIcon: <ChatIcon />,
              rightTarget: { kind: 'chat' },
            })}
          </div>
        ) : page.kind === 'agent' ? (
          <div className={css.orbBody}>
            <h2 className={`${css.heroSummary} ${css.heroCentered}`} data-otg-summary={preview ? undefined : ''}>{page.summary}</h2>

            <PlayControl
              client={readAloudClient}
              sessionId={page.sessionId}
              partKey={agentReadAloudKey(page)}
              variant="orb"
              idleLabel={page.errorType ?? t('otg.playAgent')}
              disabled={page.answer === undefined}
              disabledLabel={t('otg.waitingAnswer')}
              dimmed={isRecording}
              preview={preview}
              leftCornerAction={continuousControl}
              onPlayTap={onSlideInteract}
              t={t}
            />

            <div className={css.voiceRow}>
              {recordingKind === 'chat' ? (
                <>
                  <button
                    type="button"
                    className={`${css.voiceBtn} ${css.voiceBtnTall} ${css.voiceBtnCancel}`}
                    disabled={recordingBusy}
                    data-otg-action="cancel-dictation"
                    onClick={onCancelDictation}
                  >
                    <span className={css.iconMd}><CloseIcon /></span>
                    <span className={css.btnText}>{t('otg.dictate.cancel')}</span>
                  </button>
                  <button
                    type="button"
                    className={`${css.voiceBtn} ${css.voiceBtnTall} ${css.voiceBtnRecording}`}
                    disabled={activeDictation!.phase !== 'recording'}
                    data-otg-action="chat"
                    data-otg-recording="true"
                    onClick={onStopDictation}
                  >
                    <LiveWaveContent dictation={activeDictation!} t={t} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={`${css.voiceBtn} ${css.voiceBtnTall} ${css.voiceBtnPrimary} ${css.voiceBtnFull}`}
                  disabled={disabledActions}
                  tabIndex={preview ? -1 : undefined}
                  data-otg-action={preview ? undefined : 'chat'}
                  onClick={() => { onStartDictation({ kind: 'chat' }) }}
                >
                  <span className={css.iconMd}><ChatIcon /></span>
                  <span className={css.btnText}>{t('otg.dictateChat')}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className={css.orbBody}>
            <h2 className={`${css.heroSummary} ${css.heroCentered}`} data-otg-summary={preview ? undefined : ''}>{page.summary}</h2>

            <PlayControl
              client={readAloudClient}
              sessionId={page.sessionId}
              partKey={decisionReadAloudKey(page.item.id, page.entry.index)}
              variant="orb"
              idleLabel={page.kind === 'decision-followup' ? t('otg.playFollowUp') : t('otg.playQa')}
              disabled={page.entry.answer === undefined}
              disabledLabel={t('otg.waitingAnswer')}
              dimmed={isRecording}
              preview={preview}
              leftCornerAction={continuousControl}
              cornerAction={dropControl}
              onPlayTap={onSlideInteract}
              t={t}
            />

            {renderVoiceRow({
              tall: true,
              leftLabel: page.kind === 'decision-followup' ? t('otg.moreFollowUp') : t('otg.followUp'),
              leftTarget: { kind: 'followUp' },
              rightLabel: page.kind === 'decision-followup' ? t('otg.dictateAgent') : t('otg.separateQuestion'),
              rightAction: page.kind === 'decision-followup' ? 'chat' : 'ask',
              rightIcon: page.kind === 'decision-followup' ? <ChatIcon /> : <PlusQuestionIcon />,
              rightTarget: { kind: page.kind === 'decision-followup' ? 'chat' : 'ask' },
            })}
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
 * Render one unified On the Go topic page at a time with adaptive layout, animated swipe paging, read-aloud, and inline live-waveform dictation.
 */
export function OnTheGoDeck(props: OnTheGoDeckProps): ReactElement {
  const { pages, from, requests, t, emptyMessage, archived = false, threadTitleOf, onOpenThread, openFile, openExternalLink } = props
  const [anchor, setAnchor] = useState<DeckAnchor>(() => ({ key: pages[0]?.key ?? null, fallbackIndex: 0 }))
  const [peekKey, setPeekKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dictation, setDictationState] = useState<InlineDictation | null>(null)
  const [swipe, setSwipeState] = useState<SwipeState>({ phase: 'idle' })
  const [dismissal, setDismissalState] = useState<DismissalState | null>(null)
  const [continuousPlay, setContinuousPlayState] = useState(false)

  const viewportRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<readonly OnTheGoPage[]>(pages)
  pagesRef.current = pages
  const gestureRef = useRef<ActiveGesture | null>(null)
  const swipeRef = useRef<SwipeState>(swipe)
  const dismissalRef = useRef<DismissalState | null>(dismissal)
  const suppressClickRef = useRef<SuppressedClick | null>(null)
  const peekKeyRef = useRef<string | null>(peekKey)
  peekKeyRef.current = peekKey
  const continuousPlayRef = useRef(continuousPlay)
  const continuousTimerRef = useRef<number | null>(null)
  const pendingAutoPlayKeyRef = useRef<string | null>(null)
  const snapTimerRef = useRef<number | null>(null)
  const resolveTimerRef = useRef<number | null>(null)
  const rafRef = useRef<number | null>(null)

  const dictationRef = useRef<InlineDictation | null>(dictation)
  const recorderRef = useRef<ActiveRecorder | null>(null)
  const cuesRef = useRef<DictationAudioCues | null>(null)
  const dictateGenRef = useRef(0)
  const dictateClockRef = useRef<number | undefined>(undefined)
  const dictateMeterRef = useRef<number | undefined>(undefined)

  const primeCues = (): void => {
    if (props.playCue !== undefined) return
    cuesRef.current ??= createBrowserDictationCues()
    cuesRef.current.prime()
  }

  const emitCue = (kind: DictationCueKind): void => {
    if (props.playCue !== undefined) {
      props.playCue(kind)
      return
    }
    cuesRef.current ??= createBrowserDictationCues()
    cuesRef.current.play(kind)
  }

  const setSwipe = (next: SwipeState): void => {
    swipeRef.current = next
    setSwipeState(next)
  }

  const setDismissal = (next: DismissalState | null): void => {
    dismissalRef.current = next
    setDismissalState(next)
  }

  const setDictation = (next: InlineDictation | null | ((prev: InlineDictation | null) => InlineDictation | null)): void => {
    const resolved = typeof next === 'function' ? next(dictationRef.current) : next
    dictationRef.current = resolved
    setDictationState(resolved)
  }

  const clearTimers = (): void => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current)
      snapTimerRef.current = null
    }
    if (resolveTimerRef.current !== null) {
      window.clearTimeout(resolveTimerRef.current)
      resolveTimerRef.current = null
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }

  const stopDictationTimers = (): void => {
    window.clearInterval(dictateClockRef.current)
    dictateClockRef.current = undefined
    window.clearInterval(dictateMeterRef.current)
    dictateMeterRef.current = undefined
  }

  const cancelDictation = (): void => {
    dictateGenRef.current += 1
    stopDictationTimers()
    recorderRef.current?.cancel()
    recorderRef.current = null
    setDictation(null)
  }

  const cancelContinuousAdvance = (): void => {
    if (continuousTimerRef.current !== null) {
      window.clearTimeout(continuousTimerRef.current)
      continuousTimerRef.current = null
    }
    pendingAutoPlayKeyRef.current = null
  }

  const toggleContinuousPlay = (): void => {
    const next = !continuousPlayRef.current
    continuousPlayRef.current = next
    setContinuousPlayState(next)
    if (!next) cancelContinuousAdvance()
  }

  useEffect(() => () => {
    clearTimers()
    cancelContinuousAdvance()
    dictateGenRef.current += 1
    stopDictationTimers()
    recorderRef.current?.cancel()
    recorderRef.current = null
    cuesRef.current?.dispose()
    cuesRef.current = null
  }, [])

  const readAloudSupport = useReadAloudSupport()
  const readAloudClient = useSyncExternalStore(
    readAloudSupport ? readAloudSupport.client.subscribe : NOOP_SUBSCRIBE,
    readAloudSupport ? readAloudSupport.client.getSnapshot : GET_NO_CLIENT,
  )
  const readAloudClientRef = useRef<ReadAloudClientLink | undefined>(readAloudClient)
  readAloudClientRef.current = readAloudClient

  const previousPagesRef = useRef<ReadonlyMap<string, OnTheGoPage>>(new Map())
  useEffect(() => {
    const previous = previousPagesRef.current
    const current = new Map(pages.map(page => [page.key, page]))
    for (const [key, removed] of previous) {
      if (current.has(key)) continue
      if (removed.kind === 'decision') {
        readAloudSupport?.stopItem(removed.sessionId, removed.item.id, removed.item.followUps.map(entry => entry.index))
      } else if (removed.kind === 'agent') {
        readAloudSupport?.stopKey?.(removed.sessionId, agentReadAloudKey(removed))
      } else {
        readAloudSupport?.stopEntry(removed.sessionId, removed.item.id, removed.entry.index)
      }
    }
    previousPagesRef.current = current
  }, [pages, readAloudSupport])

  const clamped = resolveActiveIndex(pages, anchor)
  const anchoredPage = pages[clamped]
  const liveDictationPage = dictation === null ? undefined : pages.find(item => item.key === dictation.page.key)
  const activePage = dismissal !== null
    ? (dismissal.phase === 'entering' ? dismissal.nextPage : dismissal.page)
    : dictation !== null && isThreadDictation(dictation.target.kind)
      ? liveDictationPage ?? dictation.page
      : anchoredPage
  const clampedRef = useRef(clamped)
  clampedRef.current = clamped
  const activePageRef = useRef<OnTheGoPage | undefined>(activePage)
  activePageRef.current = activePage

  useEffect(() => {
    const nextKey = anchoredPage?.key ?? null
    if (anchor.key !== nextKey || anchor.fallbackIndex !== clamped) {
      setAnchor({ key: nextKey, fallbackIndex: clamped })
    }
  }, [anchor.key, anchor.fallbackIndex, clamped, anchoredPage?.key])

  useEffect(() => {
    if (pages.length < 2 && swipeRef.current.phase !== 'idle') {
      clearTimers()
      setSwipe({ phase: 'idle' })
    }
  }, [pages.length])

  const prevPageKeyRef = useRef<string | undefined>(activePage?.key)
  useEffect(() => {
    const current = dictationRef.current
    const prevKey = prevPageKeyRef.current
    prevPageKeyRef.current = activePage?.key
    if (current !== null && current.phase !== 'sending' && !isThreadDictation(current.target.kind)) {
      const live = pages.find(item => item.key === current.page.key)
      if (live === undefined) {
        cancelDictation()
        setError(t('otg.dictate.itemClosed', { label: current.page.label }))
        return
      }
      if (pageRevision(live) !== pageRevision(current.page)) {
        cancelDictation()
        setError(t('otg.dictate.itemRevised', { label: current.page.label }))
        return
      }
    }
    if (prevKey !== activePage?.key) {
      setError(null)
      cancelContinuousAdvance()
    }
  }, [pages, activePage?.key, t])

  const labels = useMemo(() => itemMarkdownLabels({
    copy: t('decisions.markdown.copy'), copied: t('decisions.markdown.copied'), code: t('decisions.markdown.code'),
    wrap: t('decisions.markdown.wrap'), unwrap: t('decisions.markdown.unwrap'), footnotes: t('decisions.markdown.footnotes'),
  }), [t])
  const words = useMemo(() => decisionWords(t), [t])

  const pauseLeavingSlideAudio = (): void => {
    readAloudSupport?.pauseAll?.(activePageRef.current!.sessionId)
  }

  const finishAnimation = (commitDelta: -1 | 0 | 1, fromIndex: number, targetKey?: string): void => {
    clearTimers()
    let landedPage: OnTheGoPage | undefined
    if (commitDelta !== 0) {
      pauseLeavingSlideAudio()
      setPeekKey(null)
      const latest = pagesRef.current
      const byKey = latest.findIndex(item => item.key === targetKey)
      const nextIndex = byKey !== -1 ? byKey : Math.max(0, Math.min(fromIndex + commitDelta, latest.length - 1))
      landedPage = latest[nextIndex]!
      setAnchor({ key: landedPage.key, fallbackIndex: nextIndex })
    }
    setSwipe({ phase: 'idle' })
    const pendingKey = pendingAutoPlayKeyRef.current
    pendingAutoPlayKeyRef.current = null
    if (landedPage !== undefined && pendingKey === landedPage.key) {
      const client = readAloudClientRef.current
      const partKey = slidePlaybackKey(landedPage)
      if (client !== undefined && partKey !== undefined) {
        client.toggleSource(landedPage.sessionId, READ_ALOUD_SOURCE, partKey)
      }
    }
  }

  const finishDismissal = (nextIndex: number): void => {
    clearTimers()
    setPeekKey(null)
    setDismissal(null)
    setAnchor({ key: null, fallbackIndex: nextIndex })
  }

  const beginDismissalEnter = (current: Extract<DismissalState, { phase: 'submitting' | 'exiting' }>): void => {
    clearTimers()
    const remaining = remainingAfterDismiss(pagesRef.current, current)
    const enterFrom: DismissalEnterFrom = remaining.length === 0
      ? 'empty'
      : current.fromIndex < remaining.length
        ? 'right'
        : 'left'
    const nextIndex = remaining.length === 0 ? 0 : Math.min(current.fromIndex, remaining.length - 1)
    const nextPage = remaining[nextIndex]
    setDismissal({
      ...current,
      phase: 'entering',
      nextPage,
      nextIndex,
      enterFrom,
    })
    snapTimerRef.current = window.setTimeout(() => { finishDismissal(nextIndex) }, DISMISS_ENTER_MS + 60)
  }

  const startSnap = (targetDelta: -1 | 0 | 1, fallbackNeighbor: -1 | 0 | 1, width: number, explicitTargetKey?: string): void => {
    clearTimers()
    const currentIndex = clampedRef.current
    const targetKey = explicitTargetKey ?? (targetDelta === 0 ? undefined : pagesRef.current[currentIndex + targetDelta]?.key)
    if (width <= 0 || prefersReducedMotion()) {
      finishAnimation(targetDelta, currentIndex, targetKey)
      return
    }
    if (targetDelta !== 0) pauseLeavingSlideAudio()
    const travel = width + SWIPE_GAP_PX
    const offsetPx = targetDelta === 1 ? -travel : targetDelta === -1 ? travel : 0
    const neighbor = targetDelta !== 0 ? targetDelta : fallbackNeighbor
    setSwipe({ phase: 'animating', offsetPx, targetDelta, targetKey, neighbor })
    snapTimerRef.current = window.setTimeout(() => { finishAnimation(targetDelta, currentIndex, targetKey) }, SWIPE_SNAP_MS + 60)
  }

  const triggerContinuousAdvance = (): void => {
    continuousTimerRef.current = null
    const currentPages = pagesRef.current
    const currentIndex = clampedRef.current
    const nextIndex = findNextPlayableIndex(currentPages, currentIndex)
    if (nextIndex === -1) return
    const targetPage = currentPages[nextIndex]!
    pendingAutoPlayKeyRef.current = targetPage.key
    const width = viewportRef.current!.getBoundingClientRect().width
    if (width <= 0 || prefersReducedMotion()) {
      finishAnimation(1, currentIndex, targetPage.key)
      return
    }
    clearTimers()
    setSwipe({ phase: 'dragging', offsetPx: 0, neighbor: 1, neighborKey: targetPage.key })
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null
      startSnap(1, 1, width, targetPage.key)
    })
  }

  useEffect(() => {
    if (readAloudClient?.onEnded === undefined) return
    return readAloudClient.onEnded((event) => {
      if (!continuousPlayRef.current) return
      if (dictationRef.current !== null || dismissalRef.current !== null || peekKeyRef.current !== null || swipeRef.current.phase !== 'idle') return
      const current = activePageRef.current
      if (current === undefined || current.sessionId !== event.sessionId) return
      const partKey = slidePlaybackKey(current)
      if (partKey === undefined || readAloudClient.sourceKey(READ_ALOUD_SOURCE, partKey) !== event.key) return
      if (findNextPlayableIndex(pagesRef.current, clampedRef.current) === -1) return
      cancelContinuousAdvance()
      continuousTimerRef.current = window.setTimeout(() => {
        triggerContinuousAdvance()
      }, CONTINUOUS_PLAY_DELAY_MS)
    })
  }, [readAloudClient])

  if (activePage === undefined && dismissal?.phase !== 'entering') {
    return (
      <div className={css.otgDeck} data-on-the-go-deck="">
        {error !== null && <div className={css.errorBanner} role="alert">{error}</div>}
        <div className={css.emptyState} role="status">{emptyMessage}</div>
      </div>
    )
  }

  const clientTimeZone = browserTimeZone()
  const showPeek = activePage !== undefined && peekKey === activePage.key
  const disabledActions = archived || busy || dismissal !== null

  const runDismissal = async (
    base: DismissalBase,
    request: () => Promise<boolean>,
    failureMessage: string,
  ): Promise<boolean> => {
    cancelContinuousAdvance()
    setError(null)
    setBusy(true)
    const pending: Extract<DismissalState, { phase: 'submitting' | 'exiting' }> = {
      ...base,
      phase: 'submitting',
    }
    setDismissal(pending)
    try {
      const ok = await request()
      if (!ok) {
        setDismissal(null)
        setError(failureMessage)
        return false
      }
      const width = viewportRef.current!.getBoundingClientRect().width
      if (width <= 0 || prefersReducedMotion()) {
        const remaining = remainingAfterDismiss(pagesRef.current, pending)
        finishDismissal(Math.max(0, Math.min(pending.fromIndex, remaining.length - 1)))
        return true
      }
      const exiting: Extract<DismissalState, { phase: 'submitting' | 'exiting' }> = {
        ...pending,
        phase: 'exiting',
      }
      setDismissal(exiting)
      resolveTimerRef.current = window.setTimeout(() => {
        resolveTimerRef.current = null
        beginDismissalEnter(exiting)
      }, DISMISS_EXIT_MS)
      return true
    } finally {
      setBusy(false)
    }
  }

  const answerDecision = async (
    letter?: string,
    text?: string,
    targetPage?: Extract<OnTheGoPage, { kind: 'decision' }>,
  ): Promise<boolean> => {
    const decision = targetPage ?? (activePage as Extract<OnTheGoPage, { kind: 'decision' }>)
    readAloudSupport?.stopItem(decision.sessionId, decision.item.id, decision.item.followUps.map(entry => entry.index))
    return await runDismissal(
      { kind: 'resolve', page: decision, letter, fromIndex: clamped },
      async () => {
        const result = await requests.answer({
          itemId: decision.item.id,
          revision: decision.item.revision,
          ...letter === undefined ? {} : { option: letter },
          ...text === undefined ? {} : { text },
          from,
          clientTimeZone,
        })
        return result.ok && result.value.outcome === 'recorded'
      },
      t('otg.sendFailed'),
    )
  }

  const submitDictation = async (current: InlineDictation, text: string): Promise<boolean> => {
    if (current.target.kind === 'custom') {
      return await answerDecision(undefined, text, current.page as Extract<OnTheGoPage, { kind: 'decision' }>)
    }
    if (current.target.kind === 'followUp') {
      const itemPage = current.page as Exclude<OnTheGoPage, { readonly kind: 'agent' }>
      const result = await requests.followUp({ itemId: itemPage.item.id, text, from, clientTimeZone })
      if (!result.ok || result.value.outcome !== 'recorded') return false
      return true
    }
    if (current.target.kind === 'ask') {
      const result = await requests.ask({ sessionId: current.page.sessionId, text, from, clientTimeZone })
      if (!result.ok || result.value.outcome !== 'sent') return false
      return true
    }
    if (requests.sendChat === undefined) return false
    const result = await requests.sendChat({ sessionId: current.page.sessionId, text, from, clientTimeZone })
    if (!result.ok || result.value.outcome !== 'sent') return false
    return true
  }

  const startDictation = (target: DictationTarget): void => {
    cancelContinuousAdvance()
    const gen = ++dictateGenRef.current
    stopDictationTimers()
    recorderRef.current?.cancel()
    recorderRef.current = null
    readAloudSupport?.pauseAll?.(activePage!.sessionId)
    primeCues()
    setError(null)
    setDictation({ target, page: activePage!, phase: 'starting', elapsed: 0, bars: IDLE_WAVE_BARS })
    const startFn = props.startRecorder ?? startBrowserRecorder
    dictateClockRef.current = window.setInterval(() => {
      setDictation(prev => ({ ...prev!, elapsed: prev!.elapsed + 1 }))
    }, 1000)
    void startFn().then(
      (handle) => {
        if (dictateGenRef.current !== gen) { handle.cancel(); return }
        recorderRef.current = handle
        setDictation(prev => ({ ...prev!, phase: 'recording' }))
        if (handle.readLevels !== undefined) {
          const readLevels = handle.readLevels
          dictateMeterRef.current = window.setInterval(() => {
            setDictation(prev => ({ ...prev!, bars: readLevels() }))
          }, METER_INTERVAL_MS)
        }
      },
      () => {
        if (dictateGenRef.current !== gen) return
        stopDictationTimers()
        setDictation(null)
        setError(t('otg.dictate.noMic'))
        emitCue('error')
      },
    )
  }

  const stopAndSendDictation = async (): Promise<void> => {
    const active = recorderRef.current!
    const current = dictationRef.current!
    const gen = dictateGenRef.current
    recorderRef.current = null
    stopDictationTimers()
    primeCues()
    setDictation({ ...current, phase: 'transcribing' })
    try {
      const clip = await active.stop()
      if (dictateGenRef.current !== gen) return
      if (requests.transcribe === undefined) {
        setDictation(null)
        setError(t('otg.dictate.failed'))
        emitCue('error')
        return
      }
      const result = await requests.transcribe({ audioBase64: clip.audioBase64, mimeType: clip.mimeType })
      if (dictateGenRef.current !== gen) return
      if (!result.ok) {
        setDictation(null)
        setError(t('otg.dictate.failed'))
        emitCue('error')
        return
      }
      const spoken = result.value.text.trim()
      if (spoken === '') {
        setDictation(null)
        setError(t('otg.dictate.emptySpeech'))
        emitCue('error')
        return
      }
      setDictation({ ...current, phase: 'sending' })
      const sent = await submitDictation(current, spoken)
      setDictation(null)
      if (!sent) {
        setError(t('otg.sendFailed'))
        emitCue('error')
        return
      }
      emitCue('committed')
    } catch (error) {
      // Recorder stop failure or unexpected transport error surfaces as the localized retry notice.
      void error
      setDictation(null)
      setError(t('otg.dictate.failed'))
      emitCue('error')
    }
  }

  const dropCurrent = async (): Promise<void> => {
    const target = activePage as Exclude<OnTheGoPage, { readonly kind: 'decision' | 'agent' }>
    readAloudSupport?.stopEntry(target.sessionId, target.item.id, target.entry.index)
    const isRootAnswer = target.kind === 'qa-root'
    await runDismissal(
      { kind: 'archive', page: target, fromIndex: clamped },
      async () => {
        const result = await requests.drop!(
          isRootAnswer
            ? { itemId: target.item.id, entryIndex: 0, answerOnly: true }
            : { itemId: target.item.id, entryIndex: target.entry.index },
        )
        return result.ok
      },
      t('otg.dropFailed'),
    )
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    suppressClickRef.current = null
    if (pages.length < 2 || showPeek || dictation !== null || dismissal !== null) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (swipeRef.current.phase === 'animating') {
      cancelContinuousAdvance()
      finishAnimation(swipeRef.current.targetDelta, clamped, swipeRef.current.targetKey)
      return
    }
    const startControl = (event.target as Element).closest<HTMLElement>('button, a')
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startControl,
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
      cancelContinuousAdvance()
      suppressClickRef.current = { until: Number.POSITIVE_INFINITY, control: gesture.startControl }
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
    suppressClickRef.current = { until: performance.now() + SWIPE_CLICK_SUPPRESS_MS, control: gesture.startControl }
    if (pages.length < 2 || swipeRef.current.phase === 'idle') {
      finishAnimation(0, clamped)
      return
    }
    const dx = event.clientX - gesture.startX
    const width = event.currentTarget.getBoundingClientRect().width
    const velocity = computeVelocity(gesture.samples)
    const targetDelta = cancelled
      ? 0
      : decideSwipeTarget(dx, velocity, width, clamped > 0, clamped < pages.length - 1)
    startSnap(targetDelta, swipeRef.current.neighbor, width)
  }

  const onClickCapture = (event: MouseEvent<HTMLDivElement>): void => {
    const suppressed = suppressClickRef.current
    if (suppressed === null) return
    suppressClickRef.current = null
    if (performance.now() > suppressed.until) return
    const sameControl = suppressed.control !== null && suppressed.control.contains(event.target as Node)
    if (swipeRef.current.phase === 'idle' && !sameControl) return
    event.preventDefault()
    event.stopPropagation()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (showPeek || dictation !== null || dismissal !== null || pages.length < 2) return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    const delta: -1 | 1 = event.key === 'ArrowRight' ? 1 : -1
    if ((delta === -1 && clamped === 0) || (delta === 1 && clamped >= pages.length - 1)) return
    event.preventDefault()
    cancelContinuousAdvance()
    const width = viewportRef.current!.getBoundingClientRect().width
    if (width <= 0 || prefersReducedMotion()) {
      finishAnimation(delta, clamped, pages[clamped + delta]?.key)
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
    if (swipeRef.current.phase === 'animating') {
      finishAnimation(swipeRef.current.targetDelta, clamped, swipeRef.current.targetKey)
    }
  }

  const isDismissExiting = dismissal?.phase === 'exiting'
  const isDismissEntering = dismissal?.phase === 'entering'
  const offsetPx = swipe.phase === 'idle' ? 0 : swipe.offsetPx
  const neighborDelta = swipe.phase === 'idle' ? 0 : swipe.neighbor
  const swipeNeighborKey = swipe.phase === 'animating'
    ? swipe.targetKey
    : swipe.phase === 'dragging' ? swipe.neighborKey : undefined
  const neighborPage = swipeNeighborKey !== undefined
    ? pages.find(item => item.key === swipeNeighborKey)
    : neighborDelta !== 0 ? pages[clamped + neighborDelta] : undefined
  const trackClass = swipe.phase === 'animating'
    ? `${css.swipeTrack} ${css.swipeTrackAnimating}`
    : css.swipeTrack
  const activeSlideClass = isDismissExiting
    ? `${css.swipeSlide} ${dismissal.kind === 'resolve' ? css.swipeSlideExitUp : css.swipeSlideExitDown}`
    : css.swipeSlide
  const togglePeek = (): void => {
    cancelContinuousAdvance()
    setPeekKey(showPeek ? null : activePage!.key)
  }
  const handleAnswer = (letter: string): void => { void answerDecision(letter) }
  const handleStopDictation = (): void => { void stopAndSendDictation() }
  const handleDrop = requests.drop === undefined ? undefined : (): void => { void dropCurrent() }

  return (
    <div
      className={css.otgDeck}
      data-on-the-go-deck=""
      data-otg-kind={activePage?.kind}
      data-otg-swiping={swipe.phase !== 'idle' ? 'true' : undefined}
      data-otg-resolving={dismissal?.phase}
      data-otg-dismiss-kind={dismissal?.kind}
      data-otg-enter-from={isDismissEntering ? dismissal.enterFrom : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
    >
      {archived && <div className={css.archivedBanner} role="status">{t('otg.archived')}</div>}
      {error !== null && <div className={css.errorBanner} role="alert">{error}</div>}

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
          {isDismissEntering ? (
            <div
              className={`${css.swipeSlide} ${dismissal.enterFrom === 'right' ? css.swipeSlideEnterRight : dismissal.enterFrom === 'left' ? css.swipeSlideEnterLeft : css.swipeSlideEnterEmpty}`}
              data-otg-slide="entering"
              data-otg-enter-from={dismissal.enterFrom}
              onAnimationEnd={(event: AnimationEvent<HTMLDivElement>) => {
                if (event.target === event.currentTarget) finishDismissal(dismissal.nextIndex)
              }}
            >
              {dismissal.nextPage !== undefined ? (
                <OnTheGoSlide
                  page={dismissal.nextPage}
                  preview={true}
                  showPeek={false}
                  onTogglePeek={togglePeek}
                  disabledActions={archived}
                  readAloudClient={readAloudClient}
                  continuousPlay={continuousPlay}
                  onToggleContinuousPlay={toggleContinuousPlay}
                  onSlideInteract={cancelContinuousAdvance}
                  threadTitle={threadTitleOf?.(dismissal.nextPage.sessionId)}
                  onOpenThread={onOpenThread}
                  openFile={openFile}
                  openExternalLink={openExternalLink}
                  labels={labels}
                  words={words}
                  t={t}
                  onAnswer={handleAnswer}
                  dictation={null}
                  onStartDictation={startDictation}
                  onStopDictation={handleStopDictation}
                  onCancelDictation={cancelDictation}
                  onDrop={handleDrop}
                />
              ) : (
                <div className={css.emptyState} role="status">{emptyMessage}</div>
              )}
            </div>
          ) : (
            <div
              className={activeSlideClass}
              data-otg-slide="active"
              data-otg-exit={isDismissExiting ? (dismissal.kind === 'resolve' ? 'up' : 'down') : undefined}
            >
              <OnTheGoSlide
                page={activePage!}
                preview={false}
                showPeek={showPeek}
                onTogglePeek={togglePeek}
                disabledActions={disabledActions}
                readAloudClient={readAloudClient}
                continuousPlay={continuousPlay}
                onToggleContinuousPlay={toggleContinuousPlay}
                onSlideInteract={cancelContinuousAdvance}
                threadTitle={threadTitleOf?.(activePage!.sessionId)}
                onOpenThread={onOpenThread}
                openFile={openFile}
                openExternalLink={openExternalLink}
                labels={labels}
                words={words}
                t={t}
                onAnswer={handleAnswer}
                dictation={dictation}
                onStartDictation={startDictation}
                onStopDictation={handleStopDictation}
                onCancelDictation={cancelDictation}
                onDrop={handleDrop}
                dismissal={dismissal === null ? undefined : { kind: dismissal.kind, phase: dismissal.phase, letter: dismissal.letter }}
              />
            </div>
          )}

          {!isDismissEntering && neighborPage !== undefined && (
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
                disabledActions={archived}
                readAloudClient={readAloudClient}
                continuousPlay={continuousPlay}
                onToggleContinuousPlay={toggleContinuousPlay}
                onSlideInteract={cancelContinuousAdvance}
                threadTitle={threadTitleOf?.(neighborPage.sessionId)}
                onOpenThread={onOpenThread}
                openFile={openFile}
                openExternalLink={openExternalLink}
                labels={labels}
                words={words}
                t={t}
                onAnswer={handleAnswer}
                dictation={null}
                onStartDictation={startDictation}
                onStopDictation={handleStopDictation}
                onCancelDictation={cancelDictation}
                onDrop={handleDrop}
              />
            </div>
          )}
        </div>
      </div>

      {pages.length > 0 && (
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
      )}
    </div>
  )
}
