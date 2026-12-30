/**
 * Decisions, questions and logged calls per thread: the Host store, the tools a thread keeps them through,
 * and the Remote the views read and act on.
 */
import { Service, type Context } from '@deepseek-ai/cordis';
import { z } from 'zod';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import { DecisionStore } from './store.ts';
import type { AgentsRequest, AgentsView, AnswerRequest, AnswerResult, ArchiveCountRequest, ArchiveCounts, ArchiveEntryRequest, ArchiveListRequest, ArchiveListView, ArchiveRequest, ArchivedItemRecord, AskRequest, AskResult, CancelAnswerRequest, CancelAnswerResult, DecisionItemId, DecisionRecord, DecisionsFollowFrame, DropRequest, ExportRequest, FollowUpRequest, HistoryRequest, HistoryView, ImportRequest, ImportResult, ItemRecord, ItemRequest, QaFamilyRecord, QuestionResult, RestoreRequest, SendChatRequest, SendChatResult, ThreadView, TranscribeRequest, TranscribeResult } from './types.ts';
export type * from './types.ts';
export { DecisionsError, type DecisionsRefusal } from './errors.ts';
export type { AnswerInput, DecisionContentInput, DecisionExtraInput, DecisionStore, DecisionStoreOptions, LogInput, QuestionInput, StoreChange, } from './store.ts';
/** Settings a deployment may change from the profile; the plugin class exposes it as `static Config`. */
declare const Config: z.ZodPrefault<z.ZodObject<{
    skill: z.ZodDefault<z.ZodString>;
    historyRetentionDays: z.ZodDefault<z.ZodNumber>;
    timeZone: z.ZodExactOptional<z.ZodString>;
    deliveryRetries: z.ZodDefault<z.ZodNumber>;
    deliveryRetryDelayMs: z.ZodDefault<z.ZodNumber>;
    sttModel: z.ZodDefault<z.ZodString>;
    sttFallbackModels: z.ZodDefault<z.ZodArray<z.ZodString>>;
    sttQuotaCooldownMs: z.ZodDefault<z.ZodNumber>;
    sttTransientCooldownMs: z.ZodDefault<z.ZodNumber>;
    sttBaseUrl: z.ZodExactOptional<z.ZodString>;
    sttApiKeyEnv: z.ZodDefault<z.ZodString>;
    sttTimeoutMs: z.ZodDefault<z.ZodNumber>;
    sttMaxAudioBytes: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>>;
/** Validated settings after schema defaults. */
export type Config = z.infer<typeof Config>;
declare module '@deepseek-ai/cordis' {
    interface Context {
        decisions: Decisions;
    }
}
/** The decision store as a Host service: its tools for threads and its Remote for the views. */
export declare class Decisions extends TypertRemoteService {
    private readonly config;
    static inject: string[];
    static Config: z.ZodPrefault<z.ZodObject<{
        skill: z.ZodDefault<z.ZodString>;
        historyRetentionDays: z.ZodDefault<z.ZodNumber>;
        timeZone: z.ZodExactOptional<z.ZodString>;
        deliveryRetries: z.ZodDefault<z.ZodNumber>;
        deliveryRetryDelayMs: z.ZodDefault<z.ZodNumber>;
        sttModel: z.ZodDefault<z.ZodString>;
        sttFallbackModels: z.ZodDefault<z.ZodArray<z.ZodString>>;
        sttQuotaCooldownMs: z.ZodDefault<z.ZodNumber>;
        sttTransientCooldownMs: z.ZodDefault<z.ZodNumber>;
        sttBaseUrl: z.ZodExactOptional<z.ZodString>;
        sttApiKeyEnv: z.ZodDefault<z.ZodString>;
        sttTimeoutMs: z.ZodDefault<z.ZodNumber>;
        sttMaxAudioBytes: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>>;
    private opened;
    private delivery;
    private readonly timeZone;
    private readonly sttCooldowns;
    /**
     * @param ctx - Owning plugin context.
     * @param config - Validated settings; direct composition without a config gets the schema defaults.
     */
    constructor(ctx: Context, config?: Config);
    protected [Service.init](): Promise<void>;
    /** The store, for in-process callers such as tests that seed items. */
    get store(): DecisionStore;
    /**
     * Follow the catalog of every thread's items.
     * @param signal - carrier cancellation; ends the stream.
     * @returns one baseline frame, then one frame per stored change in write order.
     */
    follow(signal: AbortSignal): AsyncIterable<DecisionsFollowFrame>;
    /**
     * Read one thread's items in full.
     * @param sessionId - the thread, as data: reading never resumes a cold thread.
     * @returns the thread's catalog row and every item body.
     */
    thread(sessionId: SessionId): Promise<ThreadView>;
    /**
     * Read one item in full.
     * @param id - store key of the item.
     * @returns the item, or `null` when no item has that key.
     */
    item(id: DecisionItemId | ItemRequest): Promise<ItemRecord | ArchivedItemRecord | null>;
    /** Read one page of archived records without waking any thread. */
    archived(request: ArchiveListRequest): Promise<ArchiveListView>;
    /** Count archived records by kind without loading the list. */
    archivedCount(request: ArchiveCountRequest): Promise<ArchiveCounts>;
    /** Explicitly archive a live item for the user. */
    archive(request: ArchiveRequest): Promise<ArchivedItemRecord>;
    /** Archive a follow-up or just the reviewed answer to a root question. */
    archiveEntry(request: ArchiveEntryRequest): Promise<DecisionRecord | QaFamilyRecord>;
    /**
     * Read a thread's answered, dropped and closed items.
     * @param request - the thread, the page size and the cursor of the previous page.
     * @returns one page of the thread's history, newest first.
     */
    history(request: HistoryRequest): Promise<HistoryView>;
    /**
     * Record the user's answer to an open decision, then deliver it to the owning thread.
     * @param request - a clicked letter or typed text for one open decision.
     * @returns the recorded answer, or why nothing was recorded.
     */
    answer(request: AnswerRequest): Promise<AnswerResult>;
    /**
     * Cancel an answer: a full undo while the thread has not read it, a stop order once it has.
     * @param request - the answer to cancel.
     * @returns whether it was undone unread, stopped, or too late.
     */
    cancelAnswer(request: CancelAnswerRequest): Promise<CancelAnswerResult>;
    /**
     * Record the user's follow-up question, then deliver it to the owning thread.
     * @param request - a question under a decision or a question family.
     * @returns the recorded entry's label, or why nothing was recorded.
     */
    followUp(request: FollowUpRequest): Promise<QuestionResult>;
    /**
     * Deliver what the user typed in the Q&A input to the thread, which records each question the text holds.
     * @param request - the text and the thread it goes to.
     * @returns `sent` once the thread's inbox holds the message, or `archived`; a failed hand-over is a `decisions/not-delivered` error.
     */
    ask(request: AskRequest): Promise<AskResult>;
    /**
     * Deliver a direct user message to a thread (steered, not wrapped as `QA:`).
     * @param request - the text and the thread it goes to.
     * @returns `sent` once the thread's inbox holds the message, or `archived`.
     */
    sendChat(request: SendChatRequest): Promise<SendChatResult>;
    /**
     * Transcribe one audio clip recorded in On the Go mode through the configured STT route.
     * @param request - base64-encoded audio bytes, MIME type, and optional language hint.
     * @returns trimmed transcript text.
     */
    transcribe(request: TranscribeRequest): Promise<TranscribeResult>;
    /**
     * Read Agents-deck snapshots (last human turn, last assistant reply/error, and ordering timestamps) without waking cold threads.
     * @param request - session ids to inspect.
     * @returns snapshots for all existing requested sessions.
     */
    agents(request: AgentsRequest): Promise<AgentsView>;
    /**
     * Drop an item or one follow-up of a family for the user. The thread is not woken; it learns of it on its next tool result.
     * @param request - the item and, for one follow-up, its index.
     * @returns the item.
     */
    drop(request: DropRequest): Promise<ItemRecord | ArchivedItemRecord>;
    /**
     * Restore a dropped item or follow-up for the user. The thread is not woken.
     * @param request - the item and, for one follow-up, its index.
     * @returns the item.
     */
    restore(request: RestoreRequest): Promise<ItemRecord>;
    /**
     * Record that the user opened a thread's Q&A view.
     * @param sessionId - the thread.
     */
    markSeen(sessionId: SessionId): Promise<void>;
    /**
     * Write a thread's items as Markdown.
     * @param request - which thread and which part; without a `title`, the thread's current title heads the text.
     * @returns Markdown in the layout of the old files.
     */
    exportMarkdown(request: ExportRequest): Promise<{
        readonly markdown: string;
    }>;
    /** Reads the title from the thread's log without loading the thread; a thread without a title or a log has none. */
    private titleOf;
    /**
     * Declare the tools to a thread from a view.
     * @param sessionId - the thread.
     */
    enable(sessionId: SessionId): Promise<void>;
    /**
     * Create a thread's items with the numbers its old files used.
     * @param request - the export of one thread's old files.
     * @returns what was imported, or why it was refused.
     */
    importThread(request: ImportRequest): Promise<ImportResult>;
    /** A thread with a record or a live agent is known without reading its log. */
    private knownSession;
    private known;
    /** Refuse archive restoration into a thread that cannot receive the live record. */
    private restorableSession;
    private ensureSessionExists;
}
export default Decisions;
//# sourceMappingURL=index.d.ts.map