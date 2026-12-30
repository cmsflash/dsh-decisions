var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
/**
 * Decisions, questions and logged calls per thread: the Host store, the tools a thread keeps them through,
 * and the Remote the views read and act on.
 */
import { Service } from '@deepseek-ai/cordis';
import { z } from 'zod';
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { SessionQueryError } from '@deepseek-ai/dsh-session-query';
import { Delivery } from "./delivery.js";
import { readAgentThreads, resolveAgentSpeech } from "./agents-deck.js";
import { legacyCopy } from "./archive.js";
import { exportMarkdown, historyView } from "./export.js";
import { followFrames } from "./feed.js";
import { decisionsDomain } from "./spec.js";
import { DecisionStore } from "./store.js";
import { threadView } from "./summary.js";
import { nowInstant } from "./time.js";
import { registerDecisionsReadAloud } from "./read-aloud.js";
import { registerTools } from "./tools/index.js";
import { DEFAULT_STT_QUOTA_COOLDOWN_MS, DEFAULT_STT_TRANSIENT_COOLDOWN_MS, transcribeAudio } from "./transcribe.js";
import { userSpokeSince } from "./user-messages.js";
import { remoteRequestSchemas } from "./remote-schemas.js";
import { parseRemoteRequest } from "./remote-parse.js";
export { DecisionsError } from "./errors.js";
function isTimeZone(value) {
    try {
        return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone !== '';
    }
    catch (_error) { /* Intl throws a RangeError for a zone it does not know. */
        return false;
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
}).prefault({});
/** The decision store as a Host service: its tools for threads and its Remote for the views. */
let Decisions = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _follow_decorators;
    let _thread_decorators;
    let _item_decorators;
    let _archived_decorators;
    let _archivedCount_decorators;
    let _archive_decorators;
    let _archiveEntry_decorators;
    let _history_decorators;
    let _answer_decorators;
    let _cancelAnswer_decorators;
    let _followUp_decorators;
    let _ask_decorators;
    let _sendChat_decorators;
    let _transcribe_decorators;
    let _agents_decorators;
    let _drop_decorators;
    let _restore_decorators;
    let _markSeen_decorators;
    let _exportMarkdown_decorators;
    let _enable_decorators;
    let _importThread_decorators;
    return class Decisions extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _follow_decorators = [Remote({ mode: 'stream' })];
            _thread_decorators = [Remote('thread')];
            _item_decorators = [Remote('item')];
            _archived_decorators = [Remote('archived')];
            _archivedCount_decorators = [Remote('archivedCount')];
            _archive_decorators = [Remote('archive')];
            _archiveEntry_decorators = [Remote('archiveEntry')];
            _history_decorators = [Remote('history')];
            _answer_decorators = [Remote('answer')];
            _cancelAnswer_decorators = [Remote('cancelAnswer')];
            _followUp_decorators = [Remote('followUp')];
            _ask_decorators = [Remote('ask')];
            _sendChat_decorators = [Remote('sendChat')];
            _transcribe_decorators = [Remote('transcribe')];
            _agents_decorators = [Remote('agents')];
            _drop_decorators = [Remote('drop')];
            _restore_decorators = [Remote('restore')];
            _markSeen_decorators = [Remote('markSeen')];
            _exportMarkdown_decorators = [Remote('export')];
            _enable_decorators = [Remote('enable')];
            _importThread_decorators = [Remote('import')];
            __esDecorate(this, null, _follow_decorators, { kind: "method", name: "follow", static: false, private: false, access: { has: obj => "follow" in obj, get: obj => obj.follow }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _thread_decorators, { kind: "method", name: "thread", static: false, private: false, access: { has: obj => "thread" in obj, get: obj => obj.thread }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _item_decorators, { kind: "method", name: "item", static: false, private: false, access: { has: obj => "item" in obj, get: obj => obj.item }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _archived_decorators, { kind: "method", name: "archived", static: false, private: false, access: { has: obj => "archived" in obj, get: obj => obj.archived }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _archivedCount_decorators, { kind: "method", name: "archivedCount", static: false, private: false, access: { has: obj => "archivedCount" in obj, get: obj => obj.archivedCount }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _archive_decorators, { kind: "method", name: "archive", static: false, private: false, access: { has: obj => "archive" in obj, get: obj => obj.archive }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _archiveEntry_decorators, { kind: "method", name: "archiveEntry", static: false, private: false, access: { has: obj => "archiveEntry" in obj, get: obj => obj.archiveEntry }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _history_decorators, { kind: "method", name: "history", static: false, private: false, access: { has: obj => "history" in obj, get: obj => obj.history }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _answer_decorators, { kind: "method", name: "answer", static: false, private: false, access: { has: obj => "answer" in obj, get: obj => obj.answer }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _cancelAnswer_decorators, { kind: "method", name: "cancelAnswer", static: false, private: false, access: { has: obj => "cancelAnswer" in obj, get: obj => obj.cancelAnswer }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _followUp_decorators, { kind: "method", name: "followUp", static: false, private: false, access: { has: obj => "followUp" in obj, get: obj => obj.followUp }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _ask_decorators, { kind: "method", name: "ask", static: false, private: false, access: { has: obj => "ask" in obj, get: obj => obj.ask }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _sendChat_decorators, { kind: "method", name: "sendChat", static: false, private: false, access: { has: obj => "sendChat" in obj, get: obj => obj.sendChat }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _transcribe_decorators, { kind: "method", name: "transcribe", static: false, private: false, access: { has: obj => "transcribe" in obj, get: obj => obj.transcribe }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _agents_decorators, { kind: "method", name: "agents", static: false, private: false, access: { has: obj => "agents" in obj, get: obj => obj.agents }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _drop_decorators, { kind: "method", name: "drop", static: false, private: false, access: { has: obj => "drop" in obj, get: obj => obj.drop }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _restore_decorators, { kind: "method", name: "restore", static: false, private: false, access: { has: obj => "restore" in obj, get: obj => obj.restore }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _markSeen_decorators, { kind: "method", name: "markSeen", static: false, private: false, access: { has: obj => "markSeen" in obj, get: obj => obj.markSeen }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _exportMarkdown_decorators, { kind: "method", name: "exportMarkdown", static: false, private: false, access: { has: obj => "exportMarkdown" in obj, get: obj => obj.exportMarkdown }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _enable_decorators, { kind: "method", name: "enable", static: false, private: false, access: { has: obj => "enable" in obj, get: obj => obj.enable }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _importThread_decorators, { kind: "method", name: "importThread", static: false, private: false, access: { has: obj => "importThread" in obj, get: obj => obj.importThread }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        config = __runInitializers(this, _instanceExtraInitializers);
        static inject = ['agents', 'sessions', 'tools', 'storageDomain', 'sessionQuery'];
        static Config = Config;
        opened;
        delivery;
        timeZone;
        sttCooldowns = new Map();
        /**
         * @param ctx - Owning plugin context.
         * @param config - Validated settings; direct composition without a config gets the schema defaults.
         */
        constructor(ctx, config = Config.parse({})) {
            super(ctx, 'decisions');
            this.config = config;
            this.timeZone = config.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
        }
        async [Service.init]() {
            const domain = await this.ctx.storageDomain.open(decisionsDomain);
            const store = new DecisionStore(domain, {
                historyRetentionDays: this.config.historyRetentionDays, now: nowInstant,
                log: message => this.ctx.logger.warn(`decisions: ${message}`),
            });
            await store.migrate();
            const delivery = new Delivery(this.ctx, store, {
                retries: this.config.deliveryRetries, retryDelayMs: this.config.deliveryRetryDelayMs,
            });
            // Sibling disposers run at once, so one disposer keeps the order: deliveries end before the store they write to closes.
            this.ctx.effect(() => async () => {
                await delivery.stop();
                await store.settled();
                await domain.close();
            }, 'decisions: deliveries, then the storage domain');
            this.opened = store;
            registerTools(this.ctx, {
                ctx: this.ctx, store, skill: this.config.skill, timeZone: this.timeZone,
                userSpokeSince: (agent, since) => userSpokeSince(this.ctx, agent, since),
            });
            registerDecisionsReadAloud(this.ctx, store, sessionId => resolveAgentSpeech(this.ctx, sessionId));
            this.delivery = delivery;
        }
        /** The store, for in-process callers such as tests that seed items. */
        get store() {
            return this.opened;
        }
        /**
         * Follow the catalog of every thread's items.
         * @param signal - carrier cancellation; ends the stream.
         * @returns one baseline frame, then one frame per stored change in write order.
         */
        follow(signal) {
            return followFrames(this.opened, signal);
        }
        /**
         * Read one thread's items in full.
         * @param sessionId - the thread, as data: reading never resumes a cold thread.
         * @returns the thread's catalog row and every item body.
         */
        async thread(sessionId) {
            sessionId = parseRemoteRequest('decisions/thread', remoteRequestSchemas.thread, sessionId);
            return await Promise.resolve(threadView(this.opened, sessionId));
        }
        /**
         * Read one item in full.
         * @param id - store key of the item.
         * @returns the item, or `null` when no item has that key.
         */
        async item(id) {
            id = parseRemoteRequest('decisions/item', remoteRequestSchemas.item, id);
            const item = this.opened.readableItem(typeof id === 'string' ? id : id.id);
            return await Promise.resolve(item === undefined || typeof id !== 'string' ? item ?? null : legacyCopy(item));
        }
        /** Read one page of archived records without waking any thread. */
        async archived(request) {
            request = parseRemoteRequest('decisions/archived', remoteRequestSchemas.archived, request);
            return await Promise.resolve(this.opened.archiveList(request));
        }
        /** Count archived records by kind without loading the list. */
        async archivedCount(request) {
            request = parseRemoteRequest('decisions/archivedCount', remoteRequestSchemas.archivedCount, request);
            return await Promise.resolve(this.opened.archiveCount(request));
        }
        /** Explicitly archive a live item for the user. */
        async archive(request) {
            request = parseRemoteRequest('decisions/archive', remoteRequestSchemas.archive, request);
            const item = this.known(request.itemId);
            await this.restorableSession(item.sessionId);
            return await this.opened.archive(item.id);
        }
        /** Archive a follow-up or just the reviewed answer to a root question. */
        async archiveEntry(request) {
            request = parseRemoteRequest('decisions/archiveEntry', remoteRequestSchemas.archiveEntry, request);
            const item = this.known(request.itemId);
            await this.restorableSession(item.sessionId);
            return legacyCopy(await this.opened.archiveEntry(item.id, request.entryIndex, request.answeredAt));
        }
        /**
         * Read a thread's answered, dropped and closed items.
         * @param request - the thread, the page size and the cursor of the previous page.
         * @returns one page of the thread's history, newest first.
         */
        async history(request) {
            request = parseRemoteRequest('decisions/history', remoteRequestSchemas.history, request);
            return await Promise.resolve(historyView(this.opened, request));
        }
        /**
         * Record the user's answer to an open decision, then deliver it to the owning thread.
         * @param request - a clicked letter or typed text for one open decision.
         * @returns the recorded answer, or why nothing was recorded.
         */
        async answer(request) {
            request = parseRemoteRequest('decisions/answer', remoteRequestSchemas.answer, request);
            return await this.delivery.answer(request);
        }
        /**
         * Cancel an answer: a full undo while the thread has not read it, a stop order once it has.
         * @param request - the answer to cancel.
         * @returns whether it was undone unread, stopped, or too late.
         */
        async cancelAnswer(request) {
            request = parseRemoteRequest('decisions/cancelAnswer', remoteRequestSchemas.cancelAnswer, request);
            return await this.delivery.cancelAnswer(request);
        }
        /**
         * Record the user's follow-up question, then deliver it to the owning thread.
         * @param request - a question under a decision or a question family.
         * @returns the recorded entry's label, or why nothing was recorded.
         */
        async followUp(request) {
            request = parseRemoteRequest('decisions/followUp', remoteRequestSchemas.followUp, request);
            return await this.delivery.followUp(request);
        }
        /**
         * Deliver what the user typed in the Q&A input to the thread, which records each question the text holds.
         * @param request - the text and the thread it goes to.
         * @returns `sent` once the thread's inbox holds the message, or `archived`; a failed hand-over is a `decisions/not-delivered` error.
         */
        async ask(request) {
            request = parseRemoteRequest('decisions/ask', remoteRequestSchemas.ask, request);
            await this.knownSession(request.sessionId);
            return await this.delivery.ask(request);
        }
        /**
         * Deliver a direct user message to a thread (steered, not wrapped as `QA:`).
         * @param request - the text and the thread it goes to.
         * @returns `sent` once the thread's inbox holds the message, or `archived`.
         */
        async sendChat(request) {
            request = parseRemoteRequest('decisions/sendChat', remoteRequestSchemas.sendChat, request);
            await this.knownSession(request.sessionId);
            return await this.delivery.sendChat(request);
        }
        /**
         * Transcribe one audio clip recorded in On the Go mode through the configured STT route.
         * @param request - base64-encoded audio bytes, MIME type, and optional language hint.
         * @returns trimmed transcript text.
         */
        async transcribe(request) {
            request = parseRemoteRequest('decisions/transcribe', remoteRequestSchemas.transcribe, request);
            const baseUrl = this.config.sttBaseUrl ?? process.env.LITELLM_BASE_URL ?? 'https://litellm-proxy.taildb21e0.ts.net/v1';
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
            });
        }
        /**
         * Read Agents-deck snapshots (last human turn, last assistant reply/error, and ordering timestamps) without waking cold threads.
         * @param request - session ids to inspect.
         * @returns snapshots for all existing requested sessions.
         */
        async agents(request) {
            request = parseRemoteRequest('decisions/agents', remoteRequestSchemas.agents, request);
            return await readAgentThreads(this.ctx, request.sessionIds);
        }
        /**
         * Drop an item or one follow-up of a family for the user. The thread is not woken; it learns of it on its next tool result.
         * @param request - the item and, for one follow-up, its index.
         * @returns the item.
         */
        async drop(request) {
            request = parseRemoteRequest('decisions/drop', remoteRequestSchemas.drop, request);
            const id = this.known(request.itemId).id;
            const item = request.answerOnly === true
                ? await this.opened.dropAnswer(id, 'user', request.entryIndex)
                : await this.opened.drop(id, 'user', request.entryIndex);
            return request.withArchive === true ? item : legacyCopy(item);
        }
        /**
         * Restore a dropped item or follow-up for the user. The thread is not woken.
         * @param request - the item and, for one follow-up, its index.
         * @returns the item.
         */
        async restore(request) {
            request = parseRemoteRequest('decisions/restore', remoteRequestSchemas.restore, request);
            const item = this.known(request.itemId);
            await this.restorableSession(item.sessionId);
            if (request.answerOnly)
                return await this.opened.restoreAnswer(item.id);
            return await this.opened.restore(item.id, 'user', request.entryIndex);
        }
        /**
         * Record that the user opened a thread's Q&A view.
         * @param sessionId - the thread.
         */
        async markSeen(sessionId) {
            sessionId = parseRemoteRequest('decisions/markSeen', remoteRequestSchemas.markSeen, sessionId);
            await this.knownSession(sessionId);
            await this.opened.markQaSeen(sessionId);
        }
        /**
         * Write a thread's items as Markdown.
         * @param request - which thread and which part; without a `title`, the thread's current title heads the text.
         * @returns Markdown in the layout of the old files.
         */
        async exportMarkdown(request) {
            request = parseRemoteRequest('decisions/export', remoteRequestSchemas.export, request);
            const title = request.title ?? await this.titleOf(request.sessionId);
            return { markdown: exportMarkdown(this.opened, title === undefined ? request : { ...request, title }, this.timeZone) };
        }
        /** Reads the title from the thread's log without loading the thread; a thread without a title or a log has none. */
        async titleOf(sessionId) {
            const [read] = await this.ctx.sessionQuery.readTitleSnapshots([sessionId]);
            return read?.status === 'fulfilled' ? read.value.title?.title : undefined;
        }
        /**
         * Declare the tools to a thread from a view.
         * @param sessionId - the thread.
         */
        async enable(sessionId) {
            sessionId = parseRemoteRequest('decisions/enable', remoteRequestSchemas.enable, sessionId);
            await this.knownSession(sessionId);
            await this.opened.enable(sessionId, 'view');
        }
        /**
         * Create a thread's items with the numbers its old files used.
         * @param request - the export of one thread's old files.
         * @returns what was imported, or why it was refused.
         */
        async importThread(request) {
            request = parseRemoteRequest('decisions/import', remoteRequestSchemas.import, request);
            await this.knownSession(request.sessionId);
            return await this.opened.importThread(request);
        }
        /** A thread with a record or a live agent is known without reading its log. */
        async knownSession(sessionId) {
            if (this.opened.thread(sessionId) !== undefined || this.ctx.agents.get(sessionId) !== undefined)
                return;
            await this.ensureSessionExists(sessionId);
        }
        known(id) {
            const item = this.opened.readableItem(id);
            if (item === undefined)
                throw new RemoteError('gateway/bad-request', `No item has the id ${id}.`, {});
            return item;
        }
        /** Refuse archive restoration into a thread that cannot receive the live record. */
        async restorableSession(sessionId) {
            if (this.ctx.get('workspaceRegistry')?.archivedSessionIds?.includes(sessionId) === true) {
                throw new RemoteError('gateway/bad-request', 'Restore the thread before restoring its archived items.', {});
            }
            if (this.ctx.agents.get(sessionId) !== undefined)
                return;
            await this.ensureSessionExists(sessionId);
        }
        async ensureSessionExists(sessionId) {
            if (this.ctx.sessions.get(sessionId) !== undefined)
                return;
            const persistence = this.ctx.get('sessionPersistence');
            if (persistence !== undefined) {
                const snapshot = await persistence.stat(sessionId);
                if (snapshot !== undefined)
                    return;
                throw new RemoteError('session/not-found', `session "${sessionId}" not found`, { sessionId });
            }
            try {
                (await this.ctx.sessionQuery.observeSession(sessionId, { projectionMode: 'none' }))[Symbol.dispose]();
            }
            catch (error) {
                if (!(error instanceof SessionQueryError) || error.code !== 'SESSION_QUERY_SESSION_NOT_FOUND')
                    throw error;
                throw new RemoteError('session/not-found', `session "${sessionId}" not found`, { sessionId }, { cause: error });
            }
        }
    };
})();
export { Decisions };
export default Decisions;
//# sourceMappingURL=index.js.map