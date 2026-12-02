/** Registers the nine tools with the one condition that declares them to a thread. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-tools'
import { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import type { ToolDeps } from './deps.ts'
import { watchSkillLoads } from './enable.ts'
import { answerQuestionTool } from './answer-question.ts'
import { dropItemsTool } from './drop-items.ts'
import { logCallTool } from './log-call.ts'
import { raiseDecisionTool } from './raise-decision.ts'
import { readDecisionsTool } from './read-decisions.ts'
import { recordAnswerTool } from './record-answer.ts'
import { recordQuestionTool } from './record-question.ts'
import { reviseDecisionTool } from './revise-decision.ts'
import { updateDecisionTool } from './update-decision.ts'

export type { ToolDeps } from './deps.ts'

const TOOLS = [
  raiseDecisionTool, reviseDecisionTool, recordAnswerTool, updateDecisionTool, answerQuestionTool, recordQuestionTool, dropItemsTool,
  logCallTool, readDecisionsTool,
]

/**
 * Register the tools for the lifetime of the plugin context. They are declared only to a top-level thread whose
 * record is enabled, so a thread that keeps no decisions pays no prompt tokens: the registry is included once, and
 * an agent's own set of the tools is filled when its thread turns enabled.
 * @param ctx - the plugin context that owns the registrations.
 * @param deps - the store and resolved settings.
 */
export function registerTools(ctx: Context, deps: ToolDeps): void {
  const registry = new AgentToolRegistry()
  const tools = TOOLS.map(factory => factory(deps))
  ctx.effect(() => {
    const disposers = tools.map(tool => registry.register(tool))
    return () => { for (const dispose of disposers) dispose() }
  }, 'decisions: register the nine tools')
  ctx.tools.include(registry)
  watchSkillLoads(deps, registry, tools.map(tool => tool.name))
}
