/** Markdown in the layout of the old files, and the history list. */
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { legacyCopy } from './archive.ts'
import { formatLabel } from './labels.ts'
import { decisionMarkdown, decisionText, familyMarkdown, familyText, verbatim, type ItemWords } from './markdown.ts'
import type { DecisionStore } from './store.ts'
import { formatInstant, nowInstant } from './time.ts'
import type {
  DecisionRecord, ExportRequest, HistoryRequest, HistoryView, Instant, ItemRecord, LogEntryRecord, QaFamilyRecord, ThreadRecord,
} from './types.ts'

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 50

function itemLabel(item: ItemRecord, thread: ThreadRecord): string {
  return formatLabel(thread.letters[item.kind], item.number)
}

function exportWords(timeZone: string): ItemWords {
  return {
    comment: 'Comment.', context: 'Context.', options: 'Options.', draftReply: 'Draft reply.', followUps: 'Follow-ups.',
    recommendation: 'Recommendation.',
    question: (label, time) => `${label ?? 'Q'} (${time}).`,
    answer: 'A.',
    pending: 'Not answered yet.',
    dispatched: thread => `Dispatched to ${verbatim(thread)}.`,
    origin: origin => `relayed from ${verbatim(origin.thread)} ${origin.label}`,
    time: instant => formatInstant(instant, timeZone),
    commentDate: date => date,
    commentUrl: url => url,
  }
}

function zoneOf(at: Instant, timeZone: string): string {
  const shown = formatInstant(at, timeZone)
  return shown.slice(shown.lastIndexOf(' ') + 1)
}

/** A cell names its zone only when it differs from the table head's, as across a daylight-saving change. */
function logTime(at: Instant, timeZone: string, headZone = ''): string {
  const shown = formatInstant(at, timeZone)
  return shown.endsWith(` ${headZone}`) ? shown.slice(0, -headZone.length - 1) : shown
}

function cell(text: string): string {
  return text.replaceAll('|', '\\|').replace(/\s*\r?\n\s*/gu, '<br>')
}

function decisionLogTime(item: DecisionRecord): Instant {
  return item.answers.at(-1)?.at ?? item.closedAt ?? item.updatedAt
}

function decisionLogRow(item: DecisionRecord, thread: ThreadRecord, timeZone: string, headZone?: string): string {
  const answer = item.answers.at(-1)
  const choice = answer?.words ?? item.stateNote ?? item.closeReason ?? item.state
  const consequence = item.consequence?.text ?? item.stateNote ?? item.closeReason
    ?? (answer === undefined ? item.state : 'Answer recorded; no consequence reported.')
  const options = answer !== undefined && answer.options.length > 0
    ? `: ${item.options.map(option => `(${option.letter}) ${option.text}`).join('; ')}`
    : ''
  return `| ${logTime(decisionLogTime(item), timeZone, headZone)} | ${cell(`${itemLabel(item, thread)}. ${item.title}${options}`)} | ${cell(choice)} | ${cell(consequence)} |`
}

function callLogRow(item: LogEntryRecord, thread: ThreadRecord, timeZone: string, headZone?: string): string {
  return `| ${logTime(item.at, timeZone, headZone)} | ${cell(`${itemLabel(item, thread)}. ${item.title}`)} | ${cell(item.text)} | ${cell(item.reason ?? '')} |`
}

function historical(item: ItemRecord): boolean {
  return item.kind === 'log' || item.kind === 'decision' && item.state !== 'open' || item.kind === 'qa' && item.state === 'dropped'
}

function itemTime(item: ItemRecord): string {
  if (item.kind === 'log') return item.at
  if (item.kind === 'decision') return item.closedAt ?? item.answers.at(-1)?.at ?? item.updatedAt
  return item.updatedAt
}

function newest(items: readonly ItemRecord[]): ItemRecord[] {
  return [...items].sort((a, b) => itemTime(b).localeCompare(itemTime(a)) || b.number - a.number)
}

function logTable<T>(
  head: string,
  rows: readonly T[],
  timeOf: (row: T) => Instant,
  rowOf: (row: T, headZone: string) => string,
  timeZone: string,
  now: Instant,
): string {
  const headZone = zoneOf(rows[0] === undefined ? now : timeOf(rows[0]), timeZone)
  return [`| when (${headZone}) | ${head} |`, '|---|---|---|---|', ...rows.map(row => rowOf(row, headZone))].join('\n')
}

function logMarkdown(items: readonly ItemRecord[], request: ExportRequest, thread: ThreadRecord, timeZone: string, now: Instant): string {
  const ordered = newest(items)
  const decisions = ordered.filter((item): item is DecisionRecord => item.kind === 'decision' && item.state !== 'open')
  const calls = ordered.filter((item): item is LogEntryRecord => item.kind === 'log')
  return [
    `# ${request.title ?? 'Decisions'}: decision log`,
    '## The user\'s decisions',
    logTable('item | decision | consequence', decisions, decisionLogTime, (item, zone) => decisionLogRow(item, thread, timeZone, zone), timeZone, now),
    '## Calls made by this thread',
    logTable('item | call | reason', calls, item => item.at, (item, zone) => callLogRow(item, thread, timeZone, zone), timeZone, now),
  ].join('\n\n')
}

function cursorOf(offset: number): string {
  return Buffer.from(JSON.stringify({ offset }), 'utf8').toString('base64url')
}

function offsetOf(cursor: string | undefined): number {
  if (cursor === undefined) return 0
  let value: unknown
  try {
    value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
  } catch (_error: unknown) { /* A cursor that is not JSON gets the same refusal as one with a bad offset. */ }
  if (typeof value === 'object' && value !== null && 'offset' in value) {
    const offset = value.offset
    if (typeof offset === 'number' && Number.isSafeInteger(offset) && offset >= 0) return offset
  }
  throw new RemoteError('gateway/bad-request', 'The history cursor is invalid. Omit it to start from the newest item.', {})
}

function knownItem(store: DecisionStore, request: ExportRequest): ItemRecord {
  if (request.itemId === undefined) throw new RemoteError('gateway/bad-request', 'An item export needs itemId.', {})
  const item = store.readableItem(request.itemId)
  if (item === undefined || item.sessionId !== request.sessionId) {
    throw new RemoteError('gateway/bad-request', `No item in ${request.sessionId} has the id ${request.itemId}.`, {})
  }
  return item
}

/**
 * The body behind `decisions/export`.
 * @param store - the store.
 * @param request - which thread and which part; its `title` heads the text, and without one the neutral `Decisions` or `Q&A` does.
 * @param timeZone - IANA zone of the times in the text.
 * @param now - the instant an empty history table takes its zone abbreviation from.
 * @returns the Markdown in the old files' layout; a missing or other-thread item is a bad request.
 */
export function exportMarkdown(store: DecisionStore, request: ExportRequest, timeZone: string, now: Instant = nowInstant()): string {
  const thread = store.threadOrDefault(request.sessionId)
  const items = store.items(request.sessionId)
  const readableItems = store.readableItems(request.sessionId)
  const words = exportWords(timeZone)
  const decision = (item: DecisionRecord): string => decisionText(decisionMarkdown(item, itemLabel(item, thread), words))
  const family = (item: QaFamilyRecord): string => familyText(familyMarkdown(item, itemLabel(item, thread), words))
  if (request.what === 'item') {
    const item = knownItem(store, request)
    if (item.kind === 'decision') return decision(item) + '\n'
    if (item.kind === 'qa') return family(item) + '\n'
    return callLogRow(item, thread, timeZone) + '\n'
  }
  const exporters = {
    decisions: (): string => {
      const open = items.filter((item): item is DecisionRecord => item.kind === 'decision' && item.state === 'open')
      return [`# ${request.title ?? 'Decisions'}: open decisions`, ...open.length === 0 ? ['None.'] : open.map(decision)].join('\n\n')
    },
    qa: (): string => {
      const live = items.filter((item): item is QaFamilyRecord => item.kind === 'qa' && item.state === 'live')
      return [`# ${request.title ?? 'Q&A'}: Q&A`, ...live.length === 0 ? ['None.'] : live.map(family)].join('\n\n')
    },
    log: (): string => logMarkdown(readableItems, request, thread, timeZone, now),
  }
  return exporters[request.what]() + '\n'
}

/**
 * The body behind `decisions/history`.
 * @param store - the store.
 * @param request - the thread, the page size and the cursor of the previous page; the default page is 20, capped at 50.
 * @returns answered, dropped and closed decisions, dropped questions and log entries, newest first.
 */
export function historyView(store: DecisionStore, request: HistoryRequest): HistoryView {
  const matches = newest(store.readableItems(request.sessionId).filter(historical))
  const offset = offsetOf(request.cursor)
  const limit = Math.min(Math.max(request.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT)
  const page = matches.slice(offset, offset + limit).map(item => request.withArchive === true ? item : legacyCopy(item))
  const end = offset + page.length
  return { items: page, ...end < matches.length ? { nextCursor: cursorOf(end) } : {} }
}
