import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { Domain } from '@deepseek-ai/dsh-storage-domain';
import { type decisionsDomain } from './spec.ts';
import type { Actor, ArchiveCountRequest, ArchiveCounts, ArchiveListRequest, ArchiveListView, ArchivedItemRecord, AttachedImage, CloseReason, DecisionAnswer, DecisionAnswerId, DecisionContent, DecisionItemId, DecisionOption, DecisionRecord, Delivery, GivenIn, ImportRequest, ImportResult, Instant, ItemLinks, ItemRecord, LogEntryRecord, QaEntry, QaFamilyRecord, ThreadNotice, ThreadRecord } from './types.ts';
/** Decision content as a thread gives it: the store letters the options. */
export interface DecisionContentInput extends Omit<DecisionContent, 'options'> {
    readonly options: readonly Omit<DecisionOption, 'letter'>[];
}
/** What a raise or a rewrite sets beside the content. */
export interface DecisionExtraInput {
    /** An empty string clears it. */
    readonly waitingOn?: string;
    readonly urgency?: NonNullable<DecisionRecord['urgency']>;
    /** Labels of open decisions of the same thread that close as superseded. */
    readonly replaces?: readonly string[];
    readonly origin?: NonNullable<ItemLinks['origin']>;
}
/** One answer to record. */
export interface AnswerInput {
    readonly words: string;
    readonly images?: readonly AttachedImage[];
    readonly options: readonly string[];
    /** The revision the answer was given against; when given and stale, the answer is refused. */
    readonly revision?: number;
    readonly givenIn: GivenIn;
    readonly relayedFrom?: string;
    /** When the user gave it; defaults to now. */
    readonly at?: Instant;
    readonly delivery?: Delivery;
    /** Accept the answer on an answered decision the thread has not started acting on; the earlier answer stays in `answers`. */
    readonly correction?: boolean;
}
/** What the user said when a thread records a drop typed in chat. */
export interface DropSaid {
    /** The user's message verbatim. */
    readonly words: string;
    /** When the user sent it; defaults to now. */
    readonly at?: Instant;
}
/** One question to record: a new family, or a follow-up under an item. */
export interface QuestionInput {
    readonly question: string;
    readonly summary?: string;
    readonly images?: readonly AttachedImage[];
    /** When the user asked; defaults to now. */
    readonly askedAt?: Instant;
    readonly askedIn: GivenIn;
    readonly answer?: string;
    readonly answerImages?: readonly AttachedImage[];
    readonly dispatchedTo?: string;
    /** Only for a new family. */
    readonly about?: string;
    /** Where the question was relayed from: kept on a new family's links, or on the follow-up itself. */
    readonly origin?: NonNullable<ItemLinks['origin']>;
    readonly delivery?: Delivery;
}
/** One call or instruction to log. */
export interface LogInput {
    readonly entryKind: LogEntryRecord['entryKind'];
    readonly title: string;
    readonly text: string;
    readonly reason?: string;
    /** When the call was made or the instruction given; defaults to now. */
    readonly at?: Instant;
    /** Number of the earlier log entry this one replaces. */
    readonly replaces?: number;
}
/** One stored change, as `onChange` listeners receive it. */
export interface StoreChange {
    readonly thread?: ThreadRecord;
    readonly item?: ItemRecord;
    readonly archivedItem?: ArchivedItemRecord;
    readonly removedItem?: ItemRecord;
}
/** Construction options of {@link DecisionStore}. */
export interface DecisionStoreOptions {
    readonly historyRetentionDays: number;
    readonly now: () => Instant;
    /** Record an archive conflict that could be recovered without losing either version. */
    readonly log?: (message: string) => void;
}
type Conversation = DecisionRecord | QaFamilyRecord;
/**
 * Items and thread records over the `decisions` storage domain. Every mutation runs on one promise chain, assigns
 * numbers that are never reused, and throws `DecisionsError` when refused.
 */
export declare class DecisionStore {
    protected readonly domain: Domain<typeof decisionsDomain>;
    protected readonly options: DecisionStoreOptions;
    private chain;
    private readonly listeners;
    private readonly archiveOnly;
    /**
     * @param domain - the opened `decisions` domain; the caller closes it.
     * @param options - retention and the clock.
     */
    constructor(domain: Domain<typeof decisionsDomain>, options: DecisionStoreOptions);
    /** Convert existing finished records and repair archive-first moves before the store serves readers. */
    migrate(): Promise<void>;
    /**
     * Read one thread's record.
     * @param sessionId - the thread.
     * @returns its record, or `undefined` when the thread has none.
     */
    thread(sessionId: SessionId): ThreadRecord | undefined;
    /**
     * Read one thread's record, or the record its first mutation would create.
     * @param sessionId - the thread.
     * @returns the stored record; without one, an unstored record with the default letters and counters above every stored item.
     */
    threadOrDefault(sessionId: SessionId): ThreadRecord;
    /**
     * List the thread records.
     * @returns every thread record.
     */
    threads(): readonly ThreadRecord[];
    /**
     * List every thread's items.
     * @returns every stored item, by thread and, within a thread, in number order per kind.
     */
    allItems(): readonly ItemRecord[];
    /** List every archived item in thread and number order. */
    allArchived(): readonly ArchivedItemRecord[];
    /** List both live and archived records, with the archive copy winning any duplicate. */
    allReadableItems(): readonly (ItemRecord | ArchivedItemRecord)[];
    /**
     * List one thread's items.
     * @param sessionId - the thread.
     * @returns its items, in number order per kind.
     */
    items(sessionId: SessionId): readonly ItemRecord[];
    /** List one thread's live and archived items. */
    readableItems(sessionId: SessionId): readonly (ItemRecord | ArchivedItemRecord)[];
    private archiveRows;
    /** Read one archive page. */
    archiveList(request: ArchiveListRequest): ArchiveListView;
    /** Count archived records by kind, with the same filters as the archive list. */
    archiveCount(request: ArchiveCountRequest): ArchiveCounts;
    /**
     * Read one item.
     * @param id - store key of the item.
     * @returns the live item, or `undefined` when no live item has that key.
     */
    item(id: DecisionItemId): ItemRecord | undefined;
    /** Read only the archive copy of one item. */
    archivedItem(id: DecisionItemId): ArchivedItemRecord | undefined;
    /** Read one item from either table, resolving any interrupted move to its archive copy. */
    readableItem(id: DecisionItemId): ItemRecord | ArchivedItemRecord | undefined;
    /**
     * Resolve `D12`, `D12.2`, `Q3`, `Q3.1`, `S14` in one thread.
     * @param sessionId - the thread whose letters and numbers apply.
     * @param label - the label, in either case.
     * @returns the item and, for a follow-up label, the entry index; `undefined` when nothing has that label.
     */
    resolve(sessionId: SessionId, label: string): {
        item: ItemRecord;
        entryIndex?: number;
    } | undefined;
    /**
     * Find decisions the user already ruled on under the same title.
     * @param sessionId - the thread.
     * @param title - the title of the decision being raised.
     * @returns the thread's answered or dropped decisions whose title is equal after trimming and case folding.
     */
    findSameTitle(sessionId: SessionId, title: string): readonly DecisionRecord[];
    /**
     * Declare the tools to a thread; creates the thread record when absent. Idempotent.
     * @param sessionId - the thread.
     * @param by - what switched it on.
     * @returns the thread record.
     */
    enable(sessionId: SessionId, by: 'skill' | 'view'): Promise<ThreadRecord>;
    /**
     * Raise a decision; the store takes the next number and letters the options.
     * @param sessionId - the owning thread.
     * @param content - validated before anything is written.
     * @param extra - fields beside the content.
     * @returns the new open decision at revision 1.
     */
    raiseDecision(sessionId: SessionId, content: DecisionContentInput, extra: DecisionExtraInput): Promise<DecisionRecord>;
    /**
     * Rewrite an open decision, keeping what the rewrite replaced in its history.
     * @param id - an open decision.
     * @param patch - content fields to replace; the rest are kept.
     * @param extra - fields beside the content.
     * @returns the decision; its revision is raised only when a content field changed.
     */
    rewriteDecision(id: DecisionItemId, patch: Partial<DecisionContentInput>, extra: DecisionExtraInput): Promise<DecisionRecord>;
    /**
     * Record the user's answer to an open decision, or with `correction` a new answer to an answered one.
     * @param id - an open decision; with `correction`, also an answered one without a recorded consequence.
     * @param input - the answer.
     * @returns the answered decision and the recorded answer, the last of its `answers`.
     */
    recordAnswer(id: DecisionItemId, input: AnswerInput): Promise<{
        item: DecisionRecord;
        answer: DecisionAnswer;
    }>;
    /**
     * Store how far an answer's message has travelled.
     * @param id - the decision.
     * @param answerId - one of its answers.
     * @param delivery - the answer's new delivery state.
     * @returns the decision.
     */
    setAnswerDelivery(id: DecisionItemId, answerId: DecisionAnswerId, delivery: Delivery): Promise<DecisionRecord>;
    /**
     * Mark an answer as cancelled, or store how far the stop order of an answer cancelled earlier has travelled.
     * @param id - the decision.
     * @param answerId - the answer to cancel.
     * @param cancel - how it was cancelled.
     * @returns the decision, open again for `undone` and `stop`.
     */
    cancelAnswer(id: DecisionItemId, answerId: DecisionAnswerId, cancel: NonNullable<DecisionAnswer['cancel']>): Promise<DecisionRecord>;
    /**
     * Record what the thread is doing or did about the latest answer.
     * @param id - an answered decision.
     * @param status - `acting` before a step that cannot be undone, `done` when nothing more is owed.
     * @param text - what the thread is doing or did.
     * @returns the decision.
     */
    setConsequence(id: DecisionItemId, status: 'acting' | 'done', text: string): Promise<DecisionRecord>;
    /**
     * Close a decision without an answer.
     * @param id - the decision to end without an answer.
     * @param reason - why.
     * @param note - one sentence from the thread.
     * @returns the closed decision.
     */
    closeDecision(id: DecisionItemId, reason: CloseReason, note: string): Promise<DecisionRecord>;
    /**
     * Open an answered or closed decision again.
     * @param id - an answered or closed decision.
     * @param note - one sentence from the thread.
     * @returns the decision, open again.
     */
    reopenDecision(id: DecisionItemId, note: string): Promise<DecisionRecord>;
    /**
     * Record a new question of the user's as a family.
     * @param sessionId - the owning thread.
     * @param input - the question.
     * @returns the new family; its entry 0 is the question.
     */
    askQuestion(sessionId: SessionId, input: QuestionInput): Promise<QaFamilyRecord>;
    /**
     * Record a follow-up question under a decision or a family.
     * @param id - a decision or a question family that is not dropped.
     * @param input - the follow-up question.
     * @returns the item and the new entry.
     */
    addFollowUp(id: DecisionItemId, input: QuestionInput): Promise<{
        item: Conversation;
        entry: QaEntry;
    }>;
    /**
     * Answer one question, or record which thread is working on its answer.
     * @param id - the decision or family holding the entry.
     * @param entryIndex - the entry.
     * @param input - the answer, or the thread working on it.
     * @returns the item.
     */
    answerEntry(id: DecisionItemId, entryIndex: number, input: {
        answer?: string;
        answerImages?: readonly AttachedImage[];
        dispatchedTo?: string;
        summary?: string;
    }): Promise<Conversation>;
    /**
     * Store how far a question's message has travelled.
     * @param id - the decision or family holding the entry.
     * @param entryIndex - the entry.
     * @param delivery - the question's new delivery state.
     * @returns the item.
     */
    setEntryDelivery(id: DecisionItemId, entryIndex: number, delivery: Delivery): Promise<Conversation>;
    /** Explicitly archive one live item for the user. */
    archive(id: DecisionItemId): Promise<ArchivedItemRecord>;
    /** At index zero, archive only the answer revision the user saw. */
    archiveEntry(id: DecisionItemId, entryIndex: number, answeredAt?: Instant): Promise<Conversation>;
    /** Restore only the root answer (archived or dropped), never an archived family with the same id. */
    restoreAnswer(id: DecisionItemId): Promise<Conversation>;
    /**
     * Drop an item or one follow-up. A state change, never a deletion; dropping what is already dropped changes nothing.
     * @param id - a decision or a question family.
     * @param by - who dropped it; a user's drop leaves a notice for the thread.
     * @param entryIndex - one follow-up; omitted or 0 for the whole item.
     * @param said - the user's words and their time, kept on the drop's history entry.
     * @returns the item.
     */
    /** Drop only the root answer of a Q&A family, auto-dropping the family once no live follow-ups remain. */
    dropAnswer(id: DecisionItemId, by: Actor, entryIndex?: number, said?: DropSaid): Promise<ItemRecord>;
    /**
     * Drop an item or one follow-up. A state change, never a deletion; dropping what is already dropped changes nothing.
     * @param id - a decision or a question family.
     * @param by - who dropped it; a user's drop leaves a notice for the thread.
     * @param entryIndex - one follow-up; omitted or 0 for the whole item.
     * @param said - the user's words and their time, kept on the drop's history entry.
     * @returns the item.
     */
    drop(id: DecisionItemId, by: Actor, entryIndex?: number, said?: DropSaid): Promise<ItemRecord>;
    /**
     * Restore a dropped item or follow-up; restoring what is not dropped changes nothing.
     * @param id - a decision or a question family.
     * @param by - who restored it.
     * @param entryIndex - one follow-up; omitted or 0 for the whole item.
     * @returns the item; a decision returns to the state it was dropped from.
     */
    restore(id: DecisionItemId, by: Actor, entryIndex?: number): Promise<ItemRecord>;
    /**
     * Log a call the thread made or an instruction the user gave.
     * @param sessionId - the owning thread.
     * @param input - the call or instruction.
     * @returns the new log entry.
     */
    log(sessionId: SessionId, input: LogInput): Promise<LogEntryRecord>;
    /**
     * Return and clear what the user did since the thread's last tool call.
     * @param sessionId - the thread.
     * @returns the notices, oldest first.
     */
    takeNotices(sessionId: SessionId): Promise<readonly ThreadNotice[]>;
    /**
     * Leave a notice of something the user did in a view, for the thread's next tool result.
     * @param sessionId - the thread.
     * @param notice - what the user did; the store stamps the time.
     * @returns once stored.
     */
    tell(sessionId: SessionId, notice: Omit<ThreadNotice, 'at'>): Promise<void>;
    /**
     * Take back the notice of an answer the thread was never told about.
     * @param sessionId - the thread.
     * @param answerId - the answer the user undid before the thread read it.
     * @returns whether an untaken `answered` notice was removed; `false` when a tool result already carried it.
     */
    untell(sessionId: SessionId, answerId: DecisionAnswerId): Promise<boolean>;
    /**
     * Record that the user opened the thread's Q&A view now.
     * @param sessionId - the thread.
     * @returns once stored.
     */
    markQaSeen(sessionId: SessionId): Promise<void>;
    /**
     * Create a thread's items with the numbers its files used.
     * @param request - the export of the thread's files; validated whole before anything is written.
     * @returns what was imported, or why it was refused.
     */
    importThread(request: ImportRequest): Promise<ImportResult>;
    private importedRecords;
    /**
     * Subscribe to stored changes, in write order.
     * @param listener - called after each stored change; it must not throw.
     * @returns the disposer.
     */
    onChange(listener: (change: StoreChange) => void): () => void;
    /**
     * Wait for the mutation chain.
     * @returns once every mutation started before the call has finished, whether it succeeded or not.
     */
    settled(): Promise<void>;
    private serialize;
    private putThread;
    private writeItem;
    private putItem;
    private writeArchived;
    private moveToArchive;
    private takeNumber;
    private saveDecision;
    private saveFamily;
    private saveEntries;
    private restoreArchived;
    private retained;
    private supersede;
    private notice;
    private checked;
    private replaced;
    private known;
    private readableKnown;
    private decision;
    private readableDecision;
    private open;
    private conversation;
    private readableConversation;
    private entry;
    private answer;
    private withAnswer;
    private withEntry;
    private entryFrom;
    private dropped;
    private archivedRefusal;
    private archiveOnlyRefusal;
    private label;
    private labels;
    private stamp;
}
export {};
//# sourceMappingURL=store.d.ts.map