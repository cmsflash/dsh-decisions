/** Shared paged On the Go topic deck (D1: Cockpit Split for Decisions, D2: Giant Play Orb for Follow-ups & Q&A). */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactElement, type TouchEvent } from 'react'
import { IconLoadingOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { decisionMarkdown, decisionText, entryMarkdown, joined } from '../../host/markdown.ts'
import type { DecisionAnswerId, DecisionItemId } from '../../host/types.ts'
import type { DecisionsActions } from '../contract.ts'
import { decisionReadAloudKey, READ_ALOUD_SOURCE, type ReadAloudClientLink, type ReadAloudStatus } from '../data/read-aloud.ts'
import { ItemDocument, ItemMarkdown, itemMarkdownLabels, ItemMarkdownScope } from '../shared/ItemMarkdown.tsx'
import { useReadAloudSupport } from '../shared/read-aloud.tsx'
import { browserTimeZone } from '../shared/timeZone.ts'
import { decisionWords } from '../shared/words.ts'
import { DictateOverlay, type DictationTarget } from './DictateOverlay.tsx'
import { ChatIcon, FollowUpIcon, MicIcon, PauseIcon, PlayIcon, PlusQuestionIcon } from './icons.tsx'
import { shortOptionHint, type OnTheGoPage } from './model.ts'
import css from './on-the-go.module.css'
import type { StartRecorder } from './recorder.ts'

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

const SWIPE_THRESHOLD_PX = 48
const NOOP_SUBSCRIBE = (): (() => void) => () => {}
const IDLE_PLAYBACK = { activeMessageId: undefined, status: 'idle' as const, truncated: false }
const GET_IDLE_PLAYBACK = () => IDLE_PLAYBACK
const GET_NO_CLIENT = () => undefined

function PlayControl({
  client, sessionId, itemId, entryIndex, variant, idleLabel, disabled, disabledLabel, t,
}: {
  readonly client: ReadAloudClientLink | undefined
  readonly sessionId: SessionId
  readonly itemId: DecisionItemId
  readonly entryIndex?: number | undefined
  readonly variant: 'bar' | 'orb'
  readonly idleLabel: string
  readonly disabled?: boolean | undefined
  readonly disabledLabel?: string | undefined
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
          data-otg-play="orb"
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
      data-otg-play="bar"
      onClick={toggle}
    >
      <span className={css.iconMd}>{icon}</span>
      <span>{label}</span>
    </button>
  )
}

/**
 * Render one unified On the Go topic page at a time with swipe/Prev/Next paging, read-aloud, and 1-tap dictation.
 */
export function OnTheGoDeck(props: OnTheGoDeckProps): ReactElement {
  const { pages, from, requests, t, emptyMessage, archived = false, threadTitleOf, onOpenThread, openFile, openExternalLink } = props
  const [index, setIndex] = useState(0)
  const [peekKey, setPeekKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<ToastState | null>(null)
  const [dictating, setDictating] = useState<DictationTarget | null>(null)
  const touchStartX = useRef<number | null>(null)

  const readAloudSupport = useReadAloudSupport()
  const readAloudClient = useSyncExternalStore(
    readAloudSupport ? readAloudSupport.client.subscribe : NOOP_SUBSCRIBE,
    readAloudSupport ? readAloudSupport.client.getSnapshot : GET_NO_CLIENT,
  )

  const clamped = pages.length === 0 ? 0 : Math.min(index, pages.length - 1)
  useEffect(() => {
    if (clamped !== index) setIndex(clamped)
  }, [clamped, index])

  const page = pages[clamped]

  const labels = useMemo(() => itemMarkdownLabels({
    copy: t('decisions.markdown.copy'), copied: t('decisions.markdown.copied'), code: t('decisions.markdown.code'),
    wrap: t('decisions.markdown.wrap'), unwrap: t('decisions.markdown.unwrap'), footnotes: t('decisions.markdown.footnotes'),
  }), [t])
  const words = useMemo(() => decisionWords(t), [t])

  const goTo = (next: number): void => {
    setPeekKey(null)
    setIndex(Math.max(0, Math.min(next, pages.length - 1)))
  }

  const onTouchStart = (event: TouchEvent<HTMLDivElement>): void => {
    touchStartX.current = event.touches[0]!.clientX
  }
  const onTouchEnd = (event: TouchEvent<HTMLDivElement>): void => {
    const startX = touchStartX.current
    touchStartX.current = null
    if (startX === null || pages.length < 2) return
    const delta = event.changedTouches[0]!.clientX - startX
    if (delta <= -SWIPE_THRESHOLD_PX && clamped < pages.length - 1) goTo(clamped + 1)
    else if (delta >= SWIPE_THRESHOLD_PX && clamped > 0) goTo(clamped - 1)
  }

  const toastBanner = toast !== null && (
    <div className={css.toastBar} role="status">
      <span>{toast.text}</span>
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
      <div className={css.otgColumn} data-on-the-go-deck="">
        {toastBanner}
        <div className={css.emptyState} role="status">{emptyMessage}</div>
      </div>
    )
  }

  const clientTimeZone = browserTimeZone()
  const showPeek = peekKey === page.key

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

  const kindLabel = page.kind === 'decision'
    ? t('otg.kind.decision', { label: page.label })
    : page.kind === 'decision-followup'
      ? t('otg.kind.decisionFollowUp', { label: page.label })
      : page.kind === 'qa-root'
        ? t('otg.kind.qaRoot', { label: page.label })
        : t('otg.kind.qaFollowUp', { label: page.label })

  const fullMarkdown = page.kind === 'decision'
    ? decisionText(decisionMarkdown(page.item, page.label, words))
    : (() => {
        const rendered = entryMarkdown(page.entry, page.label, words)
        return joined([rendered.question, rendered.answer])
      })()

  const disabledActions = archived || busy
  const threadTitle = threadTitleOf?.(page.sessionId)
  const openFileForSession = openFile === undefined ? undefined : (path: string, options?: { line?: number }): void => {
    openFile(page.sessionId, path, options)
  }
  const peekDrawer = showPeek && (
    <div className={css.peekDrawer}>
      <ItemMarkdownScope openFile={openFileForSession} openExternalLink={openExternalLink}>
        <ItemDocument><ItemMarkdown text={fullMarkdown} labels={labels} /></ItemDocument>
      </ItemMarkdownScope>
    </div>
  )

  return (
    <div className={css.otgColumn} data-on-the-go-deck="" data-otg-kind={page.kind} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {toastBanner}

      {archived && <div className={css.toastBar} role="status">{t('otg.archived')}</div>}

      <div className={css.metaBar}>
        <div className={css.badgeGroup}>
          <span className={page.kind === 'decision' && page.item.urgency?.tier === 'now' ? `${css.kindBadge} ${css.urgentBadge}` : css.kindBadge}>
            {kindLabel}{page.kind === 'decision' && page.item.urgency?.tier === 'now' ? ` · ${t('otg.urgent')}` : ''}
          </span>
          {threadTitle !== undefined && onOpenThread !== undefined && (
            <button type="button" className={css.threadJump} onClick={() => { onOpenThread(page.sessionId) }} aria-label={`${t('otg.openThread')}: ${threadTitle}`}>
              {threadTitle} ↗
            </button>
          )}
        </div>
        <button type="button" className={css.peekBtn} aria-expanded={showPeek} onClick={() => { setPeekKey(showPeek ? null : page.key) }}>
          {showPeek ? t('otg.hideFullText') : t('otg.fullText')}
        </button>
      </div>

      <h2 className={page.kind === 'decision' ? css.heroSummary : `${css.heroSummary} ${css.heroCentered}`} data-otg-summary="">{page.summary}</h2>
      {peekDrawer}

      {page.kind === 'decision' ? (
        <>
          <PlayControl
            client={readAloudClient}
            sessionId={page.sessionId}
            itemId={page.item.id}
            variant="bar"
            idleLabel={t('otg.playDecision')}
            t={t}
          />

          <div className={css.tileGrid} role="group" aria-label={t('view.decisions')}>
            {page.item.options.map((option) => {
              const isRec = page.item.recommendation.option.toUpperCase() === option.letter
              return (
                <button
                  key={option.letter}
                  type="button"
                  className={isRec ? `${css.letterTile} ${css.letterTileRec}` : css.letterTile}
                  disabled={disabledActions}
                  data-otg-option={option.letter}
                  onClick={() => { void answerDecision(option.letter) }}
                >
                  {isRec && <span className={css.recTag}>{t('otg.recommended')}</span>}
                  <span className={css.bigLetter}>{option.letter}</span>
                  <span className={css.tileHint}>{shortOptionHint(option.text)}</span>
                </button>
              )
            })}
            <button
              type="button"
              className={`${css.letterTile} ${css.customTile}`}
              disabled={disabledActions}
              data-otg-action="custom"
              onClick={() => { setDictating({ kind: 'custom', label: page.label, promptSummary: page.summary }) }}
            >
              <span className={css.iconMd}><MicIcon /></span>
              <span className={css.tileHint}>{t('otg.customOption')}</span>
            </button>
          </div>

          <div className={css.voiceRow}>
            <button
              type="button"
              className={css.voiceBtn}
              disabled={disabledActions}
              data-otg-action="follow-up"
              onClick={() => { setDictating({ kind: 'followUp', label: page.label, promptSummary: page.summary }) }}
            >
              <span className={css.iconSm}><FollowUpIcon /></span>
              <span>{t('otg.followUp')}</span>
            </button>
            <button
              type="button"
              className={`${css.voiceBtn} ${css.voiceBtnPrimary}`}
              disabled={disabledActions}
              data-otg-action="chat"
              onClick={() => { setDictating({ kind: 'chat', label: page.label, promptSummary: page.summary }) }}
            >
              <span className={css.iconSm}><ChatIcon /></span>
              <span>{t('otg.dictateChat')}</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <PlayControl
            client={readAloudClient}
            sessionId={page.sessionId}
            itemId={page.item.id}
            entryIndex={page.entry.index}
            variant="orb"
            idleLabel={page.kind === 'decision-followup' ? t('otg.playFollowUp') : t('otg.playQa')}
            disabled={page.entry.answer === undefined}
            disabledLabel={t('otg.waitingAnswer')}
            t={t}
          />

          <div className={css.voiceRow}>
            <button
              type="button"
              className={`${css.voiceBtn} ${css.voiceBtnTall}`}
              disabled={disabledActions}
              data-otg-action="follow-up"
              onClick={() => {
                setDictating({
                  kind: 'followUp',
                  label: page.kind === 'qa-root' ? page.label : page.parentLabel,
                  promptSummary: page.summary,
                })
              }}
            >
              <span className={css.iconMd}><FollowUpIcon /></span>
              <span>{page.kind === 'decision-followup' ? t('otg.moreFollowUp') : t('otg.followUp')}</span>
            </button>
            {page.kind === 'decision-followup' ? (
              <button
                type="button"
                className={`${css.voiceBtn} ${css.voiceBtnTall} ${css.voiceBtnPrimary}`}
                disabled={disabledActions}
                data-otg-action="chat"
                onClick={() => { setDictating({ kind: 'chat', label: page.label, promptSummary: page.summary }) }}
              >
                <span className={css.iconMd}><ChatIcon /></span>
                <span>{t('otg.dictateAgent')}</span>
              </button>
            ) : (
              <button
                type="button"
                className={`${css.voiceBtn} ${css.voiceBtnTall} ${css.voiceBtnPrimary}`}
                disabled={disabledActions}
                data-otg-action="ask"
                onClick={() => { setDictating({ kind: 'ask', label: page.label, promptSummary: page.summary }) }}
              >
                <span className={css.iconMd}><PlusQuestionIcon /></span>
                <span>{t('otg.separateQuestion')}</span>
              </button>
            )}
          </div>
        </>
      )}

      <nav className={css.pagerBar} aria-label={t('view.onTheGo')}>
        <button type="button" className={css.pagerBtn} disabled={clamped === 0} onClick={() => { goTo(clamped - 1) }}>
          ‹ {t('otg.prev')}
        </button>
        <span className={css.pagerCount}>{t('otg.pageOf', { current: clamped + 1, total: pages.length })}</span>
        <button type="button" className={css.pagerBtn} disabled={clamped >= pages.length - 1} onClick={() => { goTo(clamped + 1) }}>
          {t('otg.next')} ›
        </button>
      </nav>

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
