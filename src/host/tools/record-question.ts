/** The `record_question` tool. */
import { defineTool, type InferArgs, type ToolDefinition, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { checkSummary } from '../text-summary.ts'
import { textOutput, type ToolDeps } from './deps.ts'
import { resolveToolImages } from './images.ts'
import { DECISION_FIELDS } from './raise-decision.ts'
import {
  compact, finish, guardCaller, invalid, labelOf, notQuestion, parseTime, requireItem, requireLive, unansweredFromViews,
} from './shared.ts'

/** Name the model calls the tool by. */
export const RECORD_QUESTION = 'record_question'

const DESCRIPTION = 'Record one question the user typed in chat, sent from the Q&A view as `QA: "…"`, or sent through another thread. The Host assigns its id. A `QA: "…"` message may hold several questions: record each with its own call. A `D15 follow-up: "…"` or `Q4 follow-up: "…"` message is recorded already: answer it with answer_question and do not record it again.'

const parameters = {
  words: { type: 'string', required: true, description: 'The user\'s question verbatim, without the `QA:` and the quotes around it. May be empty when `images` is given.' },
  summary: { type: 'string', description: 'Short summary of the question in 10 words or fewer for On the Go display. Required when words exceeds 10 words (optional when 10 words or fewer). Over-length summaries (>10 words) are rejected.' },
  asked_at: { type: 'string', required: true, description: 'Time of the user\'s message, as ISO 8601 with offset, such as 2026-11-28T21:14:00-08:00.' },
  under: { type: 'string', description: 'Id of the decision (D12) or question (Q3) this one follows up on. Omit for a new question.' },
  images: { type: 'array', items: { type: 'string' }, description: 'Images attached to the question: attachment ids (`sha256:...`) from this thread or another recorded item, or absolute local image paths (PNG, JPEG, WebP, GIF).' },
  answer: { type: 'string', description: 'Markdown. Your answer, when you have it now.' },
  answer_images: { type: 'array', items: { type: 'string' }, description: 'Images attached to the answer: attachment ids (`sha256:...`) or absolute local image paths (PNG, JPEG, WebP, GIF). Use with `answer`, or on its own for an image-only answer; not with `dispatched_to`.' },
  dispatched_to: { type: 'string', description: 'Title of the thread working on the answer. Use instead of `answer`.' },
  about: { type: 'string', description: 'What the question concerns, for example a PR number.' },
  origin: { ...DECISION_FIELDS.origin, description: 'Thread and id this question came from, when relayed.' },
} as const

type Args = InferArgs<typeof parameters>

async function record(deps: ToolDeps, args: Args, exec: ToolRunContext): Promise<{ text: string }> {
  const { store, timeZone } = deps
  const agent = guardCaller(deps, exec, RECORD_QUESTION)
  const sessionId = agent.id
  const hasAnswer = args.answer !== undefined || (args.answer_images !== undefined && args.answer_images.length > 0)
  if (hasAnswer && args.dispatched_to !== undefined) invalid('Give answer or dispatched_to, not both.')
  if (args.words.trim() === '' && (args.images === undefined || args.images.length === 0)) {
    invalid('record_question needs words: the user\'s question verbatim, or images.')
  }
  const checked = checkSummary(args.words, args.summary, 'question')
  if (!checked.ok) invalid(checked.message)
  const askedAt = parseTime('asked_at', args.asked_at)
  let target: ReturnType<typeof requireItem>['item'] | undefined
  if (args.under !== undefined) {
    const { item, entryIndex } = requireItem(store, sessionId, args.under)
    if (item.kind === 'log' || entryIndex !== undefined) notQuestion(args.under.trim())
    requireLive(item, undefined, labelOf(store, item), timeZone)
    target = item
  }
  const images = await resolveToolImages(deps, agent, args.images, exec.signal)
  const answerImages = await resolveToolImages(deps, agent, args.answer_images, exec.signal)
  const input = compact({
    question: args.words,
    summary: checked.summary,
    images,
    askedAt,
    askedIn: args.origin === undefined ? 'chat' as const : 'relay' as const,
    answer: hasAnswer ? args.answer ?? '' : undefined,
    answerImages,
    dispatchedTo: args.dispatched_to,
    about: args.about,
    origin: args.origin,
  })
  const waiting = unansweredFromViews(store, sessionId)
  const label = target === undefined
    ? labelOf(store, await store.askQuestion(sessionId, input))
    : labelOf(store, target, (await store.addFollowUp(target.id, input)).entry.index)
  const recorded = `${label} recorded${hasAnswer ? ' with its answer' : ''}.`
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
