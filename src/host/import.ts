/** Checks an import request before anything is written. */
import { formatLabel } from './labels.ts'
import { parseInstant, timeFormatProblem } from './time.ts'
import type { ImportRequest, ImportedEntry, ItemLinks, ItemRecord, ThreadRecord } from './types.ts'
import { validateDecisionContent } from './validate.ts'

const DEFAULT_LETTERS: ThreadRecord['letters'] = { decision: 'D', qa: 'Q', log: 'S' }
const KINDS = ['decision', 'qa', 'log'] as const
const KIND_TEXT: Record<(typeof KINDS)[number], string> = { decision: 'decision', qa: 'question', log: 'log' }

/**
 * Check numbers, counters, content and entry indexes of an import request.
 * @param request - the export of one thread's files.
 * @param existing - items the thread already holds.
 * @returns one sentence per problem; empty when the request can be imported.
 */
export function validateImport(request: ImportRequest, existing: readonly ItemRecord[]): string[] {
  const problems: string[] = []
  const letters: ThreadRecord['letters'] = { ...DEFAULT_LETTERS, ...request.letters }
  for (const kind of KINDS) {
    if (request.letters?.[kind] !== undefined && !/^[A-Z]$/u.test(letters[kind])) {
      problems.push(`The ${KIND_TEXT[kind]} letter must be one capital letter.`)
    }
  }
  const shared = new Set<string>()
  for (const [index, kind] of KINDS.entries()) {
    for (const other of KINDS.slice(index + 1)) {
      if (letters[other] === letters[kind]) shared.add(letters[kind])
    }
  }
  for (const letter of shared) problems.push(`Two item kinds share the letter ${letter}.`)
  const seen: Record<'decision' | 'qa', number[]> = { decision: [], qa: [] }
  for (const kind of ['decision', 'qa'] as const) {
    const items = kind === 'decision' ? request.decisions : request.questions
    for (const item of items) {
      const label = formatLabel(letters[kind], item.number)
      if (!Number.isInteger(item.number) || item.number < 1) {
        problems.push(`${label} is not a positive whole number.`)
        continue
      }
      if (seen[kind].includes(item.number)) problems.push(`${label} appears twice in the request.`)
      seen[kind].push(item.number)
    }
    for (const item of existing) {
      if (item.kind === kind && seen[kind].includes(item.number)) {
        problems.push(`${formatLabel(letters[kind], item.number)} already exists in this thread.`)
      }
    }
  }
  for (const decision of request.decisions) {
    const label = (entryIndex?: number) => formatLabel(letters.decision, decision.number, entryIndex)
    for (const problem of validateDecisionContent(decision)) problems.push(`${label()}: ${problem}`)
    problems.push(...originProblems(decision.origin, label()))
    if (decision.raisedAt !== undefined && parseInstant(decision.raisedAt) === undefined) {
      problems.push(`${label()}: ${timeFormatProblem('raised-at')}`)
    }
    problems.push(...entryProblems(decision.followUps, `${label()}'s follow-ups`, 1, label))
  }
  for (const question of request.questions) {
    const label = (entryIndex?: number) => formatLabel(letters.qa, question.number, entryIndex)
    if (question.entries.length === 0) problems.push(`${label()} has no entries.`)
    problems.push(...originProblems(question.origin, label()))
    problems.push(...entryProblems(question.entries, `${label()}'s entries`, 0, label))
  }
  for (const kind of KINDS) {
    const next = request.next[kind]
    if (!Number.isInteger(next) || next < 1) {
      problems.push(`The next ${KIND_TEXT[kind]} number must be a positive whole number.`)
      continue
    }
    const numbers = kind === 'log' ? [] : seen[kind]
    const highest = Math.max(0, ...numbers)
    if (highest > 0 && next <= highest) {
      problems.push(`The next ${KIND_TEXT[kind]} number ${next} is not above ${formatLabel(letters[kind], highest)}.`)
    }
  }
  if (parseInstant(request.legacy.migratedAt) === undefined) problems.push(timeFormatProblem('The migration time'))
  return problems
}

function originProblems(origin: ItemLinks['origin'], label: string): string[] {
  if (origin === undefined || (origin.thread.trim() !== '' && origin.label.trim() !== '')) return []
  return [`${label}: origin needs the thread and the label it came from.`]
}

function entryProblems(
  entries: readonly ImportedEntry[],
  what: string,
  first: number,
  label: (entryIndex: number) => string,
): string[] {
  const problems: string[] = []
  if (entries.some((entry, index) => entry.index !== first + index)) problems.push(`${what} are not numbered from ${first} in order.`)
  for (const entry of entries) {
    if (entry.askedAt !== undefined && parseInstant(entry.askedAt) === undefined) {
      problems.push(`${label(entry.index)}: ${timeFormatProblem('asked-at')}`)
    }
    problems.push(...originProblems(entry.origin, label(entry.index)))
  }
  return problems
}
