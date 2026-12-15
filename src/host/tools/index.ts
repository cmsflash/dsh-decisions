/** Registers the ten tools and automatic skill loading for human-facing threads. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-tools'
import type { ToolDeps } from './deps.ts'
import { createToolVisibility } from './enable.ts'
import { answerQuestionTool } from './answer-question.ts'
import { dropItemsTool } from './drop-items.ts'
import { logCallTool } from './log-call.ts'
import { raiseDecisionTool } from './raise-decision.ts'
import { readDecisionsTool } from './read-decisions.ts'
import { recordAnswerTool } from './record-answer.ts'
import { recordQuestionTool } from './record-question.ts'
import { restoreQuestionTool } from './restore-question.ts'
import { reviseDecisionTool } from './revise-decision.ts'
import { updateDecisionTool } from './update-decision.ts'

export type { ToolDeps } from './deps.ts'

const TOOLS = [
  raiseDecisionTool, reviseDecisionTool, recordAnswerTool, updateDecisionTool, answerQuestionTool, recordQuestionTool, dropItemsTool, restoreQuestionTool,
  logCallTool, readDecisionsTool,
]

/**
 * Register the tools for the lifetime of the plugin context. They are declared automatically to every human-facing
 * top-level thread (un-nested threads and detached Reports) and to any attached Report that loads the skill or is
 * switched on from a view, while staying hidden from subagents and unenabled attached Reports.
 * @param ctx - the plugin context that owns the registrations.
 * @param deps - the store and resolved settings.
 */
export function registerTools(ctx: Context, deps: ToolDeps): void {
  const tools = TOOLS.map(factory => factory(deps))
  const byName = new Map(tools.map(tool => [tool.name, tool]))
  const sees = createToolVisibility(deps)
  ctx.tools.include({
    get: (name, scope) => scope === undefined || sees(scope) ? byName.get(name) : undefined,
    getAll: scope => scope === undefined || sees(scope) ? tools : [],
  })
}
