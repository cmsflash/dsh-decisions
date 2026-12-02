/** The `record_question` tool. */
import { defineTool, type InferArgs, type ToolDefinition, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { textOutput, type ToolDeps } from './deps.ts'
import { DECISION_FIELDS } from './raise-decision.ts'
import {
  compact, finish, guardCaller, invalid, labelOf, notQuestion, parseTime, requireItem, requireLive, unansweredFromViews,
} from './shared.ts'

/** Name the model calls the tool by. */
export const RECORD_QUESTION = 'record_question'

const DESCRIPTION = 'Record one question the user typed in chat, sent from the Q&A view as `QA: "…"`, or sent through another thread. The Host assigns its id. A `QA: "…"` message may hold several questions: record each with its own call. A `D15 follow-up: "…"` or `Q4 follow-up: "…"` message is recorded already: answer it with answer_question and do not record it again.'

const parameters = {
  words: { type: 'string', required: true, description: 'The user\'s question verbatim, without the `QA:` and the quotes around it.' },
  asked_at: { type: 'string', required: true, description: 'Time of the user\'s message, as ISO 8601 with offset, such as 2026-11-28T21:14:00-08:00.' },
  under: { type: 'string', description: 'Id of the decision (D12) or question (Q3) this one follows up on. Omit for a new question.' },
  answer: { type: 'string', description: 'Markdown. Your answer, when you have it now.' },
  dispatched_to: { type: 'string', description: 'Title of the thread working on the answer. Use instead of `answer`.' },
  about: { type: 'string', description: 'What the question concerns, for example a PR number.' },
  origin: { ...DECISION_FIELDS.origin, description: 'Thread and id this question came from, when relayed.' },
} as const

type Args = InferArgs<typeof parameters>

async function record(deps: ToolDeps, args: Args, exec: ToolRunContext): Promise<{ text: string }> {
  const { store, timeZone } = deps
  const sessionId = guardCaller(deps, exec, RECORD_QUESTION).id
  if (args.answer !== undefined && args.dispatched_to !== undefined) invalid('Give answer or dispatched_to, not both.')
  if (args.words.trim() === '') invalid('record_question needs words: the user\'s question verbatim.')
  const input = compact({
    question: args.words,
    askedAt: parseTime('asked_at', args.asked_at),
    askedIn: args.origin === undefined ? 'chat' as const : 'relay' as const,
    answer: args.answer,
    dispatchedTo: args.dispatched_to,
    about: args.about,
    origin: args.origin,
  })
  const waiting = unansweredFromViews(store, sessionId)
  let label: string
  if (args.under === undefined) {
    label = labelOf(store, await store.askQuestion(sessionId, input))
  } else {
    const { item, entryIndex } = requireItem(store, sessionId, args.under)
    if (item.kind === 'log' || entryIndex !== undefined) notQuestion(args.under.trim())
    requireLive(item, undefined, labelOf(store, item), timeZone)
    label = labelOf(store, item, (await store.addFollowUp(item.id, input)).entry.index)
  }
  const recorded = `${label} recorded${args.answer === undefined ? '' : ' with its answer'}.`
  const reminder = waiting.length === 0
    ? ''
    : ` Unanswered follow-ups from the views: ${waiting.join(', ')}. Answer those with answer_question.`
  return await finish(store, sessionId, recorded + reminder, timeZone)
}

/**
 * Define `record_question`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export function recordQuestionTool(deps: ToolDeps): ToolDefinition {
  return defineTool({
    name: RECORD_QUESTION,
    description: DESCRIPTION,
    parameters,
    output: textOutput,
    execute: (args, exec) => record(deps, args, exec),
  })
}
