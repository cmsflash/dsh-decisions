/** Shared click-to-record dictation state machine, level-filled mic icon, context provider, and inline textarea control. */
import {
  createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState,
  type ReactElement, type ReactNode, type RefObject,
} from 'react'
import { IconCloseOutlineRegular, IconLoadingOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DecisionsActions } from '../contract.ts'
import { startBrowserRecorder, type ActiveRecorder, type StartRecorder } from '../on-the-go/recorder.ts'
import { useReadAloudSupport } from './read-aloud.tsx'
import css from './dictation.module.css'

/** Phase of one dictation session. */
export type DictationPhase = 'idle' | 'requesting' | 'recording' | 'transcribing' | 'error'

/** Selection span inside a plain textarea. */
export interface TextareaSelection {
  readonly start: number
  readonly end: number
}

/**
 * Hollow outline microphone whose capsule fills upward proportionally to the detected audio level (`0..1`).
 * @param props.size - pixel size of the square SVG.
 * @param props.level - normalized fill level in `[0, 1]`; `0` renders a pure hollow outline.
 * @returns inline SVG element.
 */
export function MicLevelIcon({ size, level = 0 }: { readonly size: number; readonly level?: number }): ReactElement {
  const clipId = useId()
  const fillHeight = Math.max(0, Math.min(1, level)) * 9
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width={size} height={size} fill="none"
      stroke="currentColor" strokeWidth="1" aria-hidden="true">
      {fillHeight > 0 && (
        <>
          <defs>
            <clipPath id={clipId}>
              <rect x="5" y="1.5" width="6" height="9" rx="3" />
            </clipPath>
          </defs>
          <rect x="5" y={10.5 - fillHeight} width="6" height={fillHeight} fill="currentColor" stroke="none"
            clipPath={`url(#${clipId})`} data-mic-fill="" />
        </>
      )}
      <rect x="5" y="1.5" width="6" height="9" rx="3" vectorEffect="non-scaling-stroke" />
      <path d="M2.35 8.675C3.075 11.3 5.2 13.125 8 13.125C10.8 13.125 12.925 11.3 13.65 8.675M8 13.125V15"
        vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/**
 * Insert a transcribed clip at the captured selection with word-boundary spacing between adjacent Latin/digit tokens.
 * @param current - current textarea text.
 * @param selection - selection range where the clip belongs.
 * @param spoken - trimmed non-empty transcript.
 * @returns merged text and the caret index right after the inserted clip.
 */
export function mergeTranscript(current: string, selection: TextareaSelection, spoken: string): {
  readonly text: string
  readonly caret: number
} {
  const start = Math.max(0, Math.min(selection.start, current.length))
  const end = Math.max(start, Math.min(selection.end, current.length))
  const before = current.slice(0, start)
  const after = current.slice(end)
  const lead = /[A-Za-z0-9]$/u.test(before) && /^[A-Za-z0-9]/u.test(spoken) ? ' ' : ''
  const trail = /[A-Za-z0-9]$/u.test(spoken) && /^[A-Za-z0-9]/u.test(after) ? ' ' : ''
  return {
    text: `${before}${lead}${spoken}${trail}${after}`,
    caret: before.length + lead.length + spoken.length,
  }
}

/** Options of {@link useDictationSession}. */
export interface DictationSessionOptions {
  readonly transcribe: DecisionsActions['transcribe']
  readonly t: TranslateNS<'decisions'> | undefined
  readonly startRecorder?: StartRecorder | undefined
  /** Resets and cancels any in-flight dictation when changed (e.g. session or composer mode switch). */
  readonly resetKey?: string | undefined
  /** Called with the trimmed non-empty transcript; return `null` when inserted or an error string otherwise. */
  readonly onTranscript: (spoken: string) => string | null
  /** Called synchronously right before recording begins. */
  readonly onStart?: (() => void) | undefined
  /** Called whenever a dictation resets or cancels. */
  readonly onReset?: (() => void) | undefined
}

/** Reactive state and actions of one click-to-record dictation session. */
export interface DictationSession {
  readonly phase: DictationPhase
  readonly level: number
  readonly error: string | null
  readonly start: () => void
  readonly stop: () => void
  readonly cancel: () => void
  readonly dismissError: () => void
}

/**
 * Own one click-to-record -> transcribe -> insert lifecycle with live audio level, Escape, tab-hide, resetKey, and unmount cleanup.
 * @param options - transcription remote, translator, optional recorder seam, and transcript receiver.
 * @returns current phase, audio level, error text, and control callbacks.
 */
export function useDictationSession(options: DictationSessionOptions): DictationSession {
  const { transcribe, t, resetKey } = options
  const startFn = options.startRecorder ?? startBrowserRecorder
  const [phase, setPhase] = useState<DictationPhase>('idle')
  const [level, setLevel] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const recorderRef = useRef<ActiveRecorder | null>(null)
  const phaseRef = useRef<DictationPhase>('idle')
  const runRef = useRef(0)
  const onTranscriptRef = useRef(options.onTranscript)
  const onStartRef = useRef(options.onStart)
  const onResetRef = useRef(options.onReset)
  onTranscriptRef.current = options.onTranscript
  onStartRef.current = options.onStart
  onResetRef.current = options.onReset
  phaseRef.current = phase

  const cancel = useCallback((): void => {
    runRef.current += 1
    recorderRef.current?.cancel()
    recorderRef.current = null
    phaseRef.current = 'idle'
    setLevel(0)
    setError(null)
    setPhase('idle')
    onResetRef.current?.()
  }, [])

  const dismissError = useCallback((): void => {
    phaseRef.current = 'idle'
    setError(null)
    setPhase('idle')
    onResetRef.current?.()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (phaseRef.current === 'idle' || phaseRef.current === 'error') return
      event.preventDefault()
      cancel()
    }
    const onVisibility = (): void => {
      if (document.hidden && (phaseRef.current === 'requesting' || phaseRef.current === 'recording')) cancel()
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('visibilitychange', onVisibility)
      runRef.current += 1
      recorderRef.current?.cancel()
      recorderRef.current = null
    }
  }, [cancel])

  useEffect(() => {
    if (phase !== 'recording') return
    const read = recorderRef.current?.readLevels
    if (read === undefined) return
    const timer = window.setInterval(() => {
      const levels = read()
      if (levels.length > 0) setLevel(Math.max(...levels))
    }, 60)
    return () => { window.clearInterval(timer) }
  }, [phase])

  const previousResetKey = useRef(resetKey)
  useEffect(() => {
    if (previousResetKey.current === resetKey) return
    previousResetKey.current = resetKey
    cancel()
  }, [resetKey, cancel])

  const start = useCallback((): void => {
    if (transcribe === undefined || t === undefined) return
    if (phaseRef.current === 'requesting' || phaseRef.current === 'recording' || phaseRef.current === 'transcribing') return
    const run = ++runRef.current
    phaseRef.current = 'requesting'
    onStartRef.current?.()
    setLevel(0)
    setError(null)
    setPhase('requesting')
    void startFn().then(
      (handle) => {
        if (run !== runRef.current) { handle.cancel(); return }
        recorderRef.current = handle
        phaseRef.current = 'recording'
        setPhase('recording')
      },
      () => {
        if (run !== runRef.current) return
        phaseRef.current = 'error'
        setError(t('dictate.noMic'))
        setPhase('error')
      },
    )
  }, [startFn, transcribe, t])

  const stop = useCallback((): void => {
    const active = recorderRef.current
    if (active === null || phaseRef.current !== 'recording' || transcribe === undefined || t === undefined) return
    recorderRef.current = null
    const run = runRef.current
    phaseRef.current = 'transcribing'
    setLevel(0)
    setPhase('transcribing')
    setError(null)
    void active.stop().then(
      async (clip) => {
        if (run !== runRef.current) return
        const result = await transcribe({ audioBase64: clip.audioBase64, mimeType: clip.mimeType })
        if (run !== runRef.current) return
        if (!result.ok) {
          phaseRef.current = 'error'
          setError(t('dictate.failed'))
          setPhase('error')
          return
        }
        const spoken = result.value.text.trim()
        if (spoken === '') {
          phaseRef.current = 'error'
          setError(t('dictate.emptySpeech'))
          setPhase('error')
          return
        }
        const rejection = onTranscriptRef.current(spoken)
        if (rejection !== null) {
          phaseRef.current = 'error'
          setError(rejection)
          setPhase('error')
          return
        }
        phaseRef.current = 'idle'
        setError(null)
        setPhase('idle')
      },
      () => {
        if (run !== runRef.current) return
        phaseRef.current = 'error'
        setError(t('dictate.failed'))
        setPhase('error')
      },
    )
  }, [transcribe, t])

  return { phase, level, error, start, stop, cancel, dismissError }
}

interface DictationContextValue {
  readonly transcribe: NonNullable<DecisionsActions['transcribe']>
  readonly t: TranslateNS<'decisions'>
  readonly startRecorder?: StartRecorder | undefined
}

const DictationContext = createContext<DictationContextValue | undefined>(undefined)

/**
 * Provide optional STT dictation support to `OptionBox` and `InlineInput` descendants.
 * @param props.transcribe - Host transcription callback; when absent, boxes render no dictation button.
 * @param props.t - namespace translator.
 * @param props.startRecorder - optional recorder seam for tests.
 * @param props.children - view subtree.
 * @returns provider wrapping the subtree.
 */
export function DictationProvider(props: {
  readonly transcribe: DecisionsActions['transcribe']
  readonly t: TranslateNS<'decisions'>
  readonly startRecorder?: StartRecorder | undefined
  readonly children: ReactNode
}): ReactElement {
  const { transcribe, t, startRecorder } = props
  const value = useMemo(
    () => transcribe === undefined ? undefined : { transcribe, t, startRecorder },
    [transcribe, t, startRecorder],
  )
  return <DictationContext.Provider value={value}>{props.children}</DictationContext.Provider>
}

/** What {@link useInlineDictation} contributes to an inline textarea box. */
export interface InlineDictationResult {
  readonly blocking: boolean
  readonly button: ReactNode
  readonly notice: ReactNode
}

const ABSENT_INLINE: InlineDictationResult = { blocking: false, button: null, notice: null }

/**
 * Bind an in-place hollow/level-filled mic button to a textarea inside a {@link DictationProvider}.
 * @param options - textarea ref, current draft value, setter, and disabled flag.
 * @returns blocking state, mic button, and optional error notice.
 */
export function useInlineDictation(options: {
  readonly area: RefObject<HTMLTextAreaElement | null>
  readonly value: string
  readonly onChange: (next: string) => void
  readonly disabled: boolean
}): InlineDictationResult {
  const { area, value, onChange, disabled } = options
  const context = useContext(DictationContext)
  const readAloud = useReadAloudSupport()
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  valueRef.current = value
  onChangeRef.current = onChange
  const captureRef = useRef<{ value: string; selection: TextareaSelection } | null>(null)
  const rafRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
  }, [])

  const session = useDictationSession({
    transcribe: context?.transcribe,
    t: context?.t,
    startRecorder: context?.startRecorder,
    onStart: () => {
      readAloud?.pauseAll?.()
      const node = area.current
      const end = valueRef.current.length
      const selection: TextareaSelection = node !== null && document.activeElement === node
        ? { start: node.selectionStart, end: node.selectionEnd }
        : { start: end, end }
      captureRef.current = { value: valueRef.current, selection }
    },
    onTranscript: (spoken) => {
      const current = valueRef.current
      const captured = captureRef.current
      const node = area.current
      const selection: TextareaSelection = captured !== null && captured.value === current
        ? captured.selection
        : node !== null && document.activeElement === node
          ? { start: node.selectionStart, end: node.selectionEnd }
          : { start: current.length, end: current.length }
      const merged = mergeTranscript(current, selection, spoken)
      onChangeRef.current(merged.text)
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null
        const target = area.current
        if (target === null) return
        target.focus()
        target.setSelectionRange(merged.caret, merged.caret)
      })
      return null
    },
  })

  if (context === undefined) return ABSENT_INLINE
  const { t } = context
  const busy = session.phase === 'requesting' || session.phase === 'transcribing'
  const recording = session.phase === 'recording'
  const blocking = busy || recording
  const label = recording ? t('dictate.stop') : busy ? t('dictate.cancel') : t('dictate.start')
  const onClick = recording ? session.stop : busy ? session.cancel : session.start

  const button = (
    <button
      type="button"
      className={css.micButton}
      aria-label={label}
      aria-pressed={recording}
      title={label}
      disabled={disabled && !blocking}
      data-dictate-button=""
      data-dictate-state={session.phase}
      onMouseDown={(event) => { event.preventDefault() }}
      onClick={onClick}
    >
      {busy
        ? <IconLoadingOutlineRegular className={css.spinner} />
        : <MicLevelIcon size={16} level={recording ? Math.max(0.15, session.level) : 0} />}
    </button>
  )

  const notice = session.phase === 'error' && session.error !== null ? (
    <div className={css.error} role="alert" data-dictate-error="">
      <span>{session.error}</span>
      <button type="button" className={css.dismiss} aria-label={t('dictate.dismiss')} onClick={session.dismissError}>
        <IconCloseOutlineRegular size={12} />
      </button>
    </div>
  ) : null

  return { blocking, button, notice }
}
