// @vitest-environment jsdom
/** Client tests for shared voice dictation across OptionBox, InlineInput, ComposerVoiceInput, and audio-level metering. */
import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InputActions, TokenSpan } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DecisionsActions } from '../../src/client/contract.ts'
import { OptionBox } from '../../src/client/decisions/OptionBox.tsx'
import { dictionaries } from '../../src/client/locales/index.ts'
import { type ActiveRecorder, type RecordedClip, type StartRecorder } from '../../src/client/on-the-go/recorder.ts'
import { ComposerVoiceInput } from '../../src/client/shared/ComposerVoiceInput.tsx'
import { DictationProvider, mergeTranscript, MicLevelIcon, useDictationSession } from '../../src/client/shared/dictation.tsx'
import { InlineInput } from '../../src/client/shared/InlineInput.tsx'

const SID = 'sess-dictate' as SessionId

const t: TranslateNS<'decisions'> = ((key: string, params?: Record<string, string | number>): string => {
  let text = (dictionaries.en as Record<string, string>)[key] ?? key
  if (params !== undefined) {
    for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, String(value))
  }
  return text
}) as TranslateNS<'decisions'>

interface ControlledRecorder {
  readonly startRecorder: StartRecorder
  readonly resolveStart: () => void
  readonly rejectStart: (error?: Error) => void
  readonly resolveStop: (clip?: RecordedClip) => void
  readonly rejectStop: (error?: Error) => void
  readonly setLevels: (levels: readonly number[]) => void
  readonly cancelSpy: ReturnType<typeof vi.fn>
}

function createControlledRecorder(withLevels = true): ControlledRecorder {
  let startResolve!: (handle: ActiveRecorder) => void
  let startReject!: (error: Error) => void
  let stopResolve!: (clip: RecordedClip) => void
  let stopReject!: (error: Error) => void
  let currentLevels: readonly number[] = []
  const cancelSpy = vi.fn()
  const handle: ActiveRecorder = {
    ...(withLevels ? { readLevels: () => currentLevels } : {}),
    stop: () => new Promise<RecordedClip>((resolve, reject) => {
      stopResolve = resolve
      stopReject = reject
    }),
    cancel: () => { cancelSpy() },
  }
  const startRecorder: StartRecorder = () => new Promise<ActiveRecorder>((resolve, reject) => {
    startResolve = resolve
    startReject = reject
  })
  return {
    startRecorder,
    resolveStart: () => { startResolve(handle) },
    rejectStart: (error = new Error('denied')) => { startReject(error) },
    resolveStop: (clip = { audioBase64: 'QQ==', mimeType: 'audio/webm' }) => { stopResolve(clip) },
    rejectStop: (error = new Error('stop failed')) => { stopReject(error) },
    setLevels: (levels: readonly number[]) => { currentLevels = levels },
    cancelSpy,
  }
}

function createMockInputActions(initial = ''): {
  readonly actions: InputActions
  readonly getText: () => string
  readonly setInsertResult: (results: boolean[]) => void
} {
  let text = initial
  let rev = 1
  let overrides: boolean[] | null = null
  const actions = {
    captureInsertion: (): TokenSpan => ({ start: text.length, end: text.length, draftRev: rev }),
    insertText: (inserted: string, _span: TokenSpan): boolean => {
      if (overrides !== null && overrides.length > 0) {
        const next = overrides.shift()!
        if (!next) return false
      }
      text += inserted
      rev += 1
      return true
    },
  } as unknown as InputActions
  return {
    actions,
    getText: () => text,
    setInsertResult: (results: boolean[]) => { overrides = [...results] },
  }
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('MicLevelIcon & mergeTranscript', () => {
  it('renders a hollow mic at level 0 and fills upward proportionally to level', () => {
    const view = render(<MicLevelIcon size={16} />)
    expect(view.container.querySelector('[data-mic-fill]')).toBeNull()
    view.rerender(<MicLevelIcon size={16} level={0.5} />)
    const fill = view.container.querySelector('[data-mic-fill]')!
    expect(Number(fill.getAttribute('height'))).toBeCloseTo(4.5)
    expect(Number(fill.getAttribute('y'))).toBeCloseTo(6)
    view.rerender(<MicLevelIcon size={16} level={2} />)
    expect(Number(view.container.querySelector('[data-mic-fill]')!.getAttribute('height'))).toBeCloseTo(9)
  })

  it('inserts at the selection with smart Latin spacing and preserves CJK boundaries', () => {
    expect(mergeTranscript('hello world', { start: 5, end: 5 }, 'there')).toEqual({ text: 'hello there world', caret: 11 })
    expect(mergeTranscript('world', { start: 0, end: 0 }, 'hello')).toEqual({ text: 'hello world', caret: 5 })
    expect(mergeTranscript('hello', { start: 5, end: 5 }, 'world')).toEqual({ text: 'hello world', caret: 11 })
    expect(mergeTranscript('hello ', { start: 6, end: 6 }, 'world')).toEqual({ text: 'hello world', caret: 11 })
    expect(mergeTranscript('你好', { start: 2, end: 2 }, '世界')).toEqual({ text: '你好世界', caret: 4 })
    expect(mergeTranscript('abc', { start: -2, end: 99 }, 'xyz')).toEqual({ text: 'xyz', caret: 3 })
  })
})

describe('useDictationSession guards', () => {
  it('ignores start when unavailable or already active and ignores stop when not recording', () => {
    const startSpy = vi.fn(() => new Promise<ActiveRecorder>(() => {}))
    let api!: ReturnType<typeof useDictationSession>
    function Probe({ transcribe }: { readonly transcribe: DecisionsActions['transcribe'] }) {
      api = useDictationSession({ transcribe, t: transcribe === undefined ? undefined : t, startRecorder: startSpy, onTranscript: () => null })
      return null
    }
    const view = render(<Probe transcribe={undefined} />)
    act(() => { api.start(); api.stop() })
    expect(startSpy).not.toHaveBeenCalled()

    const transcribe: NonNullable<DecisionsActions['transcribe']> = vi.fn(async () => ({ ok: true as const, value: { text: 'x' } }))
    view.rerender(<Probe transcribe={transcribe} />)
    act(() => { api.stop(); api.start(); api.start() })
    expect(startSpy).toHaveBeenCalledOnce()
  })
})

describe('inline dictation in OptionBox and InlineInput', () => {
  it('omits the microphone button when DictationProvider is absent or transcribe is undefined', () => {
    const view = render(
      <OptionBox value="" onChange={() => {}} imagesKey="k1" sessionId={SID} placeholder="Answer…" sendLabel="Send"
        busy={false} onSend={async () => true} />,
    )
    expect(view.container.querySelector('[data-dictate-button]')).toBeNull()
    view.rerender(
      <DictationProvider transcribe={undefined} t={t}>
        <OptionBox value="" onChange={() => {}} imagesKey="k1" sessionId={SID} placeholder="Answer…" sendLabel="Send"
          busy={false} onSend={async () => true} />
      </DictationProvider>,
    )
    expect(view.container.querySelector('[data-dictate-button]')).toBeNull()
  })

  it('fills the hollow mic by audio level while recording, transcribes, inserts at caret, and restores focus', async () => {
    vi.useFakeTimers()
    const rafCallbacks: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })
    const rec = createControlledRecorder()
    const transcribe: NonNullable<DecisionsActions['transcribe']> = vi.fn(async () => ({ ok: true as const, value: { text: 'ship it' } }))

    function Host() {
      const [value, setValue] = useState('Let us now')
      return (
        <DictationProvider transcribe={transcribe} t={t} startRecorder={rec.startRecorder}>
          <OptionBox box="answer" value={value} onChange={setValue} imagesKey="k2" sessionId={SID}
            placeholder="Answer…" sendLabel="Send" busy={false} onSend={async () => true} />
        </DictationProvider>
      )
    }

    // Disabled box disables the idle mic button
    const lockedBox = render(
      <DictationProvider transcribe={transcribe} t={t} startRecorder={rec.startRecorder}>
        <OptionBox value="" onChange={() => {}} imagesKey="k5" sessionId={SID} placeholder="Locked…" sendLabel="Send"
          busy onSend={async () => true} />
      </DictationProvider>,
    )
    expect(lockedBox.container.querySelector<HTMLButtonElement>('[data-dictate-button]')!.disabled).toBe(true)
    lockedBox.unmount()

    const view = render(<Host />)
    const area = screen.getByLabelText<HTMLTextAreaElement>('Answer…')
    area.focus()
    area.setSelectionRange(6, 6)

    const mic = screen.getByRole('button', { name: 'Dictate' })
    expect(view.container.querySelector('[data-mic-fill]')).toBeNull()
    expect(fireEvent.mouseDown(mic)).toBe(false)
    fireEvent.click(mic)
    expect(screen.getByRole('button', { name: 'Cancel dictation' })).toBeTruthy()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Send' }).disabled).toBe(true)

    await act(async () => { rec.resolveStart() })
    const stopBtn = screen.getByRole('button', { name: 'Stop and transcribe' })
    expect(stopBtn.getAttribute('aria-pressed')).toBe('true')
    // Empty level array keeps active floor (15%)
    await act(async () => { vi.advanceTimersByTime(60) })
    expect(Number(view.container.querySelector('[data-mic-fill]')!.getAttribute('height'))).toBeCloseTo(0.15 * 9)
    // Detected audio raises the fill level
    rec.setLevels([0.3, 0.8, 0.5])
    await act(async () => { vi.advanceTimersByTime(60) })
    expect(Number(view.container.querySelector('[data-mic-fill]')!.getAttribute('height'))).toBeCloseTo(0.8 * 9)

    fireEvent.click(stopBtn)
    expect(screen.getByRole('button', { name: 'Cancel dictation' })).toBeTruthy()

    await act(async () => { rec.resolveStop(); await Promise.resolve(); await Promise.resolve() })
    expect(area.value).toBe('Let us ship it now')
    expect(transcribe).toHaveBeenCalledWith({ audioBase64: 'QQ==', mimeType: 'audio/webm' })

    act(() => { for (const cb of rafCallbacks) cb(0) })
    expect(document.activeElement).toBe(area)
    expect(area.selectionStart).toBe(14)
  })

  it('merges at the latest caret or end if the textarea changed while recording, and works in InlineInput', async () => {
    const cancelRaf = vi.spyOn(window, 'cancelAnimationFrame')
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(77)
    const rec = createControlledRecorder()
    const transcribe: NonNullable<DecisionsActions['transcribe']> = vi.fn(async () => ({ ok: true as const, value: { text: 'second' } }))

    const view = render(
      <DictationProvider transcribe={transcribe} t={t} startRecorder={rec.startRecorder}>
        <InlineInput box="follow-up" draftKey="qa.followUp.test" sessionId={SID}
          placeholder="Follow up…" sendLabel="Send" onSend={async () => {}} />
      </DictationProvider>,
    )
    const area = screen.getByLabelText<HTMLTextAreaElement>('Follow up…')
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec.resolveStart() })

    area.focus()
    fireEvent.change(area, { target: { value: 'first' } })
    area.setSelectionRange(5, 5)
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    await act(async () => { rec.resolveStop(); await Promise.resolve(); await Promise.resolve() })
    expect(area.value).toBe('first second')

    view.unmount()
    expect(cancelRaf).toHaveBeenCalledWith(77)
  })

  it('appends at the end when unfocused after editing during recording, and handles cancel + errors', async () => {
    const rec1 = createControlledRecorder()
    const transcribe: NonNullable<DecisionsActions['transcribe']> = vi.fn(async () => ({ ok: true as const, value: { text: 'tail' } }))

    function Host({ startRecorder }: { readonly startRecorder: StartRecorder }) {
      const [value, setValue] = useState('')
      return (
        <DictationProvider transcribe={transcribe} t={t} startRecorder={startRecorder}>
          <OptionBox box="follow-up" value={value} onChange={setValue} imagesKey="k3" sessionId={SID}
            placeholder="Follow up…" sendLabel="Send" busy={false} onSend={async () => true} />
        </DictationProvider>
      )
    }

    const view = render(<Host startRecorder={rec1.startRecorder} />)
    const area = screen.getByLabelText<HTMLTextAreaElement>('Follow up…')
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec1.resolveStart() })
    fireEvent.change(area, { target: { value: 'edited' } })
    area.blur()
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    await act(async () => { rec1.resolveStop(); await Promise.resolve(); await Promise.resolve() })
    expect(area.value).toBe('edited tail')

    // Mic error + dismiss
    const rec2 = createControlledRecorder()
    view.rerender(<Host startRecorder={rec2.startRecorder} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec2.rejectStart() })
    expect(screen.getByRole('alert').textContent).toContain('Microphone access is unavailable')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).toBeNull()

    // Cancel via Escape while recording
    const rec3 = createControlledRecorder()
    view.rerender(<Host startRecorder={rec3.startRecorder} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec3.resolveStart() })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(rec3.cancelSpy).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy()
  })

  it('tolerates null textarea ref inside rAF callback after unmount', async () => {
    let scheduled: FrameRequestCallback | undefined
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { scheduled = cb; return 1 })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    const rec = createControlledRecorder()
    const transcribe: NonNullable<DecisionsActions['transcribe']> = vi.fn(async () => ({ ok: true as const, value: { text: 'ok' } }))
    const view = render(
      <DictationProvider transcribe={transcribe} t={t} startRecorder={rec.startRecorder}>
        <OptionBox value="" onChange={() => {}} imagesKey="k4" sessionId={SID} placeholder="Answer…" sendLabel="Send"
          busy={false} onSend={async () => true} />
      </DictationProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec.resolveStart() })
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    await act(async () => { rec.resolveStop(); await Promise.resolve(); await Promise.resolve() })
    view.unmount()
    expect(() => { scheduled?.(0) }).not.toThrow()
  })
})

describe('ComposerVoiceInput', () => {
  it('stays compact in place during recording, fills mic by audio level, and inserts into activeInputActions or inputActions', async () => {
    vi.useFakeTimers()
    const onActiveChange = vi.fn()
    const chat = createMockInputActions('chat:')
    const qa = createMockInputActions('qa:')
    const rec = createControlledRecorder(true)
    const transcribe: NonNullable<DecisionsActions['transcribe']> = vi.fn(async () => ({ ok: true as const, value: { text: 'hello' } }))

    const view = render(
      <ComposerVoiceInput
        sessionId={SID}
        inputActions={chat.actions}
        activeInputActions={qa.actions}
        composerModeId="decisions-qa"
        locked={false}
        onActiveChange={onActiveChange}
        transcribe={transcribe}
        startRecorder={rec.startRecorder}
        t={t}
      />,
    )
    expect(onActiveChange).toHaveBeenLastCalledWith(false)
    const trigger = screen.getByRole('button', { name: 'Dictate' })
    expect(fireEvent.mouseDown(trigger)).toBe(false)
    fireEvent.click(trigger)
    expect(onActiveChange).toHaveBeenLastCalledWith(false)
    expect(screen.getByRole('button', { name: 'Cancel dictation' })).toBeTruthy()

    await act(async () => { rec.resolveStart() })
    expect(onActiveChange).toHaveBeenLastCalledWith(false)
    rec.setLevels([0.4, 0.75])
    await act(async () => { vi.advanceTimersByTime(60) })
    expect(Number(view.container.querySelector('[data-mic-fill]')!.getAttribute('height'))).toBeCloseTo(0.75 * 9)

    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    await act(async () => { rec.resolveStop(); await Promise.resolve(); await Promise.resolve() })

    expect(qa.getText()).toBe('qa:hello')
    expect(chat.getText()).toBe('chat:')
    expect(onActiveChange).toHaveBeenLastCalledWith(false)

    // Without activeInputActions or readLevels, falls back cleanly to chat inputActions
    const rec2 = createControlledRecorder(false)
    view.rerender(
      <ComposerVoiceInput
        sessionId={SID}
        inputActions={chat.actions}
        locked={false}
        onActiveChange={onActiveChange}
        transcribe={transcribe}
        startRecorder={rec2.startRecorder}
        t={t}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec2.resolveStart() })
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    await act(async () => { rec2.resolveStop(); await Promise.resolve(); await Promise.resolve() })
    expect(chat.getText()).toBe('chat:hello')
  })

  it('falls back to fresh capture on stale span, and expands with Insert when both insertions fail', async () => {
    const onActiveChange = vi.fn()
    const chat = createMockInputActions('')
    const rec1 = createControlledRecorder()
    const transcribe: NonNullable<DecisionsActions['transcribe']> = vi.fn(async () => ({ ok: true as const, value: { text: 'recovered' } }))

    const view = render(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec1.startRecorder} t={t} />,
    )
    chat.setInsertResult([false, true])
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec1.resolveStart() })
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    await act(async () => { rec1.resolveStop(); await Promise.resolve(); await Promise.resolve() })
    expect(chat.getText()).toBe('recovered')

    const rec2 = createControlledRecorder()
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec2.startRecorder} t={t} />,
    )
    chat.setInsertResult([false, false, false, true])
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec2.resolveStart() })
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    await act(async () => { rec2.resolveStop(); await Promise.resolve(); await Promise.resolve() })
    expect(onActiveChange).toHaveBeenLastCalledWith(true)
    expect(screen.getByRole('status').textContent).toBe('Draft changed while transcribing')

    fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
    expect(screen.getByRole('button', { name: 'Insert' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }))
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy()
    expect(onActiveChange).toHaveBeenLastCalledWith(false)
    expect(chat.getText()).toBe('recoveredrecovered')
  })

  it('handles remote errors, empty speech, recorder stop failure, retry, Escape, visibility hide, and mode/session reset', async () => {
    const onActiveChange = vi.fn()
    const chat = createMockInputActions('')
    let mode: 'fail' | 'empty' | 'ok' = 'fail'
    let holdTranscribe: (() => void) | null = null
    const transcribe: NonNullable<DecisionsActions['transcribe']> = vi.fn(async () => {
      if (holdTranscribe !== null) {
        await new Promise<void>((resolve) => { holdTranscribe = resolve })
      }
      if (mode === 'fail') return { ok: false as const, error: { code: 'gateway/internal', message: 'boom' } as never }
      if (mode === 'empty') return { ok: true as const, value: { text: '   ' } }
      return { ok: true as const, value: { text: 'spoken' } }
    })

    const rec1 = createControlledRecorder()
    const view = render(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec1.startRecorder} t={t} />,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.keyDown(document, { key: 'Enter' })

    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec1.resolveStart() })
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    await act(async () => { rec1.resolveStop(); await Promise.resolve(); await Promise.resolve() })
    expect(screen.getByRole('status').textContent).toBe('Transcription failed')

    mode = 'empty'
    const rec2 = createControlledRecorder()
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec2.startRecorder} t={t} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry dictation' }))
    await act(async () => { rec2.resolveStart() })
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    await act(async () => { rec2.resolveStop(); await Promise.resolve(); await Promise.resolve() })
    expect(screen.getByRole('status').textContent).toBe('No speech detected')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy()

    const rec3 = createControlledRecorder()
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec3.startRecorder} t={t} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec3.resolveStart() })
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    await act(async () => { rec3.rejectStop(); await Promise.resolve() })
    expect(screen.getByRole('status').textContent).toBe('Transcription failed')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))

    // Cancel while requesting -> late resolve cancels handle; late reject ignored
    const rec4 = createControlledRecorder()
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec4.startRecorder} t={t} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel dictation' }))
    await act(async () => { rec4.resolveStart() })
    expect(rec4.cancelSpy).toHaveBeenCalledOnce()

    const rec5 = createControlledRecorder()
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec5.startRecorder} t={t} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    await act(async () => { rec5.rejectStart() })
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy()

    // Cancel while transcribing ignores late stop resolve, late stop reject, and late transcribe
    mode = 'ok'
    const rec6 = createControlledRecorder()
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec6.startRecorder} t={t} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec6.resolveStart() })
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel dictation' }))
    await act(async () => { rec6.resolveStop(); await Promise.resolve() })
    expect(chat.getText()).toBe('')

    const rec7 = createControlledRecorder()
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec7.startRecorder} t={t} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec7.resolveStart() })
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel dictation' }))
    await act(async () => { rec7.rejectStop(); await Promise.resolve() })
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy()

    const rec8 = createControlledRecorder()
    holdTranscribe = () => {}
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec8.startRecorder} t={t} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec8.resolveStart() })
    fireEvent.click(screen.getByRole('button', { name: 'Stop and transcribe' }))
    await act(async () => { rec8.resolveStop(); await Promise.resolve() })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel dictation' }))
    await act(async () => { holdTranscribe?.(); holdTranscribe = null; await Promise.resolve() })
    expect(chat.getText()).toBe('')

    // Document visibilitychange cancels recording when hidden
    const rec9 = createControlledRecorder()
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec9.startRecorder} t={t} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec9.resolveStart() })
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    fireEvent(document, new Event('visibilitychange'))
    expect(rec9.cancelSpy).not.toHaveBeenCalled()
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    fireEvent(document, new Event('visibilitychange'))
    expect(rec9.cancelSpy).toHaveBeenCalledOnce()
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })

    // Mode / session switch resets in-flight recording
    const rec10 = createControlledRecorder()
    view.rerender(
      <ComposerVoiceInput sessionId={SID} composerModeId="decisions-qa" inputActions={chat.actions} locked={false}
        onActiveChange={onActiveChange} transcribe={transcribe} startRecorder={rec10.startRecorder} t={t} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    await act(async () => { rec10.resolveStart() })
    view.rerender(
      <ComposerVoiceInput sessionId={'sess-other' as SessionId} inputActions={chat.actions} locked={false}
        onActiveChange={onActiveChange} transcribe={transcribe} startRecorder={rec10.startRecorder} t={t} />,
    )
    expect(rec10.cancelSpy).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy()

    // Locked composer disables idle mic, but keeps requesting/recording stoppable/cancellable
    const rec11 = createControlledRecorder()
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec11.startRecorder} t={t} />,
    )
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Dictate' }).disabled).toBe(true)
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec11.startRecorder} t={t} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec11.startRecorder} t={t} />,
    )
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Cancel dictation' }).disabled).toBe(false)
    await act(async () => { rec11.resolveStart() })
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Stop and transcribe' }).disabled).toBe(false)

    // Starting composer dictation invokes onStartDictation (which pauses active read-aloud)
    const onStartDictation = vi.fn()
    const rec12 = createControlledRecorder()
    view.rerender(
      <ComposerVoiceInput sessionId={SID} inputActions={chat.actions} locked={false} onActiveChange={onActiveChange}
        transcribe={transcribe} startRecorder={rec12.startRecorder} onStartDictation={onStartDictation} t={t} />,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    expect(onStartDictation).toHaveBeenCalledOnce()
  })
})
