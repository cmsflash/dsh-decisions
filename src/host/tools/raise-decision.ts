/** The `raise_decision` tool, and the decision fields `revise_decision` shares with it. */
import { defineTool, type InferArgs, type ToolDefinition, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { describeState } from '../render.ts'
import type { DecisionContentInput, DecisionExtraInput } from '../store.ts'
import { checkSummary } from '../text-summary.ts'
import type { DecisionRecord } from '../types.ts'
import { textOutput, type ToolDeps } from './deps.ts'
import { compact, finish, guardCaller, invalid, labelOf } from './shared.ts'

/** Name the model calls the tool by. */
export const RAISE_DECISION = 'raise_decision'

const DESCRIPTION = 'Raise a decision only the user can make. The Host assigns its number and letters the options A, B, C in the order given.'

const comment = {
  type: 'object', additionalProperties: false,
  properties: {
    author: { type: 'string', required: true },
    date: { type: 'string', required: true },
    url: { type: 'string', required: true },
    text: { type: 'string', required: true },
  },
} as const

const options = {
  type: 'array',
  items: {
    type: 'object', additionalProperties: false,
    properties: {
      text: { type: 'string', required: true },
      draft_reply: { type: 'string' },
      irreversible: { type: 'boolean' },
    },
  },
} as const

const recommendation = {
  type: 'object', additionalProperties: false,
  properties: { option: { type: 'string', required: true }, reason: { type: 'string', required: true } },
} as const

const urgency = {
  type: 'object', additionalProperties: false,
  properties: { tier: { type: 'string', enum: ['now', 'soon', 'no_clock', 'low'], required: true }, reason: { type: 'string' } },
} as const

const origin = {
  type: 'object', additionalProperties: false,
  properties: { thread: { type: 'string', required: true }, label: { type: 'string', required: true } },
} as const

/** The schemas of the decision fields, without descriptions: each tool says what a field means when that tool sets it. */
export const DECISION_FIELDS = { comment, options, recommendation, urgency, origin }

const parameters = {
  title: { type: 'string', required: true, description: 'The choice in a few words.' },
  summary: { type: 'string', description: 'Short summary in 10 words or fewer for On the Go display. Required when title is more than 10 words (optional when title is already 10 words or fewer). Over-length summaries (>10 words) are rejected.' },
  context: { type: 'string', required: true, description: 'Markdown. What is true now, with evidence, and what prompted the item.' },
  options: {
    ...options, required: true,
    description: 'At least two. Each has `text` (Markdown), optional `draft_reply` (the exact text this option posts) and optional `irreversible` (true when choosing it posts, merges, launches or deletes something).',
  },
  recommendation: { ...recommendation, required: true, description: '`option` (a letter) and `reason`.' },
  comment: { ...comment, description: 'Only for an item about a comment someone posted: `author`, `date`, `url` of the exact thread, and `text` verbatim.' },
  waiting_on: { type: 'string', description: 'Title of the thread still working on this item, while the user has nothing to do yet.' },
  urgency: { ...urgency, description: '`tier` (now, soon, no_clock, low) and `reason` in one line.' },
  replaces: {
    type: 'array', items: { type: 'string' },
    description: 'Ids of open decisions this one supersedes, for example when splitting one. They close as superseded.',
  },
  origin: { ...origin, description: 'Thread and id this item came from, when handed over or relayed.' },
} as const

type Args = InferArgs<typeof parameters>

interface OptionArg {
  readonly text: string
  readonly draft_reply?: string | undefined
  readonly irreversible?: boolean | undefined
}

/** The decision fields a raise or a revision may carry, as the tools name them. */
export interface DecisionFieldArgs {
  readonly title?: string | undefined
  readonly summary?: string | undefined
  readonly context?: string | undefined
  readonly comment?: DecisionContentInput['comment'] | undefined
  readonly options?: readonly OptionArg[] | undefined
  readonly recommendation?: DecisionContentInput['recommendation'] | undefined
  readonly waiting_on?: string | undefined
  readonly urgency?: { readonly tier: 'now' | 'soon' | 'no_clock' | 'low'; readonly reason?: string | undefined } | undefined
  readonly replaces?: readonly string[] | undefined
  readonly origin?: DecisionExtraInput['origin'] | undefined
}

/**
 * Read the content fields a call gave.
 * @param args - the call's arguments.
 * @returns the content fields in the store's names; a field the call left out is absent.
 */
export function contentOf(args: DecisionFieldArgs): Partial<DecisionContentInput> {
  return compact({
    title: args.title,
    summary: args.summary,
    comment: args.comment,
    context: args.context,
    options: args.options?.map(option => compact({ text: option.text, draftReply: option.draft_reply, irreversible: option.irreversible })),
    recommendation: args.recommendation,
  })
}

/**
 * Read the fields a call gave beside the content.
 * @param args - the call's arguments.
 * @returns those fields in the store's names.
 */
export function extraOf(args: DecisionFieldArgs): DecisionExtraInput {
  return compact({
    waitingOn: args.waiting_on,
    urgency: args.urgency === undefined ? undefined : compact({ tier: args.urgency.tier, reason: args.urgency.reason }),
    replaces: args.replaces,
    origin: args.origin,
  })
}

function sameTitle(deps: ToolDeps, raised: DecisionRecord): string {
  return deps.store.findSameTitle(raised.sessionId, raised.title)
    .map(item => ` ${labelOf(deps.store, item)} has the same title: ${describeState(item, deps.timeZone)}.`)
    .join('')
}

async function raise(deps: ToolDeps, args: Args, exec: ToolRunContext): Promise<{ text: string }> {
  const { store, timeZone } = deps
  const sessionId = guardCaller(deps, exec, RAISE_DECISION).id
  const blank = (['title', 'context'] as const).filter(field => args[field].trim() === '')
  if (blank.length > 0) invalid(`raise_decision needs ${blank.join(' and ')}.`)
  const checked = checkSummary(args.title, args.summary, 'title')
  if (!checked.ok) invalid(checked.message)
  const raising = compact({
    title: args.title, summary: checked.summary, context: args.context, recommendation: args.recommendation, comment: args.comment,
    options: args.options.map(option => compact({ text: option.text, draftReply: option.draft_reply, irreversible: option.irreversible })),
  })
  const raised = await store.raiseDecision(sessionId, raising, extraOf(args))
  const open = store.items(sessionId).filter(item => item.kind === 'decision' && item.state === 'open').length
  const count = `${open} ${open === 1 ? 'decision' : 'decisions'} open in this thread.`
  return await finish(store, sessionId, `${labelOf(store, raised)} raised. ${count}${sameTitle(deps, raised)}`, timeZone)
}

/**
 * Define `raise_decision`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export function raiseDecisionTool(deps: ToolDeps): ToolDefinition {
  return defineTool({
    name: RAISE_DECISION,
    description: DESCRIPTION,
    parameters,
    output: textOutput,
    execute: (args, exec) => raise(deps, args, exec),
  })
}
