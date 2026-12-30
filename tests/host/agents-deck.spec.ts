/** Host tests for the On the Go Agents deck: snapshot extraction, decisions/agents Remote, and read-aloud resolution. */
import { Context } from '@deepseek-ai/cordis'
import { SessionId, SessionSeq, type SessionEvent, type TurnEndReason } from '@deepseek-ai/dsh-session'
import { SessionQueryError } from '@deepseek-ai/dsh-session-query'
import { describe, expect, it, vi } from 'vitest'
import {
  extractAgentThreadSnapshot, formatTurnEndError, isAgentDraftedMessage, readAgentThreadSnapshot, readAgentThreads, resolveAgentSpeech,
} from '../../src/host/agents-deck.ts'
import { READ_ALOUD_SOURCE, registerDecisionsReadAloud, type ReadAloudHostService } from '../../src/host/read-aloud.ts'
import { deliveryFixture } from './delivery.fixture.ts'
import { openStore } from './store.fixture.ts'

const S1 = SessionId('session-agent-1')
const S2 = SessionId('session-agent-2')
const S3 = SessionId('session-agent-3')

function userEvent(seq: number, time: number, text: string, kind = 'user'): SessionEvent {
  return {
    type: 'user/message',
    seq: SessionSeq(seq),
    time,
    data: {
      id: `u-${seq}`,
      role: 'user',
      source: { kind },
      content: text === '' ? [{ type: 'image', attachment: { id: 'sha256:abc', mediaType: 'image/png', sizeBytes: 10 } }] : [{ type: 'text', text }],
    },
  } as unknown as SessionEvent
}

function assistantEvent(seq: number, time: number, turn: number, content: readonly Record<string, unknown>[]): SessionEvent {
  return {
    type: 'assistant/message',
    seq: SessionSeq(seq),
    time,
    data: {
      turn,
      step: seq,
      stream: [],
      message: {
        id: `a-${seq}`,
        role: 'assistant',
        source: { kind: 'model', provider: 'mock', model: 'mock' },
        content,
      },
    },
  } as unknown as SessionEvent
}

function turnStart(seq: number, time: number, turn: number): SessionEvent {
  return {
    type: 'turn/start',
    seq: SessionSeq(seq),
    time,
    data: { turn, trigger: { kind: 'message', source: { kind: 'user' } } },
  } as unknown as SessionEvent
}

function turnEnd(seq: number, time: number, turn: number, reason: TurnEndReason): SessionEvent {
  return {
    type: 'turn/end',
    seq: SessionSeq(seq),
    time,
    data: { turn, reason },
  } as unknown as SessionEvent
}

describe('agents-deck helpers', () => {
  it('detects [agent-drafted: ...] headers and formats turn end error reasons', () => {
    expect(isAgentDraftedMessage('[agent-drafted: Mgr (s1) -> Rpt (s2)]\n\nHello')).toBe(true)
    expect(isAgentDraftedMessage('  \n[agent-drafted: Mgr -> Rpt]')).toBe(true)
    expect(isAgentDraftedMessage('Please check [agent-drafted: foo]')).toBe(false)

    expect(formatTurnEndError({ kind: 'completed' })).toBeUndefined()
    expect(formatTurnEndError({ kind: 'error', error: { code: 'RATE_LIMITED', message: 'slow down' } })).toBe('RATE_LIMITED')
    expect(formatTurnEndError({ kind: 'error', error: { code: '   ', message: 'blank code' } })).toBe('Error')
    expect(formatTurnEndError({ kind: 'interrupted' })).toBe('Interrupted')
    expect(formatTurnEndError({ kind: 'aborted', reason: { kind: 'user' } })).toBe('Aborted')
    expect(formatTurnEndError({ kind: 'max-tokens' })).toBe('Max tokens')
    expect(formatTurnEndError({ kind: 'blocked' })).toBe('Blocked')
    expect(formatTurnEndError({ kind: 'forked' })).toBe('Forked')
    expect(formatTurnEndError({ kind: 'custom-future' } as unknown as TurnEndReason)).toBe('custom-future')
  })

  it('extracts stopped completed turns, skipping non-user, agent-drafted, reasoning-only, and tool-only steps', () => {
    const events: SessionEvent[] = [
      turnStart(0, 100, 1),
      userEvent(1, 110, 'Earlier human turn'),
      assistantEvent(2, 120, 1, [{ type: 'text', text: 'Earlier answer' }]),
      turnEnd(3, 130, 1, { kind: 'completed' }),
      turnStart(4, 200, 2),
      userEvent(5, 210, 'Check cluster capacity please'),
      userEvent(6, 220, 'Scheduled ping', 'schedule'),
      userEvent(7, 230, '[agent-drafted: Manager (s0) -> Target (s1)]\n\nStatus check'),
      assistantEvent(8, 240, 2, [{ type: 'reasoning', text: 'thinking...' }, { type: 'tool-call', id: 'c1', name: 'bash' }]),
      assistantEvent(9, 250, 2, [{ type: 'text', text: 'Part 1. ' }, { type: 'text', text: 'Part 2.' }]),
      assistantEvent(10, 260, 2, [{ type: 'reasoning', text: 'final check' }]),
      turnEnd(11, 270, 2, { kind: 'completed' }),
    ]

    expect(extractAgentThreadSnapshot(S1, events, false)).toEqual({
      sessionId: S1,
      running: false,
      lastHumanTurnAt: 210,
      lastAgentTurnAt: 270,
      question: 'Check cluster capacity please',
      answer: 'Part 1. Part 2.',
      answerKey: 'msg:9',
    })
  })

  it('handles stopped errored, interrupted, unclosed-turn, no-answer, and no-turn logs', () => {
    const errored: SessionEvent[] = [
      turnStart(0, 100, 1),
      userEvent(1, 110, 'Run training'),
      assistantEvent(2, 120, 1, [{ type: 'text', text: 'Starting...' }]),
      turnEnd(3, 130, 1, { kind: 'error', error: { code: 'TIMEOUT', message: 'timed out' } }),
    ]
    expect(extractAgentThreadSnapshot(S1, errored, false)).toEqual({
      sessionId: S1,
      running: false,
      lastHumanTurnAt: 110,
      lastAgentTurnAt: 130,
      question: 'Run training',
      answer: 'TIMEOUT',
      answerKey: 'turn-end:3',
      errorType: 'TIMEOUT',
    })

    const unclosedWithText: SessionEvent[] = [
      turnStart(0, 100, 1),
      userEvent(1, 110, 'Crash mid-turn'),
      assistantEvent(2, 120, 1, [{ type: 'text', text: 'Partial' }]),
    ]
    expect(extractAgentThreadSnapshot(S1, unclosedWithText, false)).toEqual({
      sessionId: S1,
      running: false,
      lastHumanTurnAt: 110,
      lastAgentTurnAt: 120,
      question: 'Crash mid-turn',
      answer: 'Interrupted',
      answerKey: 'interrupted:0',
      errorType: 'Interrupted',
    })

    const unclosedNoText: SessionEvent[] = [
      turnStart(0, 100, 1),
      userEvent(1, 110, ''),
    ]
    expect(extractAgentThreadSnapshot(S1, unclosedNoText, false)).toEqual({
      sessionId: S1,
      running: false,
      lastHumanTurnAt: 110,
      lastAgentTurnAt: 100,
      question: '',
      answer: 'Interrupted',
      answerKey: 'interrupted:0',
      errorType: 'Interrupted',
    })

    const completedNoText: SessionEvent[] = [
      turnStart(0, 100, 1),
      userEvent(1, 110, 'Silent turn'),
      turnEnd(2, 120, 1, { kind: 'completed' }),
    ]
    expect(extractAgentThreadSnapshot(S1, completedNoText, false)).toEqual({
      sessionId: S1,
      running: false,
      lastHumanTurnAt: 110,
      lastAgentTurnAt: 120,
      question: 'Silent turn',
    })

    const noTurnBoundaries: SessionEvent[] = [
      assistantEvent(0, 50, 0, [{ type: 'text', text: 'Seeded note' }]),
    ]
    expect(extractAgentThreadSnapshot(S1, noTurnBoundaries, false)).toEqual({
      sessionId: S1,
      running: false,
      lastAgentTurnAt: 50,
      answer: 'Seeded note',
      answerKey: 'msg:0',
    })

    expect(extractAgentThreadSnapshot(S1, [], false)).toEqual({
      sessionId: S1,
      running: false,
    })
  })

  it('handles running threads with and without assistant text after the last human turn', () => {
    const runningWithStep: SessionEvent[] = [
      turnStart(0, 100, 1),
      userEvent(1, 110, 'Inspect pods'),
      assistantEvent(2, 120, 1, [{ type: 'text', text: 'Found 3 failing pods.' }, { type: 'tool-call', id: 'c1', name: 'bash' }]),
      assistantEvent(3, 130, 1, [{ type: 'reasoning', text: 'next step' }]),
    ]
    expect(extractAgentThreadSnapshot(S1, runningWithStep, true)).toEqual({
      sessionId: S1,
      running: true,
      lastHumanTurnAt: 110,
      lastAgentTurnAt: 120,
      question: 'Inspect pods',
      answer: 'Found 3 failing pods.',
      answerKey: 'msg:2',
    })

    const runningBeforeStep: SessionEvent[] = [
      turnStart(0, 100, 1),
      userEvent(1, 110, 'Old question'),
      assistantEvent(2, 120, 1, [{ type: 'text', text: 'Old answer' }]),
      turnEnd(3, 130, 1, { kind: 'completed' }),
      turnStart(4, 200, 2),
      userEvent(5, 210, 'New question'),
      assistantEvent(6, 220, 2, [{ type: 'tool-call', id: 'c2', name: 'read' }]),
    ]
    expect(extractAgentThreadSnapshot(S1, runningBeforeStep, true)).toEqual({
      sessionId: S1,
      running: true,
      lastHumanTurnAt: 210,
      lastAgentTurnAt: 130,
      question: 'New question',
    })

    const runningAgentDispatched: SessionEvent[] = [
      turnStart(0, 100, 1),
      userEvent(1, 110, '[agent-drafted: Mgr (s0) -> Rpt (s1)]\n\nDo work'),
      assistantEvent(2, 120, 1, [{ type: 'text', text: 'Working on it.' }]),
    ]
    expect(extractAgentThreadSnapshot(S1, runningAgentDispatched, true)).toEqual({
      sessionId: S1,
      running: true,
      lastAgentTurnAt: 120,
      answer: 'Working on it.',
      answerKey: 'msg:2',
    })
  })
})

describe('Host batch reads, Remote endpoint, and read-aloud agent speech', () => {
  it('reads sessions concurrently, skips missing sessions, rethrows unexpected errors, and resolves agent speech', async () => {
    const eventsBySession = new Map<SessionId, SessionEvent[]>([
      [S1, [
        turnStart(0, 100, 1),
        userEvent(1, 110, 'What failed?'),
        assistantEvent(2, 120, 1, [{ type: 'text', text: '## Summary\nDisk full.' }]),
        turnEnd(3, 130, 1, { kind: 'completed' }),
      ]],
      [S2, [
        turnStart(0, 200, 1),
        userEvent(1, 210, '[agent-drafted: A (s0) -> B (s2)]\n\nRun check'),
        assistantEvent(2, 220, 1, [{ type: 'text', text: 'All green.' }]),
        turnEnd(3, 230, 1, { kind: 'completed' }),
      ]],
      [S3, [
        turnStart(0, 300, 1),
        userEvent(1, 310, 'Pending'),
      ]],
    ])
    const observeSession = vi.fn(async (sessionId: SessionId) => {
      if (sessionId === SessionId('missing')) {
        throw new SessionQueryError('missing', 'SESSION_QUERY_SESSION_NOT_FOUND')
      }
      if (sessionId === SessionId('boom')) {
        throw new Error('disk fault')
      }
      return {
        events: eventsBySession.get(sessionId) ?? [],
        [Symbol.dispose]: vi.fn(),
      }
    })
    const ctx = {
      sessionQuery: { observeSession },
      agents: { get: (id: SessionId) => (id === S3 ? { status: 'running' } : undefined) },
    } as unknown as Context

    const view = await readAgentThreads(ctx, [S1, S1, SessionId('missing'), S2, S3])
    expect(view.threads.map(t => t.sessionId)).toEqual([S1, S2, S3])
    expect(view.threads[0]).toMatchObject({ running: false, question: 'What failed?', answer: '## Summary\nDisk full.' })
    expect(view.threads[1]).toMatchObject({ running: false, answer: 'All green.' })
    expect(view.threads[2]).toMatchObject({ running: true, question: 'Pending' })

    await expect(readAgentThreadSnapshot(ctx, SessionId('boom'))).rejects.toThrow('disk fault')

    expect(await resolveAgentSpeech(ctx, S1)).toEqual({
      kind: 'markdown',
      text: 'Question. What failed?\n\nAnswer.\n\n**Summary**\nDisk full.',
    })
    expect(await resolveAgentSpeech(ctx, S2)).toEqual({
      kind: 'markdown',
      text: 'Answer.\n\nAll green.',
    })
    expect(await resolveAgentSpeech(ctx, S3)).toBeUndefined()
    expect(await resolveAgentSpeech(ctx, SessionId('missing'))).toBeUndefined()
  })

  it('exposes decisions/agents on the Decisions service and delegates agent:* keys in registerDecisionsReadAloud', async () => {
    const f = await deliveryFixture()
    const created = await f.ctx.agents.create({ sessionId: S1 })
    created.agent.session.append('turn/start', { turn: 1 })
    created.agent.session.append('user/message', {
      id: 'u-1' as never,
      role: 'user',
      source: { kind: 'user' },
      content: [{ type: 'text', text: 'Hello agent' }],
    }, { surfaceOp: 'append' })
    created.agent.session.append('assistant/message', {
      turn: 1,
      step: 1,
      stream: [],
      message: {
        id: 'a-1' as never,
        role: 'assistant',
        source: { kind: 'model', provider: 'mock', model: 'mock' },
        content: [{ type: 'text', text: 'Hi human' }],
      },
    }, { surfaceOp: 'append' })
    created.agent.session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    const result = await f.ctx.decisions.agents({ sessionIds: [S1] })
    expect(result.threads).toHaveLength(1)
    expect(result.threads[0]).toMatchObject({
      sessionId: S1,
      running: false,
      question: 'Hello agent',
      answer: 'Hi human',
    })

    let liveResolver: ((req: { readonly sessionId: SessionId; readonly key: string }, signal: AbortSignal) => Promise<unknown>) | undefined
    const liveService: ReadAloudHostService = {
      registerSource: vi.fn((_name, resolver) => {
        liveResolver = resolver
        return () => {}
      }),
    }
    f.ctx.provide('readAloud' as never, liveService as never)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(await liveResolver!({ sessionId: S1, key: 'agent:msg:2' }, new AbortController().signal)).toEqual({
      kind: 'markdown',
      text: 'Question. Hello agent\n\nAnswer.\n\nHi human',
    })

    const ctx = new Context()
    const { store } = await openStore()
    let registered: ((req: { readonly sessionId: SessionId; readonly key: string }, signal: AbortSignal) => Promise<unknown>) | undefined
    const service: ReadAloudHostService = {
      registerSource: vi.fn((name, resolver) => {
        expect(name).toBe(READ_ALOUD_SOURCE)
        registered = resolver
        return () => {}
      }),
    }
    registerDecisionsReadAloud(ctx, store, async () => ({ kind: 'markdown' as const, text: 'Answer.\n\nHi human' }))
    ctx.provide('readAloud' as never, service as never)
    await new Promise(resolve => setTimeout(resolve, 0))
    const controller = new AbortController()
    expect(await registered!({ sessionId: S1, key: 'agent:msg:2' }, controller.signal)).toEqual({
      kind: 'markdown',
      text: 'Answer.\n\nHi human',
    })
    expect(await registered!({ sessionId: S1, key: 'unknown:core' }, controller.signal)).toBeUndefined()
    await ctx.fiber.dispose()
  })
})
