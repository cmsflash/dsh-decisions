// @vitest-environment jsdom
/** Client tests for the global On the Go Agents deck (model, sorting, card rendering, playback, dictation, and fallbacks). */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentThreadSnapshot } from '../../src/host/types.ts'
import { createReadAloudSupport, type ReadAloudClientLink, type ReadAloudPlaybackView } from '../../src/client/data/read-aloud.ts'
import { agentOnTheGoPages, eligibleAgentSessions, formatRelativeAge } from '../../src/client/on-the-go/model.ts'
import { OnTheGoDeck } from '../../src/client/on-the-go/OnTheGoDeck.tsx'
import type { ActiveRecorder } from '../../src/client/on-the-go/recorder.ts'
import { DecisionsPage } from '../../src/client/page/DecisionsPage.tsx'
import { ReadAloudProvider } from '../../src/client/shared/read-aloud.tsx'
import { pageBench, requests, t } from './global-page-fixtures.client.tsx'

afterEach(() => { cleanup(); sessionStorage.clear() })

const S_TOP = SessionId('session-top')
const S_DETACHED = SessionId('session-detached')
const S_ATTACHED = SessionId('session-attached')
const S_ARCHIVED = SessionId('session-archived')
const S_BLANK = SessionId('session-blank')
const S_RUN = SessionId('session-running')
const S_ERR = SessionId('session-errored')

describe('Agents deck pure model', () => {
  it('formats relative age labels cleanly across units', () => {
    const now = 1_000_000_000_000
    expect(formatRelativeAge(0, now)).toBe('')
    expect(formatRelativeAge(-10, now)).toBe('')
    expect(formatRelativeAge(now - 30_000, now)).toBe('now')
    expect(formatRelativeAge(now + 5_000, now)).toBe('now')
    expect(formatRelativeAge(now - 5 * 60_000, now)).toBe('5m')
    expect(formatRelativeAge(now - 3 * 3_600_000, now)).toBe('3h')
    expect(formatRelativeAge(now - 2 * 86_400_000, now)).toBe('2d')
  })

  it('selects active top-level threads and detached Reports while excluding archived, blank, and attached nested Reports', () => {
    const sessions = {
      ids: [S_TOP, S_DETACHED, S_ATTACHED, S_ARCHIVED, S_BLANK, SessionId('missing')],
      byId: {
        [S_TOP]: { id: S_TOP, title: 'Top Thread', displayTitle: 'Top Thread', blank: false, updatedAt: 100 },
        [S_DETACHED]: { id: S_DETACHED, title: 'Detached Report', displayTitle: 'Detached Report', blank: false, updatedAt: 300 },
        [S_ATTACHED]: { id: S_ATTACHED, title: 'Attached Report', displayTitle: 'Attached Report', blank: false, updatedAt: 400 },
        [S_ARCHIVED]: { id: S_ARCHIVED, title: 'Archived Thread', displayTitle: 'Archived Thread', blank: false, updatedAt: 500 },
        [S_BLANK]: { id: S_BLANK, title: 'Blank Thread', displayTitle: 'Blank Thread', blank: true, updatedAt: 600 },
      },
      phase: 'ready',
      projectionsBySession: {},
    } as never
    const parents = { [S_DETACHED]: S_TOP, [S_ATTACHED]: S_TOP }
    const rows = eligibleAgentSessions(sessions, parents, [S_DETACHED], new Set([S_ARCHIVED]))
    expect(rows.map(r => [r.sessionId, r.detached])).toEqual([
      [S_DETACHED, true],
      [S_TOP, false],
    ])
  })

  it('sorts running threads by lastHumanTurnAt (fallback updatedAt) and stopped threads by lastAgentTurnAt (fallback updatedAt)', () => {
    const eligible = [
      { sessionId: S_TOP, title: 'Stopped recent agent turn', detached: false, updatedAt: 100 },
      { sessionId: S_RUN, title: 'Running with human turn', detached: false, updatedAt: 50 },
      { sessionId: S_DETACHED, title: 'Running no human turn fallback', detached: true, updatedAt: 250 },
      { sessionId: S_ERR, title: 'Stopped no agent turn fallback', detached: false, updatedAt: 250 },
    ]
    const snapshots = new Map<SessionId, AgentThreadSnapshot>([
      [S_TOP, {
        sessionId: S_TOP,
        running: false,
        lastHumanTurnAt: 10,
        lastAgentTurnAt: 400,
        question: 'one two three four five six seven eight nine ten eleven twelve',
        answer: 'Done.',
        answerKey: 'msg:5',
      }],
      [S_RUN, {
        sessionId: S_RUN,
        running: true,
        lastHumanTurnAt: 300,
        lastAgentTurnAt: 500,
        question: 'Short human message',
        answer: 'Working on step 2.',
        answerKey: 'msg:9',
      }],
      [S_DETACHED, {
        sessionId: S_DETACHED,
        running: true,
      }],
    ])
    const statuses: SessionStatusSnapshot = new Map([
      [S_TOP, { running: false } as never],
      [S_RUN, { running: true } as never],
    ])
    const pages = agentOnTheGoPages(eligible, snapshots, statuses, {
      running: 'Running',
      stopped: 'Stopped',
      noQuestion: 'No human message yet',
    })
    expect(pages.map(p => [p.sessionId, p.sortAt, p.summary, p.running])).toEqual([
      [S_TOP, 400, 'one two three four five six seven eight nine ten…', false],
      [S_RUN, 300, 'Short human message', true],
      [S_DETACHED, 250, 'No human message yet', true],
      [S_ERR, 250, 'No human message yet', false],
    ])
  })
})

describe('GlobalOnTheGo Agents deck UI', () => {
  it('renders the 3rd Agents toggle, fetches snapshots, shows running/stopped/error/detached cards, peek, playback, and dictation', async () => {
    const bench = pageBench()
    bench.sessions.set({
      ids: [S_TOP, S_DETACHED, S_ERR, S_ATTACHED],
      byId: {
        [S_TOP]: { id: S_TOP, title: 'Top Thread', displayTitle: 'Top Thread', running: true, blank: false, updatedAt: Date.now() - 120_000 },
        [S_DETACHED]: { id: S_DETACHED, title: 'Detached Report', displayTitle: 'Detached Report', running: false, blank: false, updatedAt: Date.now() - 600_000 },
        [S_ERR]: { id: S_ERR, title: 'Errored Thread', displayTitle: 'Errored Thread', running: false, blank: false, updatedAt: 0 },
        [S_ATTACHED]: { id: S_ATTACHED, title: 'Attached Child', displayTitle: 'Attached Child', running: false, blank: false, updatedAt: Date.now() },
      },
      phase: 'ready',
      projectionsBySession: {},
    } as never)
    bench.workspaces.set({
      items: [],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      sessionParents: { [S_DETACHED]: S_TOP, [S_ATTACHED]: S_TOP },
      detachedSessionIds: [S_DETACHED],
      state: 'idle',
      phase: 'ready',
      error: null,
    })
    bench.statuses.set(new Map([
      [S_TOP, { running: true } as never],
      [S_DETACHED, { running: false } as never],
      [S_ERR, { running: false } as never],
    ]))

    const now = Date.now()
    const deferred = Promise.withResolvers<{ ok: true; value: { threads: AgentThreadSnapshot[] } }>()
    const agentsFn = vi.fn().mockReturnValueOnce(deferred.promise).mockResolvedValue({
      ok: true,
      value: {
        threads: [
          {
            sessionId: S_TOP,
            running: true,
            lastHumanTurnAt: now - 120_000,
            question: 'Please check the training metrics right now',
            answer: 'Metrics look stable.',
            answerKey: 'msg:12',
          },
          {
            sessionId: S_DETACHED,
            running: false,
            lastHumanTurnAt: now - 700_000,
            lastAgentTurnAt: now - 300_000,
            question: '',
            answer: 'Detached report reply.',
            answerKey: 'msg:7',
          },
          {
            sessionId: S_ERR,
            running: false,
            lastAgentTurnAt: 0,
            errorType: 'RATE_LIMITED',
            answer: 'RATE_LIMITED',
            answerKey: 'turn-end:4',
          },
        ],
      },
    })
    Object.assign(bench.actions, { agents: agentsFn })

    render(<DecisionsPage {...bench.props} />)
    fireEvent.click(screen.getByRole('tab', { name: 'On the Go' }))

    const agentsBtn = document.querySelector<HTMLButtonElement>('[data-otg-mode="agents"]')!
    expect(agentsBtn.textContent).toContain('Agents')
    expect(agentsBtn.textContent).toContain('3')

    fireEvent.click(agentsBtn)
    expect(screen.getByRole('status', { name: 'Loading On the Go…' })).toBeTruthy()
    expect(agentsFn).toHaveBeenCalledWith({ sessionIds: [S_TOP, S_DETACHED, S_ERR] })
    expect(sessionStorage.getItem('dsh.decisions.otg.mode.v1')).toBe('agents')

    await act(async () => {
      deferred.resolve({
        ok: true,
        value: {
          threads: [
            {
              sessionId: S_TOP,
              running: true,
              lastHumanTurnAt: now - 120_000,
              question: 'Please check the training metrics right now',
              answer: 'Metrics look stable.',
              answerKey: 'msg:12',
            },
            {
              sessionId: S_DETACHED,
              running: false,
              lastHumanTurnAt: now - 700_000,
              lastAgentTurnAt: now - 300_000,
              question: '',
              answer: 'Detached report reply.',
              answerKey: 'msg:7',
            },
            {
              sessionId: S_ERR,
              running: false,
              lastAgentTurnAt: 0,
              errorType: 'RATE_LIMITED',
              answer: 'RATE_LIMITED',
              answerKey: 'turn-end:4',
            },
          ],
        },
      })
      await Promise.resolve()
    })

    // First card is running Top Thread (most recent).
    expect(document.querySelector('[data-otg-summary]')?.textContent).toBe('Please check the training metrics right now')
    expect(document.querySelector('[data-otg-action="chat"]')?.textContent).toContain('Dictate chat')
    expect(document.querySelector('[data-otg-action="drop"]')).toBeNull()
    expect(document.querySelector('[data-otg-action="ask"]')).toBeNull()
    expect(document.querySelector('[data-otg-action="follow-up"]')).toBeNull()

    // Peek overlay shows full Q and A.
    fireEvent.click(screen.getByRole('button', { name: 'Full text' }))
    const peek = document.querySelector('[data-otg-peek]')!
    expect(peek.textContent).toContain('Please check the training metrics right now')
    expect(peek.textContent).toContain('Metrics look stable.')
    fireEvent.click(screen.getByRole('button', { name: 'Hide text' }))

    // Jump to thread.
    fireEvent.click(screen.getByRole('button', { name: 'Open thread: Top Thread' }))
    expect(bench.openItem).toHaveBeenCalledWith(S_TOP)

    // Keyboard navigate to second card (Detached Report, empty image question).
    const deck = document.querySelector<HTMLElement>('[data-on-the-go-deck]')!
    fireEvent.keyDown(deck, { key: 'ArrowRight' })
    expect(document.querySelector('[data-otg-summary]')?.textContent).toBe('Image question')
    expect(screen.getByLabelText('Detached report')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Full text' }))
    expect(document.querySelector('[data-otg-peek]')?.textContent).toContain('Image question')
    expect(document.querySelector('[data-otg-peek]')?.textContent).toContain('Detached report reply.')
    fireEvent.click(screen.getByRole('button', { name: 'Hide text' }))

    // Keyboard navigate to third card (Errored Thread, no human question, RATE_LIMITED error type, sortAt=0).
    fireEvent.keyDown(deck, { key: 'ArrowRight' })
    expect(document.querySelector('[data-otg-summary]')?.textContent).toBe('No human message yet')
    expect(document.querySelector('[data-otg-play="orb"]')?.getAttribute('aria-label')).toBe('Read-aloud unavailable')
    fireEvent.click(screen.getByRole('button', { name: 'Full text' }))
    expect(document.querySelector('[data-otg-peek]')?.textContent).toContain('RATE_LIMITED')
    fireEvent.click(screen.getByRole('button', { name: 'Hide text' }))

    // Live status change triggers a fresh fetch.
    await act(async () => {
      bench.statuses.set(new Map([
        [S_TOP, { running: false } as never],
        [S_DETACHED, { running: false } as never],
        [S_ERR, { running: false } as never],
      ]))
      await Promise.resolve()
    })
    await waitFor(() => { expect(agentsFn).toHaveBeenCalledTimes(2) })
  })

  it('handles empty agents deck, missing/failing agents RPC (mixed-version Host), and cancelled in-flight fetch', async () => {
    const bench = pageBench()
    bench.sessions.set({ ids: [], byId: {}, phase: 'ready', projectionsBySession: {} } as never)
    render(<DecisionsPage {...bench.props} />)
    fireEvent.click(screen.getByRole('tab', { name: 'On the Go' }))
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-mode="agents"]')!)
    expect(screen.getByRole('status').textContent).toBe('No active threads for On the Go.')
    cleanup()

    // Failing RPC still loads fallback cards without spinning forever (and restores 'agents' mode from sessionStorage).
    sessionStorage.setItem('dsh.decisions.otg.mode.v1', 'agents')
    const bench2 = pageBench()
    Object.assign(bench2.actions, { agents: vi.fn().mockResolvedValue({ ok: false, error: { code: 'gateway/invocation-unavailable', message: 'old host' } }) })
    render(<DecisionsPage {...bench2.props} />)
    fireEvent.click(screen.getByRole('tab', { name: 'On the Go' }))
    await waitFor(() => {
      expect(document.querySelector('[data-otg-summary]')?.textContent).toBe('No human message yet')
    })
    cleanup()

    // Unmounting while in-flight cancels cleanly.
    const bench3 = pageBench()
    const inFlight = Promise.withResolvers<{ ok: true; value: { threads: AgentThreadSnapshot[] } }>()
    Object.assign(bench3.actions, { agents: vi.fn().mockReturnValue(inFlight.promise) })
    const view = render(<DecisionsPage {...bench3.props} />)
    fireEvent.click(screen.getByRole('tab', { name: 'On the Go' }))
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-mode="agents"]')!)
    view.unmount()
    await act(async () => {
      inFlight.resolve({ ok: true, value: { threads: [] } })
      await Promise.resolve()
    })
  })

  it('plays agent audio, stops agent audio on removal, handles waiting answer, and supports single-button dictation & cancel', async () => {
    const playback = createSnapshotStore<ReadAloudPlaybackView>({ activeMessageId: undefined, status: 'idle', truncated: false })
    const toggleSource = vi.fn()
    const stopSource = vi.fn()
    const link: ReadAloudClientLink = {
      state: () => playback,
      sourceKey: (source, key) => `source:${source}:${key}`,
      toggleSource,
      stopSource,
    }
    const clientStore = createSnapshotStore<ReadAloudClientLink | undefined>(link)
    const stopKey = vi.fn()
    const support = { client: clientStore, stopItem: vi.fn(), stopEntry: vi.fn(), stopKey }

    const sendChat = vi.fn().mockResolvedValue({ ok: true, value: { outcome: 'sent' } })
    const transcribe = vi.fn().mockResolvedValue({ ok: true, value: { text: 'Steer the agent' } })
    const actions = { ...requests(), sendChat, transcribe }
    const cancel = vi.fn()
    const stop = vi.fn().mockResolvedValue({ audioBase64: 'AAA', mimeType: 'audio/webm' })
    const recorder: ActiveRecorder = { stop, cancel }
    const startRecorder = vi.fn().mockResolvedValue(recorder)

    const agentWithAnswer = {
      kind: 'agent' as const,
      key: `agent:${S_TOP}`,
      sessionId: S_TOP,
      label: 'Stopped',
      summary: 'Check status',
      running: false,
      detached: false,
      sortAt: Date.now() - 60_000,
      question: 'Check status',
      answer: 'Everything passed.',
      answerKey: 'msg:9',
    }
    const agentWaiting = {
      kind: 'agent' as const,
      key: `agent:${S_RUN}`,
      sessionId: S_RUN,
      label: 'Running',
      summary: 'Waiting question',
      running: true,
      detached: false,
      sortAt: Date.now() - 10_000,
      question: 'Waiting question',
    }

    const endedListeners = new Set<(event: { readonly sessionId: string; readonly key: string }) => void>()
    const linkWithEnded: ReadAloudClientLink = {
      ...link,
      onEnded: (listener) => {
        endedListeners.add(listener)
        return () => { endedListeners.delete(listener) }
      },
    }
    clientStore.set(linkWithEnded)

    const view = render(
      <ReadAloudProvider support={support} t={t}>
        <OnTheGoDeck
          pages={[agentWithAnswer, agentWaiting]}
          from="page"
          requests={actions}
          t={t}
          emptyMessage="Empty"
          threadTitleOf={id => `Title ${id}`}
          onOpenThread={vi.fn()}
          openExternalLink={vi.fn()}
          startRecorder={startRecorder}
        />
      </ReadAloudProvider>,
    )

    // Play orb triggers decisions source with agent:<answerKey>.
    const orb = document.querySelector<HTMLButtonElement>('[data-otg-play="orb"]')!
    expect(orb.getAttribute('aria-label')).toBe('Play reply')
    fireEvent.click(orb)
    expect(toggleSource).toHaveBeenCalledWith(S_TOP, 'decisions', 'agent:msg:9')

    // Continuous play toggle enables continuous play and skips unplayable waiting agent slides.
    const contBtn = document.querySelector<HTMLButtonElement>('[data-otg-action="continuous-play"]')!
    fireEvent.click(contBtn)
    expect(contBtn.getAttribute('aria-pressed')).toBe('true')
    act(() => {
      for (const listener of endedListeners) listener({ sessionId: S_TOP, key: 'source:decisions:agent:msg:9' })
    })
    fireEvent.click(contBtn)
    expect(contBtn.getAttribute('aria-pressed')).toBe('false')

    // Start dictation -> splits into Cancel + Recording -> Cancel works.
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="chat"]')!)
    await waitFor(() => {
      expect(document.querySelector('[data-otg-action="cancel-dictation"]')).toBeTruthy()
      expect(document.querySelector('[data-otg-recording="true"]')).toBeTruthy()
    })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="cancel-dictation"]')!)
    expect(cancel).toHaveBeenCalled()

    // Start dictation again -> Tap to send -> calls transcribe + sendChat.
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-action="chat"]')!)
    await waitFor(() => {
      expect(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')?.disabled).toBe(false)
    })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-otg-recording="true"]')!)
    await waitFor(() => {
      expect(sendChat).toHaveBeenCalledWith(expect.objectContaining({ sessionId: S_TOP, text: 'Steer the agent', from: 'page' }))
    })

    // Dragging renders the next agent slide in preview mode.
    const viewport = document.querySelector<HTMLElement>('[data-otg-swipe-viewport]')!
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, width: 360, height: 600, top: 0, right: 360, bottom: 600, left: 0, toJSON: () => ({}),
    })
    fireEvent.pointerDown(viewport, { pointerId: 1, pointerType: 'touch', button: 0, clientX: 260, clientY: 200 })
    fireEvent.pointerMove(viewport, { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 200 })
    expect(document.querySelector('[data-otg-slide="next"]')).toBeTruthy()
    fireEvent.pointerCancel(viewport, { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 200 })

    // Removing pages stops active agent audio via stopKey (both with and without answerKey).
    view.rerender(
      <ReadAloudProvider support={support} t={t}>
        <OnTheGoDeck
          pages={[agentWaiting]}
          from="page"
          requests={actions}
          t={t}
          emptyMessage="Empty"
          threadTitleOf={id => `Title ${id}`}
          onOpenThread={vi.fn()}
          openExternalLink={vi.fn()}
          startRecorder={startRecorder}
        />
      </ReadAloudProvider>,
    )
    expect(stopKey).toHaveBeenCalledWith(S_TOP, 'agent:msg:9')

    // Waiting card has disabled Play orb and peek fallback text.
    const waitingOrb = document.querySelector<HTMLButtonElement>('[data-otg-play="orb"]')!
    expect(waitingOrb.disabled).toBe(true)
    expect(waitingOrb.getAttribute('aria-label')).toBe('Waiting for answer')
    fireEvent.click(screen.getByRole('button', { name: 'Full text' }))
    expect(document.querySelector('[data-otg-peek]')?.textContent).toContain('Waiting for assistant reply…')

    view.rerender(
      <ReadAloudProvider support={support} t={t}>
        <OnTheGoDeck
          pages={[]}
          from="page"
          requests={actions}
          t={t}
          emptyMessage="Empty"
          threadTitleOf={id => `Title ${id}`}
          onOpenThread={vi.fn()}
          openExternalLink={vi.fn()}
          startRecorder={startRecorder}
        />
      </ReadAloudProvider>,
    )
    expect(stopKey).toHaveBeenCalledWith(S_RUN, `agent:${S_RUN}`)

    // Real createReadAloudSupport.stopKey stops the active source key and is safe while disconnected.
    const ctx = new Context()
    const realSupport = createReadAloudSupport(ctx)
    realSupport.stopKey!(S_TOP, 'agent:msg:9')
    ctx.provide('readAloudClient' as never, link as never)
    await new Promise(resolve => setTimeout(resolve, 0))
    realSupport.stopKey!(S_TOP, 'agent:msg:9')
    expect(stopSource).toHaveBeenCalledWith(S_TOP, 'decisions', 'agent:msg:9')
    await ctx.fiber.dispose()
  })
})
