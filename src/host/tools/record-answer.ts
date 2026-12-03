/** The `record_answer` tool. */
import type { Agent } from '@deepseek-ai/dsh-agent'
import { defineTool, type InferArgs, type ToolDefinition, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { DecisionsError } from '../errors.ts'
import { archiveMutationSentence, isArchived } from '../archive.ts'
import { entered } from '../messages.ts'
import { optionsPhrase, quote } from '../render.ts'
import { formatInstant } from '../time.ts'
import type { DecisionAnswer, DecisionRecord } from '../types.ts'
import { textOutput, type ToolDeps } from './deps.ts'
import { compact, finish, guardCaller, invalid, parseTime, placeOf, requireDecision, requireOpen } from './shared.ts'

/** Name the model calls the tool by. */
export const RECORD_ANSWER = 'record_answer'

const DESCRIPTION = 'Record an answer to a decision that the user typed in chat or gave through another thread. An answer given in a view is recorded already and arrives as `D3: A` or `D3: "…"`; recording that one changes nothing. Until you record `acting`, a new answer replaces the earlier one.'

const parameters = {
  id: { type: 'string', required: true, description: 'Id of the decision, such as D3.' },
  words: { type: 'string', required: true, description: 'The user\'s message verbatim.' },
  options: { type: 'array', items: { type: 'string' }, description: 'The option letters the message chose, if any.' },
  at: { type: 'string', description: 'Time of the user\'s message, as ISO 8601 with offset, such as 2026-11-28T21:14:00-08:00.' },
  relayed_from: { type: 'string', description: 'The thread the answer was given in, when not this one.' },
} as const

type Args = InferArgs<typeof parameters>

function lettersOf(options: readonly string[] | undefined): string[] {
  return (options ?? []).map(option => option.trim().toUpperCase())
}

/**
 * Whether a call repeats the answer the user gave in a view. An answer with letters is compared by its letters alone.
 * One without letters is compared by its words: the call's words must be the stored words, alone or between the
 * quotes the Host delivered them in, or that whole delivered message (`D14: "` + the stored words + `"`).
 */
function sameAnswer(current: DecisionAnswer, label: string, args: Args): boolean {
  if (current.givenIn !== 'view' && current.givenIn !== 'page') return false
  const letters = lettersOf(args.options)
  if (current.options.length > 0) {
    return letters.length === current.options.length && letters.every(letter => current.options.includes(letter))
  }
  const words = args.words.trim()
  const quoted = entered(current.words)
  return letters.length === 0 && (words === current.words || words === quoted || words === `${label}: ${quoted}`)
}

/**
 * Refuse to record an answer again that the user cancelled after the thread had read it. A message the user typed in
 * the thread since the cancel, or a rewrite of the decision, lifts the refusal.
 */
async function requireNoStoppedAnswer(deps: ToolDeps, agent: Agent, item: DecisionRecord, label: string): Promise<void> {
  const last = item.answers.at(-1)
  const cancel = last?.cancel
  if (item.state !== 'open' || last === undefined || cancel?.kind !== 'stop' || last.revision !== item.revision) return
  if (await deps.userSpokeSince(agent, cancel.at)) return
  throw new DecisionsError(
    `${label}: the user cancelled the answer ${quote(last.words)} ${formatInstant(cancel.at, deps.timeZone)}, and ${label} is open. `
    + 'Do not act on that answer or record it again unless the user answers again.',
    'DECISIONS_ANSWER_CANCELLED',
  )
}

async function record(deps: ToolDeps, args: Args, exec: ToolRunContext): Promise<{ text: string }> {
  const { store, timeZone } = deps
  const agent = guardCaller(deps, exec, RECORD_ANSWER)
  const { item, label } = requireDecision(store, agent.id, args.id, true)
  await requireNoStoppedAnswer(deps, agent, item, label)
  return await finish(store, agent.id, await sentenceOf(deps, item, label, args), timeZone)
}

async function sentenceOf({ store, timeZone }: ToolDeps, item: DecisionRecord, label: string, args: Args): Promise<string> {
  const replaced = item.state === 'answered' ? item.answers.at(-1) : undefined
  if (replaced !== undefined && sameAnswer(replaced, label, args)) {
    const chosen = optionsPhrase(replaced.options)
    return `${label}: already recorded from ${placeOf(replaced.givenIn, 'Decisions')} (${quote(replaced.words)}${chosen === '' ? '' : `, ${chosen}`}). `
      + 'Nothing changed.'
  }
  if (isArchived(item) && item.archivedReason === 'closed') {
    throw new DecisionsError(archiveMutationSentence(label, item.archivedReason), 'DECISIONS_ARCHIVED')
  }
  if (replaced === undefined) requireOpen(item, label, timeZone)
  if (item.consequence !== undefined) {
    throw new DecisionsError(
      `${label} is answered and you recorded ${item.consequence.status} ${formatInstant(item.consequence.at, timeZone)}. `
      + 'To record a new answer, call update_decision with action reopen first.',
      'DECISIONS_NOT_OPEN',
    )
  }
  if (args.words.trim() === '') invalid('record_answer needs words: the user\'s message verbatim.')
  const letters = lettersOf(args.options)
  const unknown = letters.filter(letter => !item.options.some(option => option.letter === letter))
  if (unknown.length > 0) {
    invalid(`${label} has no ${optionsPhrase(unknown)}. Its options are ${item.options.map(option => option.letter).join(', ')}.`)
  }
  await store.recordAnswer(item.id, compact({
    words: args.words,
    options: letters,
    givenIn: args.relayed_from === undefined ? 'chat' as const : 'relay' as const,
    relayedFrom: args.relayed_from,
    at: parseTime('at', args.at),
    correction: replaced === undefined ? undefined : true,
  }))
  const chosen = optionsPhrase(letters)
  const recorded = `${label}: answer recorded (${quote(args.words)}${chosen === '' ? '' : `, ${chosen}`}).`
  return replaced === undefined ? recorded : `${recorded} It replaces the answer ${quote(replaced.words)}, which stays in the history.`
}

/**
 * Define `record_answer`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export function recordAnswerTool(deps: ToolDeps): ToolDefinition {
  return defineTool({
    name: RECORD_ANSWER,
    description: DESCRIPTION,
    parameters,
    output: textOutput,
    execute: (args, exec) => record(deps, args, exec),
  })
}
