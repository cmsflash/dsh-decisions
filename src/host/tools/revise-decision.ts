/** The `revise_decision` tool. */
import { defineTool, type InferArgs, type ToolDefinition, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { checkSummary } from '../text-summary.ts'
import { textOutput, type ToolDeps } from './deps.ts'
import { contentOf, DECISION_FIELDS, extraOf } from './raise-decision.ts'
import { finish, guardCaller, invalid, requireDecision, requireOpen } from './shared.ts'

/** Name the model calls the tool by. */
export const REVISE_DECISION = 'revise_decision'

const DESCRIPTION = 'Rewrite a decision that is still open. A field you leave out keeps its value; the fields have the form raise_decision gives them.'

const parameters = {
  id: { type: 'string', required: true, description: 'Id of the open decision, such as D12.' },
  title: { type: 'string' },
  summary: { type: 'string', description: 'Short summary in 10 words or fewer. Required when updating title to more than 10 words; over-length summaries (>10 words) are rejected.' },
  context: { type: 'string' },
  options: { ...DECISION_FIELDS.options, description: 'The whole new list; the Host letters it again.' },
  recommendation: DECISION_FIELDS.recommendation,
  comment: DECISION_FIELDS.comment,
  waiting_on: { type: 'string', description: 'An empty string clears it.' },
  urgency: DECISION_FIELDS.urgency,
  origin: DECISION_FIELDS.origin,
} as const

type Args = InferArgs<typeof parameters>

async function revise(deps: ToolDeps, args: Args, exec: ToolRunContext): Promise<{ text: string }> {
  const { store, timeZone } = deps
  const sessionId = guardCaller(deps, exec, REVISE_DECISION).id
  const { item, label } = requireDecision(store, sessionId, args.id)
  requireOpen(item, label, timeZone)
  let patch = contentOf(args)
  if (args.title !== undefined || args.summary !== undefined) {
    const checked = checkSummary(args.title ?? item.title, args.summary, 'title')
    if (!checked.ok) invalid(checked.message)
    patch = { ...patch, summary: checked.summary! }
  }
  const revised = await store.rewriteDecision(item.id, patch, extraOf(args))
  const sentence = revised.revision === item.revision
    ? `${label} updated; its content is unchanged (revision ${revised.revision}).`
    : `${label} revised (revision ${revised.revision}).`
  return await finish(store, sessionId, sentence, timeZone)
}

/**
 * Define `revise_decision`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export function reviseDecisionTool(deps: ToolDeps): ToolDefinition {
  return defineTool({
    name: REVISE_DECISION,
    description: DESCRIPTION,
    parameters,
    output: textOutput,
    execute: (args, exec) => revise(deps, args, exec),
  })
}
