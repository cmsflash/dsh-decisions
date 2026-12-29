/** Model-facing text of items: one in full, or a list with one line per item. */
import { formatLabel } from './labels.ts'
import { summaryOf } from './summary.ts'
import { isArchived } from './archive.ts'
import { formatInstant, nowInstant } from './time.ts'
import type {
  AttachedImage, DecisionAnswer, DecisionRecord, Instant, ItemRecord, LogEntryRecord, Move, QaEntry, QaFamilyRecord, ThreadRecord,
} from './types.ts'

const QUOTE_LIMIT = 120
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const MOVES: Record<Move, string> = {
  user: 'the user\'s move',
  thread: 'your move',
  report: 'a report\'s move',
  none: 'nothing owed',
}

/**
 * Quote the user's words on one line.
 * @param words - the words, verbatim.
 * @returns the words in double quotes, with line breaks as spaces and cut at 120 characters.
 */
export function quote(words: string): string {
  const line = words.replace(/\s+/gu, ' ').trim()
  return `"${line.length <= QUOTE_LIMIT ? line : `${line.slice(0, QUOTE_LIMIT - 1)}…`}"`
}

/**
 * Name the option letters an answer chose.
 * @param options - the letters.
 * @returns `option B`, `options A, C`, or an empty string when there are none.
 */
export function optionsPhrase(options: readonly string[]): string {
  if (options.length === 0) return ''
  return `${options.length === 1 ? 'option' : 'options'} ${options.join(', ')}`
}

/**
 * Say what state a decision is in and since when.
 * @param item - the decision.
 * @param timeZone - IANA zone of the time.
 * @returns for example `answered Nov 28, 9:14 PM PST: "B, and restack"`.
 */
export function describeState(item: DecisionRecord, timeZone: string): string {
  const latest = item.answers.at(-1)
  if (item.state === 'answered' && latest !== undefined) return `answered ${formatInstant(latest.at, timeZone)}: ${quote(latest.words)}`
  if (item.state === 'closed') {
    const reason = item.closeReason === undefined ? '' : ` (${item.closeReason})`
    return `closed ${formatInstant(item.closedAt ?? item.updatedAt, timeZone)}${reason}`
  }
  if (item.state === 'dropped') {
    const dropped = item.history.findLast(entry => entry.what === 'dropped' && entry.entryIndex === undefined)
    return `dropped ${formatInstant(dropped?.at ?? item.updatedAt, timeZone)}`
  }
  return item.state
}

function age(from: Instant, now: Instant): string {
  const elapsed = Math.max(0, Date.parse(now) - Date.parse(from))
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m`
  if (elapsed < 2 * DAY) return `${Math.floor(elapsed / HOUR)}h`
  return `${Math.floor(elapsed / DAY)}d`
}

/**
 * Count the images the user attached.
 * @param images - the images, when any were attached.
 * @returns ` [1 image attached]`, ` [3 images attached]`, or an empty string.
 */
export function imagesNote(images: readonly AttachedImage[] | undefined): string {
  const count = images?.length ?? 0
  if (count === 0) return ''
  return ` [${count} ${count === 1 ? 'image' : 'images'} attached]`
}

/**
 * Name where one question was relayed from, for the parenthesis after its label.
 * @param origin - the thread and label, when the question was relayed.
 * @returns `; relayed from Atlas rollout Q24`, or an empty string.
 */
export function relayedFrom(origin: QaEntry['origin']): string {
  return origin === undefined ? '' : `; relayed from ${origin.thread} ${origin.label}`
}

/** The user's words a thread recorded with a drop of the whole item or of one follow-up. */
function dropWords(item: DecisionRecord | QaFamilyRecord, entryIndex?: number): string {
  const drop = item.history.findLast(entry => entry.what === 'dropped' && entry.entryIndex === entryIndex)
  return drop?.by === 'thread' && drop.note !== undefined ? `: ${quote(drop.note)}` : ''
}

function entryLines(item: DecisionRecord | QaFamilyRecord, letter: string, entries: readonly QaEntry[], timeZone: string): string[] {
  const number = item.number
  return entries.flatMap((entry) => {
    const dropped = entry.dropped === undefined ? '' : ` ${entry.index === 0 ? 'Answer dropped' : 'Dropped'} ${formatInstant(entry.dropped.at, timeZone)}${dropWords(item, entry.index)}.`
    const archived = entry.archivedAt === undefined ? '' : ` ${entry.index === 0 ? 'Answer archived' : 'Archived'} ${formatInstant(entry.archivedAt, timeZone)} (user).`
    const answer = entry.answer ?? (entry.dispatchedTo === undefined ? 'Not answered yet.' : `Dispatched to "${entry.dispatchedTo}".`)
    return [
      `${formatLabel(letter, number, entry.index)} (${formatInstant(entry.askedAt, timeZone)}${relayedFrom(entry.origin)}). ${entry.question}${imagesNote(entry.images)}${dropped}${archived}`,
      `A.${answer === '' ? '' : ` ${answer}`}${imagesNote(entry.answerImages)}`,
      '',
    ]
  })
}

function answerLine(answer: DecisionAnswer, timeZone: string): string {
  const chosen = optionsPhrase(answer.options)
  const relayed = answer.relayedFrom === undefined ? '' : `, relayed from "${answer.relayedFrom}"`
  const cancelled = answer.cancel === undefined ? '' : `; cancelled ${formatInstant(answer.cancel.at, timeZone)}`
  const where = { view: ', given in the Decisions view', page: ', given on the Decisions page', chat: '', relay: '', import: '' }[answer.givenIn]
  return `- ${formatInstant(answer.at, timeZone)}: ${quote(answer.words)}${imagesNote(answer.images)}${chosen === '' ? '' : ` (${chosen})`}${where}${relayed}${cancelled}`
}

function decisionFacts(item: DecisionRecord, letter: string, timeZone: string): string {
  const { origin, supersedes, supersededBy } = item.links
  return [
    `State: ${describeState(item, timeZone)}${item.state === 'dropped' ? dropWords(item) : ''}, revision ${item.revision}.`,
    ...item.waitingOn === undefined ? [] : [`Waiting on "${item.waitingOn}".`],
    ...item.urgency === undefined ? [] : [`Urgency: ${item.urgency.tier}${item.urgency.reason === undefined ? '' : ` (${item.urgency.reason})`}.`],
    ...origin === undefined ? [] : [`Came from ${origin.thread} ${origin.label}.`],
    ...supersedes === undefined ? [] : [`Replaces ${supersedes.map(number => formatLabel(letter, number)).join(', ')}.`],
    ...supersededBy === undefined ? [] : [`Replaced by ${formatLabel(letter, supersededBy)}.`],
    ...item.stateNote === undefined ? [] : [`Note: ${item.stateNote}`],
  ].join(' ')
}

function decisionText(item: DecisionRecord, thread: ThreadRecord, timeZone: string): string {
  const letter = thread.letters.decision
  const { comment, consequence } = item
  const drafts = item.options.filter(option => option.draftReply !== undefined)
  const options = item.options.map(option => `(${option.letter}) ${option.text}${option.irreversible === true ? ' [irreversible]' : ''}`)
  return [
    `${formatLabel(letter, item.number)}. ${item.title}`,
    decisionFacts(item, letter, timeZone),
    ...comment === undefined ? [] : [`**Comment.** ${comment.author}, ${comment.date}, ${comment.url}\n${comment.text}`],
    `**Context.** ${item.context}`,
    ['**Options.**', ...options].join('\n'),
    ...drafts.length === 0 ? [] : [['**Draft reply.**', ...drafts.map(option => `(${option.letter}) ${option.draftReply}`)].join('\n')],
    ...item.followUps.length === 0 ? [] : [['**Follow-ups.**', ...entryLines(item, letter, item.followUps, timeZone)].join('\n').trimEnd()],
    `**Recommendation.** (${item.recommendation.option}) ${item.recommendation.reason}`,
    ...item.answers.length === 0 ? [] : [['**Answers.**', ...item.answers.map(answer => answerLine(answer, timeZone))].join('\n')],
    ...consequence === undefined ? [] : [`**Consequence.** ${consequence.status}, ${formatInstant(consequence.at, timeZone)}: ${consequence.text}`],
  ].join('\n\n')
}

function familyText(item: QaFamilyRecord, thread: ThreadRecord, timeZone: string): string {
  const about = item.about === undefined ? '' : ` About ${item.about}.`
  const origin = item.links.origin === undefined ? '' : ` Came from ${item.links.origin.thread} ${item.links.origin.label}.`
  const heading = `${formatLabel(thread.letters.qa, item.number)}: ${item.state}${item.state === 'dropped' ? dropWords(item) : ''}.${about}${origin}`
  return [heading, '', ...entryLines(item, thread.letters.qa, item.entries, timeZone)].join('\n').trimEnd()
}

function logText(item: LogEntryRecord, thread: ThreadRecord, timeZone: string): string {
  const letter = thread.letters.log
  const reason = item.reason === undefined ? '' : ` Reason: ${item.reason}`
  const replaces = item.replaces === undefined ? '' : ` Replaces ${formatLabel(letter, item.replaces)}.`
  return `${formatLabel(letter, item.number)} (${formatInstant(item.at, timeZone)}, ${item.entryKind}). ${item.title}: ${item.text}${reason}${replaces}`
}

/**
 * Write one item in full.
 * @param item - the item to show.
 * @param thread - the owning thread's record, for its letters.
 * @param timeZone - IANA zone of the times in the text.
 * @returns the item in the layout the user sees.
 */
export function renderItem(item: ItemRecord, thread: ThreadRecord, timeZone: string): string {
  const archived = isArchived(item) ? `Archived ${formatInstant(item.archivedAt, timeZone)} (${item.archivedReason}).\n\n` : ''
  if (item.kind === 'decision') return archived + decisionText(item, thread, timeZone)
  if (item.kind === 'qa') return archived + familyText(item, thread, timeZone)
  return archived + logText(item, thread, timeZone)
}

/**
 * Write a list of items.
 * @param items - the items to list, in the order to show them.
 * @param thread - the owning thread's record, for its letters.
 * @param timeZone - IANA zone of the times in the text.
 * @param now - the instant ages are counted to.
 * @returns one line per item: id, title, state, whose move it is, age, and the ids of its questions still unanswered.
 */
export function renderList(items: readonly ItemRecord[], thread: ThreadRecord, timeZone: string, now: Instant = nowInstant()): string {
  return items.map((item) => {
    const summary = summaryOf(item, thread)
    const raised = summary.importedAt === undefined
      ? `raised ${formatInstant(summary.raisedAt, timeZone, now)} (${age(summary.raisedAt, now)} ago)`
      : `imported ${formatInstant(summary.importedAt, timeZone, now)}`
    const waiting = item.kind === 'log' || item.state === 'dropped'
      ? []
      : (item.kind === 'decision' ? item.followUps : item.entries)
        .filter(entry => entry.answer === undefined && entry.dropped === undefined && entry.archivedAt === undefined)
        .map(entry => formatLabel(thread.letters[item.kind], item.number, entry.index))
    const owed = waiting.length === 0 ? '' : ` | unanswered: ${waiting.join(', ')}`
    const archived = isArchived(item) ? ` | archived ${item.archivedReason} ${formatInstant(item.archivedAt, timeZone)}` : ''
    return `${summary.label} | ${summary.title} | ${summary.state} | ${MOVES[summary.move]} | ${raised}${owed}${archived}`
  }).join('\n')
}
