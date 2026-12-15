/** Caller checks, label lookup and the closing notices line every tool uses. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-workspace'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ToolContextUnavailableError, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { DecisionsError } from '../errors.ts'
import { isArchived } from '../archive.ts'
import { archiveMutationSentence } from '../archive.ts'
import { formatLabel } from '../labels.ts'
import { describeState, optionsPhrase, quote } from '../render.ts'
import { formatInstant, parseInstant, timeFormatProblem } from '../time.ts'
import type { DecisionStore } from '../store.ts'
import type { DecisionRecord, GivenIn, Instant, ItemRecord, QaEntry, QaFamilyRecord, ThreadNotice } from '../types.ts'
import type { ToolDeps } from './deps.ts'


/** An object without the keys whose value is `undefined`. */
export type Compact<T> =
  & { [K in keyof T as undefined extends T[K] ? never : K]: T[K] }
  & { [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined> }

/**
 * Drop the keys a caller left out, so optional fields are absent instead of `undefined`.
 * @param value - an object whose optional values may be `undefined`.
 * @returns a copy without those keys.
 */
export function compact<T extends object>(value: T): Compact<T> {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as Compact<T>
}

/**
 * Whether an agent is a top-level thread: a live agent whose session is not a subagent. A side conversation
 * (a fork) counts, as the old registry's roots did.
 * @param ctx - the plugin context whose agent registry proves liveness.
 * @param agent - the agent to classify.
 * @returns whether the agent runs as a top-level thread.
 */
export function isTopLevel(ctx: Context, agent: Agent): boolean {
  return agent.session.header.origin !== 'subagent' && ctx.agents.get(agent.id) === agent
}

/**
 * Whether a thread reports directly to the human rather than to a Manager:
 * un-nested threads and detached Reports report directly; attached nested Reports do not.
 * Without a Workspace registry, every thread reports directly.
 * @param ctx - plugin context carrying the optional Workspace registry.
 * @param sessionId - the thread to classify.
 * @returns whether the thread is human-facing.
 */
export function isHumanFacingThread(ctx: Context, sessionId: SessionId): boolean {
  const registry = ctx.get('workspaceRegistry')
  if (registry?.sessionParents?.[sessionId] === undefined) return true
  return registry.detachedSessionIds?.includes(sessionId) ?? false
}

/**
 * Refuse a call from code or from an agent that is not a top-level thread.
 * @param deps - the plugin context that knows the top-level agents.
 * @param exec - the call.
 * @param toolName - the tool's name, for the refusal sentence.
 * @returns the calling top-level agent.
 */
export function guardCaller(deps: ToolDeps, exec: ToolRunContext, toolName: string): Agent {
  const agent = exec.agent
  if (agent === undefined || exec.parent !== undefined) {
    throw new ToolContextUnavailableError(`Call ${toolName} directly, not from code.`)
  }
  if (!isTopLevel(deps.ctx, agent)) {
    throw new DecisionsError(
      'Only the main thread keeps decisions and questions for the user. Put the question in your final result.', 'DECISIONS_ROOT_ONLY',
    )
  }
  return agent
}

/**
 * Write the label a thread addresses an item by.
 * @param store - the store, for the owning thread's letters.
 * @param item - the item.
 * @param entryIndex - a follow-up's index; omitted names the item itself.
 * @returns the label, such as `D12` or `Q3.1`.
 */
export function labelOf(store: DecisionStore, item: ItemRecord, entryIndex?: number): string {
  return formatLabel(store.threadOrDefault(item.sessionId).letters[item.kind], item.number, entryIndex)
}

/**
 * Resolve a label the model gave.
 * @param store - the store.
 * @param sessionId - the calling thread.
 * @param label - a label the model gave.
 * @returns the item and, for a follow-up label, the entry index; throws `DECISIONS_UNKNOWN_LABEL` otherwise.
 */
export function requireItem(store: DecisionStore, sessionId: SessionId, label: string): { item: ItemRecord; entryIndex?: number } {
  const found = store.resolve(sessionId, label)
  if (found === undefined) {
    throw new DecisionsError(`${label.trim()} does not exist in this thread. List items with read_decisions.`, 'DECISIONS_UNKNOWN_LABEL')
  }
  return found
}

/**
 * Resolve a label that must name a decision itself, not a question, a log entry or a follow-up.
 * @param store - the store.
 * @param sessionId - the calling thread.
 * @param label - a label the model gave.
 * @returns the decision and its label as the store writes it; throws `DECISIONS_UNKNOWN_LABEL` otherwise.
 */
export function requireDecision(store: DecisionStore, sessionId: SessionId, label: string, allowArchived = false): { item: DecisionRecord; label: string } {
  const { item, entryIndex } = requireItem(store, sessionId, label)
  if (item.kind !== 'decision' || entryIndex !== undefined) {
    throw new DecisionsError(`${label.trim()} is not a decision. List decisions with read_decisions.`, 'DECISIONS_UNKNOWN_LABEL')
  }
  if (!allowArchived) requireNotArchived(store, item)
  return { item, label: labelOf(store, item) }
}

/** Refuse a tool write to an archive copy, including calls that would otherwise be idempotent. */
export function requireNotArchived(store: DecisionStore, item: ItemRecord): void {
  if (isArchived(item)) {
    throw new DecisionsError(
      archiveMutationSentence(labelOf(store, item), item.archivedReason), 'DECISIONS_ARCHIVED',
    )
  }
}

/**
 * Refuse a change that needs an open decision.
 * @param item - the decision.
 * @param label - its label, for the refusal sentence.
 * @param timeZone - IANA zone of the time in the sentence.
 */
export function requireOpen(item: DecisionRecord, label: string, timeZone: string): void {
  if (item.state === 'open') return
  if (item.state === 'dropped') throw new DecisionsError(`${label} was ${describeState(item, timeZone)}. Nothing recorded.`, 'DECISIONS_DROPPED')
  throw new DecisionsError(`${label} is not open: ${describeState(item, timeZone)}. Read it with read_decisions.`, 'DECISIONS_NOT_OPEN')
}

/**
 * Refuse arguments the schema allows but the action cannot use.
 * @param sentence - what is missing or wrong.
 * @returns never: throws `DECISIONS_INVALID_CONTENT`.
 */
export function invalid(sentence: string): never {
  throw new DecisionsError(sentence, 'DECISIONS_INVALID_CONTENT')
}

/**
 * Read a time the model gave.
 * @param name - the parameter's name, for the refusal sentence.
 * @param value - the time as the model wrote it.
 * @returns the instant, or `undefined` when no time was given; throws `DECISIONS_INVALID_CONTENT` unless the text is
 * ISO 8601 with an offset or `Z`, optionally followed by a bracketed zone name, which is ignored.
 */
export function parseTime(name: string, value: string | undefined): Instant | undefined {
  if (value === undefined) return undefined
  return parseInstant(value) ?? invalid(`${timeFormatProblem(name)} Nothing recorded.`)
}

/**
 * End a successful result: the sentence, then what the user did since the thread's last tool call.
 * @param store - the store whose notices are taken.
 * @param sessionId - the calling thread.
 * @param sentence - the result sentence.
 * @param timeZone - IANA zone of the times in the notices line.
 * @returns the tool's output value.
 */
export async function finish(store: DecisionStore, sessionId: SessionId, sentence: string, timeZone: string): Promise<{ text: string }> {
  const notices = await store.takeNotices(sessionId)
  if (notices.length === 0) return { text: sentence }
  const told = notices.map(notice => `the user ${noticePhrase(store, sessionId, notice)} (${formatInstant(notice.at, timeZone)})`)
  return { text: `${sentence}\n\nSince your last call: ${told.join('; ')}.` }
}

/**
 * Name the place an action was taken in, as the user sees it.
 * @param givenIn - where the answer was given or the question asked.
 * @param view - the view of the item's kind.
 * @returns `the Decisions page`, or `the Decisions view` / `the Q&A view`.
 */
export function placeOf(givenIn: GivenIn, view: 'Decisions' | 'Q&A'): string {
  return givenIn === 'page' ? 'the Decisions page' : `the ${view} view`
}

/**
 * Refuse an id that names something other than a question.
 * @param label - the id the model gave.
 * @returns never: throws `DECISIONS_UNKNOWN_LABEL`.
 */
export function notQuestion(label: string): never {
  throw new DecisionsError(`${label} is not a question or follow-up. List items with read_decisions.`, 'DECISIONS_UNKNOWN_LABEL')
}

/**
 * Refuse a change to a dropped item or follow-up.
 * @param item - the decision or family.
 * @param entryIndex - the follow-up concerned; `undefined` checks the item alone.
 * @param label - the id, for the refusal sentence.
 * @param timeZone - IANA zone of the time in the sentence.
 */
export function requireLive(item: DecisionRecord | QaFamilyRecord, entryIndex: number | undefined, label: string, timeZone: string): void {
  if (isArchived(item)) {
    throw new DecisionsError(archiveMutationSentence(item.archivedReason === 'closed' || item.archivedReason === 'done' ? label : label.split('.')[0]!, item.archivedReason), 'DECISIONS_ARCHIVED')
  }
  const entries = item.kind === 'decision' ? item.followUps : item.entries
  const target = entries.find(entry => entry.index === entryIndex)
  if (target?.archivedAt !== undefined) {
    throw new DecisionsError(archiveMutationSentence(label, 'user'), 'DECISIONS_ARCHIVED')
  }
  const droppedAt = item.state === 'dropped' ? item.updatedAt : target?.dropped?.at
  if (droppedAt !== undefined) {
    throw new DecisionsError(`${label} was dropped ${formatInstant(droppedAt, timeZone)}. Nothing recorded.`, 'DECISIONS_DROPPED')
  }
}

function waitingEntries(store: DecisionStore, sessionId: SessionId): { label: string; entry: QaEntry }[] {
  return store.items(sessionId).flatMap((item) => {
    if (item.kind === 'log' || item.state === 'dropped') return []
    return (item.kind === 'decision' ? item.followUps : item.entries)
      .filter(entry => entry.answer === undefined && entry.dropped === undefined && entry.archivedAt === undefined)
      .map(entry => ({ label: labelOf(store, item, entry.index), entry }))
  })
}

/**
 * List the questions a thread still owes an answer.
 * @param store - the store.
 * @param sessionId - the thread.
 * @returns the ids of its questions and follow-ups that are neither answered nor dropped, in item order.
 */
export function unanswered(store: DecisionStore, sessionId: SessionId): string[] {
  return waitingEntries(store, sessionId).map(({ label }) => label)
}

/**
 * List the questions a thread still owes an answer that the user asked in a view or on the page.
 * @param store - the store.
 * @param sessionId - the thread.
 * @returns their ids, in item order.
 */
export function unansweredFromViews(store: DecisionStore, sessionId: SessionId): string[] {
  return waitingEntries(store, sessionId).filter(({ entry }) => entry.askedIn === 'view' || entry.askedIn === 'page').map(({ label }) => label)
}

function followUpText(store: DecisionStore, sessionId: SessionId, label: string): string {
  const found = store.resolve(sessionId, label)
  if (found === undefined || found.item.kind === 'log') return ''
  const entries = found.item.kind === 'decision' ? found.item.followUps : found.item.entries
  return entries.filter(entry => entry.index === found.entryIndex).map(entry => ` ${quote(entry.question)}`).join('')
}

function noticePhrase(store: DecisionStore, sessionId: SessionId, notice: ThreadNotice): string {
  const labels = notice.labels.join(', ')
  if (notice.what === 'dropped' || notice.what === 'restored') return `${notice.what} ${labels}`
  if (notice.what === 'asked') return `asked follow-up ${labels}${followUpText(store, sessionId, labels)}`
  const item = store.resolve(sessionId, labels)?.item
  const answer = item?.kind === 'decision' ? item.answers.find(candidate => candidate.id === notice.answerId) : undefined
  if (item?.kind !== 'decision' || answer === undefined) return `${notice.what} ${labels}`
  if (notice.what === 'retracted') return `retracted the answer ${quote(answer.words)} to ${labels}`
  const [letter] = answer.options
  const option = answer.options.length === 1 ? item.options.find(candidate => candidate.letter === letter) : undefined
  const chosen = option === undefined ? optionsPhrase(answer.options) : `option ${option.letter}: ${quote(option.text)}`
  return `answered ${labels} in ${placeOf(answer.givenIn, 'Decisions')} (${quote(answer.words)}${chosen === '' ? '' : `, ${chosen}`})`
}
