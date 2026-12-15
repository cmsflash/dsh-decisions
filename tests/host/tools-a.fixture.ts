/** Real agents, tools and skills with the ten tools registered over a store on a temporary root. */
import { Context } from '@deepseek-ai/cordis'
import { onTestFinished } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ToolExecutionToken, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import Skills, { BUNDLED_SKILL_RANK } from '@deepseek-ai/dsh-skill'
import * as SkillTool from '@deepseek-ai/dsh-tool-skill'
import type { DecisionStore } from '../../src/host/store.ts'
import { registerTools } from '../../src/host/tools/index.ts'
import type {
  DecisionAnswer, DecisionAnswerId, DecisionItemId, DecisionRecord, LogEntryRecord, QaFamilyRecord, ThreadRecord,
} from '../../src/host/types.ts'
import { content, openStore } from './store.fixture.ts'

export const TIME_ZONE = 'America/Los_Angeles'
export const SKILL = 'decisions-md'
/** Nov 28, 9:14 PM PST: where the store's clock starts. */
export const T0 = '2026-11-29T05:14:00.000Z'
/** Nov 28, 10:04 PM PST. */
export const LATER = '2026-11-29T06:04:00.000Z'
/** Nov 29, 12:00 AM PST: the wall clock of every spec, which ages and the current year are counted from. */
export const NOW = '2026-11-29T08:00:00.000Z'
export const TOOL_NAMES = [
  'answer_question', 'drop_items', 'log_call', 'raise_decision', 'read_decisions', 'record_answer', 'record_question', 'restore_question', 'revise_decision',
  'update_decision',
]

const hex = (value: number): string => value.toString(16).padStart(32, '0')

/** A thread record with the given letters, for the pure text functions. */
export function threadRecord(sessionId: SessionId, letters: ThreadRecord['letters'] = { decision: 'D', qa: 'Q', log: 'S' }): ThreadRecord {
  return { sessionId, enabled: true, letters, next: { decision: 1, qa: 1, log: 1 }, notices: [] }
}

/** A decision record with two options, for the pure text functions. */
export function decisionRecord(sessionId: SessionId, number: number, patch: Partial<DecisionRecord> = {}): DecisionRecord {
  return {
    kind: 'decision', id: brandString<DecisionItemId>(`dui_${hex(1000 + number)}`), sessionId, number, title: `Choice ${number}`,
    context: 'What is true now.', options: [{ letter: 'A', text: 'Do it.' }, { letter: 'B', text: 'Do not.' }],
    recommendation: { option: 'A', reason: 'It is cheap.' }, revision: 1, followUps: [], state: 'open', answers: [], links: {},
    raisedAt: T0, updatedAt: T0, history: [{ at: T0, by: 'thread', what: 'raised' }], ...patch,
  }
}

/** A question family with one answered question, for the pure text functions. */
export function familyRecord(sessionId: SessionId, number: number, patch: Partial<QaFamilyRecord> = {}): QaFamilyRecord {
  return {
    kind: 'qa', id: brandString<DecisionItemId>(`dui_${hex(2000 + number)}`), sessionId, number,
    entries: [{ index: 0, question: 'What is ISTIO?', askedAt: T0, askedIn: 'chat', answer: 'A service mesh.', answeredAt: T0 }],
    state: 'live', links: {}, raisedAt: T0, updatedAt: T0, history: [], ...patch,
  }
}

/** A logged call, for the pure text functions. */
export function logRecord(sessionId: SessionId, number: number, patch: Partial<LogEntryRecord> = {}): LogEntryRecord {
  return {
    kind: 'log', id: brandString<DecisionItemId>(`dui_${hex(3000 + number)}`), sessionId, number, entryKind: 'call', title: 'Rebased',
    text: 'Rebased on main.', at: T0, loggedAt: T0, ...patch,
  }
}

/** One answer, for the pure text functions. */
export function answerRecord(patch: Partial<DecisionAnswer> = {}): DecisionAnswer {
  return { id: brandString<DecisionAnswerId>(`dua_${hex(1)}`), at: T0, words: 'B, and restack', options: ['B'], revision: 1, givenIn: 'chat', ...patch }
}

/** States a stored decision can be seeded in. `stopped` and `undone` are open again after a cancelled answer. */
export type SeedState = 'open' | 'answered' | 'closed' | 'dropped' | 'stopped' | 'undone'

/** Raise a decision titled `Choice <n>` and bring it to a state through the store's own methods. */
export async function seedDecision(store: DecisionStore, sessionId: SessionId, state: SeedState = 'open', title?: string): Promise<DecisionRecord> {
  const count = store.items(sessionId).filter(item => item.kind === 'decision').length
  const raised = await store.raiseDecision(sessionId, content({ title: title ?? `Choice ${count + 1}` }), {})
  if (state === 'open') return raised
  if (state === 'closed') return await store.closeDecision(raised.id, 'moot', 'The PR merged.')
  if (state === 'dropped') {
    await store.drop(raised.id, 'thread')
    return raised
  }
  const { item, answer } = await store.recordAnswer(raised.id, { words: 'B, and restack', options: ['B'], givenIn: 'chat' })
  if (state === 'answered') return item
  return await store.cancelAnswer(raised.id, answer.id, { at: LATER, kind: state === 'stopped' ? 'stop' : 'undone' })
}

/** The tools registered by their own plugin over a real store, with agents, skills and a direct way to call a tool body. */
export async function fixture(options: { skillName?: string; withoutSkills?: boolean; withoutSkillTool?: boolean } = {}) {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  const harness = await mountAgentLoopTestHarness(ctx)
  if (!options.withoutSkills) {
    await ctx.plugin(Skills)
    if (!options.withoutSkillTool) await ctx.plugin(SkillTool)
    ctx.skills.registerProvider(() => ({
      name: 'fixture-skills',
      list: () => Promise.resolve([SKILL, 'other-skill'].map(name => ({
        name, description: `Use ${name}.`, provider: 'fixture-skills', source: 'bundled' as const, rank: BUNDLED_SKILL_RANK, locator: null,
        invocation: { modelInvocable: true, userInvocable: true },
      }))),
      get: candidate => Promise.resolve({
        name: candidate.name, description: candidate.description, provider: 'fixture-skills', source: 'bundled' as const,
        invocation: candidate.invocation, content: `Keep items with the tools of ${candidate.name}.`,
      }),
    }))
  }
  const { store, clock } = await openStore({ start: T0 })
  /** When the user last typed in the thread; the specs move it. */
  const spoke = { at: '' }
  const plugin = await ctx.plugin({
    name: 'decisions-tools-fixture',
    inject: ['tools', 'agents', 'sessions'],
    apply: (inner: Context) => {
      const userSpokeSince = async (_agent: Agent, since: string): Promise<boolean> => spoke.at > since
      registerTools(inner, { ctx: inner, store, skill: options.skillName ?? SKILL, timeZone: TIME_ZONE, userSpokeSince })
    },
  })
  let calls = 0
  /** Call a tool's body as the executor would after admitting the call. */
  const run = async (name: string, args: object, agent?: Agent, parent?: ToolExecutionToken): Promise<string> => {
    const tool = ctx.tools.getAll().find(candidate => candidate.name === name)
    const callId = ToolCallId(`call-${++calls}`)
    const exec: ToolRunContext = {
      callId, rootCallId: callId, name, arguments: args, signal: new AbortController().signal, token: Symbol('call') as ToolExecutionToken,
      ...agent === undefined ? {} : { agent }, ...parent === undefined ? {} : { parent },
      deferContext: () => undefined, concludeTurn: () => undefined,
    }
    const value = await tool!.execute(args, exec) as { text: string }
    return value.text
  }
  return { ctx, harness, store, clock, plugin, run, spoke }
}
