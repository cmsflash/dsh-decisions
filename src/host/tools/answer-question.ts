/** The `answer_question` tool. */
import { defineTool, type InferArgs, type ToolDefinition, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { DecisionsError } from '../errors.ts'
import { checkSummary } from '../text-summary.ts'
import { textOutput, type ToolDeps } from './deps.ts'
import { resolveToolImages } from './images.ts'
import { quote } from '../render.ts'
import type { DecisionStore } from '../store.ts'
import type { DecisionRecord, QaFamilyRecord } from '../types.ts'
import { compact, finish, guardCaller, invalid, labelOf, notQuestion, requireLive, unanswered } from './shared.ts'

/** Name the model calls the tool by. */
export const ANSWER_QUESTION = 'answer_question'

const DESCRIPTION = 'Answer one recorded question, or replace the answer it has: a question (Q5), a follow-up to one (Q4.3), or a follow-up under a decision (D3.2). A message `D15 follow-up: "…"` or `Q4 follow-up: "…"` is recorded already under the next number: answer it with the id the message names.'

const parameters = {
  id: { type: 'string', required: true, description: 'Id of the question. The id of a decision (D15), or of a question that is answered itself (Q4), stands for the one follow-up there still unanswered; with several, the call is refused and lists their ids.' },
  summary: { type: 'string', description: 'Short summary of the user\'s question in 10 words or fewer. Required when answering a view-submitted follow-up whose question is more than 10 words and has no summary yet. Over-length summaries (>10 words) are rejected.' },
  answer: { type: 'string', description: 'Markdown.' },
  answer_images: { type: 'array', items: { type: 'string' }, description: 'Images attached to the answer: attachment ids (`sha256:...`) from this thread or another recorded item, or absolute local image paths (PNG, JPEG, WebP, GIF). Use with `answer`, or on its own; not with `dispatched_to`.' },
  dispatched_to: { type: 'string', description: 'Title of the thread working on the answer, when you cannot answer yet. Use instead of `answer`.' },
} as const

type Args = InferArgs<typeof parameters>

/**
 * Choose the question a decision's or a family's id stands for. A family's id is its own question's id, so it names
 * that question while it is unanswered. Otherwise it stands for the one follow-up that is neither answered nor
 * dropped; with several the call is refused, and with none a family's id names its own question again, to replace its answer.
 */
function onlyUnanswered(store: DecisionStore, item: DecisionRecord | QaFamilyRecord): number {
  const label = labelOf(store, item)
  const waiting = (item.kind === 'decision' ? item.followUps : item.entries)
    .filter(entry => entry.answer === undefined && entry.dropped === undefined && entry.archivedAt === undefined)
  const [first] = waiting
  if (item.kind === 'qa' && (first === undefined || first.index === 0)) return 0
  if (first === undefined) {
    throw new DecisionsError(`${label} has no unanswered follow-up. To change an answer, give the follow-up's own id.`, 'DECISIONS_UNKNOWN_LABEL')
  }
  if (waiting.length === 1) return first.index
  const listed = waiting.map(entry => `${labelOf(store, item, entry.index)} ${quote(entry.question)}`).join(', ')
  throw new DecisionsError(`${label} has ${waiting.length} unanswered follow-ups: ${listed}. Answer each with its own id.`, 'DECISIONS_UNKNOWN_LABEL')
}

/**
 * A question's own id answered the question itself while follow-ups under it wait: say so, since the call may have
 * been meant for one of them (`Q4 follow-up: "…"` names only `Q4`).
 */
function stillWaiting(store: DecisionStore, family: QaFamilyRecord, label: string): string | undefined {
  const waiting = family.entries.filter(entry => entry.index > 0 && entry.answer === undefined && entry.dropped === undefined && entry.archivedAt === undefined)
  const [first] = waiting
  if (first === undefined) return undefined
  const listed = waiting.map(entry => `${labelOf(store, family, entry.index)} ${quote(entry.question)}`).join(', ')
  const target = waiting.length === 1 ? `it, call answer_question again with id ${labelOf(store, family, first.index)}` : 'one of them, call answer_question again with its id'
  return ` (the question itself). Still unanswered: ${listed}. If this was meant for ${target} and re-answer ${label}.`
}

async function answer(deps: ToolDeps, args: Args, exec: ToolRunContext): Promise<{ text: string }> {
  const { store, timeZone } = deps
  const agent = guardCaller(deps, exec, ANSWER_QUESTION)
  const sessionId = agent.id
  const hasAnswer = args.answer !== undefined || (args.answer_images !== undefined && args.answer_images.length > 0)
  if (hasAnswer && args.dispatched_to !== undefined) invalid('Give answer or dispatched_to, not both.')
  const found = store.resolve(sessionId, args.id)
  if (found === undefined) {
    const open = unanswered(store, sessionId)
    const listed = open.length === 0 ? 'This thread has no unanswered question.' : `The unanswered questions of this thread are ${open.join(', ')}.`
    throw new DecisionsError(`${args.id.trim()} does not exist in this thread. ${listed}`, 'DECISIONS_UNKNOWN_LABEL')
  }
  const { item } = found
  if (item.kind === 'log') notQuestion(args.id.trim())
  requireLive(item, found.entryIndex, labelOf(store, item, found.entryIndex), timeZone)
  const index = found.entryIndex ?? onlyUnanswered(store, item)
  const label = labelOf(store, item, index)
  const entry = (item.kind === 'decision' ? item.followUps : item.entries).find(candidate => candidate.index === index)!
  let resolvedSummary: string | undefined
  if (args.summary !== undefined || entry.summary === undefined) {
    const checked = checkSummary(entry.question, args.summary, 'question')
    if (!checked.ok) invalid(checked.message)
    resolvedSummary = checked.summary
  }
  const waiting = found.entryIndex === undefined && item.kind === 'qa' && index === 0 ? stillWaiting(store, item, label) : undefined
  if (hasAnswer) {
    const answerImages = await resolveToolImages(deps, agent, args.answer_images, exec.signal)
    await store.answerEntry(item.id, index, compact({ answer: args.answer ?? '', answerImages, summary: resolvedSummary }))
    return await finish(store, sessionId, waiting === undefined ? `${label} answered.` : `${label} answered${waiting}`, timeZone)
  }
  if (args.dispatched_to === undefined) return invalid('Give answer or dispatched_to.')
  await store.answerEntry(item.id, index, compact({ dispatchedTo: args.dispatched_to, summary: resolvedSummary }))
  const dispatched = `${label} marked as dispatched to "${args.dispatched_to}"`
  return await finish(store, sessionId, waiting === undefined ? `${dispatched}.` : `${dispatched}${waiting}`, timeZone)
}

/**
 * Define `answer_question`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export function answerQuestionTool(deps: ToolDeps): ToolDefinition {
  return defineTool({
    name: ANSWER_QUESTION,
    description: DESCRIPTION,
    parameters,
    output: textOutput,
    execute: (args, exec) => answer(deps, args, exec),
  })
}
