/**
 * The one writer of an item's Markdown, in the layout of the old `decisions.md` and `qa.md` files. `decisions/export`
 * writes the text; the views render the same text piece by piece. The module imports types only, so a client may
 * load it.
 */
import type { DecisionRecord, Instant, ItemLinks, QaEntry, QaFamilyRecord } from './types.ts'

/** The words and formats an item's Markdown is written with. */
export interface ItemWords {
  /** Field labels with their full stop, for example `Context.`. */
  readonly comment: string
  readonly context: string
  readonly options: string
  readonly draftReply: string
  readonly followUps: string
  readonly recommendation: string
  /** The label of a question, for example `Q3 (Nov 12, 2:59 AM PST).`; a decision's follow-up has no label of its own. */
  readonly question: (label: string | undefined, time: string) => string
  /** The label of an answer, for example `A.`. */
  readonly answer: string
  /** Markdown shown in place of an answer the thread has not given. */
  readonly pending: string
  /** Markdown shown in place of an answer another thread is working on; the title is not yet escaped. */
  readonly dispatched: (thread: string) => string
  /** Words that name where a question was relayed from, added to its time; the title is not yet escaped. */
  readonly origin: (origin: NonNullable<ItemLinks['origin']>) => string
  readonly time: (instant: Instant) => string
  readonly commentDate: (date: string) => string
  /** The URL a comment's source links to, or undefined when it must stay text. */
  readonly commentUrl: (url: string) => string | undefined
}

/** One question and its answer. */
export interface EntryMarkdown {
  readonly index: number
  readonly question: string
  readonly answer: string
  readonly answerHidden?: true
}

/** A decision in the pieces of the old file, in file order. */
export interface DecisionMarkdown {
  readonly heading: string
  readonly comment: string | undefined
  readonly context: string
  /** The label line and one bullet per option. */
  readonly options: string
  readonly drafts: string | undefined
  readonly followUpsLabel: string
  readonly followUps: readonly EntryMarkdown[]
  readonly recommendation: string
}

const FENCE = /^\s*(?:```|~~~)/u
const HEADING = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/u
const BLOCK_LINE = /^[ \t]*(?:`{3,}[^`\r\n]*$|~{3,}|>|[-*+][ \t]+|\d{1,9}[.)][ \t]+|\$\$[ \t]*$|(?:-[ \t]*){3,}$|(?:_[ \t]*){3,}$|(?:\*[ \t]*){3,}$)/u
const TABLE_DELIMITER = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/u
const SETEXT_UNDERLINE = /^[ \t]*(?:=+|-+)[ \t]*$/u

function startsWithBlock(content: string): boolean {
  const trimmed = content.replace(/^(?:[ \t]*\r?\n)+/u, '')
  if (trimmed === '') return false
  const lines = trimmed.split(/\r?\n/u, 2)
  const first = lines[0]!
  if (BLOCK_LINE.test(first)) return true
  const second = lines[1]
  if (second === undefined) return false
  if (first.includes('|') && TABLE_DELIMITER.test(second)) return true
  return SETEXT_UNDERLINE.test(second)
}

/**
 * Keep short labels inline, while giving a field that starts with a block construct room to open its block.
 * @param label - the field's Markdown label, normally bold.
 * @param content - field content with title hierarchies already stripped.
 * @returns content on the same line, or below a blank line before a leading block construct.
 */
export function labelledMarkdown(label: string, content: string): string {
  if (!startsWithBlock(content)) return `${label} ${content}`
  return `${label}\n\n${content.replace(/^(?:[ \t]*\r?\n)+/u, '')}`
}

/**
 * Write the headings inside an item's text as bold lines, as the old files allow no heading inside an item.
 * @param text - Markdown of one field.
 * @returns the text with every heading line outside a code fence made a bold line.
 */
export function withoutHeadings(text: string): string {
  const lines: string[] = []
  let fenced = false
  for (const line of text.split('\n')) {
    const fence = FENCE.test(line)
    if (fence) fenced = !fenced
    const heading = fence || fenced ? null : HEADING.exec(line)
    if (heading === null) {
      lines.push(line)
      continue
    }
    const words = (heading[1] as string).replace(/^\*\*(.*)\*\*$/u, '$1')
    lines.push(words === '' ? '' : `**${words}**`)
  }
  return lines.join('\n')
}

const SPECIAL = /[\\`*_~$[\]<>&|]/gu
const LINE_START = /^(?:#{1,6}(?=\s|$)|[-+=]|\d+(?=[.)]))/u

/**
 * Write text a person typed so that Markdown shows it exactly as typed.
 * @param text - the words, verbatim.
 * @returns Markdown whose rendered text is the words: every character Markdown reads as markup is escaped, a line break
 * stays a line break and an empty line a paragraph break.
 */
export function verbatim(text: string): string {
  const lines = text.trim().split(/\r\n?|\n/u).map((line) => {
    const escaped = line.trim().replace(SPECIAL, '\\$&')
    const start = LINE_START.exec(escaped)
    if (start === null) return escaped
    const marker = start[0]
    return /^\d/u.test(marker) ? `${marker}\\${escaped.slice(marker.length)}` : `\\${escaped}`
  })
  return lines.map((line, index) => line !== '' && (lines[index + 1] ?? '') !== '' ? `${line}\\` : line).join('\n')
}

function bullet(lead: string, text: string): string {
  const body = withoutHeadings(text)
  if (lead !== '' && startsWithBlock(body)) {
    const trimmed = body.replace(/^(?:[ \t]*\r?\n)+/u, '')
    return `- ${lead.trimEnd()}\n\n  ${trimmed.replace(/\n(?=[^\n])/gu, '\n  ')}`
  }
  return `- ${lead}${body.replace(/\n(?=[^\n])/gu, '\n  ')}`
}

/**
 * Collect the draft replies of a decision, one per distinct text.
 * @param item - the decision.
 * @returns each draft with the letters of every option that carries it, in option order.
 */
export function draftReplies(item: DecisionRecord): { readonly letters: readonly string[]; readonly text: string }[] {
  const drafts = new Map<string, string[]>()
  for (const option of item.options) {
    if (option.draftReply === undefined) continue
    drafts.set(option.draftReply, [...drafts.get(option.draftReply) ?? [], option.letter])
  }
  return [...drafts].map(([text, letters]) => ({ letters, text }))
}

/** A draft names its options; one whose own text starts by naming options needs no second naming. */
function draftLead(letters: readonly string[], text: string): string {
  if (/^(?:for\s+)?\([A-Z]\)/iu.test(text)) return ''
  const named = letters.map(letter => `(${letter})`)
  return named.length === 1 ? `${named[0] as string} ` : `${named.slice(0, -1).join(', ')} and ${named.at(-1) as string}: `
}

/**
 * Write one question and its answer.
 * @param entry - the question.
 * @param label - the question's own label, or undefined for a decision's follow-up.
 * @param words - the words and formats.
 * @param origin - where the question was relayed from.
 * @returns the two paragraphs. A question a person typed is written verbatim; an imported one is the old file's Markdown.
 */
export function entryMarkdown(entry: QaEntry, label: string | undefined, words: ItemWords, origin = entry.origin): EntryMarkdown {
  const time = origin === undefined ? words.time(entry.askedAt) : `${words.time(entry.askedAt)}; ${words.origin(origin)}`
  const answer = entry.answer === undefined
    ? (entry.dispatchedTo === undefined ? words.pending : words.dispatched(entry.dispatchedTo))
    : withoutHeadings(entry.answer)
  const questionLabel = `**${words.question(label, time)}**`
  return {
    index: entry.index,
    question: entry.askedIn === 'import'
      ? labelledMarkdown(questionLabel, withoutHeadings(entry.question))
      : `${questionLabel} ${verbatim(entry.question)}`,
    answer: entry.answer === undefined
      ? `**${words.answer}** ${answer}`
      : labelledMarkdown(`**${words.answer}**`, answer),
  }
}

/**
 * Write a decision.
 * @param item - the decision.
 * @param label - its label, for example `D8`.
 * @param words - the words and formats.
 * @returns the pieces, in file order: one draft reply runs on after its label, several are bullets, and a dropped
 * follow-up is left out.
 */
export function decisionMarkdown(item: DecisionRecord, label: string, words: ItemWords): DecisionMarkdown {
  const replies = draftReplies(item)
  const leads = replies.map(draft => draftLead(draft.letters, draft.text))
  let drafts: string | undefined
  if (replies.length === 1) {
    const lead = leads[0] as string
    const prefix = lead === '' ? `**${words.draftReply}**` : `**${words.draftReply}** ${lead.trimEnd()}`
    drafts = labelledMarkdown(prefix, withoutHeadings((replies[0] as { text: string }).text))
  }
  if (replies.length > 1) drafts = [`**${words.draftReply}**`, ...replies.map((draft, index) => bullet(leads[index] as string, draft.text))].join('\n')
  let comment: string | undefined
  if (item.comment !== undefined) {
    const source = `${verbatim(item.comment.author)}, ${verbatim(words.commentDate(item.comment.date))}`
    const url = words.commentUrl(item.comment.url)
    const shown = url === undefined
      ? `${source} (${verbatim(item.comment.url)})`
      : `[${source}](<${url.replaceAll('<', '%3C').replaceAll('>', '%3E')}>)`
    comment = labelledMarkdown(`**${words.comment}** ${shown}:`, withoutHeadings(item.comment.text))
  }
  return {
    heading: `## ${label}. ${item.title}`,
    comment,
    context: labelledMarkdown(`**${words.context}**`, withoutHeadings(item.context)),
    options: [`**${words.options}**`, ...item.options.map(option => bullet(`(${option.letter}) `, option.text))].join('\n'),
    drafts,
    followUpsLabel: `**${words.followUps}**`,
    followUps: item.followUps.filter(entry => entry.dropped === undefined && entry.archivedAt === undefined).map(entry => entryMarkdown(entry, undefined, words)),
    recommendation: labelledMarkdown(`**${words.recommendation}** (${item.recommendation.option}):`, withoutHeadings(item.recommendation.reason)),
  }
}

/**
 * Join pieces as the old files separate them.
 * @param pieces - Markdown pieces; undefined ones are left out.
 * @returns one text with a blank line between pieces.
 */
export function joined(pieces: readonly (string | undefined)[]): string {
  return pieces.filter(piece => piece !== undefined).join('\n\n')
}

/**
 * Write a decision as one text.
 * @param markdown - the pieces of the decision.
 * @returns the item as `decisions/export` writes it; the follow-ups label only when there are follow-ups.
 */
export function decisionText(markdown: DecisionMarkdown): string {
  return joined([
    markdown.heading, markdown.comment, markdown.context, markdown.options, markdown.drafts,
    ...markdown.followUps.length === 0 ? [] : [markdown.followUpsLabel],
    ...markdown.followUps.flatMap(entry => [entry.question, entry.answer]),
    markdown.recommendation,
  ])
}

/** A root remains visible even when its answer is archived. */
export function questionVisible(entry: QaEntry): boolean {
  return entry.dropped === undefined && (entry.index === 0 || entry.archivedAt === undefined)
}

/**
 * Write a Q&A family.
 * @param item - the family.
 * @param label - its label, for example `Q3`.
 * @param words - the words and formats.
 * @returns one entry per question that was not dropped, in order.
 */
export function familyMarkdown(item: QaFamilyRecord, label: string, words: ItemWords): EntryMarkdown[] {
  const hasLiveFollowUp = item.entries.some(entry => entry.index > 0 && questionVisible(entry))
  return item.entries.filter(entry => questionVisible(entry) || (entry.index === 0 && hasLiveFollowUp)).map(entry => ({
    ...entryMarkdown(entry, entry.index === 0 ? label : `${label}.${entry.index}`, words, entry.origin ?? (entry.index === 0 ? item.links.origin : undefined)),
    ...entry.archivedAt === undefined && entry.dropped === undefined ? {} : { answerHidden: true as const },
  }))
}

/**
 * Write a Q&A family as one text.
 * @param entries - the entries of the family.
 * @returns the family as `decisions/export` writes it.
 */
export function familyText(entries: readonly EntryMarkdown[]): string {
  return joined(entries.flatMap(entry => [entry.question, entry.answerHidden ? undefined : entry.answer]))
}
