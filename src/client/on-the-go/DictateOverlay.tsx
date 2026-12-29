/** Fullscreen 1-tap voice dictation overlay (D4: A + D5: C) with 1-tap keyboard / Wispr escape sheet. */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { IconLoadingOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DecisionsActions } from '../contract.ts'
import { StopIcon } from './icons.tsx'
import { formatElapsed } from './model.ts'
import css from './on-the-go.module.css'
import { startBrowserRecorder, type ActiveRecorder, type StartRecorder } from './recorder.ts'

/** What the dictated text will be submitted as once transcribed (or typed). */
export interface DictationTarget {
  readonly kind: 'custom' | 'followUp' | 'chat' | 'ask'
  readonly label: string
  readonly promptSummary: string
}

/** Props of {@link DictateOverlay}. */
export interface DictateOverlayProps {
  readonly target: DictationTarget
  readonly requests: Pick<DecisionsActions, 'transcribe'>
  readonly t: TranslateNS<'decisions'>
  readonly onSubmit: (text: string) => Promise<boolean>
  readonly onClose: () => void
  /** Injectable recorder factory for tests; defaults to {@link startBrowserRecorder}. */
  readonly startRecorder?: StartRecorder | undefined
}

/**
 * Start recording immediately in mic mode, transcribe via `decisions/transcribe`, and auto-send on Stop (D5: C),
 * while offering a 1-tap switch to a focused keyboard / Wispr Flow textarea sheet.
 */
export function DictateOverlay(props: DictateOverlayProps): ReactElement {
  const { target, requests, t, onSubmit, onClose } = props
  const startFn = props.startRecorder ?? startBrowserRecorder
  const [mode, setMode] = useState<'mic' | 'keyboard'>('mic')
  const [phase, setPhase] = useState<'starting' | 'recording' | 'transcribing' | 'sending' | 'error'>('starting')
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const recorderRef = useRef<ActiveRecorder | null>(null)

  useEffect(() => {
    if (mode !== 'mic') return
    let cancelled = false
    setPhase('starting')
    setElapsed(0)
    setError(null)
    const timer = window.setInterval(() => { setElapsed(prev => prev + 1) }, 1000)
    void startFn().then(
      (handle) => {
        if (cancelled) { handle.cancel(); return }
        recorderRef.current = handle
        setPhase('recording')
      },
      () => {
        if (cancelled) return
        setError(t('otg.dictate.noMic'))
        setPhase('error')
      },
    )
    return () => {
      cancelled = true
      window.clearInterval(timer)
      recorderRef.current?.cancel()
      recorderRef.current = null
    }
  }, [mode, startFn, t])

  const targetTitle = target.kind === 'custom'
    ? t('otg.dictate.target.custom', { label: target.label })
    : target.kind === 'followUp'
      ? t('otg.dictate.target.followUp', { label: target.label })
      : target.kind === 'chat'
        ? t('otg.dictate.target.chat')
        : t('otg.dictate.target.ask')

  const cancel = (): void => {
    recorderRef.current?.cancel()
    recorderRef.current = null
    onClose()
  }

  const stopAndSend = async (): Promise<void> => {
    const active = recorderRef.current!
    recorderRef.current = null
    setPhase('transcribing')
    setError(null)
    try {
      const clip = await active.stop()
      if (requests.transcribe === undefined) {
        setError(t('otg.dictate.failed'))
        setPhase('error')
        return
      }
      const result = await requests.transcribe({ audioBase64: clip.audioBase64, mimeType: clip.mimeType })
      if (!result.ok) {
        setError(t('otg.dictate.failed'))
        setPhase('error')
        return
      }
      const spoken = result.value.text.trim()
      if (spoken === '') {
        setError(t('otg.dictate.emptySpeech'))
        setPhase('error')
        return
      }
      setPhase('sending')
      const sent = await onSubmit(spoken)
      if (sent) onClose()
      else {
        setError(t('otg.sendFailed'))
        setPhase('error')
      }
    } catch {
      setError(t('otg.dictate.failed'))
      setPhase('error')
    }
  }

  const sendDraft = async (): Promise<void> => {
    const text = draft.trim()
    setPhase('sending')
    setError(null)
    const sent = await onSubmit(text)
    if (sent) onClose()
    else {
      setError(t('otg.sendFailed'))
      setPhase('recording')
    }
  }

  if (mode === 'keyboard') {
    return (
      <div className={css.dictateSheet} role="dialog" aria-modal="true" aria-label={targetTitle} data-dictate-mode="keyboard">
        <div className={css.dictateInner}>
          <div className={css.dictateTop}>
            <span className={css.kindBadge}>{targetTitle}</span>
            <button type="button" className={`${css.switchModeBtn} ${css.switchModeLight}`} onClick={() => { setMode('mic') }}>
              {t('otg.dictate.useMic')}
            </button>
          </div>
          <p className={css.dictatePrompt}>{target.promptSummary}</p>
          {error !== null && <div className={css.toastBar} role="alert">{error}</div>}
          <textarea
            className={css.dictateTextarea}
            value={draft}
            placeholder={t('otg.dictate.placeholder')}
            autoFocus
            onChange={(event) => { setDraft(event.target.value) }}
          />
          <div className={css.dictateActions}>
            <button type="button" className={css.dictateStopBtn} disabled={draft.trim() === '' || phase === 'sending'} onClick={() => { void sendDraft() }}>
              {t('otg.dictate.send')}
            </button>
            <button type="button" className={css.dictateCancelLight} onClick={cancel}>
              {t('otg.dictate.cancel')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  const busy = phase === 'transcribing' || phase === 'sending'
  return (
    <div className={css.dictateOverlay} role="dialog" aria-modal="true" aria-label={targetTitle} data-dictate-mode="mic">
      <div className={css.dictateInner}>
        <div className={css.dictateTop}>
          <span className={css.recPill}>
            <span className={css.recDot} aria-hidden="true" />
            <span>{busy ? t('otg.dictate.transcribing') : t('otg.dictate.recording', { time: formatElapsed(elapsed) })}</span>
          </span>
          <button
            type="button"
            className={css.switchModeBtn}
            onClick={() => {
              recorderRef.current?.cancel()
              recorderRef.current = null
              setMode('keyboard')
            }}
          >
            {t('otg.dictate.useKeyboard')}
          </button>
        </div>
        <div className={css.dictateTarget}>{targetTitle}</div>
        <p className={css.dictatePrompt}>{target.promptSummary}</p>
        <div className={css.waveStage}>
          {busy ? (
            <IconLoadingOutlineRegular className={css.spinner} />
          ) : (
            <div className={css.waveBars} aria-hidden="true">
              <span style={{ height: '24px' }} />
              <span style={{ height: '48px' }} />
              <span style={{ height: '64px' }} />
              <span style={{ height: '38px' }} />
              <span style={{ height: '70px' }} />
              <span style={{ height: '44px' }} />
              <span style={{ height: '56px' }} />
              <span style={{ height: '28px' }} />
            </div>
          )}
          {error !== null && <div className={css.dictateError} role="alert">{error}</div>}
        </div>
        <div className={css.dictateActions}>
          <button type="button" className={css.dictateStopBtn} disabled={phase !== 'recording'} onClick={() => { void stopAndSend() }}>
            <span className={css.iconMd}><StopIcon /></span>
            <span>{busy ? t('otg.dictate.transcribing') : t('otg.dictate.stopAndSend')}</span>
          </button>
          <button type="button" className={css.dictateCancelDark} onClick={cancel}>
            {t('otg.dictate.cancel')}
          </button>
        </div>
      </div>
    </div>
  )
}
