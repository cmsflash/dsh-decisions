/** Which threads receive the nine tools and automatic skill loading on step entry. */
import { z } from 'zod'
import type { Agent, PreStepDecision } from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { ScopeKey } from '@deepseek-ai/dsh-scope'
import type { UserMessage } from '@deepseek-ai/dsh-session'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isUserInvocable, renderSkillContent, type SkillInvocationSource } from '@deepseek-ai/dsh-skill'
import type {} from '@deepseek-ai/dsh-working-directory'
import type { ToolDeps } from './deps.ts'
import { isHumanFacingThread, isTopLevel } from './shared.ts'

const SKILL_TOOL = 'skill'
const SKILL_GESTURE = /(^|\s)\/([a-z0-9]+(?:-[a-z0-9]+)*)(?=\s|$)/gu
const skillArguments = z.object({ name: z.string() })
const skillInvocation = z.object({ kind: z.literal('skill-invocation'), name: z.string() })

function parseSkillCallName(raw: string): string | undefined {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch (_error: unknown) { /* Malformed historical tool arguments cannot match a skill load. */
    return undefined
  }
  const parsed = skillArguments.safeParse(value)
  return parsed.success ? parsed.data.name : undefined
}

function isSkillInvocationMessage(message: UserMessage, skill: string): boolean {
  const parsed = skillInvocation.safeParse(message.source)
  return parsed.success && parsed.data.name === skill
}

function userInvokedSkill(messages: readonly UserMessage[], skill: string): boolean {
  return messages.some(message => message.source.kind === 'user'
    && message.content.some(block => block.type === 'text'
      && [...block.text.matchAll(SKILL_GESTURE)].some(match => match[2] === skill)))
}

function skillAlreadyVisible(agent: Agent, messages: readonly UserMessage[], skill: string): boolean {
  if (messages.some(message => isSkillInvocationMessage(message, skill))) return true
  const visible = new Set(agent.session.surface.nodes)
  const loadedCallIds = new Set<string>()
  for (const event of agent.session.snapshotEvents()) {
    if (!visible.has(event.seq)) continue
    if (event.type === 'user/message') {
      if (isSkillInvocationMessage(event.data, skill)) return true
    } else if (event.type === 'assistant/message') {
      for (const block of event.data.message.content) {
        if (block.type !== 'tool-call' || block.name !== SKILL_TOOL) continue
        if (parseSkillCallName(block.arguments) === skill) loadedCallIds.add(block.id)
      }
    } else if (event.type === 'tool/result') {
      if (!event.data.message.isError && loadedCallIds.has(event.data.message.toolCallId)) return true
    }
  }
  return false
}

/**
 * Determine which agents see the nine tools, persist enablement when the skill loads, and automatically inject the
 * configured skill into every human-facing top-level thread (un-nested threads and detached Reports) and every
 * already-enabled thread on step entry whenever the skill is not already visible in context.
 * @param deps - the store, the plugin context that owns the listeners, and the skill name.
 * @returns a live visibility predicate checked by the included tool source.
 */
export function createToolVisibility(deps: ToolDeps): (scope: ScopeKey) => boolean {
  const { ctx, store, skill } = deps
  // The next step resolves its tools before the store's write is durable; declaring at once covers that gap.
  const enabling = new Set<SessionId>()
  const enable = (agent: Agent): void => {
    if (store.thread(agent.id)?.enabled === true || enabling.has(agent.id)) return
    enabling.add(agent.id)
    store.enable(agent.id, 'skill')
      .catch((error: unknown) => {
        ctx.logger.warn(`decisions: could not declare the tools to thread ${agent.id}: ${String(error)}`)
      })
      .finally(() => { enabling.delete(agent.id) })
  }
  ctx.on('tools/result', (exec, result) => {
    const agent = exec.agent
    if (agent === undefined || exec.parent !== undefined || exec.name !== SKILL_TOOL || result.isError) return
    if (!isTopLevel(ctx, agent)) return
    const loaded = skillArguments.safeParse(exec.arguments)
    if (loaded.success && loaded.data.name === skill) enable(agent)
  })
  ctx.on('session/event', (session, event) => {
    if (event.type !== 'user/message') return
    const source = skillInvocation.safeParse(event.data.source)
    if (!source.success || source.data.name !== skill) return
    const agent = ctx.agents.get(session.id)
    if (agent !== undefined && isTopLevel(ctx, agent)) enable(agent)
  })
  ctx.on('agent/pre-step', async ({ agent, signal }, next): Promise<PreStepDecision> => {
    const decision = await next()
    if (decision.kind === 'reject' || decision.messages.length === 0) return decision
    if (!isTopLevel(ctx, agent)) return decision
    if (!isHumanFacingThread(ctx, agent.id) && store.thread(agent.id)?.enabled !== true) return decision
    const skills = ctx.get('skills')
    if (skills === undefined || skillAlreadyVisible(agent, decision.messages, skill)) return decision
    signal.throwIfAborted()
    const cwd = await ctx.get('workingDirectory')?.ensure(agent, signal)
    signal.throwIfAborted()
    const loaded = await skills.get(skill, { cwd, signal, scope: agent })
    signal.throwIfAborted()
    if (loaded === undefined) return decision
    if (isUserInvocable(loaded) && userInvokedSkill(decision.messages, skill)) return decision
    const source: SkillInvocationSource = { kind: 'skill-invocation', name: skill, form: 'instructions' }
    return {
      ...decision,
      messages: [
        ...decision.messages,
        createUserMessage({ content: [{ type: 'text', text: renderSkillContent(loaded) }], source }),
      ],
    }
  })
  return (scope: ScopeKey): boolean => {
    const agent = ctx.agents.list().find(candidate => candidate === scope)
    if (agent === undefined || !isTopLevel(ctx, agent)) return false
    return store.thread(agent.id)?.enabled === true || enabling.has(agent.id) || isHumanFacingThread(ctx, agent.id)
  }
}
