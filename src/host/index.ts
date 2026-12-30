/**
 * Decisions, questions and logged calls per thread: the Host store, the tools a thread keeps them through,
 * and the Remote the views read and act on.
 */
import { Service, type Context } from '@deepseek-ai/cordis'
import { z } from 'zod'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-storage-domain'
import type {} from '@deepseek-ai/dsh-workspace'
import { SessionQueryError } from '@deepseek-ai/dsh-session-query'
import { Delivery } from './delivery.ts'
import { readAgentThreads, resolveAgentSpeech } from './agents-deck.ts'
import { legacyCopy } from './archive.ts'
import { exportMarkdown, historyView } from './export.ts'
import { followFrames } from './feed.ts'
import { decisionsDomain } from './spec.ts'
import { DecisionStore } from './store.ts'
import { threadView } from './summary.ts'
import { nowInstant } from './time.ts'
import { registerDecisionsReadAloud } from './read-aloud.ts'
import { registerTools } from './tools/index.ts'
import { DEFAULT_STT_QUOTA_COOLDOWN_MS, DEFAULT_STT_TRANSIENT_COOLDOWN_MS, transcribeAudio } from './transcribe.ts'
import { userSpokeSince } from './user-messages.ts'
import { remoteRequestSchemas } from './remote-schemas.ts'
import { parseRemoteRequest } from './remote-parse.ts'
import type {
  AgentsRequest, AgentsView, AnswerRequest, AnswerResult, ArchiveCountRequest, ArchiveCounts, ArchiveEntryRequest, ArchiveListRequest, ArchiveListView, ArchiveRequest, ArchivedItemRecord,
  AskRequest, AskResult, CancelAnswerRequest, CancelAnswerResult, DecisionItemId, DecisionRecord, DecisionsFollowFrame, DropRequest, ExportRequest,
  FollowUpRequest, HistoryRequest, HistoryView, ImportRequest, ImportResult, ItemRecord, ItemRequest, QaFamilyRecord, QuestionResult, RestoreRequest,
  SendChatRequest, SendChatResult, ThreadView, TranscribeRequest, TranscribeResult,
} from './types.ts'
export type * from './types.ts'
export { DecisionsError, type DecisionsRefusal } from './errors.ts'
export type {
  AnswerInput, DecisionContentInput, DecisionExtraInput, DecisionStore, DecisionStoreOptions, LogInput, QuestionInput, StoreChange,
} from './store.ts'

function isTimeZone(value: string): boolean {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone !== ''
  } catch (_error: unknown) { /* Intl throws a RangeError for a zone it does not know. */
    return false
  }
}

/** Settings a deployment may change from the profile; the plugin class exposes it as `static Config`. */
const Config = z.object({
  /** Name of the skill whose load declares the tools to a thread. */
  skill: z.string().min(1).default('decisions-md'),
  /** Days a closed decision keeps the content of every rewrite; afterwards only the first and last are kept. */
  historyRetentionDays: z.number().int().min(1).max(3650).default(30),
  /** IANA zone for times in model-facing text and exported Markdown. Omitted: the Host's zone. */
  timeZone: z.string().min(1).refine(isTimeZone, { error: 'timeZone must be an IANA zone name such as America/Los_Angeles' }).exactOptional(),
  /** How many times a failed delivery to a thread is tried again before it is left for the next Host start. */
  deliveryRetries: z.number().int().min(0).max(10).default(3),
  /** Milliseconds before the first retry of a failed delivery; each later wait is twice the one before. */
  deliveryRetryDelayMs: z.number().int().min(1).max(600_000).default(2000),
  /** OpenAI-compatible speech recognition model for On the Go dictation. */
  sttModel: z.string().min(1).default('mistral/voxtral-mini-latest'),
  /** Ordered fallback STT models tried when `sttModel` fails with HTTP 402/429/5xx or a transport error. */
  sttFallbackModels: z.array(z.string().min(1)).default(['openai/gpt-4o-mini-transcribe']),
  /** Milliseconds to cool down an STT model after HTTP 402 billing/quota exhaustion. */
  sttQuotaCooldownMs: z.number().int().min(0).max(86_400_000).default(DEFAULT_STT_QUOTA_COOLDOWN_MS),
  /** Milliseconds to cool down an STT model after HTTP 429, 5xx, or transport failures. */
  sttTransientCooldownMs: z.number().int().min(0).max(86_400_000).default(DEFAULT_STT_TRANSIENT_COOLDOWN_MS),
  /** Base URL for `/audio/transcriptions`. Omitted: `LITELLM_BASE_URL` env or the gateway default. */
  sttBaseUrl: z.string().min(1).exactOptional(),
  /** Environment variable holding the bearer token for speech transcription. */
  sttApiKeyEnv: z.string().min(1).default('LITELLM_API_KEY'),
  /** Milliseconds before an STT request aborts. */
  sttTimeoutMs: z.number().int().min(1000).max(120_000).default(30_000),
  /** Maximum decoded audio bytes accepted per transcription clip. */
  sttMaxAudioBytes: z.number().int().min(1024).max(25 * 1024 * 1024).default(10 * 1024 * 1024),
}).prefault({})
/** Validated settings after schema defaults. */
export type Config = z.infer<typeof Config>

declare module '@deepseek-ai/cordis' {
  interface Context { decisions: Decisions }
}

/** The decision store as a Host service: its tools for threads and its Remote for the views. */
export class Decisions extends TypertRemoteService {
  static inject = ['agents', 'sessions', 'tools', 'storageDomain', 'sessionQuery']
  static Config = Config
  private opened!: DecisionStore
  private delivery!: Delivery
  private readonly timeZone: string
  private readonly sttCooldowns = new Map<string, number>()

  /**
   * @param ctx - Owning plugin context.
   * @param config - Validated settings; direct composition without a config gets the schema defaults.
   */
  constructor(ctx: Context, private readonly config: Config = Config.parse({})) {
    super(ctx, 'decisions')
    this.timeZone = config.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  }

  protected async [Service.init](): Promise<void> {
    const domain = await this.ctx.storageDomain.open(decisionsDomain)
    const store = new DecisionStore(domain, {
      historyRetentionDays: this.config.historyRetentionDays, now: nowInstant,
      log: message => this.ctx.logger.warn(`decisions: ${message}`),
    })
    await store.migrate()
    const delivery = new Delivery(this.ctx, store, {
      retries: this.config.deliveryRetries, retryDelayMs: this.config.deliveryRetryDelayMs,
    })
    // Sibling disposers run at once, so one disposer keeps the order: deliveries end before the store they write to closes.
    this.ctx.effect(() => async () => {
      await delivery.stop()
      await store.settled()
      await domain.close()
    }, 'decisions: deliveries, then the storage domain')
    this.opened = store
    registerTools(this.ctx, {
      ctx: this.ctx, store, skill: this.config.skill, timeZone: this.timeZone,
      userSpokeSince: (agent, since) => userSpokeSince(this.ctx, agent, since),
    })
    registerDecisionsReadAloud(this.ctx, store, sessionId => resolveAgentSpeech(this.ctx, sessionId))
    this.delivery = delivery
  }

  /** The store, for in-process callers such as tests that seed items. */
  get store(): DecisionStore {
    return this.opened
  }

  /**
   * Follow the catalog of every thread's items.
   * @param signal - carrier cancellation; ends the stream.
   * @returns one baseline frame, then one frame per stored change in write order.
   */
  @Remote({ mode: 'stream' })
  follow(signal: AbortSignal): AsyncIterable<DecisionsFollowFrame> {
    return followFrames(this.opened, signal)
  }

  /**
   * Read one thread's items in full.
   * @param sessionId - the thread, as data: reading never resumes a cold thread.
   * @returns the thread's catalog row and every item body.
   */
  @Remote('thread')
  async thread(sessionId: SessionId): Promise<ThreadView> {
    sessionId = parseRemoteRequest('decisions/thread', remoteRequestSchemas.thread, sessionId)
    return await Promise.resolve(threadView(this.opened, sessionId))
  }

  /**
   * Read one item in full.
   * @param id - store key of the item.
   * @returns the item, or `null` when no item has that key.
   */
  @Remote('item')
  async item(id: DecisionItemId | ItemRequest): Promise<ItemRecord | ArchivedItemRecord | null> {
    id = parseRemoteRequest('decisions/item', remoteRequestSchemas.item, id)
    const item = this.opened.readableItem(typeof id === 'string' ? id : id.id)
    return await Promise.resolve(item === undefined || typeof id !== 'string' ? item ?? null : legacyCopy(item))
  }

  /** Read one page of archived records without waking any thread. */
  @Remote('archived')
  async archived(request: ArchiveListRequest): Promise<ArchiveListView> {
    request = parseRemoteRequest('decisions/archived', remoteRequestSchemas.archived, request)
    return await Promise.resolve(this.opened.archiveList(request))
  }

  /** Count archived records by kind without loading the list. */
  @Remote('archivedCount')
  async archivedCount(request: ArchiveCountRequest): Promise<ArchiveCounts> {
    request = parseRemoteRequest('decisions/archivedCount', remoteRequestSchemas.archivedCount, request)
    return await Promise.resolve(this.opened.archiveCount(request))
  }

  /** Explicitly archive a live item for the user. */
  @Remote('archive')
  async archive(request: ArchiveRequest): Promise<ArchivedItemRecord> {
    request = parseRemoteRequest('decisions/archive', remoteRequestSchemas.archive, request)
    const item = this.known(request.itemId)
    await this.restorableSession(item.sessionId)
    return await this.opened.archive(item.id)
  }

  /** Archive a follow-up or just the reviewed answer to a root question. */
  @Remote('archiveEntry')
  async archiveEntry(request: ArchiveEntryRequest): Promise<DecisionRecord | QaFamilyRecord> {
    request = parseRemoteRequest('decisions/archiveEntry', remoteRequestSchemas.archiveEntry, request)
    const item = this.known(request.itemId)
    await this.restorableSession(item.sessionId)
    return legacyCopy(await this.opened.archiveEntry(item.id, request.entryIndex, request.answeredAt))
  }

  /**
   * Read a thread's answered, dropped and closed items.
   * @param request - the thread, the page size and the cursor of the previous page.
   * @returns one page of the thread's history, newest first.
   */
  @Remote('history')
  async history(request: HistoryRequest): Promise<HistoryView> {
    request = parseRemoteRequest('decisions/history', remoteRequestSchemas.history, request)
    return await Promise.resolve(historyView(this.opened, request))
  }

  /**
   * Record the user's answer to an open decision, then deliver it to the owning thread.
   * @param request - a clicked letter or typed text for one open decision.
   * @returns the recorded answer, or why nothing was recorded.
   */
  @Remote('answer')
  async answer(request: AnswerRequest): Promise<AnswerResult> {
    request = parseRemoteRequest('decisions/answer', remoteRequestSchemas.answer, request)
    return await this.delivery.answer(request)
  }

  /**
   * Cancel an answer: a full undo while the thread has not read it, a stop order once it has.
   * @param request - the answer to cancel.
   * @returns whether it was undone unread, stopped, or too late.
   */
  @Remote('cancelAnswer')
  async cancelAnswer(request: CancelAnswerRequest): Promise<CancelAnswerResult> {
    request = parseRemoteRequest('decisions/cancelAnswer', remoteRequestSchemas.cancelAnswer, request)
    return await this.delivery.cancelAnswer(request)
  }

  /**
   * Record the user's follow-up question, then deliver it to the owning thread.
   * @param request - a question under a decision or a question family.
   * @returns the recorded entry's label, or why nothing was recorded.
   */
  @Remote('followUp')
  async followUp(request: FollowUpRequest): Promise<QuestionResult> {
    request = parseRemoteRequest('decisions/followUp', remoteRequestSchemas.followUp, request)
    return await this.delivery.followUp(request)
  }

  /**
   * Deliver what the user typed in the Q&A input to the thread, which records each question the text holds.
   * @param request - the text and the thread it goes to.
   * @returns `sent` once the thread's inbox holds the message, or `archived`; a failed hand-over is a `decisions/not-delivered` error.
   */
  @Remote('ask')
  async ask(request: AskRequest): Promise<AskResult> {
    request = parseRemoteRequest('decisions/ask', remoteRequestSchemas.ask, request)
    await this.knownSession(request.sessionId)
    return await this.delivery.ask(request)
  }

  /**
   * Deliver a direct user message to a thread (steered, not wrapped as `QA:`).
   * @param request - the text and the thread it goes to.
   * @returns `sent` once the thread's inbox holds the message, or `archived`.
   */
  @Remote('sendChat')
  async sendChat(request: SendChatRequest): Promise<SendChatResult> {
    request = parseRemoteRequest('decisions/sendChat', remoteRequestSchemas.sendChat, request)
    await this.knownSession(request.sessionId)
    return await this.delivery.sendChat(request)
  }

  /**
   * Transcribe one audio clip recorded in On the Go mode through the configured STT route.
   * @param request - base64-encoded audio bytes, MIME type, and optional language hint.
   * @returns trimmed transcript text.
   */
  @Remote('transcribe')
  async transcribe(request: TranscribeRequest): Promise<TranscribeResult> {
    request = parseRemoteRequest('decisions/transcribe', remoteRequestSchemas.transcribe, request)
    const baseUrl = this.config.sttBaseUrl ?? process.env.LITELLM_BASE_URL ?? 'https://litellm-proxy.taildb21e0.ts.net/v1'
    return await transcribeAudio(request, {
      model: this.config.sttModel,
      fallbackModels: this.config.sttFallbackModels,
      baseUrl,
      apiKeyEnv: this.config.sttApiKeyEnv,
      timeoutMs: this.config.sttTimeoutMs,
      maxAudioBytes: this.config.sttMaxAudioBytes,
      cooldowns: this.sttCooldowns,
      quotaCooldownMs: this.config.sttQuotaCooldownMs,
      transientCooldownMs: this.config.sttTransientCooldownMs,
      log: message => this.ctx.logger.warn(`decisions: ${message}`),
    })
  }

  /**
   * Read Agents-deck snapshots (last human turn, last assistant reply/error, and ordering timestamps) without waking cold threads.
   * @param request - session ids to inspect.
   * @returns snapshots for all existing requested sessions.
   */
  @Remote('agents')
  async agents(request: AgentsRequest): Promise<AgentsView> {
    request = parseRemoteRequest('decisions/agents', remoteRequestSchemas.agents, request)
    return await readAgentThreads(this.ctx, request.sessionIds)
  }

  /**
   * Drop an item or one follow-up of a family for the user. The thread is not woken; it learns of it on its next tool result.
   * @param request - the item and, for one follow-up, its index.
   * @returns the item.
   */
  @Remote('drop')
  async drop(request: DropRequest): Promise<ItemRecord | ArchivedItemRecord> {
    request = parseRemoteRequest('decisions/drop', remoteRequestSchemas.drop, request)
    const id = this.known(request.itemId).id
    const item = request.answerOnly === true
      ? await this.opened.dropAnswer(id, 'user', request.entryIndex)
      : await this.opened.drop(id, 'user', request.entryIndex)
    return request.withArchive === true ? item : legacyCopy(item)
  }

  /**
   * Restore a dropped item or follow-up for the user. The thread is not woken.
   * @param request - the item and, for one follow-up, its index.
   * @returns the item.
   */
  @Remote('restore')
  async restore(request: RestoreRequest): Promise<ItemRecord> {
    request = parseRemoteRequest('decisions/restore', remoteRequestSchemas.restore, request)
    const item = this.known(request.itemId)
    await this.restorableSession(item.sessionId)
    if (request.answerOnly) return await this.opened.restoreAnswer(item.id)
    return await this.opened.restore(item.id, 'user', request.entryIndex)
  }

  /**
   * Record that the user opened a thread's Q&A view.
   * @param sessionId - the thread.
   */
  @Remote('markSeen')
  async markSeen(sessionId: SessionId): Promise<void> {
    sessionId = parseRemoteRequest('decisions/markSeen', remoteRequestSchemas.markSeen, sessionId)
    await this.knownSession(sessionId)
    await this.opened.markQaSeen(sessionId)
  }

  /**
   * Write a thread's items as Markdown.
   * @param request - which thread and which part; without a `title`, the thread's current title heads the text.
   * @returns Markdown in the layout of the old files.
   */
  @Remote('export')
  async exportMarkdown(request: ExportRequest): Promise<{ readonly markdown: string }> {
    request = parseRemoteRequest('decisions/export', remoteRequestSchemas.export, request)
    const title = request.title ?? await this.titleOf(request.sessionId)
    return { markdown: exportMarkdown(this.opened, title === undefined ? request : { ...request, title }, this.timeZone) }
  }

  /** Reads the title from the thread's log without loading the thread; a thread without a title or a log has none. */
  private async titleOf(sessionId: SessionId): Promise<string | undefined> {
    const [read] = await this.ctx.sessionQuery.readTitleSnapshots([sessionId])
    return read?.status === 'fulfilled' ? read.value.title?.title : undefined
  }

  /**
   * Declare the tools to a thread from a view.
   * @param sessionId - the thread.
   */
  @Remote('enable')
  async enable(sessionId: SessionId): Promise<void> {
    sessionId = parseRemoteRequest('decisions/enable', remoteRequestSchemas.enable, sessionId)
    await this.knownSession(sessionId)
    await this.opened.enable(sessionId, 'view')
  }

  /**
   * Create a thread's items with the numbers its old files used.
   * @param request - the export of one thread's old files.
   * @returns what was imported, or why it was refused.
   */
  @Remote('import')
  async importThread(request: ImportRequest): Promise<ImportResult> {
    request = parseRemoteRequest('decisions/import', remoteRequestSchemas.import, request)
    await this.knownSession(request.sessionId)
    return await this.opened.importThread(request)
  }

  /** A thread with a record or a live agent is known without reading its log. */
  private async knownSession(sessionId: SessionId): Promise<void> {
    if (this.opened.thread(sessionId) !== undefined || this.ctx.agents.get(sessionId) !== undefined) return
    await this.ensureSessionExists(sessionId)
  }

  private known(id: DecisionItemId): ItemRecord | ArchivedItemRecord {
    const item = this.opened.readableItem(id)
    if (item === undefined) throw new RemoteError('gateway/bad-request', `No item has the id ${id}.`, {})
    return item
  }

  /** Refuse archive restoration into a thread that cannot receive the live record. */
  private async restorableSession(sessionId: SessionId): Promise<void> {
    if (this.ctx.get('workspaceRegistry')?.archivedSessionIds?.includes(sessionId) === true) {
      throw new RemoteError('gateway/bad-request', 'Restore the thread before restoring its archived items.', {})
    }
    if (this.ctx.agents.get(sessionId) !== undefined) return
    await this.ensureSessionExists(sessionId)
  }

  private async ensureSessionExists(sessionId: SessionId): Promise<void> {
    if (this.ctx.sessions.get(sessionId) !== undefined) return
    const persistence = this.ctx.get('sessionPersistence')
    if (persistence !== undefined) {
      const snapshot = await persistence.stat(sessionId)
      if (snapshot !== undefined) return
      throw new RemoteError('session/not-found', `session "${sessionId}" not found`, { sessionId })
    }
    try {
      (await this.ctx.sessionQuery.observeSession(sessionId, { projectionMode: 'none' }))[Symbol.dispose]()
    } catch (error: unknown) {
      if (!(error instanceof SessionQueryError) || error.code !== 'SESSION_QUERY_SESSION_NOT_FOUND') throw error
      throw new RemoteError('session/not-found', `session "${sessionId}" not found`, { sessionId }, { cause: error })
    }
  }
}

export default Decisions
