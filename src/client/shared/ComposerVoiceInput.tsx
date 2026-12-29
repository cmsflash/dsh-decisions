/** Click-to-record dictation button for `conversation.input.activity` (Main Chat, Hero, Sidechat, and Q&A composer). */
import { useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import type { TokenSpan } from '@deepseek-ai/dsh-client-ui-conversation/client'
import {
  Button, IconCloseOutlineRegular, IconLoadingOutlineRegular, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DecisionsActions } from '../contract.ts'
import type { StartRecorder } from '../on-the-go/recorder.ts'
import { MicLevelIcon, useDictationSession } from './dictation.tsx'
import css from './ComposerVoiceInput.module.css'

/** Host transcription action injected into the composer voice button. */
export interface ComposerVoiceInputInjected {
  readonly transcribe: NonNullable<DecisionsActions['transcribe']>
  readonly startRecorder?: StartRecorder | undefined
  readonly onStartDictation?: (() => void) | undefined
}

/** Props of {@link ComposerVoiceInput}. */
export type ComposerVoiceInputProps = Pick<
  PropsRuntime<'conversation.input.activity'>,
  'sessionId' | 'inputActions' | 'locked' | 'onActiveChange' | 'activeInputActions' | 'composerModeId'
> & PropsLocale<'decisions'> & InjectFace<ComposerVoiceInputInjected>

/**
 * Render an in-place hollow microphone button whose capsule fills with the detected audio level while recording,
 * inserting editable text into the active draft (Chat, Sidechat, or resident composer mode such as Q&A).
 * Expands the toolbar slot only to surface recoverable transcription or draft-conflict errors.
 */
export function ComposerVoiceInput({
  sessionId, inputActions, activeInputActions, composerModeId, locked, onActiveChange, transcribe, startRecorder, onStartDictation, t,
}: ComposerVoiceInputProps): ReactElement {
  const targetActions = activeInputActions ?? inputActions
  const targetRef = useRef(targetActions)
  targetRef.current = targetActions
  const spanRef = useRef<TokenSpan | undefined>(undefined)
  const [pending, setPending] = useState('')

  const session = useDictationSession({
    transcribe,
    t,
    startRecorder,
    resetKey: `${sessionId}:${composerModeId ?? ''}`,
    onStart: () => {
      onStartDictation?.()
      setPending('')
      spanRef.current = targetRef.current.captureInsertion()
    },
    onReset: () => {
      setPending('')
      spanRef.current = undefined
    },
    onTranscript: (spoken) => {
      const actions = targetRef.current
      const captured = spanRef.current
      if (captured !== undefined && actions.insertText(spoken, captured)) return null
      if (actions.insertText(spoken, actions.captureInsertion())) return null
      setPending(spoken)
      return t('dictate.conflict')
    },
  })

  const expanded = session.phase === 'error'
  useLayoutEffect(() => {
    onActiveChange(expanded)
    return () => { onActiveChange(false) }
  }, [expanded, onActiveChange])

  if (!expanded) {
    const busy = session.phase === 'requesting' || session.phase === 'transcribing'
    const recording = session.phase === 'recording'
    const label = recording ? t('dictate.stop') : busy ? t('dictate.cancel') : t('dictate.start')
    const onClick = recording ? session.stop : busy ? session.cancel : session.start
    return (
      <Tooltip label={label} side="top" portal>
        <span className={css.micAnchor}>
          <button
            type="button"
            className={css.micButton}
            disabled={locked && !recording && !busy}
            aria-label={label}
            aria-pressed={recording}
            data-composer-dictate=""
            data-composer-dictate-phase={session.phase}
            onMouseDown={(event) => { event.preventDefault() }}
            onClick={onClick}
          >
            {busy
              ? <IconLoadingOutlineRegular className={css.spinner} />
              : <MicLevelIcon size={18} level={recording ? Math.max(0.15, session.level) : 0} />}
          </button>
        </span>
      </Tooltip>
    )
  }

  return (
    <div className={css.captureRow} data-composer-dictate-phase="error">
      <button
        type="button"
        className={css.roundButton}
        aria-label={t('dictate.dismiss')}
        onClick={session.dismissError}
      >
        <IconCloseOutlineRegular size={14} />
      </button>
      <span className={css.activityMessage} role="status">{session.error}</span>
      {pending !== '' ? (
        <Button
          type="button"
          className={css.inlineAction}
          size="sm"
          onClick={() => {
            if (targetRef.current.insertText(pending, targetRef.current.captureInsertion())) session.dismissError()
          }}
        >
          {t('dictate.insert')}
        </Button>
      ) : (
        <button
          type="button"
          className={css.roundButton}
          aria-label={t('dictate.retry')}
          disabled={locked}
          onClick={session.start}
        >
          <MicLevelIcon size={18} level={0} />
        </button>
      )}
    </div>
  )
}
