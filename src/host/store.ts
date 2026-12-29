/** The in-process store the tools, the delivery and the Remote methods share. */
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import { DecisionsError } from './errors.ts'
import { archiveMutationSentence, archivePage, archiveReasonOf, archivedCopy, isArchived, liveCopy, migrateArchive } from './archive.ts'
import { validateImport } from './import.ts'
import { formatLabel, parseLabel } from './labels.ts'
import { archivedItemSchema, itemSchema, threadSchema, type decisionsDomain } from './spec.ts'
import { MAX_SUMMARY_WORDS, normalizeSummaryText, summaryWordCount } from './text-summary.ts'
import { parseInstant } from './time.ts'
import { letterOf, validateDecisionContent } from './validate.ts'
import type {
  Actor, ArchiveCountRequest, ArchiveCounts, ArchiveFields, ArchiveListRequest, ArchiveListView, ArchivedItemRecord, AttachedImage,
  CloseReason, DecisionAnswer, DecisionAnswerId, DecisionContent, DecisionItemId, DecisionOption, DecisionRecord,
  Delivery, GivenIn, HistoryEntry, ImportedEntry, ImportRequest, ImportResult, Instant, ItemKind, ItemLinks, ItemRecord,
  LogEntryRecord, QaEntry, QaFamilyRecord, ThreadNotice, ThreadRecord,
} from './types.ts'

/** Decision content as a thread gives it: the store letters the options. */
export interface DecisionContentInput extends Omit<DecisionContent, 'options'> {
  readonly options: readonly Omit<DecisionOption, 'letter'>[]
}

/** What a raise or a rewrite sets beside the content. */
export interface DecisionExtraInput {
  /** An empty string clears it. */
  readonly waitingOn?: string
  readonly urgency?: NonNullable<DecisionRecord['urgency']>
  /** Labels of open decisions of the same thread that close as superseded. */
  readonly replaces?: readonly string[]
  readonly origin?: NonNullable<ItemLinks['origin']>
}

/** One answer to record. */
export interface AnswerInput {
  readonly words: string
  readonly images?: readonly AttachedImage[]
  readonly options: readonly string[]
  /** The revision the answer was given against; when given and stale, the answer is refused. */
  readonly revision?: number
  readonly givenIn: GivenIn
  readonly relayedFrom?: string
  /** When the user gave it; defaults to now. */
  readonly at?: Instant
  readonly delivery?: Delivery
  /** Accept the answer on an answered decision the thread has not started acting on; the earlier answer stays in `answers`. */
  readonly correction?: boolean
}

/** What the user said when a thread records a drop typed in chat. */
export interface DropSaid {
  /** The user's message verbatim. */
  readonly words: string
  /** When the user sent it; defaults to now. */
  readonly at?: Instant
}

/** One question to record: a new family, or a follow-up under an item. */
export interface QuestionInput {
  readonly question: string
  readonly summary?: string
  readonly images?: readonly AttachedImage[]
  /** When the user asked; defaults to now. */
  readonly askedAt?: Instant
  readonly askedIn: GivenIn
  readonly answer?: string
  readonly answerImages?: readonly AttachedImage[]
  readonly dispatchedTo?: string
  /** Only for a new family. */
  readonly about?: string
  /** Where the question was relayed from: kept on a new family's links, or on the follow-up itself. */
  readonly origin?: NonNullable<ItemLinks['origin']>
  readonly delivery?: Delivery
}

/** One call or instruction to log. */
export interface LogInput {
  readonly entryKind: LogEntryRecord['entryKind']
  readonly title: string
  readonly text: string
  readonly reason?: string
  /** When the call was made or the instruction given; defaults to now. */
  readonly at?: Instant
  /** Number of the earlier log entry this one replaces. */
  readonly replaces?: number
}

/** One stored change, as `onChange` listeners receive it. */
export interface StoreChange {
  readonly thread?: ThreadRecord
  readonly item?: ItemRecord
  readonly archivedItem?: ArchivedItemRecord
  readonly removedItem?: ItemRecord
}

/** Construction options of {@link DecisionStore}. */
export interface DecisionStoreOptions {
  readonly historyRetentionDays: number
  readonly now: () => Instant
  /** Record an archive conflict that could be recovered without losing either version. */
  readonly log?: (message: string) => void
}

const DAY_MS = 86_400_000
const DEFAULT_LETTERS = { decision: 'D', qa: 'Q', log: 'S' } as const
const KINDS: readonly ItemKind[] = ['decision', 'qa', 'log']

type Conversation = DecisionRecord | QaFamilyRecord

function importedInstant(given: Instant | undefined, now: Instant): Instant {
  return (given === undefined ? undefined : parseInstant(given)) ?? now
}

function hex(): string {
  return randomUUID().replaceAll('-', '')
}

function without<T extends object, K extends keyof T>(record: T, ...keys: K[]): Omit<T, K> {
  const names: PropertyKey[] = keys
  return Object.fromEntries(Object.entries(record).filter(([key]) => !names.includes(key))) as Omit<T, K>
}

function contentOf(item: DecisionRecord): DecisionContent {
  return {
    title: item.title,
    ...item.summary === undefined ? {} : { summary: item.summary },
    ...item.comment === undefined ? {} : { comment: item.comment },
    context: item.context,
    options: item.options,
    recommendation: item.recommendation,
  }
}

function entriesOf(item: Conversation): readonly QaEntry[] {
  return item.kind === 'decision' ? item.followUps : item.entries
}

/**
 * Items and thread records over the `decisions` storage domain. Every mutation runs on one promise chain, assigns
 * numbers that are never reused, and throws `DecisionsError` when refused.
 */
export class DecisionStore {
  private chain: Promise<unknown> = Promise.resolve()
  private readonly listeners = new Set<(change: StoreChange) => void>()
  private readonly archiveOnly = new Set<DecisionItemId>()

  /**
   * @param domain - the opened `decisions` domain; the caller closes it.
   * @param options - retention and the clock.
   */
  constructor(
    protected readonly domain: Domain<typeof decisionsDomain>,
    protected readonly options: DecisionStoreOptions,
  ) {}

  /** Convert existing finished records and repair archive-first moves before the store serves readers. */
  async migrate(): Promise<void> {
    await migrateArchive(this.domain, this.options.now, this.options.log)
  }

  /**
   * Read one thread's record.
   * @param sessionId - the thread.
   * @returns its record, or `undefined` when the thread has none.
   */
  thread(sessionId: SessionId): ThreadRecord | undefined {
    return this.domain.table('threads').get(sessionId)
  }

  /**
   * Read one thread's record, or the record its first mutation would create.
   * @param sessionId - the thread.
   * @returns the stored record; without one, an unstored record with the default letters and counters above every stored item.
   */
  threadOrDefault(sessionId: SessionId): ThreadRecord {
    const stored = this.thread(sessionId)
    if (stored !== undefined) return stored
    const next = { decision: 1, qa: 1, log: 1 }
    // A thread record moved aside as invalid must not hand out the numbers its items already hold.
    for (const item of this.readableItems(sessionId)) next[item.kind] = Math.max(next[item.kind], item.number + 1)
    return { sessionId, enabled: false, letters: DEFAULT_LETTERS, next, notices: [] }
  }

  /**
   * List the thread records.
   * @returns every thread record.
   */
  threads(): readonly ThreadRecord[] {
    return [...this.domain.table('threads').entries()].map(([, thread]) => thread)
  }

  /**
   * List every thread's items.
   * @returns every stored item, by thread and, within a thread, in number order per kind.
   */
  allItems(): readonly ItemRecord[] {
    return [...this.domain.table('items').entries()].filter(([id]) => !this.archiveOnly.has(id)).map(([, item]) => item).sort((a, b) =>
      a.sessionId.localeCompare(b.sessionId) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.number - b.number)
  }

  /** List every archived item in thread and number order. */
  allArchived(): readonly ArchivedItemRecord[] {
    return [...this.domain.table('archive').entries()].map(([, item]) => item).sort((a, b) =>
      a.sessionId.localeCompare(b.sessionId) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.number - b.number)
  }

  /** List both live and archived records, with the archive copy winning any duplicate. */
  allReadableItems(): readonly (ItemRecord | ArchivedItemRecord)[] {
    const live = new Map(this.allItems().map(item => [item.id, item] as const))
    const readable: (ItemRecord | ArchivedItemRecord)[] = this.allArchived().map(item => {
      live.delete(item.id)
      return item
    })
    return readable.concat([...live.values()]).sort((a, b) =>
      a.sessionId.localeCompare(b.sessionId) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.number - b.number)
  }

  /**
   * List one thread's items.
   * @param sessionId - the thread.
   * @returns its items, in number order per kind.
   */
  items(sessionId: SessionId): readonly ItemRecord[] {
    return this.allItems().filter(item => item.sessionId === sessionId)
  }

  /** List one thread's live and archived items. */
  readableItems(sessionId: SessionId): readonly (ItemRecord | ArchivedItemRecord)[] {
    return this.allReadableItems().filter(item => item.sessionId === sessionId)
  }

  private *archiveRows(request: ArchiveCountRequest): Iterable<ArchivedItemRecord> {
    for (const [, item] of this.domain.table('archive').entries()) yield item
    if (request.kind !== undefined && request.kind !== 'qa') return
    for (const [id, item] of this.domain.table('items').entries()) {
      if (item.kind !== 'qa' || this.archiveOnly.has(id)) continue
      const root = item.entries[0]
      if (root?.index === 0 && root.archivedAt !== undefined) {
        yield { ...archivedCopy(item, 'user', root.archivedAt), entries: [root], answerOnly: true }
      }
    }
  }

  /** Read one archive page. */
  archiveList(request: ArchiveListRequest): ArchiveListView {
    return archivePage([...this.archiveRows(request)], request)
  }

  /** Count archived records by kind, with the same filters as the archive list. */
  archiveCount(request: ArchiveCountRequest): ArchiveCounts {
    const counts = { decision: 0, qa: 0, log: 0 }
    for (const item of this.archiveRows(request)) {
      if (request.sessionId !== undefined && item.sessionId !== request.sessionId) continue
      if (request.kind !== undefined && item.kind !== request.kind) continue
      counts[item.kind] += 1
    }
    return counts
  }

  /**
   * Read one item.
   * @param id - store key of the item.
   * @returns the live item, or `undefined` when no live item has that key.
   */
  item(id: DecisionItemId): ItemRecord | undefined {
    if (this.archiveOnly.has(id)) return undefined
    return this.domain.table('items').get(id)
  }

  /** Read only the archive copy of one item. */
  archivedItem(id: DecisionItemId): ArchivedItemRecord | undefined {
    return this.domain.table('archive').get(id)
  }

  /** Read one item from either table, resolving any interrupted move to its archive copy. */
  readableItem(id: DecisionItemId): ItemRecord | ArchivedItemRecord | undefined {
    return this.archivedItem(id) ?? this.item(id)
  }

  /**
   * Resolve `D12`, `D12.2`, `Q3`, `Q3.1`, `S14` in one thread.
   * @param sessionId - the thread whose letters and numbers apply.
   * @param label - the label, in either case.
   * @returns the item and, for a follow-up label, the entry index; `undefined` when nothing has that label.
   */
  resolve(sessionId: SessionId, label: string): { item: ItemRecord; entryIndex?: number } | undefined {
    const parsed = parseLabel(label)
    if (parsed === undefined) return undefined
    const letters = this.threadOrDefault(sessionId).letters
    const kind = KINDS.find(candidate => letters[candidate] === parsed.letter)
    const item = this.readableItems(sessionId).find(candidate => candidate.kind === kind && candidate.number === parsed.number)
    if (item === undefined) return undefined
    if (parsed.entryIndex === undefined) return { item }
    if (item.kind === 'log' || !entriesOf(item).some(entry => entry.index === parsed.entryIndex)) return undefined
    return { item, entryIndex: parsed.entryIndex }
  }

  /**
   * Find decisions the user already ruled on under the same title.
   * @param sessionId - the thread.
   * @param title - the title of the decision being raised.
   * @returns the thread's answered or dropped decisions whose title is equal after trimming and case folding.
   */
  findSameTitle(sessionId: SessionId, title: string): readonly DecisionRecord[] {
    const wanted = title.trim().toLowerCase()
    return this.readableItems(sessionId).filter((item): item is DecisionRecord =>
      item.kind === 'decision' && (item.state === 'answered' || item.state === 'dropped') && item.title.trim().toLowerCase() === wanted)
  }

  /**
   * Declare the tools to a thread; creates the thread record when absent. Idempotent.
   * @param sessionId - the thread.
   * @param by - what switched it on.
   * @returns the thread record.
   */
  enable(sessionId: SessionId, by: 'skill' | 'view'): Promise<ThreadRecord> {
    return this.serialize(async () => {
      const thread = this.threadOrDefault(sessionId)
      if (thread.enabled) return thread
      return await this.putThread({ ...thread, enabled: true, enabledAt: this.options.now(), enabledBy: by })
    })
  }

  /**
   * Raise a decision; the store takes the next number and letters the options.
   * @param sessionId - the owning thread.
   * @param content - validated before anything is written.
   * @param extra - fields beside the content.
   * @returns the new open decision at revision 1.
   */
  raiseDecision(sessionId: SessionId, content: DecisionContentInput, extra: DecisionExtraInput): Promise<DecisionRecord> {
    return this.serialize(async () => {
      const body = this.checked(content)
      const replaced = this.replaced(sessionId, extra.replaces)
      const number = await this.takeNumber(sessionId, 'decision')
      const now = this.options.now()
      const stored = await this.putItem<DecisionRecord>({
        kind: 'decision',
        id: brandString<DecisionItemId>(`dui_${hex()}`),
        sessionId,
        number,
        ...body,
        revision: 1,
        followUps: [],
        ...extra.waitingOn === undefined || extra.waitingOn === '' ? {} : { waitingOn: extra.waitingOn },
        state: 'open',
        answers: [],
        ...extra.urgency === undefined ? {} : { urgency: extra.urgency },
        links: {
          ...extra.origin === undefined ? {} : { origin: extra.origin },
          ...replaced.length === 0 ? {} : { supersedes: replaced.map(item => item.number) },
        },
        raisedAt: now,
        updatedAt: now,
        history: [this.stamp('raised', 'thread')],
      })
      await this.supersede(replaced, stored)
      return stored
    })
  }

  /**
   * Rewrite an open decision, keeping what the rewrite replaced in its history.
   * @param id - an open decision.
   * @param patch - content fields to replace; the rest are kept.
   * @param extra - fields beside the content.
   * @returns the decision; its revision is raised only when a content field changed.
   */
  rewriteDecision(id: DecisionItemId, patch: Partial<DecisionContentInput>, extra: DecisionExtraInput): Promise<DecisionRecord> {
    return this.serialize(async () => {
      const before = this.open(id)
      const current = contentOf(before)
      const body = this.checked({ ...current, ...patch })
      const replaced = this.replaced(before.sessionId, extra.replaces, before)
      const added: HistoryEntry[] = []
      let next: DecisionRecord = { ...before, ...body }
      if (!isDeepStrictEqual(current, body)) {
        next = { ...next, revision: before.revision + 1 }
        added.push({ ...this.stamp('rewritten', 'thread'), previous: current })
      }
      if (extra.waitingOn !== undefined && extra.waitingOn !== (before.waitingOn ?? '')) {
        next = extra.waitingOn === '' ? without(next, 'waitingOn') : { ...next, waitingOn: extra.waitingOn }
        added.push(this.stamp('waiting_on', 'thread', extra.waitingOn))
      }
      if (extra.urgency !== undefined && !isDeepStrictEqual(extra.urgency, before.urgency)) {
        next = { ...next, urgency: extra.urgency }
        added.push(this.stamp('urgency', 'thread', extra.urgency.tier))
      }
      if (extra.origin !== undefined) next = { ...next, links: { ...next.links, origin: extra.origin } }
      if (replaced.length > 0) {
        const supersedes = [...before.links.supersedes ?? [], ...replaced.map(item => item.number)]
        next = { ...next, links: { ...next.links, supersedes } }
      }
      if (isDeepStrictEqual(next, before)) return before
      const stored = await this.saveDecision(before, next, ...added)
      await this.supersede(replaced, stored)
      return stored
    })
  }

  /**
   * Record the user's answer to an open decision, or with `correction` a new answer to an answered one.
   * @param id - an open decision; with `correction`, also an answered one without a recorded consequence.
   * @param input - the answer.
   * @returns the answered decision and the recorded answer, the last of its `answers`.
   */
  recordAnswer(id: DecisionItemId, input: AnswerInput): Promise<{ item: DecisionRecord; answer: DecisionAnswer }> {
    return this.serialize(async () => {
      const found = this.decision(id)
      const before = input.correction === true && found.state === 'answered' && found.consequence === undefined ? found : this.open(id)
      if (input.revision !== undefined && input.revision !== before.revision) {
        throw new DecisionsError(
          `${this.label(before)} was rewritten: it is at revision ${before.revision}, and the answer was given against revision ${input.revision}.`,
          'DECISIONS_STALE_REVISION',
        )
      }
      const answer: DecisionAnswer = {
        id: brandString<DecisionAnswerId>(`dua_${hex()}`),
        at: input.at ?? this.options.now(),
        words: input.words,
        ...input.images === undefined || input.images.length === 0 ? {} : { images: [...input.images] },
        options: [...input.options],
        revision: before.revision,
        givenIn: input.givenIn,
        ...input.relayedFrom === undefined ? {} : { relayedFrom: input.relayedFrom },
        ...input.delivery === undefined ? {} : { delivery: input.delivery },
      }
      const next = { ...without(before, 'consequence'), state: 'answered' as const, answers: [...before.answers, answer] }
      const item = await this.saveDecision(before, next, this.stamp('answered', 'user', input.words))
      return { item, answer }
    })
  }

  /**
   * Store how far an answer's message has travelled.
   * @param id - the decision.
   * @param answerId - one of its answers.
   * @param delivery - the answer's new delivery state.
   * @returns the decision.
   */
  setAnswerDelivery(id: DecisionItemId, answerId: DecisionAnswerId, delivery: Delivery): Promise<DecisionRecord> {
    return this.serialize(async () => {
      const before = this.readableDecision(id)
      const answer = this.answer(before, answerId)
      return await this.saveDecision(before, this.withAnswer(before, { ...answer, delivery }))
    })
  }

  /**
   * Mark an answer as cancelled, or store how far the stop order of an answer cancelled earlier has travelled.
   * @param id - the decision.
   * @param answerId - the answer to cancel.
   * @param cancel - how it was cancelled.
   * @returns the decision, open again for `undone` and `stop`.
   */
  cancelAnswer(id: DecisionItemId, answerId: DecisionAnswerId, cancel: NonNullable<DecisionAnswer['cancel']>): Promise<DecisionRecord> {
    return this.serialize(async () => {
      const before = this.readableDecision(id)
      const answer = this.answer(before, answerId)
      const next = this.withAnswer(before, { ...answer, cancel })
      if (cancel.kind === 'too_late') {
        return await this.saveDecision(before, { ...next, state: 'answered' }, this.stamp('answer_cancelled', 'user', cancel.kind))
      }
      if (answer.cancel !== undefined) return await this.saveDecision(before, next)
      const label = this.label(before)
      if (before.consequence !== undefined) {
        throw new DecisionsError(
          `${label}: the thread already recorded ${before.consequence.status}. The answer can no longer be cancelled.`,
          'DECISIONS_NOT_OPEN',
        )
      }
      if (before.state !== 'answered' || before.answers.at(-1) !== answer) {
        throw new DecisionsError(`${label} has no answer in effect to cancel: it is ${before.state}.`, 'DECISIONS_NOT_OPEN')
      }
      return await this.saveDecision(before, { ...next, state: 'open' }, this.stamp('answer_cancelled', 'user', cancel.kind))
    })
  }

  /**
   * Record what the thread is doing or did about the latest answer.
   * @param id - an answered decision.
   * @param status - `acting` before a step that cannot be undone, `done` when nothing more is owed.
   * @param text - what the thread is doing or did.
   * @returns the decision.
   */
  setConsequence(id: DecisionItemId, status: 'acting' | 'done', text: string): Promise<DecisionRecord> {
    return this.serialize(async () => {
      const archived = this.archivedItem(id)
      if (archived?.kind === 'decision' && archived.archivedReason === 'done') return archived
      const before = this.decision(id)
      const label = this.label(before)
      const consequence = { status, text, at: this.options.now() }
      const latest = before.answers.at(-1)
      if (latest?.cancel !== undefined && latest.cancel.kind !== 'too_late') {
        if (latest.cancel.kind !== 'stop' || status !== 'done') {
          throw new DecisionsError(`${label}: the answer was cancelled. Do not act on it.`, 'DECISIONS_ANSWER_CANCELLED')
        }
        const tooLate = this.withAnswer(before, { ...latest, cancel: { ...latest.cancel, kind: 'too_late' } })
        return await this.saveDecision(before, { ...tooLate, state: 'answered', consequence }, this.stamp('done', 'thread', text))
      }
      if (before.state !== 'answered') {
        throw new DecisionsError(`${label} has no answer to act on: it is ${before.state}.`, 'DECISIONS_NOT_OPEN')
      }
      return await this.saveDecision(before, { ...before, consequence }, this.stamp(status, 'thread', text))
    })
  }

  /**
   * Close a decision without an answer.
   * @param id - the decision to end without an answer.
   * @param reason - why.
   * @param note - one sentence from the thread.
   * @returns the closed decision.
   */
  closeDecision(id: DecisionItemId, reason: CloseReason, note: string): Promise<DecisionRecord> {
    return this.serialize(async () => {
      const archived = this.archivedItem(id)
      if (archived?.kind === 'decision' && archived.archivedReason === 'closed') return archived
      const before = this.open(id)
      const next = { ...before, state: 'closed' as const, closeReason: reason, stateNote: note, closedAt: this.options.now() }
      return await this.saveDecision(before, next, this.stamp('closed', 'thread', `${reason}: ${note}`))
    })
  }

  /**
   * Open an answered or closed decision again.
   * @param id - an answered or closed decision.
   * @param note - one sentence from the thread.
   * @returns the decision, open again.
   */
  reopenDecision(id: DecisionItemId, note: string): Promise<DecisionRecord> {
    return this.serialize(async () => {
      const before = this.decision(id)
      const label = this.label(before)
      if (before.state === 'dropped') throw new DecisionsError(`${label} was dropped. Nothing recorded.`, 'DECISIONS_DROPPED')
      if (before.state === 'open') throw new DecisionsError(`${label} is already open.`, 'DECISIONS_NOT_OPEN')
      const next = { ...without(before, 'closeReason', 'closedAt', 'consequence'), state: 'open' as const, stateNote: note }
      return await this.saveDecision(before, next, this.stamp('reopened', 'thread', note))
    })
  }

  /**
   * Record a new question of the user's as a family.
   * @param sessionId - the owning thread.
   * @param input - the question.
   * @returns the new family; its entry 0 is the question.
   */
  askQuestion(sessionId: SessionId, input: QuestionInput): Promise<QaFamilyRecord> {
    return this.serialize(async () => {
      const number = await this.takeNumber(sessionId, 'qa')
      const now = this.options.now()
      return await this.putItem<QaFamilyRecord>({
        kind: 'qa',
        id: brandString<DecisionItemId>(`dui_${hex()}`),
        sessionId,
        number,
        entries: [this.entryFrom(0, input)],
        ...input.about === undefined ? {} : { about: input.about },
        state: 'live',
        links: input.origin === undefined ? {} : { origin: input.origin },
        raisedAt: now,
        updatedAt: now,
        history: [this.stamp('raised', 'user')],
      })
    })
  }

  /**
   * Record a follow-up question under a decision or a family.
   * @param id - a decision or a question family that is not dropped.
   * @param input - the follow-up question.
   * @returns the item and the new entry.
   */
  addFollowUp(id: DecisionItemId, input: QuestionInput): Promise<{ item: Conversation; entry: QaEntry }> {
    return this.serialize(async () => {
      const before = this.conversation(id)
      if (before.state === 'dropped') throw this.dropped(this.label(before))
      const entries = entriesOf(before)
      const entry = this.entryFrom(Math.max(0, ...entries.map(existing => existing.index)) + 1, input)
      const stamp = this.stamp('follow_up_asked', 'user', this.label(before, entry.index))
      return { item: await this.saveEntries(before, [...entries, entry], stamp), entry }
    })
  }

  /**
   * Answer one question, or record which thread is working on its answer.
   * @param id - the decision or family holding the entry.
   * @param entryIndex - the entry.
   * @param input - the answer, or the thread working on it.
   * @returns the item.
   */
  answerEntry(
    id: DecisionItemId,
    entryIndex: number,
    input: { answer?: string; answerImages?: readonly AttachedImage[]; dispatchedTo?: string; summary?: string },
  ): Promise<Conversation> {
    return this.serialize(async () => {
      const before = this.conversation(id)
      const entry = this.entry(before, entryIndex)
      const label = this.label(before, entryIndex)
      if (before.state === 'dropped' || entry.dropped !== undefined) throw this.dropped(label)
      if (entryIndex !== 0 && entry.archivedAt !== undefined) throw new DecisionsError(archiveMutationSentence(label, 'user'), 'DECISIONS_ARCHIVED')
      const summary = input.summary === undefined ? undefined : normalizeSummaryText(input.summary)
      const summaryPatch = summary === undefined ? {} : { summary }
      const hasAnswerImages = (input.answerImages?.length ?? 0) > 0
      if (input.answer !== undefined || hasAnswerImages) {
        const answered: QaEntry = {
          ...without(entry, 'dispatchedTo', 'answerImages', 'archivedAt'),
          ...summaryPatch,
          answer: input.answer ?? '',
          ...hasAnswerImages ? { answerImages: [...input.answerImages!] } : {},
          answeredAt: this.options.now(),
        }
        return await this.saveEntries(before, this.withEntry(before, answered), this.stamp('follow_up_answered', 'thread', label))
      }
      if (input.dispatchedTo === undefined) throw new DecisionsError('Give answer or dispatched_to.', 'DECISIONS_INVALID_CONTENT')
      const dispatched = { ...entry, ...summaryPatch, dispatchedTo: input.dispatchedTo }
      return await this.saveEntries(before, this.withEntry(before, dispatched), this.stamp('follow_up_dispatched', 'thread', label))
    })
  }

  /**
   * Store how far a question's message has travelled.
   * @param id - the decision or family holding the entry.
   * @param entryIndex - the entry.
   * @param delivery - the question's new delivery state.
   * @returns the item.
   */
  setEntryDelivery(id: DecisionItemId, entryIndex: number, delivery: Delivery): Promise<Conversation> {
    return this.serialize(async () => {
      const before = this.readableConversation(id)
      return await this.saveEntries(before, this.withEntry(before, { ...this.entry(before, entryIndex), delivery }))
    })
  }

  /** Explicitly archive one live item for the user. */
  archive(id: DecisionItemId): Promise<ArchivedItemRecord> {
    return this.serialize(async () => {
      const archived = this.archivedItem(id)
      if (archived !== undefined) return archived
      const before = this.known(id)
      return await this.moveToArchive(before, 'user', this.options.now())
    })
  }

  /** At index zero, archive only the answer revision the user saw. */
  archiveEntry(id: DecisionItemId, entryIndex: number, answeredAt?: Instant): Promise<Conversation> {
    return this.serialize(async () => {
      const before = this.conversation(id)
      if (!Number.isSafeInteger(entryIndex) || entryIndex < 0 || (entryIndex === 0 && before.kind !== 'qa')) {
        throw new DecisionsError('Give a follow-up index or 0 for a root answer.', 'DECISIONS_INVALID_CONTENT')
      }
      if (before.state === 'dropped') throw this.dropped(this.label(before))
      const entry = this.entry(before, entryIndex)
      if (entry.dropped !== undefined) throw this.dropped(this.label(before, entryIndex))
      if (entryIndex === 0 && (entry.answer === undefined || entry.answeredAt !== answeredAt)) {
        throw new DecisionsError('Review the current answer before archiving it.', 'DECISIONS_INVALID_CONTENT')
      }
      if (entry.archivedAt !== undefined) return before
      return await this.saveEntries(before, this.withEntry(before, { ...entry, archivedAt: this.options.now() }))
    })
  }

  /** Restore only the root answer (archived or dropped), never an archived family with the same id. */
  restoreAnswer(id: DecisionItemId): Promise<Conversation> {
    return this.serialize(async () => {
      const before = this.conversation(id)
      const root = this.entry(before, 0)
      if (root.archivedAt === undefined && root.dropped === undefined) return before
      const cleared = root.archivedAt !== undefined ? without(root, 'archivedAt') : without(root, 'dropped')
      return await this.saveEntries(before, this.withEntry(before, cleared))
    })
  }

  /**
   * Drop an item or one follow-up. A state change, never a deletion; dropping what is already dropped changes nothing.
   * @param id - a decision or a question family.
   * @param by - who dropped it; a user's drop leaves a notice for the thread.
   * @param entryIndex - one follow-up; omitted or 0 for the whole item.
   * @param said - the user's words and their time, kept on the drop's history entry.
   * @returns the item.
   */
  /** Drop only the root answer of a Q&A family, auto-dropping the family once no live follow-ups remain. */
  dropAnswer(id: DecisionItemId, by: Actor, entryIndex?: number, said?: DropSaid): Promise<ItemRecord> {
    return this.serialize(async () => {
      const archived = this.archivedItem(id)
      if (archived !== undefined) return archived
      const before = this.conversation(id)
      if (before.kind !== 'qa' || (entryIndex !== undefined && entryIndex !== 0)) {
        throw new DecisionsError('answerOnly applies only to a Q&A root answer.', 'DECISIONS_INVALID_CONTENT')
      }
      const at = said?.at ?? this.options.now()
      const root = this.entry(before, 0)
      if (root.dropped !== undefined) return before
      if (root.answer === undefined) {
        throw new DecisionsError('Cannot drop an unanswered root question.', 'DECISIONS_INVALID_CONTENT')
      }
      const updatedEntries = this.withEntry(before, { ...root, dropped: { at, by } })
      const allFollowUpsGone = updatedEntries.every(entry => entry.index === 0 || entry.dropped !== undefined || entry.archivedAt !== undefined)
      if (allFollowUpsGone) {
        const stamp = { ...this.stamp('dropped', by, said?.words), at }
        const stored = await this.saveFamily({ ...before, entries: updatedEntries, state: 'dropped' }, stamp)
        await this.notice(before.sessionId, by, 'dropped', this.labels(before))
        return stored
      }
      const label = this.label(before, 0)
      const stamp = { ...this.stamp('dropped', by, said?.words ?? `${label} answer`), at }
      const stored = await this.saveEntries(before, updatedEntries, stamp)
      await this.notice(before.sessionId, by, 'dropped', [label])
      return stored
    })
  }

  /**
   * Drop an item or one follow-up. A state change, never a deletion; dropping what is already dropped changes nothing.
   * @param id - a decision or a question family.
   * @param by - who dropped it; a user's drop leaves a notice for the thread.
   * @param entryIndex - one follow-up; omitted or 0 for the whole item.
   * @param said - the user's words and their time, kept on the drop's history entry.
   * @returns the item.
   */
  drop(id: DecisionItemId, by: Actor, entryIndex?: number, said?: DropSaid): Promise<ItemRecord> {
    return this.serialize(async () => {
      const archived = this.archivedItem(id)
      if (archived !== undefined) return archived
      const before = this.conversation(id)
      const at = said?.at ?? this.options.now()
      if (entryIndex !== undefined && entryIndex !== 0) {
        const entry = this.entry(before, entryIndex)
        if (entry.dropped !== undefined || entry.archivedAt !== undefined) return before
        const label = this.label(before, entryIndex)
        const updatedEntries = this.withEntry(before, { ...entry, dropped: { at, by } })
        if (before.kind === 'qa') {
          const root = this.entry(before, 0)
          const allFollowUpsGone = updatedEntries.every(item => item.index === 0 || item.dropped !== undefined || item.archivedAt !== undefined)
          if ((root.dropped !== undefined || root.archivedAt !== undefined) && allFollowUpsGone) {
            const stamp = { ...this.stamp('dropped', by, said?.words ?? label), at }
            const stored = await this.saveFamily({ ...before, entries: updatedEntries, state: 'dropped' }, stamp)
            await this.notice(before.sessionId, by, 'dropped', this.labels(before))
            return stored
          }
        }
        const stamp = { ...this.stamp('dropped', by, said?.words ?? label), at, entryIndex }
        const stored = await this.saveEntries(before, updatedEntries, stamp)
        await this.notice(before.sessionId, by, 'dropped', [label])
        return stored
      }
      if (before.state === 'dropped') return before
      const stamp = { ...this.stamp('dropped', by, said?.words), at }
      const stored = before.kind === 'decision'
        ? await this.saveDecision(before, { ...before, state: 'dropped', droppedFrom: before.state }, stamp)
        : await this.saveFamily({ ...before, state: 'dropped' }, stamp)
      await this.notice(before.sessionId, by, 'dropped', this.labels(before))
      return stored
    })
  }

  /**
   * Restore a dropped item or follow-up; restoring what is not dropped changes nothing.
   * @param id - a decision or a question family.
   * @param by - who restored it.
   * @param entryIndex - one follow-up; omitted or 0 for the whole item.
   * @returns the item; a decision returns to the state it was dropped from.
   */
  restore(id: DecisionItemId, by: Actor, entryIndex?: number): Promise<ItemRecord> {
    return this.serialize(async () => {
      const archived = this.archivedItem(id)
      if (archived !== undefined) {
        if (entryIndex !== undefined && entryIndex !== 0) {
          throw new DecisionsError('Restore the archived item itself, not one of its follow-ups.', 'DECISIONS_INVALID_CONTENT')
        }
        const previousLive = this.item(id)
        const stored = this.restoreArchived(archived, by)
        await this.writeItem(stored)
        try {
          await this.domain.table('archive').delete(id)
        } catch (error: unknown) {
          try {
            if (previousLive !== undefined) await this.domain.table('items').put(id, previousLive)
            else await this.domain.table('items').delete(id)
          } catch (rollbackError: unknown) {
            this.archiveOnly.add(id)
            for (const listener of this.listeners) listener({ archivedItem: archived })
            throw new DecisionsError(
              `${this.label(archived)} could not be restored, and the live copy could not be undone. It will be treated as archived.`,
              'DECISIONS_ARCHIVE_FAILED', { cause: rollbackError },
            )
          }
          throw error
        }
        for (const listener of this.listeners) listener({ item: stored })
        if (stored.kind !== 'log') await this.notice(stored.sessionId, by, 'restored', this.labels(stored))
        return stored
      }
      const before = this.conversation(id)
      if (entryIndex !== undefined && entryIndex !== 0) {
        const entry = this.entry(before, entryIndex)
        if (entry.archivedAt !== undefined) {
          const label = this.label(before, entryIndex)
          const stored = await this.saveEntries(before, this.withEntry(before, without(entry, 'archivedAt')))
          await this.notice(before.sessionId, by, 'restored', [label])
          return stored
        }
        if (entry.dropped === undefined) return before
        const label = this.label(before, entryIndex)
        const stored = await this.saveEntries(before, this.withEntry(before, without(entry, 'dropped')), this.stamp('restored', by, label))
        await this.notice(before.sessionId, by, 'restored', [label])
        return stored
      }
      if (before.state !== 'dropped') return before
      let stored: Conversation
      if (before.kind === 'decision') {
        const state = before.droppedFrom ?? 'open'
        stored = await this.saveDecision(before, { ...without(before, 'droppedFrom'), state }, this.stamp('restored', by))
      } else {
        stored = await this.saveFamily({ ...before, state: 'live' }, this.stamp('restored', by))
      }
      await this.notice(before.sessionId, by, 'restored', this.labels(stored))
      return stored
    })
  }

  /**
   * Log a call the thread made or an instruction the user gave.
   * @param sessionId - the owning thread.
   * @param input - the call or instruction.
   * @returns the new log entry.
   */
  log(sessionId: SessionId, input: LogInput): Promise<LogEntryRecord> {
    return this.serialize(async () => {
      const number = await this.takeNumber(sessionId, 'log')
      const now = this.options.now()
      return await this.putItem<LogEntryRecord>({
        kind: 'log',
        id: brandString<DecisionItemId>(`dui_${hex()}`),
        sessionId,
        number,
        entryKind: input.entryKind,
        title: input.title,
        text: input.text,
        ...input.reason === undefined ? {} : { reason: input.reason },
        at: input.at ?? now,
        ...input.replaces === undefined ? {} : { replaces: input.replaces },
        loggedAt: now,
      })
    })
  }

  /**
   * Return and clear what the user did since the thread's last tool call.
   * @param sessionId - the thread.
   * @returns the notices, oldest first.
   */
  takeNotices(sessionId: SessionId): Promise<readonly ThreadNotice[]> {
    return this.serialize(async () => {
      const thread = this.threadOrDefault(sessionId)
      if (thread.notices.length === 0) return []
      await this.putThread({ ...thread, notices: [] })
      return thread.notices
    })
  }

  /**
   * Leave a notice of something the user did in a view, for the thread's next tool result.
   * @param sessionId - the thread.
   * @param notice - what the user did; the store stamps the time.
   * @returns once stored.
   */
  tell(sessionId: SessionId, notice: Omit<ThreadNotice, 'at'>): Promise<void> {
    return this.serialize(async () => {
      const thread = this.threadOrDefault(sessionId)
      await this.putThread({ ...thread, notices: [...thread.notices, { at: this.options.now(), ...notice }] })
    })
  }

  /**
   * Take back the notice of an answer the thread was never told about.
   * @param sessionId - the thread.
   * @param answerId - the answer the user undid before the thread read it.
   * @returns whether an untaken `answered` notice was removed; `false` when a tool result already carried it.
   */
  untell(sessionId: SessionId, answerId: DecisionAnswerId): Promise<boolean> {
    return this.serialize(async () => {
      const thread = this.threadOrDefault(sessionId)
      const notices = thread.notices.filter(notice => notice.what !== 'answered' || notice.answerId !== answerId)
      if (notices.length === thread.notices.length) return false
      await this.putThread({ ...thread, notices })
      return true
    })
  }

  /**
   * Record that the user opened the thread's Q&A view now.
   * @param sessionId - the thread.
   * @returns once stored.
   */
  markQaSeen(sessionId: SessionId): Promise<void> {
    return this.serialize(async () => {
      await this.putThread({ ...this.threadOrDefault(sessionId), qaSeenAt: this.options.now() })
    })
  }

  /**
   * Create a thread's items with the numbers its files used.
   * @param request - the export of the thread's files; validated whole before anything is written.
   * @returns what was imported, or why it was refused.
   */
  importThread(request: ImportRequest): Promise<ImportResult> {
    return this.serialize(async () => {
      const prior = this.thread(request.sessionId)
      const existing = this.readableItems(request.sessionId)
      if (prior?.legacy !== undefined || existing.length > 0) {
        return {
          outcome: 'refused' as const,
          labels: [],
          problems: [prior?.legacy === undefined ? 'This thread already holds items.' : 'This thread was imported before.'],
        }
      }
      const problems = validateImport(request, existing)
      if (problems.length > 0) return { outcome: 'refused' as const, labels: [], problems }
      const letters: ThreadRecord['letters'] = { ...DEFAULT_LETTERS, ...request.letters }
      const labels = [
        ...request.decisions.map(item => formatLabel(letters.decision, item.number)),
        ...request.questions.map(item => formatLabel(letters.qa, item.number)),
      ]
      if (request.dryRun === true) return { outcome: 'dry_run' as const, labels, problems: [] }
      const now = this.options.now()
      const imported = this.importedRecords(request, now)
      try {
        await this.putThread({
          ...prior ?? { sessionId: request.sessionId, enabled: false, notices: [] },
          letters,
          next: request.next,
          // The user read the imported answers in the old files.
          qaSeenAt: now,
          legacy: { ...request.legacy, migratedAt: importedInstant(request.legacy.migratedAt, now) },
        })
        for (const record of imported) await this.putItem(record)
      } catch (error) {
        for (const record of imported) {
          await this.domain.table('items').delete(record.id)
          for (const listener of this.listeners) listener({ removedItem: record })
        }
        if (prior === undefined) await this.domain.table('threads').delete(request.sessionId)
        else await this.domain.table('threads').put(prior.sessionId, prior)
        throw error
      }
      return { outcome: 'imported' as const, labels, problems: [] }
    })
  }

  private importedRecords(request: ImportRequest, now: Instant): readonly ItemRecord[] {
    const at = (given: Instant | undefined): Instant => importedInstant(given, now)
    const entry = (given: ImportedEntry): QaEntry => {
      const cleanQuestion = normalizeSummaryText(given.question)
      const summary = given.summary !== undefined
        ? normalizeSummaryText(given.summary)
        : cleanQuestion !== '' && summaryWordCount(cleanQuestion) <= MAX_SUMMARY_WORDS ? cleanQuestion : undefined
      return {
        index: given.index,
        question: given.question,
        ...summary === undefined ? {} : { summary },
        askedAt: at(given.askedAt),
        askedIn: 'import',
        ...given.answer === undefined
          ? given.dispatchedTo === undefined ? {} : { dispatchedTo: given.dispatchedTo }
          : { answer: given.answer, answeredAt: now },
        ...given.origin === undefined ? {} : { origin: given.origin },
      }
    }
    const imported: HistoryEntry = { at: now, by: 'host', what: 'imported' }
    const decisions: ItemRecord[] = request.decisions.map(decision => ({
      kind: 'decision' as const,
      id: brandString<DecisionItemId>(`dui_${hex()}`),
      sessionId: request.sessionId,
      number: decision.number,
      ...this.checked(decision),
      revision: 1,
      followUps: decision.followUps.map(entry),
      ...decision.waitingOn === undefined || decision.waitingOn === '' ? {} : { waitingOn: decision.waitingOn },
      state: 'open' as const,
      answers: [],
      ...decision.urgency === undefined ? {} : { urgency: decision.urgency },
      links: decision.origin === undefined ? {} : { origin: decision.origin },
      raisedAt: at(decision.raisedAt),
      updatedAt: now,
      history: [imported],
    }))
    const questions: ItemRecord[] = request.questions.map(question => ({
      kind: 'qa' as const,
      id: brandString<DecisionItemId>(`dui_${hex()}`),
      sessionId: request.sessionId,
      number: question.number,
      entries: question.entries.map(entry),
      ...question.about === undefined ? {} : { about: question.about },
      state: 'live' as const,
      links: question.origin === undefined ? {} : { origin: question.origin },
      raisedAt: at(question.entries[0]?.askedAt),
      updatedAt: now,
      history: [imported],
    }))
    return [...decisions, ...questions]
  }

  /**
   * Subscribe to stored changes, in write order.
   * @param listener - called after each stored change; it must not throw.
   * @returns the disposer.
   */
  onChange(listener: (change: StoreChange) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /**
   * Wait for the mutation chain.
   * @returns once every mutation started before the call has finished, whether it succeeded or not.
   */
  settled(): Promise<void> {
    return this.chain.then(() => undefined)
  }

  private serialize<T>(work: () => Promise<T>): Promise<T> {
    const run = this.chain.then(work)
    this.chain = run.catch(() => undefined)
    return run
  }

  private async putThread(record: ThreadRecord): Promise<ThreadRecord> {
    const stored = threadSchema.parse(record)
    await this.domain.table('threads').put(stored.sessionId, stored)
    for (const listener of this.listeners) listener({ thread: stored })
    return stored
  }

  private async writeItem<T extends ItemRecord>(record: T): Promise<T> {
    if (this.archiveOnly.has(record.id)) throw this.archiveOnlyRefusal(record)
    // A record that fails its schema would be moved aside at the next start; refuse it while the caller can still act.
    const checked = itemSchema.safeParse(record)
    if (!checked.success) {
      const issue = checked.error.issues.map(found => `${found.path.join('.')}: ${found.message}`).join('; ')
      throw new DecisionsError(`Nothing recorded: ${issue}.`, 'DECISIONS_INVALID_CONTENT')
    }
    await this.domain.table('items').put(record.id, record)
    return record
  }

  private async putItem<T extends ItemRecord>(record: T): Promise<T> {
    await this.writeItem(record)
    for (const listener of this.listeners) listener({ item: record })
    return record
  }

  private async writeArchived<T extends ItemRecord>(record: T & ArchiveFields): Promise<T & ArchiveFields> {
    const checked = archivedItemSchema.safeParse(record)
    if (!checked.success) {
      const issue = checked.error.issues.map(found => `${found.path.join('.')}: ${found.message}`).join('; ')
      throw new DecisionsError(`Nothing recorded: ${issue}.`, 'DECISIONS_INVALID_CONTENT')
    }
    await this.domain.table('archive').put(record.id, record)
    return record
  }

  private async moveToArchive<T extends ItemRecord>(record: T, reason: ArchiveFields['archivedReason'], at: Instant): Promise<T & ArchiveFields> {
    const archived = archivedCopy(record, reason, at)
    await this.writeArchived(archived)
    try {
      await this.domain.table('items').delete(record.id)
    } catch (error: unknown) {
      try {
        await this.domain.table('archive').delete(record.id)
      } catch (rollbackError: unknown) {
        this.archiveOnly.add(record.id)
        for (const listener of this.listeners) listener({ archivedItem: archived })
        throw new DecisionsError(
          `${this.label(record)} could not move to the archive, and the archive copy could not be undone. It will be treated as archived.`,
          'DECISIONS_ARCHIVE_FAILED', { cause: rollbackError },
        )
      }
      throw error
    }
    for (const listener of this.listeners) listener({ archivedItem: archived })
    return archived
  }

  private async takeNumber(sessionId: SessionId, kind: ItemKind): Promise<number> {
    const thread = this.threadOrDefault(sessionId)
    const number = thread.next[kind]
    await this.putThread({ ...thread, next: { ...thread.next, [kind]: number + 1 } })
    return number
  }

  private async saveDecision(before: DecisionRecord, next: DecisionRecord, ...added: HistoryEntry[]): Promise<DecisionRecord> {
    const stamped = { ...next, updatedAt: this.options.now(), history: [...this.retained(before), ...added] }
    if (isArchived(before)) {
      return await this.writeArchived({ ...stamped, archivedAt: before.archivedAt, archivedReason: before.archivedReason })
    }
    const reason = archiveReasonOf(stamped)
    if (reason !== undefined) return await this.moveToArchive(stamped, reason, this.options.now())
    return await this.putItem(stamped)
  }

  private async saveFamily(next: QaFamilyRecord, ...added: HistoryEntry[]): Promise<QaFamilyRecord> {
    const stamped = { ...next, updatedAt: this.options.now(), history: [...next.history, ...added] }
    if (isArchived(next)) {
      return await this.writeArchived({ ...stamped, archivedAt: next.archivedAt, archivedReason: next.archivedReason })
    }
    const reason = archiveReasonOf(stamped)
    if (reason !== undefined) return await this.moveToArchive(stamped, reason, this.options.now())
    return await this.putItem(stamped)
  }

  private async saveEntries(before: Conversation, entries: readonly QaEntry[], ...added: HistoryEntry[]): Promise<Conversation> {
    return before.kind === 'decision'
      ? await this.saveDecision(before, { ...before, followUps: entries }, ...added)
      : await this.saveFamily({ ...before, entries }, ...added)
  }

  private restoreArchived(archived: ArchivedItemRecord, by: Actor): ItemRecord {
    const before = liveCopy(archived)
    if (archived.archivedReason === 'dropped' && before.kind !== 'log' && before.state === 'dropped') {
      const stamp = this.stamp('restored', by)
      if (before.kind === 'decision') {
        return {
          ...without(before, 'droppedFrom'), state: before.droppedFrom ?? 'open', updatedAt: this.options.now(),
          history: [...this.retained(before), stamp],
        }
      }
      return { ...before, state: 'live', updatedAt: this.options.now(), history: [...before.history, stamp] }
    }
    if ((archived.archivedReason === 'done' || archived.archivedReason === 'closed') && before.kind === 'decision') {
      const note = 'Restored from the archive.'
      return {
        ...without(before, 'closeReason', 'closedAt', 'consequence'), state: 'open', stateNote: note,
        updatedAt: this.options.now(), history: [...this.retained(before), this.stamp('restored', by, note)],
      }
    }
    return before
  }

  private retained(item: DecisionRecord): readonly HistoryEntry[] {
    const settled = item.state === 'closed' || item.state === 'dropped'
      || (item.state === 'answered' && item.consequence?.status === 'done')
    const age = Date.parse(this.options.now()) - Date.parse(item.closedAt ?? item.updatedAt)
    const rewrites = item.history.filter(entry => entry.previous !== undefined)
    if (!settled || age <= this.options.historyRetentionDays * DAY_MS || rewrites.length <= 2) return item.history
    const kept = new Set([rewrites.at(0), rewrites.at(-1)])
    const trimmed = item.history.map(entry => kept.has(entry) || entry.previous === undefined ? entry : without(entry, 'previous'))
    return trimmed.some(entry => entry.what === 'history_trimmed') ? trimmed : [...trimmed, this.stamp('history_trimmed', 'host')]
  }

  private async supersede(replaced: readonly DecisionRecord[], by: DecisionRecord): Promise<void> {
    for (const before of replaced) {
      const next = {
        ...before,
        state: 'closed' as const,
        closeReason: 'superseded' as const,
        closedAt: this.options.now(),
        links: { ...before.links, supersededBy: by.number },
      }
      await this.saveDecision(before, next, this.stamp('closed', 'thread', `superseded by ${this.label(by)}`))
    }
  }

  private async notice(sessionId: SessionId, by: Actor, what: ThreadNotice['what'], labels: readonly string[]): Promise<void> {
    if (by !== 'user') return
    const thread = this.threadOrDefault(sessionId)
    const untaken = what === 'restored'
      ? thread.notices.findLast(notice => notice.what === 'dropped' && isDeepStrictEqual(notice.labels, labels))
      : undefined
    const notices = untaken === undefined
      ? [...thread.notices, { at: this.options.now(), what, labels }]
      : thread.notices.filter(notice => notice !== untaken)
    await this.putThread({ ...thread, notices })
  }

  private checked(content: DecisionContentInput): DecisionContent {
    const problems = validateDecisionContent(content)
    if (problems.length > 0) throw new DecisionsError(problems.join(' '), 'DECISIONS_INVALID_CONTENT')
    const cleanTitle = normalizeSummaryText(content.title)
    const summary = content.summary !== undefined
      ? normalizeSummaryText(content.summary)
      : summaryWordCount(cleanTitle) <= MAX_SUMMARY_WORDS ? cleanTitle : undefined
    return {
      title: content.title,
      ...summary === undefined ? {} : { summary },
      ...content.comment === undefined ? {} : { comment: content.comment },
      context: content.context,
      options: content.options.map((option, index) => ({
        letter: letterOf(index),
        text: option.text,
        ...option.draftReply === undefined ? {} : { draftReply: option.draftReply },
        ...option.irreversible === undefined ? {} : { irreversible: option.irreversible },
      })),
      recommendation: { option: content.recommendation.option.trim().toUpperCase(), reason: content.recommendation.reason },
    }
  }

  private replaced(sessionId: SessionId, labels: readonly string[] = [], self?: DecisionRecord): readonly DecisionRecord[] {
    const found = new Map<DecisionItemId, DecisionRecord>()
    for (const label of labels) {
      const resolved = this.resolve(sessionId, label)
      if (resolved === undefined || resolved.entryIndex !== undefined) {
        throw new DecisionsError(`${label} does not exist in this thread. List items with read_decisions.`, 'DECISIONS_UNKNOWN_LABEL')
      }
      const item = this.open(resolved.item.id)
      if (item.id === self?.id) throw new DecisionsError(`${this.label(item)} cannot replace itself.`, 'DECISIONS_INVALID_CONTENT')
      found.set(item.id, item)
    }
    return [...found.values()]
  }

  private known(id: DecisionItemId): ItemRecord {
    const item = this.item(id)
    if (item !== undefined) return item
    const archived = this.archivedItem(id)
    if (archived !== undefined) throw this.archivedRefusal(archived)
    throw new DecisionsError(`No item has the id ${id}.`, 'DECISIONS_UNKNOWN_LABEL')
  }

  private readableKnown(id: DecisionItemId): ItemRecord | ArchivedItemRecord {
    const item = this.readableItem(id)
    if (item === undefined) throw new DecisionsError(`No item has the id ${id}.`, 'DECISIONS_UNKNOWN_LABEL')
    return item
  }

  private decision(id: DecisionItemId): DecisionRecord {
    const item = this.known(id)
    if (item.kind !== 'decision') throw new DecisionsError(`${this.label(item)} is not a decision.`, 'DECISIONS_UNKNOWN_LABEL')
    return item
  }

  private readableDecision(id: DecisionItemId): DecisionRecord {
    const item = this.readableKnown(id)
    if (item.kind !== 'decision') throw new DecisionsError(`${this.label(item)} is not a decision.`, 'DECISIONS_UNKNOWN_LABEL')
    return item
  }

  private open(id: DecisionItemId): DecisionRecord {
    const item = this.decision(id)
    if (item.state !== 'open') {
      throw new DecisionsError(`${this.label(item)} is not open: it is ${item.state}. Read it with read_decisions.`, 'DECISIONS_NOT_OPEN')
    }
    return item
  }

  private conversation(id: DecisionItemId): Conversation {
    const item = this.known(id)
    if (item.kind === 'log') {
      throw new DecisionsError(`${this.label(item)} is a logged call, not a decision or a question.`, 'DECISIONS_UNKNOWN_LABEL')
    }
    return item
  }

  private readableConversation(id: DecisionItemId): Conversation {
    const item = this.readableKnown(id)
    if (item.kind === 'log') {
      throw new DecisionsError(`${this.label(item)} is a logged call, not a decision or a question.`, 'DECISIONS_UNKNOWN_LABEL')
    }
    return item
  }

  private entry(item: Conversation, entryIndex: number): QaEntry {
    const entry = entriesOf(item).find(candidate => candidate.index === entryIndex)
    if (entry === undefined) {
      const label = this.label(item, entryIndex)
      throw new DecisionsError(`${label} does not exist in this thread. List items with read_decisions.`, 'DECISIONS_UNKNOWN_LABEL')
    }
    return entry
  }

  private answer(item: DecisionRecord, answerId: DecisionAnswerId): DecisionAnswer {
    const answer = item.answers.find(candidate => candidate.id === answerId)
    if (answer === undefined) {
      throw new DecisionsError(`${this.label(item)} has no answer with the id ${answerId}.`, 'DECISIONS_UNKNOWN_LABEL')
    }
    return answer
  }

  private withAnswer(item: DecisionRecord, answer: DecisionAnswer): DecisionRecord {
    return { ...item, answers: item.answers.map(existing => existing.id === answer.id ? answer : existing) }
  }

  private withEntry(item: Conversation, entry: QaEntry): readonly QaEntry[] {
    return entriesOf(item).map(existing => existing.index === entry.index ? entry : existing)
  }

  private entryFrom(index: number, input: QuestionInput): QaEntry {
    const now = this.options.now()
    const cleanQuestion = normalizeSummaryText(input.question)
    const summary = input.summary !== undefined
      ? normalizeSummaryText(input.summary)
      : cleanQuestion === ''
        ? 'Image question'
        : summaryWordCount(cleanQuestion) <= MAX_SUMMARY_WORDS ? cleanQuestion : undefined
    const hasAnswerImages = (input.answerImages?.length ?? 0) > 0
    const outcome = input.answer !== undefined || hasAnswerImages
      ? {
        answer: input.answer ?? '',
        ...hasAnswerImages ? { answerImages: [...input.answerImages!] } : {},
        answeredAt: now,
      }
      : input.dispatchedTo === undefined ? {} : { dispatchedTo: input.dispatchedTo }
    return {
      index,
      question: input.question,
      ...summary === undefined ? {} : { summary },
      ...input.images === undefined || input.images.length === 0 ? {} : { images: [...input.images] },
      askedAt: input.askedAt ?? now,
      askedIn: input.askedIn,
      ...outcome,
      ...index === 0 || input.origin === undefined ? {} : { origin: input.origin },
      ...input.delivery === undefined ? {} : { delivery: input.delivery },
    }
  }

  private dropped(label: string): DecisionsError {
    return new DecisionsError(`${label} was dropped. Nothing recorded.`, 'DECISIONS_DROPPED')
  }

  private archivedRefusal(item: ArchivedItemRecord): DecisionsError {
    if (this.archiveOnly.has(item.id)) return this.archiveOnlyRefusal(item)
    return new DecisionsError(
      archiveMutationSentence(this.label(item), item.archivedReason), 'DECISIONS_ARCHIVED',
    )
  }

  private archiveOnlyRefusal(item: ItemRecord): DecisionsError {
    const message = `${this.label(item)}: the archive change and its rollback both failed after a storage error. Restart the Host to reconcile this record before changing it again.`
    return new DecisionsError(message, 'DECISIONS_ARCHIVE_FAILED')
  }

  private label(item: ItemRecord, entryIndex?: number): string {
    return formatLabel(this.threadOrDefault(item.sessionId).letters[item.kind], item.number, entryIndex)
  }

  private labels(item: Conversation): readonly string[] {
    if (item.kind === 'decision') return [this.label(item)]
    return item.entries.filter(entry => entry.index === 0 || (entry.dropped === undefined && entry.archivedAt === undefined)).map(entry => this.label(item, entry.index))
  }

  private stamp(what: HistoryEntry['what'], by: Actor, note?: string): HistoryEntry {
    return { at: this.options.now(), by, what, ...note === undefined || note === '' ? {} : { note } }
  }
}
