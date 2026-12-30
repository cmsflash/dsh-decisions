// @vitest-environment jsdom
/** Client tests for On the Go mode (thread tab, global On the Go toggle, Quiet tab, and 1-tap dictation). */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DecisionRecord, ItemRecord, QaFamilyRecord, ThreadView } from '../../src/host/types.ts'
import type { CatalogState, DecisionsActions, ThreadBodiesState } from '../../src/client/contract.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { formatElapsed, quietThreads, shortOptionHint, threadOnTheGoPages } from '../../src/client/on-the-go/model.ts'
import { mountOnTheGoArea } from '../../src/client/on-the-go/mount.ts'
import { OnTheGoView, type OnTheGoViewProps } from '../../src/client/on-the-go/OnTheGoView.tsx'
import { createBrowserDictationCues } from '../../src/client/on-the-go/chime.ts'
import { startBrowserRecorder, WAVE_BAR_COUNT, type ActiveRecorder } from '../../src/client/on-the-go/recorder.ts'
import {
  classifyMove, computeVelocity, CONTINUOUS_PLAY_DELAY_MS, decideSwipeTarget, prefersReducedMotion, rubberBandOffset,
  DISMISS_ENTER_MS, DISMISS_EXIT_MS,
} from '../../src/client/on-the-go/swipe.ts'
import { DecisionsPage, type DecisionsPageProps } from '../../src/client/page/DecisionsPage.tsx'
import { QuietThreads } from '../../src/client/page/QuietThreads.tsx'
import { ReadAloudProvider } from '../../src/client/shared/read-aloud.tsx'
import { itemId, SID } from './view-read-fixtures.client.ts'

afterEach(() => {
  cleanup()
  sessionStorage.clear()
})

const AT = '2026-12-28T20:00:00.000Z'
const SID2 = SessionId('session-two')
const SID_DETACHED = SessionId('session-detached')
const SID_ATTACHED = SessionId('session-attached')
const SID_BLANK = SessionId('session-blank')
const SID_ARCHIVED = SessionId('session-archived')

function swipeViewport(fromX: number, toX: number, opts?: { readonly pointerId?: number; readonly dy?: number }): void {
  const viewport = document.querySelector<HTMLElement>('[data-otg-swipe-viewport]')!
  const pointerId = opts?.pointerId ?? 1
  const dy = opts?.dy ?? 0
  fireEvent.pointerDown(viewport, { pointerId, pointerType: 'touch', button: 0, clientX: fromX, clientY: 200 })
  fireEvent.pointerMove(viewport, { pointerId, pointerType: 'touch', clientX: (fromX + toX) / 2, clientY: 200 + dy / 2 })
  fireEvent.pointerMove(viewport, { pointerId, pointerType: 'touch', clientX: toX, clientY: 200 + dy })
  fireEvent.pointerUp(viewport, { pointerId, pointerType: 'touch', clientX: toX, clientY: 200 + dy })
}

function fireTransformTransitionEnd(element: HTMLElement, propertyName = 'transform'): void {
  const event = new Event('transitionend', { bubbles: true })
  Object.defineProperty(event, 'propertyName', { value: propertyName })
  fireEvent(element, event)
}

function fireAnimationEnd(element: HTMLElement): void {
  const type = typeof window.AnimationEvent === 'function' ? 'animationend' : 'webkitAnimationEnd'
  fireEvent(element, new Event(type, { bubbles: true }))
}

const CONV_OWNER = {} as OnTheGoViewProps
const PAGE_OWNER = {} as DecisionsPageProps

function wsSnap(archivedSessionIds: readonly SessionId[] = []) {
  return { items: [], archivedSessionIds, pinnedSessionIds: [], state: 'idle' as const, phase: 'ready' as const, error: null }
}

function makeT() {
  const ctx = new Context()
  const locale = new LocaleRuntime(ctx)
  locale.register('decisions', dictionaries)
  return locale.bind('decisions')
}

function decisionItem(overrides: Partial<DecisionRecord> = {}): DecisionRecord {
  return {
    kind: 'decision',
    id: itemId('dui_00000000000000000000000000000001'),
    sessionId: SID,
    number: 1,
    title: 'Close superseded PRs #13806-#13811 and clean up worktree after takeover?',
    summary: 'Close superseded PRs and clean up worktree?',
    context: 'Full decision context.',
    options: [
      { letter: 'A', text: '**Close & clean** — close all PRs and remove worktree.' },
      { letter: 'B', text: 'Keep worktree for another day.' },
    ],
    recommendation: { option: 'A', reason: 'Cleanest path.' },
    revision: 1,
    followUps: [
      {
        index: 1,
        question: 'Does closing those PRs delete remote branches?',
        summary: 'Does closing delete remote branches?',
        askedAt: AT,
        askedIn: 'view',
        answer: 'No, branches stay on GitHub.',
        answeredAt: AT,
      },
      {
        index: 2,
        question: 'Dropped follow-up',
        summary: 'Dropped follow-up',
        askedAt: AT,
        askedIn: 'view',
        dropped: { at: AT, by: 'user' },
      },
    ],
    state: 'open',
    answers: [],
    urgency: { tier: 'now', reason: 'Road trip' },
    links: {},
    raisedAt: AT,
    updatedAt: AT,
    history: [{ at: AT, by: 'thread', what: 'raised' }],
    ...overrides,
  }
}

function qaItem(overrides: Partial<QaFamilyRecord> = {}): QaFamilyRecord {
  return {
    kind: 'qa',
    id: itemId('dui_00000000000000000000000000000002'),
    sessionId: SID,
    number: 1,
    entries: [
      {
        index: 0,
        question: 'Is our Slack MCP skill outdated?',
        summary: 'Is Slack MCP skill outdated?',
        askedAt: AT,
        askedIn: 'view',
        answer: 'No, both use the same scopes.',
        answeredAt: AT,
      },
      {
        index: 1,
        question: 'What about the redirect port?',
        summary: 'What about redirect port?',
        askedAt: AT,
        askedIn: 'view',
      },
    ],
    state: 'live',
    links: {},
    raisedAt: AT,
    updatedAt: AT,
    history: [{ at: AT, by: 'user', what: 'raised' }],
    ...overrides,
  }
}

function makeActions(overrides: Partial<DecisionsActions> = {}, omit?: readonly ('drop' | 'sendChat' | 'transcribe')[]): DecisionsActions {
  const base: DecisionsActions = {
    archiveSupported: true,
    archive: vi.fn(async () => ({ ok: true as const, value: {} as never })),
    archiveEntry: vi.fn(async () => ({ ok: true as const, value: {} as never })),
    archived: vi.fn(async () => ({ ok: true as const, value: { items: [], total: 0 } })),
    archivedCount: vi.fn(async () => ({ ok: true as const, value: { decision: 0, qa: 0, log: 0 } })),
    restore: vi.fn(async () => ({ ok: true as const, value: {} as never })),
    answer: vi.fn(async () => ({ ok: true as const, value: { outcome: 'recorded' as const, answerId: 'dua_1' as never, item: decisionItem() } })),
    cancelAnswer: vi.fn(async () => ({ ok: true as const, value: { outcome: 'undone' as const, item: decisionItem() } })),
    followUp: vi.fn(async () => ({ ok: true as const, value: { outcome: 'recorded' as const, label: 'D1.2', item: decisionItem() } })),
    ask: vi.fn(async () => ({ ok: true as const, value: { outcome: 'sent' as const, item: null } })),
    drop: vi.fn(async () => ({ ok: true as const, value: qaItem() })),
    sendChat: vi.fn(async () => ({ ok: true as const, value: { outcome: 'sent' as const } })),
    transcribe: vi.fn(async () => ({ ok: true as const, value: { text: 'Spoken reply text' } })),
    markSeen: vi.fn(async () => ({ ok: true as const, value: undefined })),
    enable: vi.fn(async () => ({ ok: true as const, value: undefined })),
    ...overrides,
  }
  if (omit === undefined) return base
  const copy: Record<string, unknown> = { ...base }
  for (const key of omit) delete copy[key]
  return copy as unknown as DecisionsActions
}

describe('On the Go model & helpers', () => {
  it('flattens thread items in unified order, shortens option hints, formats elapsed, and derives Quiet threads', () => {
    const d1 = decisionItem()
    const d2 = decisionItem({
      id: itemId('dui_00000000000000000000000000000003'),
      number: 2,
      urgency: { tier: 'low' },
      followUps: [],
    })
    const q1 = qaItem()
    const d3 = decisionItem({
      id: itemId('dui_00000000000000000000000000000004'),
      number: 3,
      urgency: { tier: 'low' },
      raisedAt: '2026-12-29T00:00:00.000Z',
      followUps: [],
    })
    const q2 = qaItem({
      id: itemId('dui_00000000000000000000000000000005'),
      number: 2,
      entries: [
        { index: 0, question: 'Second Q?', summary: 'Second Q?', askedAt: AT, askedIn: 'view' },
        { index: 1, question: 'Dropped Q fu', summary: 'Dropped Q fu', askedAt: AT, askedIn: 'view', dropped: { at: AT, by: 'user' } },
      ],
    })
    const d4 = decisionItem({
      id: itemId('dui_00000000000000000000000000000006'),
      number: 4,
      urgency: { tier: 'low' },
      raisedAt: '2026-12-29T00:00:00.000Z',
      followUps: [],
    })
    const pages = threadOnTheGoPages([d4, d3, d2, d1, q2, q1])
    expect(pages.map(p => [p.kind, p.label])).toEqual([
      ['decision', 'D1'],
      ['decision-followup', 'D1.1'],
      ['decision', 'D2'],
      ['decision', 'D3'],
      ['decision', 'D4'],
      ['qa-root', 'Q1'],
      ['qa-followup', 'Q1.1'],
      ['qa-root', 'Q2'],
    ])
    expect(formatElapsed(12)).toBe('0:12')
    expect(threadOnTheGoPages([d1, q1], undefined, 'decisions').every(p => p.kind === 'decision' || p.kind === 'decision-followup')).toBe(true)
    expect(threadOnTheGoPages([d1, q1], undefined, 'qa').every(p => p.kind === 'qa-root' || p.kind === 'qa-followup')).toBe(true)
    const droppedRootQa = qaItem({
      entries: [
        { ...q1.entries[0]!, dropped: { at: AT, by: 'user' } },
        q1.entries[1]!,
      ],
    })
    expect(threadOnTheGoPages([droppedRootQa]).map(p => [p.kind, p.label])).toEqual([['qa-followup', 'Q1.1']])
    const archivedRootQa = qaItem({
      entries: [
        { ...q1.entries[0]!, archivedAt: AT },
        q1.entries[1]!,
      ],
    })
    expect(threadOnTheGoPages([archivedRootQa]).map(p => [p.kind, p.label])).toEqual([['qa-followup', 'Q1.1']])

    expect(shortOptionHint('**Close & clean** — remove worktree')).toBe('Close & clean')
    expect(shortOptionHint('[Verylonglinktextwithoutanyspacesatall](https://x.y)')).toMatch(/…$/u)
    expect(formatElapsed(-5)).toBe('0:00')
    expect(formatElapsed(65)).toBe('1:05')

    const catalog: CatalogState = {
      status: 'ready',
      threads: new Map(),
      itemsBySession: new Map([
        [SID, [{ id: d1.id, sessionId: SID, kind: 'decision', number: 1, label: 'D1', title: d1.title, state: 'open', move: 'user', raisedAt: AT, updatedAt: AT }]],
        [SID2, []],
      ]),
    }
    const sessions = {
      ids: [SID, SID2, SID_DETACHED, SID_ATTACHED, SID_BLANK, SID_ARCHIVED],
      byId: {
        [SID]: { id: SID, title: 'Has decision', updatedAt: 500 },
        [SID2]: { id: SID2, title: 'Quiet root' },
        [SID_DETACHED]: { id: SID_DETACHED, title: 'Quiet detached', updatedAt: 300 },
        [SID_ATTACHED]: { id: SID_ATTACHED, title: 'Attached report', updatedAt: 400 },
        [SID_BLANK]: { id: SID_BLANK, title: 'Blank', blank: true, updatedAt: 600 },
        [SID_ARCHIVED]: { id: SID_ARCHIVED, title: 'Archived', updatedAt: 700 },
      },
    } as never
    const rows = quietThreads(
      catalog,
      sessions,
      { [SID_DETACHED]: SID, [SID_ATTACHED]: SID },
      [SID_DETACHED],
      new Set([SID_ARCHIVED]),
    )
    expect(rows.map(r => [r.sessionId, r.detached])).toEqual([
      [SID_DETACHED, true],
      [SID2, false],
    ])
  })

  it('computes swipe axis lock, rubber-banding, velocity, commit decisions, and reduced-motion detection', () => {
    expect(classifyMove(3, 4)).toBe('pending')
    expect(classifyMove(14, 2)).toBe('horizontal')
    expect(classifyMove(4, 14)).toBe('vertical')

    expect(rubberBandOffset(-60, 400, false, true)).toBe(-60)
    expect(rubberBandOffset(60, 400, true, false)).toBe(60)
    const resistedRight = rubberBandOffset(100, 400, false, true)
    expect(resistedRight).toBeGreaterThan(0)
    expect(resistedRight).toBeLessThan(100)
    const resistedLeft = rubberBandOffset(-100, 0, true, false)
    expect(resistedLeft).toBeLessThan(0)
    expect(resistedLeft).toBeGreaterThan(-100)

    expect(computeVelocity([])).toBe(0)
    expect(computeVelocity([{ x: 100, t: 10 }])).toBe(0)
    expect(computeVelocity([{ x: 200, t: 0 }, { x: 180, t: 100 }, { x: 120, t: 150 }])).toBe(-1.2)
    expect(computeVelocity([{ x: 200, t: 100 }, { x: 180, t: 120 }, { x: 120, t: 150 }])).toBe(-1.6)
    expect(computeVelocity([{ x: 100, t: 100 }, { x: 120, t: 100 }])).toBe(20)

    expect(decideSwipeTarget(-100, 0, 360, false, true)).toBe(1)
    expect(decideSwipeTarget(-30, -0.5, 360, false, true)).toBe(1)
    expect(decideSwipeTarget(100, 0, 360, true, false)).toBe(-1)
    expect(decideSwipeTarget(30, 0.5, 360, true, false)).toBe(-1)
    expect(decideSwipeTarget(-20, -0.1, 360, true, true)).toBe(0)
    expect(decideSwipeTarget(-50, 0, 0, false, true)).toBe(1)

    const origMatchMedia = window.matchMedia
    try {
      Object.defineProperty(window, 'matchMedia', { value: undefined, configurable: true })
      expect(prefersReducedMotion()).toBe(false)
      Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: true }), configurable: true })
      expect(prefersReducedMotion()).toBe(true)
    } finally {
      Object.defineProperty(window, 'matchMedia', { value: origMatchMedia, configurable: true })
    }
  })
})

describe('browser recorder', () => {
  it('captures audio chunks to base64 and stops all tracks on stop and cancel', async () => {
    const trackStop = vi.fn()
    const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream
    const getUserMedia = vi.fn(async () => stream)
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })

    class FakeMediaRecorder {
      static isTypeSupported = (m: string) => m === 'audio/webm'
      state = 'inactive'
      mimeType = 'audio/webm'
      private listeners = new Map<string, ((ev: unknown) => void)[]>()
      addEventListener(type: string, fn: (ev: unknown) => void) {
        this.listeners.set(type, [...this.listeners.get(type) ?? [], fn])
      }
      start() { this.state = 'recording' }
      stop() {
        this.state = 'inactive'
        for (const fn of this.listeners.get('dataavailable') ?? []) fn({ data: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }) })
        for (const fn of this.listeners.get('stop') ?? []) fn({})
      }
    }
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
    try {
      const rec = await startBrowserRecorder()
      const clip = await rec.stop()
      expect(clip.mimeType).toBe('audio/webm')
      expect(clip.audioBase64).toBe(btoa('\u0001\u0002\u0003'))
      expect(trackStop).toHaveBeenCalled()
      await expect(rec.stop()).rejects.toThrow('Recorder already stopped')

      const rec2 = await startBrowserRecorder()
      rec2.cancel()
      rec2.cancel()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('rejects cleanly when mediaDevices is absent, constructor throws, or recorder fires error', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
    await expect(startBrowserRecorder()).rejects.toThrow('Microphone recording is not supported')

    const trackStop = vi.fn()
    const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => stream }, configurable: true })

    class ThrowingRecorder {
      constructor() { throw new Error('unsupported codec') }
    }
    vi.stubGlobal('MediaRecorder', ThrowingRecorder)
    try {
      await expect(startBrowserRecorder()).rejects.toThrow('unsupported codec')
      expect(trackStop).toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }

    class ErrorRecorder {
      state = 'inactive'
      mimeType = ''
      private listeners = new Map<string, ((ev: unknown) => void)[]>()
      addEventListener(type: string, fn: (ev: unknown) => void) {
        this.listeners.set(type, [...this.listeners.get(type) ?? [], fn])
      }
      start() { this.state = 'recording' }
      stop() {
        this.state = 'inactive'
        for (const fn of this.listeners.get('dataavailable') ?? []) fn({ data: new Blob([]) })
        for (const fn of this.listeners.get('error') ?? []) fn({})
      }
    }
    vi.stubGlobal('MediaRecorder', ErrorRecorder)
    try {
      const rec = await startBrowserRecorder()
      await expect(rec.stop()).rejects.toThrow('Audio recording failed')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('creates a live Web Audio waveform meter when AudioContext is available and tolerates AudioContext failures', async () => {
    const trackStop = vi.fn()
    const closeAudio = vi.fn(async () => {})
    const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => stream }, configurable: true })
    class OkRecorder {
      state = 'inactive'
      mimeType = 'audio/webm'
      private listeners = new Map<string, ((ev: unknown) => void)[]>()
      addEventListener(type: string, fn: (ev: unknown) => void) {
        this.listeners.set(type, [...this.listeners.get(type) ?? [], fn])
      }
      start() { this.state = 'recording' }
      stop() {
        this.state = 'inactive'
        for (const fn of this.listeners.get('stop') ?? []) fn({})
      }
    }
    class FakeAudioContext {
      createMediaStreamSource() { return { connect: vi.fn() } }
      createAnalyser() {
        return {
          fftSize: 64,
          smoothingTimeConstant: 0,
          getByteTimeDomainData(buf: Uint8Array) {
            for (let i = 0; i < buf.length; i += 1) buf[i] = i < 8 ? 128 : 220
          },
        }
      }
      close = closeAudio
    }
    vi.stubGlobal('MediaRecorder', OkRecorder)
    vi.stubGlobal('AudioContext', FakeAudioContext)
    try {
      const rec = await startBrowserRecorder()
      expect(rec.readLevels).toBeDefined()
      const bars = rec.readLevels!()
      expect(bars).toHaveLength(WAVE_BAR_COUNT)
      expect(bars[0]).toBeCloseTo(0.18, 2)
      expect(bars[1]).toBe(1)
      rec.cancel()
      expect(closeAudio).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
    }

    class ThrowingAudioContext {
      constructor() { throw new Error('blocked') }
    }
    vi.stubGlobal('MediaRecorder', OkRecorder)
    vi.stubGlobal('AudioContext', ThrowingAudioContext)
    try {
      const rec = await startBrowserRecorder()
      expect(rec.readLevels).toBeUndefined()
      rec.cancel()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('Inline button-only dictation (D1: A)', () => {
  function renderDeck(actions: DecisionsActions, startRecorder?: () => Promise<ActiveRecorder>) {
    const t = makeT()
    const items: ItemRecord[] = [decisionItem(), qaItem()]
    const bodiesStore = createSnapshotStore<ThreadBodiesState>({
      status: 'ready',
      view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items },
    })
    return render(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={actions}
        openFile={vi.fn()}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(bodiesStore.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={startRecorder}
      />,
    )
  }

  it('animates the tapped button with live waveform, morphs sibling or voice row into Cancel, and sends on second tap', async () => {
    const readLevels = vi.fn(() => [0.4, 0.9, 0.5, 1, 0.6, 0.8, 0.3, 0.7])
    const makeRec = (): ActiveRecorder => ({
      readLevels,
      stop: vi.fn(async () => ({ audioBase64: 'AQID', mimeType: 'audio/webm' })),
      cancel: vi.fn(),
    })
    const actions = makeActions()
    let currentRec = makeRec()
    renderDeck(actions, async () => { currentRec = makeRec(); return currentRec })

    // 1. Custom option tile recording morphs bottom voice row into full-width Cancel recording
    vi.useFakeTimers()
    try {
      fireEvent.click(screen.getByRole('button', { name: /Custom option/i }))
      await act(async () => { await Promise.resolve() })
      const recTile = document.querySelector<HTMLButtonElement>('[data-otg-action="custom"][data-otg-recording="true"]')!
      expect(recTile.disabled).toBe(false)
      expect(document.querySelector('[data-otg-waveform]')).toBeTruthy()
      expect(screen.getByRole('button', { name: /Cancel recording/i })).toBeTruthy()
      // Swipe and keyboard are paused while recording
      fireEvent.pointerDown(document.querySelector('[data-otg-swipe-viewport]')!, { pointerId: 1, clientX: 200, clientY: 200 })
      fireEvent.keyDown(document.querySelector('[data-on-the-go-deck]')!, { key: 'ArrowRight' })
      // Clock tick and live waveform meter update the button
      act(() => { vi.advanceTimersByTime(1100) })
      expect(readLevels).toHaveBeenCalled()
      expect(recTile.textContent).toContain('0:01')
      // Cancel recording stops recorder without sending
      fireEvent.click(screen.getByRole('button', { name: /Cancel recording/i }))
      expect(currentRec.cancel).toHaveBeenCalledOnce()
      expect(document.querySelector('[data-otg-recording="true"]')).toBeNull()
    } finally {
      vi.useRealTimers()
    }

    // 2. Follow-up recording morphs right sibling into Cancel, then tapping active button stops & sends
    fireEvent.click(screen.getByRole('button', { name: /^Follow-up$/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-action="follow-up"][data-otg-recording="true"]')?.disabled).toBe(false) })
    expect(screen.getByRole('button', { name: /^Cancel$/i })).toBeTruthy()
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(actions.followUp).toHaveBeenCalledWith(expect.objectContaining({ text: 'Spoken reply text' })) })
  })

  it('surfaces inline error toasts for no-mic, empty speech, missing/failed transcribe, thrown stop, and late resolve/reject after cancel', async () => {
    const fakeRecorder = (): ActiveRecorder => ({
      stop: vi.fn(async () => ({ audioBase64: 'AQID', mimeType: 'audio/webm' })),
      cancel: vi.fn(),
    })

    // 1. Default startBrowserRecorder fallback with no mediaDevices
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
    const r0 = renderDeck(makeActions())
    fireEvent.click(screen.getByRole('button', { name: /Dictate chat/i }))
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain('Microphone access is unavailable') })
    r0.unmount()

    // 2. Empty speech
    const r1 = renderDeck(makeActions({ transcribe: vi.fn(async () => ({ ok: true as const, value: { text: '   ' } })) }), async () => fakeRecorder())
    fireEvent.click(screen.getByRole('button', { name: /Dictate chat/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain('No speech detected') })
    r1.unmount()

    // 3. Missing transcribe action
    const r2 = renderDeck(makeActions({}, ['transcribe']), async () => fakeRecorder())
    fireEvent.click(screen.getByRole('button', { name: /Dictate chat/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain('Transcription failed') })
    r2.unmount()

    // 4. Remote transcribe ok:false + thrown recorder.stop()
    const r3 = renderDeck(
      makeActions({ transcribe: vi.fn(async () => ({ ok: false as const, error: { code: 'gateway/internal', message: 'fail' } as never })) }),
      async () => fakeRecorder(),
    )
    fireEvent.click(screen.getByRole('button', { name: /Custom option/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain('Transcription failed') })
    r3.unmount()

    const r5 = renderDeck(makeActions(), async () => ({ stop: async () => { throw new Error('boom') }, cancel: vi.fn() }))
    fireEvent.click(screen.getByRole('button', { name: /Dictate chat/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain('Transcription failed') })
    r5.unmount()

    // 5. Late resolve and late reject after unmount/cancel are ignored safely
    let resolveStart!: (rec: ActiveRecorder) => void
    const lateCancel = vi.fn()
    const r6 = renderDeck(makeActions(), () => new Promise<ActiveRecorder>((resolve) => { resolveStart = resolve }))
    fireEvent.click(screen.getByRole('button', { name: /Dictate chat/i }))
    r6.unmount()
    resolveStart({ stop: async () => ({ audioBase64: '', mimeType: 'audio/webm' }), cancel: lateCancel })
    await waitFor(() => { expect(lateCancel).toHaveBeenCalledOnce() })

    let rejectStart!: (err: Error) => void
    const r7 = renderDeck(makeActions(), () => new Promise<ActiveRecorder>((_res, rej) => { rejectStart = rej }))
    fireEvent.click(screen.getByRole('button', { name: /Dictate chat/i }))
    r7.unmount()
    rejectStart(new Error('late err'))
  })
})

describe('OnTheGoView and Global DecisionsPage (4 tabs)', () => {
  it('navigates all 4 page types in OnTheGoView, plays audio, answers without a toast, peeks full text, and dictates', async () => {
    const t = makeT()
    const toggleSource = vi.fn()
    const stopItem = vi.fn()
    const stopEntry = vi.fn()
    const readAloudClient = {
      state: () => createSnapshotStore({ activeMessageId: undefined, status: 'idle' as const, truncated: false }),
      sourceKey: (s: string, k: string) => `${s}:${k}`,
      toggleSource,
      stopSource: vi.fn(),
    }
    const actions = makeActions({
      readAloud: {
        client: createSnapshotStore(readAloudClient),
        stopItem,
        stopEntry,
      },
    })
    const items: ItemRecord[] = [decisionItem(), qaItem()]
    const view: ThreadView = { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items }
    const bodiesStore = createSnapshotStore<ThreadBodiesState>({ status: 'ready', view })
    const catalogStore = createSnapshotStore<CatalogState>({
      status: 'ready',
      threads: new Map(),
      itemsBySession: new Map([[SID, [{
        id: items[1]!.id, sessionId: SID, kind: 'qa', number: 1, label: 'Q1', title: 'Q', state: 'live', move: 'none', unseenAnswer: true, raisedAt: AT, updatedAt: AT,
      }]]]),
    })
    const wsStore = createSnapshotStore(wsSnap())
    const fakeRecorder: ActiveRecorder = {
      stop: vi.fn(async () => ({ audioBase64: 'AQID', mimeType: 'audio/webm' })),
      cancel: vi.fn(),
    }
    render(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={actions}
        openFile={vi.fn()}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel(catalogStore.getSnapshot())}
        useBodies={sel => sel(bodiesStore.getSnapshot())}
        useWorkspaces={sel => sel(wsStore.getSnapshot())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={async () => fakeRecorder}
      />,
    )

    // Page 1: Decision Cockpit Split (D1: A)
    expect(screen.getByText('Close superseded PRs and clean up worktree?')).toBeTruthy()
    expect(document.querySelector('[data-otg-followup-count]')?.textContent).toBe('1')
    expect(screen.queryByRole('button', { name: /^Drop/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Prev/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Next/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Play decision/i }))
    expect(toggleSource).toHaveBeenCalledWith(SID, 'decisions', `${items[0]!.id}:core`)

    // Peek full text
    fireEvent.click(screen.getByRole('button', { name: /Full text/i }))
    expect(screen.getByText(/Full decision context/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Hide text/i }))

    // Click option A: no confirmation toast, and its audio stops
    fireEvent.click(screen.getByRole('button', { name: /A/ }))
    await waitFor(() => { expect(actions.answer).toHaveBeenCalledWith(expect.objectContaining({ option: 'A', from: 'view' })) })
    expect(stopItem).toHaveBeenCalledWith(SID, items[0]!.id, [1, 2])
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()

    // Swipe left -> Page 2: Decision Follow-up with Giant Play Orb (D2: B)
    swipeViewport(240, 120)
    expect(screen.getByText('Does closing delete remote branches?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Drop$/i }))
    await waitFor(() => { expect(actions.drop).toHaveBeenCalledWith({ itemId: items[0]!.id, entryIndex: 1 }) })
    expect(stopEntry).toHaveBeenCalledWith(SID, items[0]!.id, 1)
    fireEvent.click(screen.getByRole('button', { name: /Play follow-up/i }))
    expect(toggleSource).toHaveBeenCalledWith(SID, 'decisions', `${items[0]!.id}:entry:1`)

    // Dictate to agent (direct chat)
    fireEvent.click(screen.getByRole('button', { name: /To agent/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(actions.sendChat).toHaveBeenCalledWith(expect.objectContaining({ sessionId: SID, text: 'Spoken reply text' })) })

    // Swipe left -> Page 3: Root Q&A with Giant Play Orb
    swipeViewport(240, 120)
    expect(screen.getByText('Is Slack MCP skill outdated?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Drop answer$/i }))
    await waitFor(() => { expect(actions.drop).toHaveBeenCalledWith({ itemId: items[1]!.id, entryIndex: 0, answerOnly: true }) })
    expect(stopEntry).toHaveBeenCalledWith(SID, items[1]!.id, 0)
    fireEvent.click(screen.getByRole('button', { name: /New question/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(actions.ask).toHaveBeenCalledWith(expect.objectContaining({ sessionId: SID, text: 'Spoken reply text' })) })

    // Swipe left -> Page 4: Unanswered Q&A Follow-up (Play orb disabled)
    swipeViewport(240, 120)
    expect(screen.getByText('What about redirect port?')).toBeTruthy()
    expect((screen.getByRole('button', { name: /Waiting for answer/i }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: /^Drop$/i })).toBeTruthy()
  })

  it('stops read-aloud for pages that leave the deck when a decision resolves or a follow-up is dropped', async () => {
    const t = makeT()
    const stopItem = vi.fn()
    const stopEntry = vi.fn()
    const actions = makeActions({
      readAloud: {
        client: createSnapshotStore(undefined),
        stopItem,
        stopEntry,
      },
    })
    const items: ItemRecord[] = [decisionItem(), qaItem()]
    const bodiesStore = createSnapshotStore<ThreadBodiesState>({
      status: 'ready',
      view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items },
    })
    const view = () => (
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={actions}
        openFile={vi.fn()}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(bodiesStore.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
      />
    )
    const { rerender } = render(view())
    bodiesStore.set({
      status: 'ready',
      view: {
        thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } },
        items: [
          decisionItem({ state: 'answered' }),
          qaItem({
            entries: [
              items[1]!.kind === 'qa' ? items[1]!.entries[0]! : qaItem().entries[0]!,
              {
                ...qaItem().entries[1]!,
                dropped: { at: AT, by: 'user' },
              },
            ],
          }),
        ],
      },
    })
    rerender(view())
    await waitFor(() => { expect(stopItem).toHaveBeenCalledWith(SID, items[0]!.id, [1, 2]) })
    expect(stopEntry).toHaveBeenCalledWith(SID, items[0]!.id, 1)
    expect(stopEntry).toHaveBeenCalledWith(SID, items[1]!.id, 1)
  })

  it('renders DecisionsPage 4-tab header, switches to Global On the Go with big Decisions/Q&A toggle, and renders Quiet tab', async () => {
    const t = makeT()
    const d1 = decisionItem()
    const q1 = qaItem()
    const openItem = vi.fn()
    const catalog: CatalogState = {
      status: 'ready',
      threads: new Map([[SID, { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }]]),
      itemsBySession: new Map([
        [SID, [
          { id: d1.id, sessionId: SID, kind: 'decision', number: 1, label: 'D1', title: d1.title, summary: d1.summary!, state: 'open', move: 'user', raisedAt: AT, updatedAt: AT },
          { id: q1.id, sessionId: SID, kind: 'qa', number: 1, label: 'Q1', title: 'Q1', summary: 'Is Slack MCP skill outdated?', state: 'live', move: 'none', raisedAt: AT, updatedAt: AT },
        ]],
      ]),
    }
    const bodies: ThreadBodiesState = {
      status: 'ready',
      view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [d1, q1] },
    }
    const sessions = {
      ids: [SID, SID2, SID_DETACHED],
      byId: {
        [SID]: { id: SID, title: 'Active thread', updatedAt: 500 },
        [SID2]: { id: SID2, title: 'Quiet root', updatedAt: 200 },
        [SID_DETACHED]: { id: SID_DETACHED, title: 'Quiet detached', updatedAt: 300 },
      },
    } as never
    const workspaces = {
      archivedSessionIds: [],
      sessionParents: { [SID_DETACHED]: SID },
      detachedSessionIds: [SID_DETACHED],
    } as never
    const statuses = new Map([[SID_DETACHED, { running: true }]]) as never

    render(
      <DecisionsPage
        {...PAGE_OWNER}
        t={t}
        requests={makeActions()}
        refresh={vi.fn()}
        openArchive={vi.fn()}
        closeArchive={vi.fn()}
        moreArchive={vi.fn()}
        restoreArchive={vi.fn(async () => true)}
        openItem={openItem}
        openFile={vi.fn()}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel(catalog)}
        useBodies={((_key: string, sel: (s: ThreadBodiesState) => unknown) => sel(bodies)) as never}
        useArchive={((_key: string, sel: (s: unknown) => unknown) => sel({ supported: false, status: 'idle', total: 0, items: [], loadingMore: false, loadError: null, errorPage: null, restoring: new Set(), restoreErrors: new Map() })) as never}
        useSessions={sel => sel(sessions)}
        useWorkspaces={sel => sel(workspaces)}
        useSessionStatus={sel => sel(statuses)}
      />,
    )

    // Switch to Global On the Go tab (D3: A)
    fireEvent.click(screen.getByRole('tab', { name: 'On the Go' }))
    await waitFor(() => { expect(screen.getByText('Close superseded PRs and clean up worktree?')).toBeTruthy() })
    // Click thread jump pill
    fireEvent.click(screen.getByRole('button', { name: /Open thread: Active thread/i }))
    expect(openItem).toHaveBeenCalledWith(SID)
    // Swipe on GlobalOnTheGo to cover threadJump inside preview neighbor slide
    const globalViewport = document.querySelector<HTMLElement>('[data-otg-swipe-viewport]')!
    vi.spyOn(globalViewport, 'getBoundingClientRect').mockReturnValue({
      width: 390, height: 600, top: 0, left: 0, right: 390, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
    })
    fireEvent.pointerDown(globalViewport, { pointerId: 1, pointerType: 'touch', button: 0, clientX: 260, clientY: 200 })
    fireEvent.pointerMove(globalViewport, { pointerId: 1, pointerType: 'touch', clientX: 160, clientY: 200 })
    expect(document.querySelector('[data-otg-slide="next"]')).toBeTruthy()
    fireEvent.pointerCancel(globalViewport, { pointerId: 1, pointerType: 'touch', clientX: 160, clientY: 200 })
    fireTransformTransitionEnd(document.querySelector<HTMLElement>('[data-otg-swipe-track]')!, 'transform')
    vi.restoreAllMocks()
    // Toggle to Q&A on big top toggle, then back to Decisions
    fireEvent.click(screen.getByRole('button', { name: /Q&A/i }))
    await waitFor(() => { expect(screen.getByText('Is Slack MCP skill outdated?')).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: /Decisions/i }))
    await waitFor(() => { expect(screen.getByText('Close superseded PRs and clean up worktree?')).toBeTruthy() })

    // Switch to Quiet tab
    fireEvent.click(screen.getByRole('tab', { name: 'Quiet' }))
    expect(screen.getByText('Quiet detached')).toBeTruthy()
    expect(screen.getByText('Quiet root')).toBeTruthy()
    fireEvent.click(screen.getByText('Quiet detached'))
    expect(openItem).toHaveBeenCalledWith(SID_DETACHED)
  })

  it('renders empty state in QuietThreads and registers On the Go slot via mountOnTheGoArea', () => {
    const t = makeT()
    render(<QuietThreads rows={[]} statuses={sel => sel(new Map() as never)} onOpen={vi.fn()} t={t} />)
    expect(screen.getByText(/Every active root thread/i)).toBeTruthy()

    const pauseAll = vi.fn()
    const registered: { label: () => string; inject: (id: SessionId) => { openExternalLink: (u: string) => void; openFile?: (p: string) => void; onStartDictation?: () => void } }[] = []
    const ctx = {
      locale: { bind: () => t },
      slots: {
        inject: (_name: string, fn: () => void) => fn(),
        register: (opts: (typeof registered)[number]) => { registered.push(opts); return () => {} },
      },
      get: () => undefined,
    } as unknown as Context
    mountOnTheGoArea(ctx, {
      catalog: { state: createSnapshotStore({ status: 'ready', threads: new Map(), itemsBySession: new Map() }), start: () => () => {} },
      archives: {} as never,
      bodies: { of: () => createSnapshotStore({ status: 'ready', view: undefined }), refresh: vi.fn() },
      actions: makeActions({ readAloud: { client: createSnapshotStore(undefined), stopItem: vi.fn(), stopEntry: vi.fn(), pauseAll } }),
      extensions: {} as never,
      openItem: vi.fn(),
    })
    expect(registered).toHaveLength(2)
    expect(registered[0]!.label()).toBe('On the Go')
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    registered[0]!.inject(SID).openExternalLink('https://example.com')
    expect(openSpy).toHaveBeenCalledWith('https://example.com', '_blank', 'noopener,noreferrer')
    openSpy.mockRestore()
    const voice = registered[1]!.inject(SID)
    expect(voice).toBeDefined()
    voice.onStartDictation?.()
    expect(pauseAll).toHaveBeenCalledOnce()
  })

  it('covers swipe navigation, PlayControl statuses, custom/follow-up dictation, archived & error states, and GlobalOnTheGo loading/empty', async () => {
    const t = makeT()
    const d1 = decisionItem()
    const q1 = qaItem()
    const playback = createSnapshotStore<{ activeMessageId: string | undefined; status: 'idle' | 'loading' | 'playing' | 'paused' | 'error'; truncated: boolean; partLabel?: string }>({
      activeMessageId: `decisions:${d1.id}:core`,
      status: 'playing',
      truncated: false,
      partLabel: 'option:A',
    })
    const toggleSource = vi.fn()
    const readAloudClient = {
      state: () => playback,
      sourceKey: (s: string, k: string) => `${s}:${k}`,
      toggleSource,
      stopSource: vi.fn(),
    }
    const actions = makeActions({
      readAloud: { client: createSnapshotStore(readAloudClient), stopItem: vi.fn(), stopEntry: vi.fn() },
    })
    const fakeRecorder: ActiveRecorder = {
      stop: vi.fn(async () => ({ audioBase64: 'AQID', mimeType: 'audio/webm' })),
      cancel: vi.fn(),
    }
    const openFile = vi.fn()
    const bodiesStore = createSnapshotStore<ThreadBodiesState>({
      status: 'ready',
      view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [d1, q1] },
    })
    const { rerender } = render(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={actions}
        openFile={openFile}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(bodiesStore.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={async () => fakeRecorder}
      />,
    )
    // Playing state renders Pause icon
    expect(screen.getByRole('button', { name: /Pause/i })).toBeTruthy()
    expect(document.querySelector('[data-otg-option="A"]')?.getAttribute('data-otg-option-speaking')).toBe('true')
    playback.set({ activeMessageId: `decisions:${d1.id}:option:B`, status: 'playing', truncated: false })
    await waitFor(() => { expect(document.querySelector('[data-otg-option="B"]')?.getAttribute('data-otg-option-speaking')).toBe('true') })
    playback.set({ activeMessageId: `decisions:${d1.id}:core`, status: 'playing', truncated: false, partLabel: 'intro' })
    await waitFor(() => { expect(document.querySelector('[data-otg-option-speaking="true"]')).toBeNull() })

    // Long-press on option tile A plays single-option audio without selecting A; moving or early release cancels long-press
    const optionABtn = document.querySelector<HTMLElement>('[data-otg-option="A"]')!
    const ctxEvent = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    optionABtn.dispatchEvent(ctxEvent)
    expect(ctxEvent.defaultPrevented).toBe(true)
    vi.useFakeTimers()
    try {
      fireEvent.pointerMove(optionABtn, { pointerId: 20, clientX: 50, clientY: 50 })
      fireEvent.pointerDown(optionABtn, { pointerId: 20, clientX: 50, clientY: 50 })
      fireEvent.pointerMove(optionABtn, { pointerId: 20, clientX: 53, clientY: 50 })
      fireEvent.pointerMove(optionABtn, { pointerId: 20, clientX: 70, clientY: 50 })
      fireEvent.pointerUp(optionABtn, { pointerId: 20, clientX: 70, clientY: 50 })
      act(() => { vi.advanceTimersByTime(500) })
      expect(toggleSource).not.toHaveBeenCalledWith(SID, 'decisions', `${d1.id}:option:A`)
      const answersBefore = (actions.answer as ReturnType<typeof vi.fn>).mock.calls.length
      fireEvent.pointerDown(optionABtn, { pointerId: 21, clientX: 50, clientY: 50 })
      act(() => { vi.advanceTimersByTime(450) })
      expect(toggleSource).toHaveBeenCalledWith(SID, 'decisions', `${d1.id}:option:A`)
      fireEvent.pointerUp(optionABtn, { pointerId: 21, clientX: 50, clientY: 50 })
      fireEvent.click(optionABtn)
      expect((actions.answer as ReturnType<typeof vi.fn>).mock.calls.length).toBe(answersBefore)
    } finally {
      vi.useRealTimers()
    }

    playback.set({ activeMessageId: `decisions:${d1.id}:core`, status: 'paused', truncated: false })
    await waitFor(() => { expect(screen.getByRole('button', { name: /Resume/i })).toBeTruthy() })
    playback.set({ activeMessageId: `decisions:${d1.id}:core`, status: 'loading', truncated: false })
    await waitFor(() => { expect(screen.getByRole('button', { name: /Loading audio/i })).toBeTruthy() })
    playback.set({ activeMessageId: `decisions:${d1.id}:core`, status: 'error', truncated: false })
    await waitFor(() => { expect(screen.getByRole('button', { name: /Retry audio/i })).toBeTruthy() })

    // Dictate Custom Option & Follow-up on decision
    fireEvent.click(screen.getByRole('button', { name: /Custom option/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(actions.answer).toHaveBeenCalledWith(expect.objectContaining({ text: 'Spoken reply text' })) })

    fireEvent.click(screen.getByRole('button', { name: /^Follow-up$/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(actions.followUp).toHaveBeenCalledWith(expect.objectContaining({ text: 'Spoken reply text' })) })

    // Animated finger-following swipe, click suppression, snap-back, cancel, pointer capture, and keyboard navigation
    const deck = document.querySelector<HTMLElement>('[data-on-the-go-deck]')!
    const viewport = document.querySelector<HTMLElement>('[data-otg-swipe-viewport]')!
    const track = document.querySelector<HTMLElement>('[data-otg-swipe-track]')!
    const origRect = viewport.getBoundingClientRect.bind(viewport)
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      ...origRect(), width: 390, height: 600, top: 0, left: 0, right: 390, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
    })

    // Non-primary mouse button & vertical drag & small tap wobble are ignored
    fireEvent.pointerDown(viewport, { pointerId: 9, pointerType: 'mouse', button: 2, clientX: 200, clientY: 200 })
    fireEvent.pointerMove(viewport, { pointerId: 9, pointerType: 'mouse', clientX: 100, clientY: 200 })
    fireEvent.pointerUp(viewport, { pointerId: 9, pointerType: 'mouse', clientX: 100, clientY: 200 })

    fireEvent.pointerDown(viewport, { pointerId: 2, pointerType: 'touch', button: 0, clientX: 200, clientY: 200 })
    fireEvent.pointerMove(viewport, { pointerId: 2, pointerType: 'touch', clientX: 202, clientY: 202 })
    fireEvent.pointerMove(viewport, { pointerId: 2, pointerType: 'touch', clientX: 202, clientY: 260 })
    fireEvent.pointerMove(viewport, { pointerId: 2, pointerType: 'touch', clientX: 120, clientY: 260 })
    fireEvent.pointerUp(viewport, { pointerId: 2, pointerType: 'touch', clientX: 120, clientY: 260 })
    expect(track.style.transform).toBe('translate3d(0px, 0, 0)')

    // Pointer capture throwing is swallowed gracefully; dragging moves track 1:1 with finger and shows next preview slide
    viewport.setPointerCapture = vi.fn(() => { throw new Error('synthetic pointer') })
    viewport.hasPointerCapture = vi.fn(() => true)
    viewport.releasePointerCapture = vi.fn()
    const callsBeforeSwipe = (actions.answer as ReturnType<typeof vi.fn>).mock.calls.length
    fireEvent.pointerDown(viewport, { pointerId: 3, pointerType: 'touch', button: 0, clientX: 260, clientY: 200 })
    for (let step = 1; step <= 9; step += 1) {
      fireEvent.pointerMove(viewport, { pointerId: 3, pointerType: 'touch', clientX: 260 - step * 16, clientY: 200 })
    }
    expect(track.style.transform).toBe('translate3d(-144px, 0, 0)')
    expect(document.querySelector('[data-otg-slide="next"]')).toBeTruthy()
    fireEvent.pointerUp(viewport, { pointerId: 3, pointerType: 'touch', clientX: 116, clientY: 200 })
    // Synthetic click immediately after swipe is suppressed so Option A is never triggered accidentally
    fireEvent.click(screen.getByRole('button', { name: /A/ }))
    expect((actions.answer as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBeforeSwipe)
    // Non-transform and child transitionEnd events are ignored; transform transitionEnd finishes commit to page 2
    fireTransformTransitionEnd(viewport, 'transform')
    fireTransformTransitionEnd(track, 'opacity')
    fireTransformTransitionEnd(track, 'transform')
    expect(screen.getByText('Does closing delete remote branches?')).toBeTruthy()
    expect(document.querySelector('[data-otg-slide="next"]')).toBeNull()
    playback.set({ activeMessageId: `decisions:${d1.id}:entry:1`, status: 'playing', truncated: false })
    await waitFor(() => { expect(screen.getByRole('button', { name: /Pause/i })).toBeTruthy() })

    // Pointer cancel snaps back to page 2; dragging right reveals prev preview slide and commits back to page 1
    viewport.setPointerCapture = vi.fn()
    fireEvent.pointerDown(viewport, { pointerId: 4, pointerType: 'touch', button: 0, clientX: 100, clientY: 200 })
    fireEvent.pointerMove(viewport, { pointerId: 4, pointerType: 'touch', clientX: 160, clientY: 200 })
    expect(document.querySelector('[data-otg-slide="prev"]')).toBeTruthy()
    fireEvent.pointerCancel(viewport, { pointerId: 4, pointerType: 'touch', clientX: 160, clientY: 200 })
    fireTransformTransitionEnd(track, 'transform')
    expect(screen.getByText('Does closing delete remote branches?')).toBeTruthy()
    expect(document.querySelector('[data-otg-slide="prev"]')).toBeNull()

    // Drag right to page 1 and tap mid-animation to settle immediately
    fireEvent.pointerDown(viewport, { pointerId: 5, pointerType: 'touch', button: 0, clientX: 100, clientY: 200 })
    fireEvent.pointerMove(viewport, { pointerId: 5, pointerType: 'touch', clientX: 240, clientY: 200 })
    fireEvent.pointerUp(viewport, { pointerId: 5, pointerType: 'touch', clientX: 240, clientY: 200 })
    fireEvent.pointerDown(viewport, { pointerId: 6, pointerType: 'touch', button: 0, clientX: 100, clientY: 200 })
    expect(screen.getByText('Close superseded PRs and clean up worktree?')).toBeTruthy()

    // Drag right at page 0 rubber-bands with no neighbor slide, then timeout clears suppressClick when no click fires
    vi.useFakeTimers()
    try {
      fireEvent.pointerDown(viewport, { pointerId: 7, pointerType: 'touch', button: 0, clientX: 100, clientY: 200 })
      fireEvent.pointerMove(viewport, { pointerId: 7, pointerType: 'touch', clientX: 140, clientY: 200 })
      expect(document.querySelector('[data-otg-slide="prev"]')).toBeNull()
      fireEvent.pointerUp(viewport, { pointerId: 7, pointerType: 'touch', clientX: 140, clientY: 200 })
      act(() => { vi.advanceTimersByTime(400) })
      expect(screen.getByText('Close superseded PRs and clean up worktree?')).toBeTruthy()

      // Keyboard ArrowRight / ArrowLeft animate via RAF + snap timeout, ignoring boundaries & non-arrow keys
      fireEvent.keyDown(deck, { key: 'Enter' })
      fireEvent.keyDown(deck, { key: 'ArrowLeft' })
      fireEvent.keyDown(deck, { key: 'ArrowRight' })
      fireEvent.keyDown(deck, { key: 'ArrowRight' })
      act(() => { vi.advanceTimersByTime(400) })
      expect(screen.getByText('Does closing delete remote branches?')).toBeTruthy()
      fireEvent.keyDown(deck, { key: 'ArrowLeft' })
      act(() => { vi.advanceTimersByTime(400) })
      expect(screen.getByText('Close superseded PRs and clean up worktree?')).toBeTruthy()

      // Cover second swipe before previous suppress timer expires, plus transitionEnd while idle
      fireEvent.pointerDown(viewport, { pointerId: 8, pointerType: 'touch', button: 0, clientX: 200, clientY: 200 })
      fireEvent.pointerMove(viewport, { pointerId: 8, pointerType: 'touch', clientX: 100, clientY: 200 })
      fireEvent.pointerUp(viewport, { pointerId: 8, pointerType: 'touch', clientX: 100, clientY: 200 })
      fireTransformTransitionEnd(track, 'transform')
      fireTransformTransitionEnd(track, 'transform')
      fireEvent.pointerDown(viewport, { pointerId: 9, pointerType: 'touch', button: 0, clientX: 100, clientY: 200 })
      fireEvent.pointerMove(viewport, { pointerId: 9, pointerType: 'touch', clientX: 220, clientY: 200 })
      fireEvent.pointerUp(viewport, { pointerId: 9, pointerType: 'touch', clientX: 220, clientY: 200 })
      fireTransformTransitionEnd(track, 'transform')
      expect(screen.getByText('Close superseded PRs and clean up worktree?')).toBeTruthy()
    } finally {
      vi.useRealTimers()
      vi.restoreAllMocks()
    }

    // Failed answer toast + archived banner
    const failingActions = makeActions({
      answer: vi.fn(async () => ({ ok: false as const, error: { code: 'gateway/internal', message: 'fail' } as never })),
    })
    rerender(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={failingActions}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(bodiesStore.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap([SID]))}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={async () => fakeRecorder}
      />,
    )
    expect(screen.getByText(/Restore the thread to respond/i)).toBeTruthy()
  })

  it('covers remaining branches across recorder, OnTheGoDeck, OnTheGoView, and GlobalOnTheGo', async () => {
    const t = makeT()
    // 1. Recorder: mimeType fallback + cancel when already inactive
    const trackStop = vi.fn()
    const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => stream }, configurable: true })
    class MinimalRecorder {
      state = 'inactive'
      mimeType = ''
      private listeners = new Map<string, ((ev: unknown) => void)[]>()
      addEventListener(type: string, fn: (ev: unknown) => void) {
        this.listeners.set(type, [...this.listeners.get(type) ?? [], fn])
      }
      start() { /* stays inactive for cancel branch test */ }
      stop() {
        for (const fn of this.listeners.get('stop') ?? []) fn({})
      }
    }
    vi.stubGlobal('MediaRecorder', MinimalRecorder)
    try {
      const r1 = await startBrowserRecorder()
      expect((await r1.stop()).mimeType).toBe('audio/webm')
      const r2 = await startBrowserRecorder()
      r2.cancel()
    } finally {
      vi.unstubAllGlobals()
    }

    // 2. OnTheGoDeck: file link click, Dictate chat on decision, Follow-up on Q&A, failed answer/followUp/ask/sendChat & missing sendChat
    const openFile = vi.fn()
    const fakeRecorder: ActiveRecorder = {
      stop: vi.fn(async () => ({ audioBase64: 'AQID', mimeType: 'audio/webm' })),
      cancel: vi.fn(),
    }
    const { urgency: _droppedUrgency, ...baseWithoutUrgency } = decisionItem()
    const dWithLink: DecisionRecord = { ...baseWithoutUrgency, context: 'Inspect [spec.ts](/tmp/spec.ts) now.' }
    const q1 = qaItem()
    const failActions = makeActions({
      answer: vi.fn(async () => ({ ok: false as const, error: { code: 'gateway/internal', message: 'no' } as never })),
      followUp: vi.fn(async () => ({ ok: false as const, error: { code: 'gateway/internal', message: 'no' } as never })),
      ask: vi.fn(async () => ({ ok: false as const, error: { code: 'gateway/internal', message: 'no' } as never })),
    }, ['drop', 'sendChat'])
    const bodiesStore = createSnapshotStore<ThreadBodiesState>({
      status: 'ready',
      view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [dWithLink, q1] },
    })
    const { rerender } = render(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={failActions}
        openFile={openFile}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(bodiesStore.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={async () => fakeRecorder}
      />,
    )
    // Ignore pointerUp without prior pointerDown and ignore pointer/key navigation while peek is open
    const viewport2 = document.querySelector<HTMLElement>('[data-otg-swipe-viewport]')!
    const deck2 = document.querySelector<HTMLElement>('[data-on-the-go-deck]')!
    fireEvent.pointerUp(viewport2, { pointerId: 1, clientX: 50, clientY: 50 })
    fireEvent.click(screen.getByRole('button', { name: /Full text/i }))
    fireEvent.pointerDown(viewport2, { pointerId: 1, clientX: 200, clientY: 200 })
    fireEvent.keyDown(deck2, { key: 'ArrowRight' })
    fireEvent.click(screen.getByText('spec.ts'))
    expect(openFile).toHaveBeenCalledWith('/tmp/spec.ts', undefined)
    fireEvent.click(screen.getByRole('button', { name: /Hide text/i }))

    // Failed answer toast
    const optWithoutAudio = document.querySelector<HTMLElement>('[data-otg-option="A"]')!
    fireEvent.pointerDown(optWithoutAudio, { pointerId: 30, clientX: 10, clientY: 10 })
    const ctxNoAudio = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    optWithoutAudio.dispatchEvent(ctxNoAudio)
    expect(ctxNoAudio.defaultPrevented).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: /A/ }))
    await waitFor(() => { expect(screen.getByText(/Could not send/i)).toBeTruthy() })

    // Dictate chat on Decision page with missing sendChat -> Could not send
    fireEvent.click(screen.getByRole('button', { name: /Dictate chat/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain('Could not send') })

    // Failed followUp on Decision page
    fireEvent.click(screen.getByRole('button', { name: /^Follow-up$/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain('Could not send') })

    // Navigate to Q&A root -> tap Follow-up & failed ask; also test sendChat returning ok:false
    const failSendChat = makeActions({
      drop: vi.fn(async () => ({ ok: false as const, error: { code: 'gateway/internal', message: 'no' } as never })),
      sendChat: vi.fn(async () => ({ ok: false as const, error: { code: 'gateway/internal', message: 'no' } as never })),
      ask: vi.fn(async () => ({ ok: false as const, error: { code: 'gateway/internal', message: 'no' } as never })),
    })
    rerender(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={failSendChat}
        openFile={openFile}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(bodiesStore.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={async () => fakeRecorder}
      />,
    )
    fireEvent.keyDown(deck2, { key: 'ArrowRight' })
    // Page 2 (Decision follow-up): More follow-up + failed sendChat
    fireEvent.click(screen.getByRole('button', { name: /^Drop$/i }))
    await waitFor(() => { expect(screen.getByText(/Could not drop/i)).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: /Full text/i }))
    expect(screen.getByText(/No, branches stay on GitHub/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Hide text/i }))
    fireEvent.click(screen.getByRole('button', { name: /More follow-up/i }))
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }))
    fireEvent.click(screen.getByRole('button', { name: /To agent/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain('Could not send') })
    // Page 3 (Q&A root): click Follow-up & failed New question
    fireEvent.keyDown(deck2, { key: 'ArrowRight' })
    fireEvent.click(screen.getByRole('button', { name: /^Follow-up$/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(failSendChat.followUp).toHaveBeenCalled() })
    fireEvent.click(screen.getByRole('button', { name: /New question/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain('Could not send') })

    // Shrink pages to trigger clamped index effect & empty state + touchEnd with single page
    const viewportBeforeShrink = document.querySelector<HTMLElement>('[data-otg-swipe-viewport]')!
    vi.spyOn(viewportBeforeShrink, 'getBoundingClientRect').mockReturnValue({
      width: 390, height: 600, top: 0, left: 0, right: 390, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
    })
    fireEvent.pointerDown(viewportBeforeShrink, { pointerId: 11, pointerType: 'touch', button: 0, clientX: 240, clientY: 200 })
    fireEvent.pointerMove(viewportBeforeShrink, { pointerId: 11, pointerType: 'touch', clientX: 180, clientY: 200 })
    const singleBodies = createSnapshotStore<ThreadBodiesState>({
      status: 'ready',
      view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [{ ...dWithLink, followUps: [] }] },
    })
    rerender(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={failSendChat}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(singleBodies.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={async () => fakeRecorder}
      />,
    )
    fireEvent.pointerUp(viewportBeforeShrink, { pointerId: 11, pointerType: 'touch', clientX: 180, clientY: 200 })
    // Start Follow-up recording on the single remaining page, then shrink to empty so item-bound dictation stops with explicit notice
    fireEvent.click(screen.getByRole('button', { name: /Follow-up/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    const emptyBodies = createSnapshotStore<ThreadBodiesState>({ status: 'ready', view: { thread: null, items: [] } })
    rerender(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={failSendChat}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(emptyBodies.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
      />,
    )
    expect(screen.getByRole('alert').textContent).toBe('Dictation stopped — D1 is no longer open.')
    expect(screen.getByText(/Nothing open in On the Go/i)).toBeTruthy()
    vi.restoreAllMocks()
    cleanup()

    // 4. GlobalOnTheGo loading state (bodies.view === undefined) & empty Q&A state
    const loadingCatalog: CatalogState = {
      status: 'ready',
      threads: new Map(),
      itemsBySession: new Map([
        [SID, [{ id: dWithLink.id, sessionId: SID, kind: 'decision', number: 1, label: 'D1', title: 'D1', state: 'open', move: 'user', raisedAt: AT, updatedAt: AT }]],
      ]),
    }
    render(
      <DecisionsPage
        {...PAGE_OWNER}
        t={t}
        requests={makeActions()}
        refresh={vi.fn()}
        openArchive={vi.fn()}
        closeArchive={vi.fn()}
        moreArchive={vi.fn()}
        restoreArchive={vi.fn(async () => true)}
        openItem={vi.fn()}
        openFile={vi.fn()}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel(loadingCatalog)}
        useBodies={((_key: string, sel: (s: unknown) => unknown) => sel(undefined)) as never}
        useArchive={((_key: string, sel: (s: unknown) => unknown) => sel({ supported: false, status: 'idle', total: 0, items: [], loadingMore: false, loadError: null, errorPage: null, restoring: new Set(), restoreErrors: new Map() })) as never}
        useSessions={sel => sel({ ids: [SID], byId: { [SID]: { id: SID, title: 'T1' } } } as never)}
        useWorkspaces={sel => sel({ archivedSessionIds: [], sessionParents: {}, detachedSessionIds: [] } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
      />,
    )
    fireEvent.click(screen.getByRole('tab', { name: 'On the Go' }))
    expect(screen.getByRole('status', { name: /Loading On the Go/i })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Q&A/i }))
    expect(screen.getByText(/No live Q&A for On the Go/i)).toBeTruthy()

    // 5. quietThreads skips threads with live Q&A
    const qaCatalog: CatalogState = {
      status: 'ready',
      threads: new Map(),
      itemsBySession: new Map([[SID, [{ id: q1.id, sessionId: SID, kind: 'qa', number: 1, label: 'Q1', title: 'Q1', state: 'live', move: 'none', raisedAt: AT, updatedAt: AT }]]]),
    }
    expect(quietThreads(qaCatalog, { ids: [SID], byId: { [SID]: { id: SID, title: 'Has QA' } } } as never, {}, [], new Set())).toEqual([])
  })

  it('renders ReadAloudProvider with undefined client cleanly inside OnTheGoView empty state', () => {
    const t = makeT()
    const actions = makeActions({ readAloud: undefined })
    render(
      <ReadAloudProvider support={undefined} t={t}>
        <OnTheGoView
          {...CONV_OWNER}
          sessionId={SID}
          t={t}
          requests={actions}
          openFile={undefined}
          openExternalLink={vi.fn()}
          useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
          useBodies={sel => sel({ status: 'loading', view: undefined })}
          useWorkspaces={sel => sel(wsSnap())}
          useSessions={sel => sel({ ids: [], byId: {} } as never)}
          useSessionStatus={sel => sel(new Map() as never)}
        />
      </ReadAloudProvider>,
    )
    expect(screen.getByRole('status', { name: /Loading On the Go/i })).toBeTruthy()
  })

  it('renders loading spinners in both Play orb (medium) and Play bar (regular) states', () => {
    const t = makeT()
    const d1 = decisionItem({ followUps: [] })
    const q1 = qaItem()
    const partKeys = {
      bar: `decisions:${d1.id}:core`,
      orb: `decisions:${q1.id}:entry:0`,
    }
    let snapshot = { activeMessageId: partKeys.orb, status: 'loading' as const, truncated: false }
    const client = {
      sourceKey: (source: string, key: string) => `${source}:${key}`,
      state: () => ({
        subscribe: () => () => {},
        getSnapshot: () => snapshot,
      }),
      toggleSource: vi.fn(),
    }
    const readAloud = {
      client: { subscribe: () => () => {}, getSnapshot: () => client },
      stopItem: vi.fn(),
      stopEntry: vi.fn(),
    }
    const actions = makeActions({ readAloud: readAloud as never })
    const bodies = createSnapshotStore<ThreadBodiesState>({
      status: 'ready',
      view: { thread: { sessionId: SID, letters: { decision: 'D', qa: 'Q', log: 'S' } } as never, items: [q1] as ItemRecord[] },
    })
    const { unmount } = render(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={actions}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(bodies.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
      />,
    )
    const orbBtn = document.querySelector<HTMLButtonElement>('[data-otg-play="orb"]')!
    expect(orbBtn.querySelector('svg')?.getAttribute('data-icon')).toBe('dsw-icon-loading-outline-medium')
    unmount()

    snapshot = { activeMessageId: partKeys.bar, status: 'loading' as const, truncated: false }
    const decisionBodies = createSnapshotStore<ThreadBodiesState>({
      status: 'ready',
      view: { thread: { sessionId: SID, letters: { decision: 'D', qa: 'Q', log: 'S' } } as never, items: [d1] as ItemRecord[] },
    })
    render(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={actions}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(decisionBodies.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
      />,
    )
    const barBtn = document.querySelector<HTMLButtonElement>('[data-otg-play="bar"]')!
    expect(barBtn.querySelector('svg')?.getAttribute('data-icon')).toBe('dsw-icon-loading-outline-regular')
  })

  it('commits on short tap after long-press playback finishes even when long-press emits no trailing click, and enforces idle/playing/paused option gestures', async () => {
    const t = makeT()
    const d1 = decisionItem({ followUps: [] })
    const optionAKey = `${d1.id}:option:A`
    const playback = createSnapshotStore<{
      activeMessageId: string | undefined
      status: 'idle' | 'loading' | 'playing' | 'paused' | 'error'
      truncated: boolean
      partLabel?: string
    }>({ activeMessageId: undefined, status: 'idle', truncated: false })
    const toggleSource = vi.fn((_sid: string, source: string, key: string) => {
      const full = `${source}:${key}`
      const cur = playback.getSnapshot()
      if (cur.activeMessageId === full && cur.status === 'playing') {
        playback.set({ activeMessageId: full, status: 'paused', truncated: false })
      } else if (cur.activeMessageId === full && cur.status === 'paused') {
        playback.set({ activeMessageId: full, status: 'playing', truncated: false })
      } else {
        playback.set({ activeMessageId: full, status: 'playing', truncated: false })
      }
    })
    const stopSource = vi.fn((_sid: string, source: string, key: string) => {
      if (playback.getSnapshot().activeMessageId === `${source}:${key}`) {
        playback.set({ activeMessageId: undefined, status: 'idle', truncated: false })
      }
    })
    const readAloudClient = {
      state: () => playback,
      sourceKey: (s: string, k: string) => `${s}:${k}`,
      toggleSource,
      stopSource,
    }
    const actions = makeActions({
      readAloud: { client: createSnapshotStore(readAloudClient), stopItem: vi.fn(), stopEntry: vi.fn() },
    })
    const bodies = createSnapshotStore<ThreadBodiesState>({
      status: 'ready',
      view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [d1] },
    })
    render(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={actions}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(bodies.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
      />,
    )

    const optionA = document.querySelector<HTMLButtonElement>('[data-otg-option="A"]')!
    const optionB = document.querySelector<HTMLButtonElement>('[data-otg-option="B"]')!

    vi.useFakeTimers()
    try {
      // 1. Repro: long-press on A starts playback, mobile browser suppresses trailing click (no click event on pointerUp)
      fireEvent.pointerDown(optionA, { pointerId: 101, pointerType: 'touch', clientX: 40, clientY: 40 })
      act(() => { vi.advanceTimersByTime(450) })
      expect(toggleSource).toHaveBeenCalledWith(SID, 'decisions', optionAKey)
      expect(optionA.getAttribute('data-otg-option-audio')).toBe('playing')
      expect(optionA.getAttribute('data-otg-option-speaking')).toBe('true')
      fireEvent.pointerUp(optionA, { pointerId: 101, pointerType: 'touch', clientX: 40, clientY: 40 })

      // 2. While playing: short tap pauses (does NOT commit)
      fireEvent.pointerDown(optionA, { pointerId: 102, pointerType: 'touch', clientX: 40, clientY: 40 })
      fireEvent.pointerUp(optionA, { pointerId: 102, pointerType: 'touch', clientX: 40, clientY: 40 })
      fireEvent.click(optionA)
      expect(playback.getSnapshot().status).toBe('paused')
      expect(optionA.getAttribute('data-otg-option-audio')).toBe('paused')
      expect(optionA.getAttribute('data-otg-option-speaking')).toBeNull()
      expect(actions.answer).not.toHaveBeenCalled()

      // 3. While paused: short tap resumes (does NOT commit)
      fireEvent.pointerDown(optionA, { pointerId: 103, pointerType: 'touch', clientX: 40, clientY: 40 })
      fireEvent.pointerUp(optionA, { pointerId: 103, pointerType: 'touch', clientX: 40, clientY: 40 })
      fireEvent.click(optionA)
      expect(playback.getSnapshot().status).toBe('playing')
      expect(optionA.getAttribute('data-otg-option-audio')).toBe('playing')
      expect(actions.answer).not.toHaveBeenCalled()

      // 4. While playing: long-press stops playback and returns to idle (trailing click suppressed so it does NOT commit)
      fireEvent.pointerDown(optionA, { pointerId: 104, pointerType: 'touch', clientX: 40, clientY: 40 })
      act(() => { vi.advanceTimersByTime(450) })
      expect(stopSource).toHaveBeenCalledWith(SID, 'decisions', optionAKey)
      expect(playback.getSnapshot().status).toBe('idle')
      expect(optionA.getAttribute('data-otg-option-audio')).toBeNull()
      fireEvent.pointerUp(optionA, { pointerId: 104, pointerType: 'touch', clientX: 40, clientY: 40 })
      fireEvent.click(optionA)
      expect(actions.answer).not.toHaveBeenCalled()

      // 5. While paused: long-press also stops playback and returns to idle (without trailing click)
      fireEvent.pointerDown(optionA, { pointerId: 105, pointerType: 'touch', clientX: 40, clientY: 40 })
      act(() => { vi.advanceTimersByTime(450) })
      fireEvent.pointerUp(optionA, { pointerId: 105, pointerType: 'touch', clientX: 40, clientY: 40 })
      // Pause it
      fireEvent.pointerDown(optionA, { pointerId: 106, pointerType: 'touch', clientX: 40, clientY: 40 })
      fireEvent.pointerUp(optionA, { pointerId: 106, pointerType: 'touch', clientX: 40, clientY: 40 })
      fireEvent.click(optionA)
      expect(playback.getSnapshot().status).toBe('paused')
      // Long-press while paused stops back to idle
      fireEvent.pointerDown(optionA, { pointerId: 107, pointerType: 'touch', clientX: 40, clientY: 40 })
      act(() => { vi.advanceTimersByTime(450) })
      expect(playback.getSnapshot().status).toBe('idle')
      fireEvent.pointerUp(optionA, { pointerId: 107, pointerType: 'touch', clientX: 40, clientY: 40 })

      // 6. While loading: short tap cancels loading back to idle without committing
      act(() => { playback.set({ activeMessageId: `decisions:${optionAKey}`, status: 'loading', truncated: false }) })
      expect(optionA.getAttribute('data-otg-option-audio')).toBe('loading')
      fireEvent.pointerDown(optionA, { pointerId: 108, pointerType: 'touch', clientX: 40, clientY: 40 })
      fireEvent.pointerUp(optionA, { pointerId: 108, pointerType: 'touch', clientX: 40, clientY: 40 })
      fireEvent.click(optionA)
      expect(playback.getSnapshot().status).toBe('idle')
      expect(actions.answer).not.toHaveBeenCalled()

      // 7. Repro core bug: long-press without trailing click, audio plays and ends naturally -> next short tap MUST commit A
      fireEvent.pointerDown(optionA, { pointerId: 109, pointerType: 'touch', clientX: 40, clientY: 40 })
      act(() => { vi.advanceTimersByTime(450) })
      fireEvent.pointerCancel(optionA, { pointerId: 109, pointerType: 'touch', clientX: 40, clientY: 40 })
      act(() => { playback.set({ activeMessageId: undefined, status: 'idle', truncated: false }) })
      // Short tap A (even via keyboard after suppression window expires)
      act(() => { vi.advanceTimersByTime(450) })
      fireEvent.click(optionA)
      expect(actions.answer).toHaveBeenCalledWith(expect.objectContaining({ option: 'A' }))
      await act(async () => { await Promise.resolve() })

      // 8. Also immediate pointer short-tap right after pointerUp with NO delay still commits (because pointerDown clears suppression)
      ;(actions.answer as ReturnType<typeof vi.fn>).mockClear()
      fireEvent.pointerDown(optionB, { pointerId: 110, pointerType: 'touch', clientX: 40, clientY: 40 })
      act(() => { vi.advanceTimersByTime(450) })
      fireEvent.pointerUp(optionB, { pointerId: 110, pointerType: 'touch', clientX: 40, clientY: 40 })
      act(() => { playback.set({ activeMessageId: undefined, status: 'idle', truncated: false }) })
      fireEvent.pointerDown(optionB, { pointerId: 111, pointerType: 'touch', clientX: 40, clientY: 40 })
      fireEvent.pointerUp(optionB, { pointerId: 111, pointerType: 'touch', clientX: 40, clientY: 40 })
      fireEvent.click(optionB)
      expect(actions.answer).toHaveBeenCalledWith(expect.objectContaining({ option: 'B' }))
      await act(async () => { await Promise.resolve() })

      // 9. Keyboard Enter/Space clears any lingering long-press suppression immediately too; other keys leave it intact
      ;(actions.answer as ReturnType<typeof vi.fn>).mockClear()
      fireEvent.pointerDown(optionA, { pointerId: 112, pointerType: 'touch', clientX: 40, clientY: 40 })
      act(() => { vi.advanceTimersByTime(450) })
      fireEvent.pointerUp(optionA, { pointerId: 112, pointerType: 'touch', clientX: 40, clientY: 40 })
      act(() => { playback.set({ activeMessageId: undefined, status: 'idle', truncated: false }) })
      fireEvent.keyDown(optionA, { key: 'Tab' })
      fireEvent.keyDown(optionA, { key: ' ' })
      fireEvent.click(optionA)
      expect(actions.answer).toHaveBeenCalledWith(expect.objectContaining({ option: 'A' }))
      await act(async () => { await Promise.resolve() })

      // 10. Core decision playback paused on option:A does not hijack option A's tile morph
      ;(actions.answer as ReturnType<typeof vi.fn>).mockClear()
      act(() => { playback.set({ activeMessageId: `decisions:${d1.id}:core`, status: 'paused', truncated: false, partLabel: 'option:A' }) })
      expect(optionA.getAttribute('data-otg-option-audio')).toBeNull()
      expect(optionA.getAttribute('data-otg-option-speaking')).toBeNull()
      fireEvent.click(optionA)
      expect(actions.answer).toHaveBeenCalledWith(expect.objectContaining({ option: 'A' }))
      await act(async () => { await Promise.resolve() })
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps current slide and active dictation uninterrupted across insertions, removals, and Global OTG thread reorders', async () => {
    const t = makeT()
    const cancel = vi.fn()
    const fakeRecorder: ActiveRecorder = {
      stop: vi.fn(async () => ({ audioBase64: 'AQID', mimeType: 'audio/webm' })),
      cancel,
    }
    const actions = makeActions()
    const d1 = decisionItem({
      id: itemId('dui_00000000000000000000000000000011'),
      number: 1,
      summary: 'Original D1 summary',
      urgency: { tier: 'soon' },
      followUps: [],
    })
    const d2 = decisionItem({
      id: itemId('dui_00000000000000000000000000000012'),
      number: 2,
      summary: 'Target D2 summary',
      urgency: { tier: 'low' },
      followUps: [],
    })
    const dUrgent = decisionItem({
      id: itemId('dui_00000000000000000000000000000013'),
      number: 3,
      summary: 'Urgent D3 inserted before',
      urgency: { tier: 'now' },
      followUps: [],
    })
    const d1WithFollowUp: DecisionRecord = {
      ...d1,
      followUps: [{
        index: 1,
        question: 'Inserted D1.1 follow-up',
        summary: 'Inserted D1.1 follow-up',
        askedAt: AT,
        askedIn: 'view',
        answer: 'Follow-up answer.',
        answeredAt: AT,
      }],
    }
    const dAfter = decisionItem({
      id: itemId('dui_00000000000000000000000000000014'),
      number: 4,
      summary: 'Trailing D4 summary',
      urgency: { tier: 'low' },
      raisedAt: '2026-12-29T01:00:00.000Z',
      followUps: [],
    })

    const renderView = (items: readonly ItemRecord[], startRecorder = async () => fakeRecorder) => (
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={actions}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel({
          status: 'ready',
          view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items },
        })}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={startRecorder}
      />
    )

    // Start empty (anchor.key === null), then populate with [D1, D2], swipe to D2 (2 / 2), and start dictating on D2
    const { rerender } = render(renderView([]))
    expect(screen.getByText(/Nothing open in On the Go/i)).toBeTruthy()
    rerender(renderView([d1, d2]))
    expect(screen.getByText('Original D1 summary')).toBeTruthy()
    expect(screen.getByText('1 / 2')).toBeTruthy()

    const deck = document.querySelector<HTMLElement>('[data-on-the-go-deck]')!
    fireEvent.keyDown(deck, { key: 'ArrowRight' })
    expect(screen.getByText('Target D2 summary')).toBeTruthy()
    expect(screen.getByText('2 / 2')).toBeTruthy()

    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="custom"]')!)
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })

    // 1. Insert urgent D3 BEFORE D1 & D2 -> stays on D2, counter updates 2 / 2 -> 3 / 3, recording stays active
    rerender(renderView([d1, d2, dUrgent]))
    expect(screen.getByText('Target D2 summary')).toBeTruthy()
    expect(screen.getByText('3 / 3')).toBeTruthy()
    expect(document.querySelector('[data-otg-recording="true"]')).toBeTruthy()
    expect(cancel).not.toHaveBeenCalled()

    // 2. Insert follow-up D1.1 BEFORE D2 AND D4 AFTER D2 -> stays on D2, counter updates 3 / 3 -> 4 / 5
    rerender(renderView([d1WithFollowUp, d2, dUrgent, dAfter]))
    expect(screen.getByText('Target D2 summary')).toBeTruthy()
    expect(screen.getByText('4 / 5')).toBeTruthy()
    expect(document.querySelector('[data-otg-recording="true"]')).toBeTruthy()

    // 3. Remove D3 BEFORE D2 -> stays on D2, counter updates 4 / 5 -> 3 / 4
    rerender(renderView([d1WithFollowUp, d2, dAfter]))
    expect(screen.getByText('Target D2 summary')).toBeTruthy()
    expect(screen.getByText('3 / 4')).toBeTruthy()
    expect(document.querySelector('[data-otg-recording="true"]')).toBeTruthy()

    // Tap to send completes and submits cleanly against D2
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => {
      expect(actions.answer).toHaveBeenCalledWith(expect.objectContaining({ itemId: d2.id, text: 'Spoken reply text' }))
    })
    expect(cancel).not.toHaveBeenCalled()

    // 4. Mid-swipe target page vanishes during animation -> falls back safely without crashing
    const viewport = document.querySelector<HTMLElement>('[data-otg-swipe-viewport]')!
    const track = document.querySelector<HTMLElement>('[data-otg-swipe-track]')!
    const origRect = viewport.getBoundingClientRect.bind(viewport)
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      ...origRect(), width: 390, height: 600, top: 0, left: 0, right: 390, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
    })
    fireEvent.pointerDown(viewport, { pointerId: 1, pointerType: 'touch', button: 0, clientX: 260, clientY: 200 })
    fireEvent.pointerMove(viewport, { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 200 })
    fireEvent.pointerUp(viewport, { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 200 })
    // Remove D4 (the swipe target) while the slide transition is still in flight
    rerender(renderView([d1WithFollowUp, d2]))
    fireTransformTransitionEnd(track, 'transform')
    expect(screen.getByText('Target D2 summary')).toBeTruthy()
    vi.restoreAllMocks()
    cleanup()

    // 5. Async stop() / transcribe() resolves after unmount -> guarded by dictateGenRef so no stale submit runs
    let resolveStop!: (clip: { audioBase64: string; mimeType: string }) => void
    const slowStopRecorder: ActiveRecorder = {
      stop: vi.fn(() => new Promise<{ audioBase64: string; mimeType: string }>((resolve) => { resolveStop = resolve })),
      cancel: vi.fn(),
    }
    const guardedActions = makeActions()
    const mount1 = render(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={guardedActions}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel({
          status: 'ready',
          view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [d1] },
        })}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={async () => slowStopRecorder}
      />,
    )
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="follow-up"]')!)
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    mount1.unmount()
    resolveStop({ audioBase64: 'AQID', mimeType: 'audio/webm' })
    await Promise.resolve()
    expect(guardedActions.transcribe).not.toHaveBeenCalled()

    let resolveTranscribe!: (res: { ok: true; value: { text: string } }) => void
    const slowTranscribeActions = makeActions({
      transcribe: vi.fn(() => new Promise<{ ok: true; value: { text: string } }>((resolve) => { resolveTranscribe = resolve })),
    })
    const mount2 = render(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={slowTranscribeActions}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel({
          status: 'ready',
          view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [d1] },
        })}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={async () => fakeRecorder}
      />,
    )
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="follow-up"]')!)
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(slowTranscribeActions.transcribe).toHaveBeenCalledTimes(1) })
    mount2.unmount()
    resolveTranscribe({ ok: true, value: { text: 'Late transcript' } })
    await Promise.resolve()
    expect(slowTranscribeActions.followUp).not.toHaveBeenCalled()

    // 6. GlobalOnTheGo: thread reorder & unchanged body reference keep current slide anchored
    const dSid2 = decisionItem({
      id: itemId('dui_00000000000000000000000000000022'),
      sessionId: SID2,
      number: 1,
      summary: 'Thread two decision',
      followUps: [],
    })
    const view1: ThreadView = { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [d1] }
    const view2: ThreadView = { thread: { sessionId: SID2, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [dSid2] }
    const bodyMap = new Map<string, ThreadBodiesState>([
      [SID, { status: 'ready', view: view1 }],
      [SID2, { status: 'ready', view: view2 }],
    ])
    const globalCatalog = (ids: readonly SessionId[]): CatalogState => ({
      status: 'ready',
      threads: new Map(),
      itemsBySession: new Map(ids.map((sid) => {
        const rec = sid === SID ? d1 : dSid2
        return [sid, [{
          id: rec.id, sessionId: sid, kind: 'decision', number: rec.number, label: `D${rec.number}`,
          title: rec.title, state: 'open', move: 'user', raisedAt: AT, updatedAt: AT,
        }]]
      })),
    })
    const renderPage = (order: readonly SessionId[], present: readonly SessionId[] = order) => (
      <DecisionsPage
        {...PAGE_OWNER}
        t={t}
        requests={makeActions()}
        refresh={vi.fn()}
        openArchive={vi.fn()}
        closeArchive={vi.fn()}
        moreArchive={vi.fn()}
        restoreArchive={vi.fn(async () => true)}
        openItem={vi.fn()}
        openFile={vi.fn()}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel(globalCatalog(present))}
        useBodies={((key: string, sel: (s: unknown) => unknown) => sel(bodyMap.get(key))) as never}
        useArchive={((_key: string, sel: (s: unknown) => unknown) => sel({ supported: false, status: 'idle', total: 0, items: [], loadingMore: false, loadError: null, errorPage: null, restoring: new Set(), restoreErrors: new Map() })) as never}
        useSessions={sel => sel({ ids: [...order], byId: { [SID]: { id: SID, title: 'T1' }, [SID2]: { id: SID2, title: 'T2' } } } as never)}
        useWorkspaces={sel => sel({ archivedSessionIds: [], sessionParents: {}, detachedSessionIds: [] } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
      />
    )
    const pageMount = render(renderPage([SID, SID2]))
    fireEvent.click(screen.getByRole('tab', { name: 'On the Go' }))
    expect(screen.getByText('Original D1 summary')).toBeTruthy()
    expect(screen.getByText('1 / 2')).toBeTruthy()
    // Reorder SID2 ahead of SID (simulating SID2 activity / new decision) -> stays on SID's D1, updates 1 / 2 -> 2 / 2
    pageMount.rerender(renderPage([SID2, SID]))
    expect(screen.getByText('Original D1 summary')).toBeTruthy()
    expect(screen.getByText('2 / 2')).toBeTruthy()
    // Temporarily drop SID2 and re-add it with the same ThreadView reference (covers recordBody identity short-circuit)
    pageMount.rerender(renderPage([SID], [SID]))
    expect(screen.getByText('1 / 1')).toBeTruthy()
    pageMount.rerender(renderPage([SID2, SID], [SID2, SID]))
    expect(screen.getByText('Original D1 summary')).toBeTruthy()
    expect(screen.getByText('2 / 2')).toBeTruthy()
  })

  it('keeps chat/ask dictation alive when current item closes, while stopping custom/follow-up with an explicit notice on close or revision (D1: B)', async () => {
    const t = makeT()
    const cancel = vi.fn()
    const fakeRecorder: ActiveRecorder = {
      stop: vi.fn(async () => ({ audioBase64: 'AQID', mimeType: 'audio/webm' })),
      cancel,
    }
    const actions = makeActions()
    const d1 = decisionItem({
      id: itemId('dui_00000000000000000000000000000031'),
      number: 1,
      summary: 'D1 summary v1',
      revision: 1,
      followUps: [],
    })
    const d2 = decisionItem({
      id: itemId('dui_00000000000000000000000000000032'),
      number: 2,
      summary: 'D2 fallback summary',
      revision: 1,
      followUps: [],
    })
    const q1 = qaItem({
      id: itemId('dui_00000000000000000000000000000033'),
      number: 1,
      entries: [{ index: 0, question: 'Pending Q1?', summary: 'Pending Q1?', askedAt: AT, askedIn: 'view' }],
    })
    const q1Answered: QaFamilyRecord = {
      ...q1,
      entries: [{ ...q1.entries[0]!, answer: 'Answered in place.', answeredAt: AT }],
    }

    const renderView = (items: readonly ItemRecord[], reqs = actions) => (
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={reqs}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel({
          status: 'ready',
          view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items },
        })}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={async () => fakeRecorder}
      />
    )

    // 1. Dictate chat stays alive even if current decision closes and feed becomes empty; sends to thread, then shows empty state
    const { rerender } = render(renderView([d1]))
    fireEvent.click(screen.getByRole('button', { name: /Dictate chat/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    rerender(renderView([]))
    expect(document.querySelector('[data-otg-recording="true"]')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(cancel).not.toHaveBeenCalled()
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(actions.sendChat).toHaveBeenCalledWith(expect.objectContaining({ sessionId: SID, text: 'Spoken reply text' })) })
    expect(screen.getByText(/Nothing open in On the Go/i)).toBeTruthy()

    // 2. Ask ("New question") on Q&A stays alive even when the Q&A leaves the feed, then sends cleanly
    rerender(renderView([q1]))
    fireEvent.click(screen.getByRole('button', { name: /New question/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    rerender(renderView([]))
    expect(document.querySelector('[data-otg-recording="true"]')).toBeTruthy()
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(actions.ask).toHaveBeenCalledWith(expect.objectContaining({ sessionId: SID, text: 'Spoken reply text' })) })

    // 3. Follow-up on Q&A stays alive when Q&A is answered in place (no revision change), stops with notice when Q&A leaves
    rerender(renderView([q1]))
    fireEvent.click(screen.getByRole('button', { name: /Follow-up/i }))
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    rerender(renderView([q1Answered]))
    expect(document.querySelector('[data-otg-recording="true"]')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    rerender(renderView([d2]))
    expect(document.querySelector('[data-otg-recording="true"]')).toBeNull()
    expect(screen.getByRole('alert').textContent).toBe('Dictation stopped — Q1 is no longer open.')

    // 4. Inserting D1 ahead keeps anchor on D2 (and preserves D2's notice); navigating to D1 clears the notice, then revising D1 stops Custom dictation
    rerender(renderView([d1, d2]))
    expect(screen.getByText('D2 fallback summary')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('Dictation stopped — Q1 is no longer open.')
    fireEvent.keyDown(document.querySelector<HTMLElement>('[data-on-the-go-deck]')!, { key: 'ArrowLeft' })
    expect(screen.getByText('D1 summary v1')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="custom"]')!)
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    rerender(renderView([{ ...d1, revision: 2, summary: 'D1 summary v2' }, d2]))
    expect(document.querySelector('[data-otg-recording="true"]')).toBeNull()
    expect(screen.getByText('D1 summary v2')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('Dictation stopped — D1 was updated.')

    // 5. Custom option stops immediately with notice when current decision closes while another decision remains
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="custom"]')!)
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    rerender(renderView([d2]))
    expect(document.querySelector('[data-otg-recording="true"]')).toBeNull()
    expect(screen.getByText('D2 fallback summary')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('Dictation stopped — D1 is no longer open.')

    // 6. Own custom submission removing the decision during phase === 'sending' does NOT trigger a false "no longer open" alert
    let resolveAnswer!: (res: { ok: true; value: { outcome: 'recorded'; answerId: never; item: DecisionRecord } }) => void
    const slowAnswerActions = makeActions({
      answer: vi.fn(() => new Promise<{ ok: true; value: { outcome: 'recorded'; answerId: never; item: DecisionRecord } }>((resolve) => {
        resolveAnswer = resolve
      })),
    })
    rerender(renderView([d1, d2], slowAnswerActions))
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="custom"]')!)
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(slowAnswerActions.answer).toHaveBeenCalledTimes(1) })
    // Live feed removes D1 while our own answer RPC is still resolving
    rerender(renderView([d2], slowAnswerActions))
    resolveAnswer({ ok: true, value: { outcome: 'recorded', answerId: 'dua_1' as never, item: d1 } })
    await waitFor(() => { expect(document.querySelector('[data-otg-recording="true"]')).toBeNull() })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('On the Go decision resolution & next-item swipe-in animation', () => {
  function mockViewportWidth(width = 390): void {
    const viewport = document.querySelector<HTMLElement>('[data-otg-swipe-viewport]')!
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      width, height: 600, top: 0, left: 0, right: width, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
    })
  }

  function renderLiveView(
    items: ItemRecord[],
    actions: DecisionsActions,
    startRecorder?: () => Promise<ActiveRecorder>,
  ) {
    const t = makeT()
    const thread = { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }
    let current: ThreadBodiesState = { status: 'ready', view: { thread, items } }
    const build = () => (
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={actions}
        openFile={vi.fn()}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(current)}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={startRecorder}
      />
    )
    const rendered = render(build())
    return {
      ...rendered,
      updateItems(nextItems: ItemRecord[]) {
        current = { status: 'ready', view: { thread, items: nextItems } }
        rendered.rerender(build())
      },
    }
  }

  it('fades non-chosen elements and lifts resolved decision upward, then slides in the next decision from the right on animationend', async () => {
    vi.useFakeTimers()
    try {
      const d1 = decisionItem({ number: 1, summary: 'First decision?' })
      const d2 = decisionItem({
        id: itemId('dui_00000000000000000000000000000010'),
        number: 2,
        summary: 'Second decision?',
        followUps: [],
      })
      let resolveAnswer!: (v: Awaited<ReturnType<DecisionsActions['answer']>>) => void
      const actions = makeActions({
        answer: vi.fn(() => new Promise<Awaited<ReturnType<DecisionsActions['answer']>>>((resolve) => { resolveAnswer = resolve })),
      })
      const view = renderLiveView([d1, d2], actions)
      mockViewportWidth(390)

      // Tap option A -> enters submitting phase before RPC completes
      fireEvent.click(screen.getByRole('button', { name: /A/ }))
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBe('submitting')
      // Pointer and keyboard swipes are ignored while resolving
      fireEvent.pointerDown(document.querySelector('[data-otg-swipe-viewport]')!, { pointerId: 1, pointerType: 'touch', button: 0, clientX: 240, clientY: 200 })
      fireEvent.keyDown(document.querySelector('[data-on-the-go-deck]')!, { key: 'ArrowRight' })

      // Store removes D1 (and its follow-up) even before RPC settles; card stays pinned
      view.updateItems([d2])
      expect(screen.getByText('First decision?')).toBeTruthy()

      // RPC succeeds -> enters exiting phase: summary + chosen option stay visible, rest fades, slide exits upward
      await act(async () => {
        resolveAnswer({ ok: true, value: { outcome: 'recorded', answerId: 'dua_1' as never, item: d1 } })
        await Promise.resolve()
      })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBe('exiting')
      expect(document.querySelector('[data-otg-slide="active"]')?.getAttribute('data-otg-exit')).toBe('up')
      expect(document.querySelector('[data-otg-slide-committing="true"]')).toBeTruthy()
      expect(document.querySelector('[data-otg-option="A"]')?.getAttribute('data-otg-option-chosen')).toBe('true')
      expect(document.querySelector('[data-otg-option="B"]')?.getAttribute('data-otg-option-chosen')).toBeNull()
      expect(screen.queryByRole('status')).toBeNull()

      // After DISMISS_EXIT_MS -> enters entering phase with D2 sliding in from the right into empty space
      act(() => { vi.advanceTimersByTime(DISMISS_EXIT_MS) })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBe('entering')
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-enter-from')).toBe('right')
      const enteringSlide = document.querySelector<HTMLElement>('[data-otg-slide="entering"]')!
      expect(enteringSlide.getAttribute('data-otg-enter-from')).toBe('right')
      expect(enteringSlide.textContent).toContain('Second decision?')
      // Child animationend is ignored; entering slide's own animationend settles onto D2
      fireAnimationEnd(enteringSlide.firstElementChild as HTMLElement)
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBe('entering')
      fireAnimationEnd(enteringSlide)
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBeNull()
      expect(document.querySelector('[data-otg-slide="active"]')?.textContent).toContain('Second decision?')
    } finally {
      vi.useRealTimers()
    }
  })

  it('slides in next Q&A from right, previous item from left when resolving last item, custom option upward, and empty view when solo', async () => {
    vi.useFakeTimers()
    try {
      // 1. Decision -> Q&A from right (finished by fallback timer when animationend does not fire)
      const d1 = decisionItem({ number: 1, summary: 'Only decision?' })
      const q1 = qaItem()
      const actions = makeActions()
      const view = renderLiveView([d1, q1], actions)
      mockViewportWidth(390)

      fireEvent.click(screen.getByRole('button', { name: /B/ }))
      view.updateItems([q1])
      await act(async () => { await Promise.resolve() })
      expect(document.querySelector('[data-otg-option="B"]')?.getAttribute('data-otg-option-chosen')).toBe('true')
      expect(document.querySelector('[data-otg-slide="active"]')?.getAttribute('data-otg-exit')).toBe('up')

      act(() => { vi.advanceTimersByTime(DISMISS_EXIT_MS) })
      expect(document.querySelector('[data-otg-slide="entering"]')?.getAttribute('data-otg-enter-from')).toBe('right')
      expect(document.querySelector('[data-otg-slide="entering"]')?.textContent).toContain('Is Slack MCP skill outdated?')
      act(() => { vi.advanceTimersByTime(DISMISS_ENTER_MS + 70) })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('qa-root')
      view.unmount()

      // 2. Last decision -> previous item (decision follow-up) slides in from the LEFT via custom voice dictation
      const dEarly = decisionItem({ number: 1, summary: 'Earlier decision?' })
      const dLast = decisionItem({
        id: itemId('dui_00000000000000000000000000000011'),
        number: 2,
        summary: 'Last decision?',
        followUps: [],
      })
      const fakeRec: ActiveRecorder = {
        stop: vi.fn(async () => ({ audioBase64: 'AQID', mimeType: 'audio/webm' })),
        cancel: vi.fn(),
      }
      let view2!: ReturnType<typeof renderLiveView>
      const customAnswerActions = makeActions({
        answer: vi.fn(async () => {
          view2.updateItems([dEarly])
          return { ok: true as const, value: { outcome: 'recorded' as const, answerId: 'dua_1' as never, item: dLast } }
        }),
      })
      view2 = renderLiveView([dEarly, dLast], customAnswerActions, async () => fakeRec)
      // Navigate to index 2 (dLast) while viewport width is still 0 (instant snap), then mock width
      const deck2 = document.querySelector<HTMLElement>('[data-on-the-go-deck]')!
      fireEvent.keyDown(deck2, { key: 'ArrowRight' })
      fireEvent.keyDown(deck2, { key: 'ArrowRight' })
      expect(screen.getByText('Last decision?')).toBeTruthy()
      mockViewportWidth(390)

      fireEvent.click(screen.getByRole('button', { name: /Custom option/i }))
      await act(async () => { await Promise.resolve() })
      fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
      await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })
      expect(document.querySelector('[data-otg-action="custom"]')?.getAttribute('data-otg-option-chosen')).toBe('true')
      expect(document.querySelector('[data-otg-slide="active"]')?.getAttribute('data-otg-exit')).toBe('up')

      act(() => { vi.advanceTimersByTime(DISMISS_EXIT_MS) })
      const enteringLeft = document.querySelector<HTMLElement>('[data-otg-slide="entering"]')!
      expect(enteringLeft.getAttribute('data-otg-enter-from')).toBe('left')
      expect(enteringLeft.textContent).toContain('Does closing delete remote branches?')
      fireAnimationEnd(enteringLeft)
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBeNull()
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision-followup')
      view2.unmount()

      // 3. Final remaining decision -> exits upward then settles empty view cleanly
      const dSolo = decisionItem({ number: 3, summary: 'Final solo decision?', followUps: [] })
      const view3 = renderLiveView([dSolo], makeActions())
      mockViewportWidth(390)
      fireEvent.click(screen.getByRole('button', { name: /A/ }))
      view3.updateItems([])
      await act(async () => { await Promise.resolve() })
      expect(document.querySelector('[data-otg-slide="active"]')?.getAttribute('data-otg-exit')).toBe('up')
      act(() => { vi.advanceTimersByTime(DISMISS_EXIT_MS) })
      const enteringEmpty = document.querySelector<HTMLElement>('[data-otg-slide="entering"]')!
      expect(enteringEmpty.getAttribute('data-otg-enter-from')).toBe('empty')
      expect(enteringEmpty.textContent).toContain('Nothing open in On the Go')
      fireAnimationEnd(enteringEmpty)
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBeNull()
      expect(screen.getByText(/Nothing open in On the Go/i)).toBeTruthy()
      view3.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('skips resolution animation under prefers-reduced-motion and clears timers on unmount during confirmation', async () => {
    vi.useFakeTimers()
    const origMatchMedia = window.matchMedia
    try {
      const d1 = decisionItem({ number: 1, summary: 'Reduced motion decision?', followUps: [] })
      const d2 = decisionItem({
        id: itemId('dui_00000000000000000000000000000012'),
        number: 2,
        summary: 'Immediate next?',
        followUps: [],
      })
      Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: true }), configurable: true })
      const view1 = renderLiveView([d1, d2], makeActions())
      mockViewportWidth(390)
      fireEvent.click(screen.getByRole('button', { name: /A/ }))
      view1.updateItems([d2])
      await act(async () => { await Promise.resolve() })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBeNull()
      expect(screen.getByText('Immediate next?')).toBeTruthy()
      view1.unmount()

      // Unmount while confirming clears resolveTimerRef cleanly
      Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: false }), configurable: true })
      const view2 = renderLiveView([d1], makeActions())
      mockViewportWidth(390)
      fireEvent.click(screen.getByRole('button', { name: /A/ }))
      await act(async () => { await Promise.resolve() })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBe('exiting')
      view2.unmount()
      act(() => { vi.advanceTimersByTime(DISMISS_EXIT_MS + DISMISS_ENTER_MS + 100) })
    } finally {
      Object.defineProperty(window, 'matchMedia', { value: origMatchMedia, configurable: true })
      vi.useRealTimers()
    }
  })

  it('drops OTG question/follow-up downward then slides in next from right, previous from left, or empty view, with failure and reduced-motion handling', async () => {
    vi.useFakeTimers()
    const origMatchMedia = window.matchMedia
    try {
      // 1. Drop Q&A root answer (Q1) while Q1.1 exists -> Q1 drops downward, Q1.1 slides in from right
      const q1 = qaItem()
      const q1ArchivedRoot = qaItem({
        entries: [{ ...q1.entries[0]!, archivedAt: AT }, q1.entries[1]!],
      })
      const view = renderLiveView([q1], makeActions())
      mockViewportWidth(390)

      fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="drop"]')!)
      view.updateItems([q1ArchivedRoot])
      await act(async () => { await Promise.resolve() })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBe('exiting')
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-dismiss-kind')).toBe('archive')
      expect(document.querySelector('[data-otg-slide="active"]')?.getAttribute('data-otg-exit')).toBe('down')
      expect(screen.queryByRole('status')).toBeNull()

      act(() => { vi.advanceTimersByTime(DISMISS_EXIT_MS) })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBe('entering')
      const enteringNext = document.querySelector<HTMLElement>('[data-otg-slide="entering"]')!
      expect(enteringNext.getAttribute('data-otg-enter-from')).toBe('right')
      expect(enteringNext.textContent).toContain('What about redirect port?')
      fireAnimationEnd(enteringNext)
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('qa-followup')
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBeNull()

      // 2. Drop final solo Q&A follow-up (Q1.1) -> drops downward then settles empty view cleanly
      fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="drop"]')!)
      view.updateItems([])
      await act(async () => { await Promise.resolve() })
      expect(document.querySelector('[data-otg-slide="active"]')?.getAttribute('data-otg-exit')).toBe('down')
      act(() => { vi.advanceTimersByTime(DISMISS_EXIT_MS) })
      const enteringEmpty = document.querySelector<HTMLElement>('[data-otg-slide="entering"]')!
      expect(enteringEmpty.getAttribute('data-otg-enter-from')).toBe('empty')
      expect(enteringEmpty.textContent).toContain('Nothing open in On the Go')
      fireAnimationEnd(enteringEmpty)
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBeNull()
      expect(screen.getByText(/Nothing open in On the Go/i)).toBeTruthy()
      view.unmount()

      // 3. Drop the last item when a previous item exists -> drops downward, previous slides in from LEFT
      const viewLast = renderLiveView([q1], makeActions())
      fireEvent.keyDown(document.querySelector<HTMLElement>('[data-on-the-go-deck]')!, { key: 'ArrowRight' })
      expect(screen.getByText('What about redirect port?')).toBeTruthy()
      mockViewportWidth(390)
      fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="drop"]')!)
      const q1DroppedFollowUp = qaItem({ entries: [q1.entries[0]!, { ...q1.entries[1]!, dropped: { at: AT, by: 'user' } }] })
      viewLast.updateItems([q1DroppedFollowUp])
      await act(async () => { await Promise.resolve() })
      expect(document.querySelector('[data-otg-slide="active"]')?.getAttribute('data-otg-exit')).toBe('down')
      act(() => { vi.advanceTimersByTime(DISMISS_EXIT_MS) })
      const enteringPrev = document.querySelector<HTMLElement>('[data-otg-slide="entering"]')!
      expect(enteringPrev.getAttribute('data-otg-enter-from')).toBe('left')
      expect(enteringPrev.textContent).toContain('Is Slack MCP skill outdated?')
      fireAnimationEnd(enteringPrev)
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBeNull()
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('qa-root')
      viewLast.unmount()

      // 4. Failed archive RPC clears dismissal and surfaces error without leaving the card
      const failDrop = makeActions({
        drop: vi.fn(async () => ({ ok: false as const, error: { code: 'gateway/internal', message: 'fail' } as never })),
      })
      const viewFail = renderLiveView([q1], failDrop)
      mockViewportWidth(390)
      fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="drop"]')!)
      await act(async () => { await Promise.resolve() })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBeNull()
      expect(screen.getByRole('alert').textContent).toContain('Could not drop')
      viewFail.unmount()

      // 5. Reduced motion skips drop exit & enter
      Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: true }), configurable: true })
      const viewReduced = renderLiveView([q1], makeActions())
      mockViewportWidth(390)
      fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="drop"]')!)
      viewReduced.updateItems([q1ArchivedRoot])
      await act(async () => { await Promise.resolve() })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-resolving')).toBeNull()
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('qa-followup')
      viewReduced.unmount()
    } finally {
      Object.defineProperty(window, 'matchMedia', { value: origMatchMedia, configurable: true })
      vi.useRealTimers()
    }
  })

  it('pauses read-aloud on dictation start, plays commit/error audio cues, suppresses delayed swipe clicks on threadJump, and persists DecisionsPage view/mode', async () => {
    // 1. Web Audio cue player: absent AudioContext, working AudioContext (prime/resume/play/dispose), constructor error, schedule error
    vi.stubGlobal('AudioContext', undefined)
    const silentCues = createBrowserDictationCues()
    silentCues.prime()
    silentCues.play('committed')
    silentCues.dispose()

    const resume = vi.fn(() => Promise.reject(new Error('autoplay')))
    const close = vi.fn(() => Promise.reject(new Error('close failed')))
    const oscStarts: number[] = []
    const swooshStarts: number[] = []
    const filterSweeps: number[] = []
    class FakeAudioCtx {
      state: AudioContextState = 'suspended'
      currentTime = 1
      sampleRate = 8000
      destination = {}
      resume = resume
      close = close
      createBuffer(_channels: number, length: number) {
        const data = new Float32Array(length)
        return { getChannelData: () => data }
      }
      createBufferSource() {
        return {
          buffer: null as unknown,
          connect: vi.fn(),
          start: vi.fn((when: number) => { swooshStarts.push(when) }),
          stop: vi.fn(),
        }
      }
      createBiquadFilter() {
        return {
          type: 'lowpass',
          Q: { setValueAtTime: vi.fn() },
          frequency: {
            setValueAtTime: vi.fn((val: number) => { filterSweeps.push(val) }),
            exponentialRampToValueAtTime: vi.fn((val: number) => { filterSweeps.push(val) }),
          },
          connect: vi.fn(),
        }
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn((when: number) => { oscStarts.push(when) }),
          stop: vi.fn(),
        }
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
        }
      }
    }
    vi.stubGlobal('AudioContext', FakeAudioCtx)
    const cues = createBrowserDictationCues()
    cues.prime()
    expect(resume).toHaveBeenCalledOnce()
    cues.play('committed')
    cues.play('error')
    expect(swooshStarts).toHaveLength(2)
    expect(filterSweeps).toEqual([550, 750, 3100, 3800, 1800, 2200, 5200, 6000])
    expect(oscStarts).toHaveLength(2)
    cues.dispose()
    expect(close).toHaveBeenCalledOnce()

    class ThrowingCtx {
      constructor() { throw new Error('blocked') }
    }
    vi.stubGlobal('AudioContext', ThrowingCtx)
    const failedCues = createBrowserDictationCues()
    failedCues.prime()
    failedCues.play('error')
    failedCues.dispose()

    class BrokenScheduleCtx {
      state: AudioContextState = 'running'
      currentTime = 0
      sampleRate = 8000
      destination = {}
      close = vi.fn(() => Promise.resolve())
      createBufferSource() { throw new Error('broken') }
    }
    vi.stubGlobal('AudioContext', BrokenScheduleCtx)
    const schedCues = createBrowserDictationCues()
    schedCues.play('committed')
    schedCues.dispose()
    vi.unstubAllGlobals()

    // 2. OTG startDictation pauses read-aloud and emits committed / error cues via playCue
    const t = makeT()
    const pauseAll = vi.fn()
    const playCue = vi.fn()
    const actions = makeActions({
      readAloud: {
        client: createSnapshotStore(undefined),
        stopItem: vi.fn(),
        stopEntry: vi.fn(),
        pauseAll,
      },
    })
    const items: ItemRecord[] = [decisionItem()]
    const bodies = createSnapshotStore<ThreadBodiesState>({
      status: 'ready',
      view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items },
    })
    const fakeRec: ActiveRecorder = {
      stop: vi.fn(async () => ({ audioBase64: 'AQID', mimeType: 'audio/webm' })),
      cancel: vi.fn(),
    }
    const { unmount } = render(
      <OnTheGoView
        {...CONV_OWNER}
        sessionId={SID}
        t={t}
        requests={actions}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel({ status: 'ready', threads: new Map(), itemsBySession: new Map() })}
        useBodies={sel => sel(bodies.getSnapshot())}
        useWorkspaces={sel => sel(wsSnap())}
        useSessions={sel => sel({ ids: [], byId: {} } as never)}
        useSessionStatus={sel => sel(new Map() as never)}
        startRecorder={async () => fakeRec}
        playCue={playCue}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^Follow-up$/i }))
    expect(pauseAll).toHaveBeenCalledWith(SID)
    await waitFor(() => { expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false) })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => { expect(playCue).toHaveBeenCalledWith('committed') })
    unmount()

    // 3. Delayed synthetic click on threadJump after a horizontal swipe is suppressed even after reduced-motion settles to idle
    const openItem = vi.fn()
    const d1 = decisionItem()
    const d2 = decisionItem({ id: itemId('dui_00000000000000000000000000000099'), number: 2, summary: 'Second decision?' })
    const globalCatalog: CatalogState = {
      status: 'ready',
      threads: new Map([[SID, { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }]]),
      itemsBySession: new Map([[SID, [
        { kind: 'decision', id: d1.id, sessionId: SID, number: 1, label: 'D1', title: d1.title, state: 'open', move: 'user', urgency: 'now', raisedAt: AT, updatedAt: AT },
        { kind: 'decision', id: d2.id, sessionId: SID, number: 2, label: 'D2', title: d2.title, state: 'open', move: 'user', urgency: 'now', raisedAt: AT, updatedAt: AT },
      ]]]),
    }
    const globalBodies = createSnapshotStore<ThreadBodiesState>({
      status: 'ready',
      view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [d1, d2] },
    })
    const renderPage = () => render(
      <DecisionsPage
        {...PAGE_OWNER}
        t={t}
        requests={makeActions()}
        refresh={vi.fn()}
        openArchive={vi.fn()}
        closeArchive={vi.fn()}
        moreArchive={vi.fn()}
        restoreArchive={vi.fn(async () => true)}
        openItem={openItem}
        openFile={undefined}
        openExternalLink={vi.fn()}
        useCatalog={sel => sel(globalCatalog)}
        useBodies={((_id: string, sel: (s: ThreadBodiesState) => unknown) => sel(globalBodies.getSnapshot())) as never}
        useArchive={((_k: string, sel: (s: unknown) => unknown) => sel({ supported: false, status: 'idle', total: 0, items: [], loadingMore: false, loadError: null, errorPage: null, restoring: new Set(), restoreErrors: new Map() })) as never}
        useSessions={sel => sel({ ids: [SID], byId: { [SID]: { id: SID, title: 'My Thread', displayTitle: 'My Thread', updatedAt: 100 } } } as never)}
        useWorkspaces={sel => sel(wsSnap())}
        useSessionStatus={sel => sel(new Map() as never)}
      />,
    )
    const firstPage = renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'On the Go' }))
    const jumpBtn = screen.getByRole('button', { name: /Open thread: My Thread/i })
    fireEvent.pointerDown(jumpBtn, { pointerId: 30, pointerType: 'touch', button: 0, clientX: 200, clientY: 50 })
    fireEvent.pointerMove(jumpBtn, { pointerId: 30, pointerType: 'touch', clientX: 225, clientY: 50 })
    fireEvent.pointerUp(jumpBtn, { pointerId: 30, pointerType: 'touch', clientX: 225, clientY: 50 })
    fireEvent.click(jumpBtn)
    expect(openItem).not.toHaveBeenCalled()

    // Once the suppression window expires, clicking threadJump works normally
    const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(1000)
    try {
      fireEvent.pointerDown(jumpBtn, { pointerId: 31, pointerType: 'touch', button: 0, clientX: 200, clientY: 50 })
      fireEvent.pointerMove(jumpBtn, { pointerId: 31, pointerType: 'touch', clientX: 225, clientY: 50 })
      fireEvent.pointerUp(jumpBtn, { pointerId: 31, pointerType: 'touch', clientX: 225, clientY: 50 })
      nowSpy.mockReturnValue(2000)
      fireEvent.click(jumpBtn)
      expect(openItem).toHaveBeenCalledExactlyOnceWith(SID)
    } finally {
      nowSpy.mockRestore()
    }

    // 4. DecisionsPage view and GlobalOnTheGo mode persist in sessionStorage across remounts (e.g. HMR reload)
    fireEvent.click(screen.getByRole('button', { name: /Q&A/i }))
    firstPage.unmount()
    const remounted = renderPage()
    expect(document.querySelector('[data-decisions-page]')?.getAttribute('data-page-view')).toBe('on-the-go')
    expect(document.querySelector('[data-otg-mode="qa"]')?.getAttribute('aria-pressed')).toBe('true')
    remounted.unmount()

    // Storage failures fall back cleanly to defaults
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
    try {
      const fallbackPage = renderPage()
      expect(document.querySelector('[data-decisions-page]')?.getAttribute('data-page-view')).toBe('decisions')
      fireEvent.click(screen.getByRole('tab', { name: 'On the Go' }))
      fireEvent.click(screen.getByRole('button', { name: /Q&A/i }))
      expect(document.querySelector('[data-otg-mode="qa"]')?.getAttribute('aria-pressed')).toBe('true')
      fallbackPage.unmount()
    } finally {
      getItemSpy.mockRestore()
      setItemSpy.mockRestore()
    }
  })

  it('supports continuous play toggle, silent 5s auto-advance across slides, unplayable skipping, end-of-deck stop, and cancellation', async () => {
    vi.useFakeTimers()
    const origMatchMedia = window.matchMedia
    const rafCallbacks: FrameRequestCallback[] = []
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })
    const makeContinuousReadAloud = () => {
      const listeners = new Set<(event: { readonly sessionId: string; readonly key: string }) => void>()
      const stores = new Map<string, ReturnType<typeof createSnapshotStore<{
        activeMessageId: string | undefined
        status: 'idle' | 'loading' | 'playing' | 'paused' | 'error'
        truncated: boolean
        partLabel?: string
      }>>>()
      const stateOf = (sid: string) => {
        let store = stores.get(sid)
        if (store === undefined) {
          store = createSnapshotStore({ activeMessageId: undefined, status: 'idle', truncated: false })
          stores.set(sid, store)
        }
        return store
      }
      const toggleSource = vi.fn()
      const stopSource = vi.fn()
      const client = {
        state: (sid: string) => stateOf(sid),
        sourceKey: (source: string, key: string) => `source:${source}:${key}`,
        toggleSource,
        stopSource,
        onEnded: (listener: (event: { readonly sessionId: string; readonly key: string }) => void) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
      const emitEnded = (sid: string, partKey: string) => {
        for (const listener of [...listeners]) listener({ sessionId: sid, key: client.sourceKey('decisions', partKey) })
      }
      const clientStore = createSnapshotStore<typeof client | undefined>(client)
      return {
        client,
        clientStore,
        toggleSource,
        stopSource,
        emitEnded,
        readAloud: { client: clientStore, stopItem: vi.fn(), stopEntry: vi.fn() },
      }
    }
    try {
      Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: false }), configurable: true })
      const d1 = decisionItem()
      const q1 = qaItem()
      const q2 = qaItem({
        id: itemId('dui_00000000000000000000000000000003'),
        number: 2,
        entries: [
          {
            index: 0,
            question: 'Final answered Q&A?',
            summary: 'Final answered Q&A?',
            askedAt: AT,
            askedIn: 'view',
            answer: 'Final answer.',
            answeredAt: AT,
          },
        ],
      })
      const ra = makeContinuousReadAloud()
      const view = renderLiveView([d1, q1, q2], makeActions({ readAloud: ra.readAloud }))
      mockViewportWidth(390)

      // 1. Toggle starts OFF on decision slide (left of Play bar) and does not auto-play when toggled on.
      const toggleBtn = document.querySelector<HTMLButtonElement>('[data-otg-action="continuous-play"]')!
      expect(toggleBtn.getAttribute('aria-pressed')).toBe('false')
      expect(toggleBtn.getAttribute('data-otg-continuous')).toBe('false')

      // Natural end while OFF does nothing.
      act(() => { ra.emitEnded(SID, `${d1.id}:core`) })
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS + 100) })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision')
      expect(ra.toggleSource).not.toHaveBeenCalled()

      // Toggle ON -> does not start playback by itself.
      fireEvent.click(toggleBtn)
      expect(toggleBtn.getAttribute('aria-pressed')).toBe('true')
      expect(toggleBtn.getAttribute('data-otg-continuous')).toBe('true')
      expect(ra.toggleSource).not.toHaveBeenCalled()

      // 2. Non-qualifying ended events (wrong session, option-only audio, Full text peek open) do not advance.
      act(() => { ra.emitEnded(SID2, `${d1.id}:core`) })
      act(() => { ra.emitEnded(SID, `${d1.id}:option:A`) })
      fireEvent.click(screen.getByRole('button', { name: /Full text/i }))
      act(() => { ra.emitEnded(SID, `${d1.id}:core`) })
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS + 100) })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision')
      expect(ra.toggleSource).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: /Hide text/i }))

      // 3. Natural end of decision slide -> silent 5s wait -> animated swipe to follow-up (D1.1) -> auto-play.
      act(() => { ra.emitEnded(SID, `${d1.id}:core`) })
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS - 1) })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision')
      expect(ra.toggleSource).not.toHaveBeenCalled()

      act(() => { vi.advanceTimersByTime(1) })
      expect(document.querySelector('[data-otg-slide="next"]')?.textContent).toContain('Does closing delete remote branches?')
      act(() => { rafCallbacks.shift()!(16) })
      const track = document.querySelector<HTMLElement>('[data-otg-swipe-track]')!
      expect(track.style.transform).toBe('translate3d(-406px, 0, 0)')
      fireTransformTransitionEnd(track)
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision-followup')
      expect(ra.toggleSource).toHaveBeenCalledWith(SID, 'decisions', `${d1.id}:entry:1`)
      expect(document.querySelector('[data-otg-action="continuous-play"]')?.getAttribute('aria-pressed')).toBe('true')
      ra.toggleSource.mockClear()

      // 4. Advance from D1.1 -> Q1 (reduced motion / zero width immediate path), then Q1 skips unanswered Q1.1 -> Q2!
      mockViewportWidth(0)
      act(() => { ra.emitEnded(SID, `${d1.id}:entry:1`) })
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS) })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('qa-root')
      expect(ra.toggleSource).toHaveBeenCalledWith(SID, 'decisions', `${q1.id}:entry:0`)
      ra.toggleSource.mockClear()

      // Q1 finishes -> skips unanswered Q1.1 straight to Q2!
      mockViewportWidth(390)
      act(() => { ra.emitEnded(SID, `${q1.id}:entry:0`) })
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS) })
      expect(document.querySelector('[data-otg-slide="next"]')?.textContent).toContain('Final answered Q&A?')
      act(() => { rafCallbacks.shift()!(16) })
      fireTransformTransitionEnd(document.querySelector<HTMLElement>('[data-otg-swipe-track]')!)
      expect(document.querySelector('[data-otg-summary]')?.textContent).toContain('Final answered Q&A?')
      expect(ra.toggleSource).toHaveBeenCalledWith(SID, 'decisions', `${q2.id}:entry:0`)
      ra.toggleSource.mockClear()

      // 5. End of deck: Q2 finishes -> stops cleanly, stays on Q2, keeps toggle ON.
      act(() => { ra.emitEnded(SID, `${q2.id}:entry:0`) })
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS + 100) })
      expect(document.querySelector('[data-otg-summary]')?.textContent).toContain('Final answered Q&A?')
      expect(ra.toggleSource).not.toHaveBeenCalled()
      expect(document.querySelector('[data-otg-action="continuous-play"]')?.getAttribute('aria-pressed')).toBe('true')

      // 6. Cancellations during 5s wait: toggle OFF, Play tap, horizontal swipe, keyboard arrow, pointerDown mid-animation, next page removed mid-wait.
      const deck = document.querySelector<HTMLElement>('[data-on-the-go-deck]')!
      mockViewportWidth(0)
      // Navigate back to slide 1 (D1)
      fireEvent.keyDown(deck, { key: 'ArrowLeft' })
      fireEvent.keyDown(deck, { key: 'ArrowLeft' })
      fireEvent.keyDown(deck, { key: 'ArrowLeft' })
      fireEvent.keyDown(deck, { key: 'ArrowLeft' })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision')

      // 6a. Toggling continuous play OFF cancels pending timer.
      act(() => { ra.emitEnded(SID, `${d1.id}:core`) })
      fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="continuous-play"]')!)
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS + 100) })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision')
      expect(ra.toggleSource).not.toHaveBeenCalled()

      // Re-enable continuous play.
      fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="continuous-play"]')!)

      // 6b. Tapping Play during 5s wait cancels pending advance.
      act(() => { ra.emitEnded(SID, `${d1.id}:core`) })
      fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-play="bar"]')!)
      expect(ra.toggleSource).toHaveBeenCalledTimes(1)
      ra.toggleSource.mockClear()
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS + 100) })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision')
      expect(ra.toggleSource).not.toHaveBeenCalled()

      // 6c. PointerDown mid-auto-swipe animation cancels pending auto-play.
      mockViewportWidth(390)
      act(() => { ra.emitEnded(SID, `${d1.id}:core`) })
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS) })
      act(() => { rafCallbacks.shift()!(16) })
      fireEvent.pointerDown(document.querySelector<HTMLElement>('[data-otg-swipe-viewport]')!, {
        pointerId: 9, pointerType: 'touch', button: 0, clientX: 200, clientY: 200,
      })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision-followup')
      expect(ra.toggleSource).not.toHaveBeenCalled()

      // 6d. Next playable slide removed mid-5s-wait -> timer fires and cleanly stays on current slide.
      mockViewportWidth(0)
      fireEvent.keyDown(deck, { key: 'ArrowLeft' })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision')
      act(() => { ra.emitEnded(SID, `${d1.id}:core`) })
      const d1Only = decisionItem({ followUps: [] })
      view.updateItems([d1Only])
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS) })
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision')
      expect(ra.toggleSource).not.toHaveBeenCalled()

      // 6e. Read-aloud client disconnects mid-swipe -> does not throw or call toggleSource.
      view.updateItems([d1])
      act(() => { ra.emitEnded(SID, `${d1.id}:core`) })
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS - 10) })
      act(() => { ra.clientStore.set(undefined) })
      act(() => { vi.advanceTimersByTime(20) })
      expect(ra.toggleSource).not.toHaveBeenCalled()
      view.unmount()

      // 7. Per-deck persistence (D3: C): GlobalOnTheGo resets toggle to OFF when switching Decisions <-> Q&A.
      const raGlobal = makeContinuousReadAloud()
      const dGlobal = decisionItem({ sessionId: SID })
      const qGlobal = qaItem({ sessionId: SID2 })
      const catalog: CatalogState = {
        status: 'ready',
        itemsBySession: new Map([
          [SID, [{
            kind: 'decision', id: dGlobal.id, sessionId: SID, number: 1, label: 'D1', title: dGlobal.title,
            summary: dGlobal.summary!, state: 'open', move: 'user', urgency: 'now', updatedAt: AT, raisedAt: AT,
          }]],
          [SID2, [{
            kind: 'qa', id: qGlobal.id, sessionId: SID2, number: 1, label: 'Q1', title: qGlobal.entries[0]!.question,
            summary: qGlobal.entries[0]!.summary!, state: 'live', move: 'none', updatedAt: AT, raisedAt: AT,
          }]],
        ]),
        threads: new Map(),
      }
      const bodiesBySession = new Map<SessionId, ThreadBodiesState>([
        [SID, { status: 'ready', view: { thread: { sessionId: SID, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [dGlobal] } }],
        [SID2, { status: 'ready', view: { thread: { sessionId: SID2, enabled: true, letters: { decision: 'D', qa: 'Q', log: 'S' } }, items: [qGlobal] } }],
      ])
      const sessionsState = {
        ids: [SID, SID2],
        byId: {
          [SID]: { id: SID, title: 'Thread One', updatedAt: 2 },
          [SID2]: { id: SID2, title: 'Thread Two', updatedAt: 1 },
        },
      }
      const openItem = vi.fn()
      const pageRender = render(
        <DecisionsPage
          {...PAGE_OWNER}
          t={makeT()}
          useCatalog={sel => sel(catalog)}
          useSessions={sel => sel(sessionsState as never)}
          useWorkspaces={sel => sel(wsSnap() as never)}
          useSessionStatus={sel => sel(new Map())}
          useBodies={((sid: string, sel: (s: ThreadBodiesState) => unknown) => sel(bodiesBySession.get(sid as SessionId)!)) as never}
          useArchive={((_k: string, sel: (s: unknown) => unknown) => sel({ supported: false, status: 'idle', total: 0, items: [], loadingMore: false, loadError: null, errorPage: null, restoring: new Set(), restoreErrors: new Map() })) as never}
          requests={makeActions({ readAloud: raGlobal.readAloud })}
          refresh={vi.fn()}
          openArchive={vi.fn()}
          closeArchive={vi.fn()}
          moreArchive={vi.fn()}
          restoreArchive={vi.fn(async () => true)}
          openItem={openItem}
          openFile={undefined}
          openExternalLink={vi.fn()}
        />,
      )
      fireEvent.click(screen.getByRole('tab', { name: /On the Go/i }))
      const globalToggle = document.querySelector<HTMLButtonElement>('[data-otg-action="continuous-play"]')!
      expect(globalToggle.getAttribute('aria-pressed')).toBe('false')
      fireEvent.click(globalToggle)
      expect(globalToggle.getAttribute('aria-pressed')).toBe('true')

      // Thread jump cancels pending 5s wait.
      act(() => { raGlobal.emitEnded(SID, `${dGlobal.id}:core`) })
      fireEvent.click(screen.getByRole('button', { name: /Open thread: Thread One/i }))
      expect(openItem).toHaveBeenCalledWith(SID)
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS + 100) })
      expect(raGlobal.toggleSource).not.toHaveBeenCalled()

      // Switching from Global Decisions deck to Global Q&A deck resets toggle to OFF (D3: C).
      fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-mode="qa"]')!)
      const qaToggle = document.querySelector<HTMLButtonElement>('[data-otg-action="continuous-play"]')!
      expect(qaToggle.getAttribute('aria-pressed')).toBe('false')
      pageRender.unmount()
    } finally {
      Object.defineProperty(window, 'matchMedia', { value: origMatchMedia, configurable: true })
      rafSpy.mockRestore()
      vi.useRealTimers()
    }
  })

  it('pauses active playback on every committed swipe (manual, keyboard, and continuous-play auto-swipe) without pausing on snap-back or triggering auto-advance', () => {
    vi.useFakeTimers()
    const origMatchMedia = window.matchMedia
    const rafCallbacks: FrameRequestCallback[] = []
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })
    try {
      Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: false }), configurable: true })
      const events: string[] = []
      const listeners = new Set<(event: { readonly sessionId: string; readonly key: string }) => void>()
      const playbackStore = createSnapshotStore<{
        activeMessageId: string | undefined
        status: 'idle' | 'loading' | 'playing' | 'paused' | 'error'
        truncated: boolean
      }>({ activeMessageId: undefined, status: 'idle', truncated: false })
      const toggleSource = vi.fn((_sid: string, _source: string, key: string) => { events.push(`play:${key}`) })
      const pauseAll = vi.fn((sid?: SessionId) => { events.push(`pause:${sid}`) })
      const readAloudClient = {
        state: () => playbackStore,
        sourceKey: (source: string, key: string) => `source:${source}:${key}`,
        toggleSource,
        stopSource: vi.fn(),
        pauseAll: () => { pauseAll(SID) },
        onEnded: (listener: (event: { readonly sessionId: string; readonly key: string }) => void) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
      const d1 = decisionItem()
      const q1 = qaItem()
      const view = renderLiveView([d1, q1], makeActions({
        readAloud: {
          client: createSnapshotStore(readAloudClient),
          stopItem: vi.fn(),
          stopEntry: vi.fn(),
          pauseAll,
        },
      }))
      mockViewportWidth(390)

      // Enable continuous play so we also prove pausing on swipe never triggers auto-advance.
      fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="continuous-play"]')!)

      // 1. Short drag that snaps back to same slide (targetDelta === 0) does NOT pause playback.
      swipeViewport(200, 180)
      fireTransformTransitionEnd(document.querySelector<HTMLElement>('[data-otg-swipe-track]')!)
      expect(pauseAll).not.toHaveBeenCalled()
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision')

      // 2. Manual horizontal swipe to next slide pauses immediately on release (before transition finishes) and never triggers auto-advance.
      swipeViewport(300, 100)
      expect(pauseAll).toHaveBeenCalledWith(SID)
      fireTransformTransitionEnd(document.querySelector<HTMLElement>('[data-otg-swipe-track]')!)
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision-followup')
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS + 100) })
      expect(toggleSource).not.toHaveBeenCalled()
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision-followup')

      // 3. Keyboard swipe back (reduced motion / zero width) pauses leaving slide immediately.
      pauseAll.mockClear()
      mockViewportWidth(0)
      fireEvent.keyDown(document.querySelector<HTMLElement>('[data-on-the-go-deck]')!, { key: 'ArrowLeft' })
      expect(pauseAll).toHaveBeenCalledWith(SID)
      expect(document.querySelector('[data-on-the-go-deck]')?.getAttribute('data-otg-kind')).toBe('decision')

      // 4. Automatic swipe in continuous play calls pauseAll on the leaving slide strictly before starting playback on the next slide.
      events.length = 0
      pauseAll.mockClear()
      toggleSource.mockClear()
      mockViewportWidth(390)
      act(() => {
        for (const listener of [...listeners]) {
          listener({ sessionId: SID, key: readAloudClient.sourceKey('decisions', `${d1.id}:core`) })
        }
      })
      act(() => { vi.advanceTimersByTime(CONTINUOUS_PLAY_DELAY_MS) })
      act(() => { rafCallbacks.shift()!(16) })
      expect(events).toEqual([`pause:${SID}`])
      fireTransformTransitionEnd(document.querySelector<HTMLElement>('[data-otg-swipe-track]')!)
      expect(events).toEqual([`pause:${SID}`, `pause:${SID}`, `play:${d1.id}:entry:1`])
      view.unmount()
    } finally {
      Object.defineProperty(window, 'matchMedia', { value: origMatchMedia, configurable: true })
      rafSpy.mockRestore()
      vi.useRealTimers()
    }
  })
})
