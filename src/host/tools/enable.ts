/** Which threads the tools are declared to, and the two skill-load paths that switch a thread on. */
import { z } from 'zod'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import type { ToolDeps } from './deps.ts'
import { isTopLevel } from './shared.ts'

const SKILL_TOOL = 'skill'
const skillArguments = z.object({ name: z.string() })
const skillInvocation = z.object({ kind: z.literal('skill-invocation'), name: z.string() })

/**
 * Watch for loads of the configured skill, by the `skill` tool or by a typed skill invocation, and declare the
 * tools to the loading thread at once. Also declare them to a top-level thread whose record an earlier write or
 * another path (a view) already enabled: when its agent appears, and whenever its stored record turns enabled.
 * @param deps - the store, the plugin context that owns the listeners, and the skill name.
 * @param registry - the agent-scoped registry the tools are registered on.
 * @param names - the registered tool names to declare to an enabled thread.
 */
export function watchSkillLoads(deps: ToolDeps, registry: AgentToolRegistry, names: readonly string[]): void {
  const { ctx, store, skill } = deps
  // The next step resolves its tools before the store's write is durable; declaring at once covers that gap.
  const enabling = new Set<SessionId>()
  const enable = (agent: Agent): void => {
    if (store.thread(agent.id)?.enabled === true || enabling.has(agent.id)) return
    enabling.add(agent.id)
    registry.set(agent, names)
    store.enable(agent.id, 'skill')
      .catch((error: unknown) => {
        registry.set(agent, [])
        ctx.logger.warn(`decisions: could not declare the tools to thread ${agent.id}: ${String(error)}`)
      })
      .finally(() => { enabling.delete(agent.id) })
  }
  const declareStored = (sessionId: SessionId): void => {
    if (store.thread(sessionId)?.enabled !== true) return
    const agent = ctx.agents.get(sessionId)
    if (agent !== undefined && isTopLevel(ctx, agent)) registry.set(agent, names)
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
  ctx.on('agent/created', ({ agent }) => { declareStored(agent.id) })
  ctx.effect(() => store.onChange((change) => {
    if (change.thread !== undefined) declareStored(change.thread.sessionId)
  }), 'decisions: declare the tools when a thread record turns enabled')
  // Agents created before this plugin loaded receive no creation event.
  for (const agent of ctx.agents.list()) declareStored(agent.id)
}
