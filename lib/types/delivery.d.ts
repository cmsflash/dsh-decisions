import type { Context } from '@deepseek-ai/cordis';
import type { DecisionStore } from './store.ts';
import type { AnswerRequest, AnswerResult, AskRequest, AskResult, CancelAnswerRequest, CancelAnswerResult, FollowUpRequest, QuestionResult, SendChatRequest, SendChatResult } from './types.ts';
/** What the delivery reads from the plugin's settings. */
export interface DeliveryOptions {
    /** How many times a failed delivery is tried again before it is left for the next start. */
    readonly retries: number;
    /** Wait before the first retry, in milliseconds; each later wait is twice the one before. */
    readonly retryDelayMs: number;
}
/**
 * Records each action in the store first, then admits an ordinary steered user message to the thread. It follows
 * each message from `recorded` through `sent` to `read`, and sends again what a crash or a cancelled turn lost.
 */
export declare class Delivery {
    protected readonly ctx: Context;
    protected readonly store: DecisionStore;
    protected readonly options: DeliveryOptions;
    private controller;
    private readonly unread;
    private readonly flights;
    private readonly tasks;
    private readonly stopping;
    private chain;
    /** Messages of the Q&A input the thread has not logged yet. The store holds nothing for them. */
    private readonly asks;
    /** Stop orders a running thread has read; each takes effect when that thread's turn ends. */
    private readonly stops;
    /** Above zero while this service removes a pending message itself, so the removal is not taken for the user's. */
    private removing;
    /**
     * @param ctx - the plugin context; listeners and the start-up scan live as long as it does.
     * @param store - the store every action is recorded in.
     * @param options - resolved settings.
     */
    constructor(ctx: Context, store: DecisionStore, options: DeliveryOptions);
    /**
     * Wait until every in-flight delivery, background task and stage write started so far has finished.
     * @returns once no delivery work is pending.
     */
    settled(): Promise<void>;
    /**
     * Stop sending and wait for every delivery under way and its stage write. The owner calls it before closing the store.
     * @returns once nothing of this service writes to the store any more.
     */
    stop(): Promise<void>;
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
     * Deliver what the user typed in the Q&A input. Nothing is recorded: the thread records each question the text holds.
     * @param request - the text and the thread it goes to.
     * @returns `sent` once the thread's inbox holds the message; a hand-over that fails is a `decisions/not-delivered` error.
     */
    ask(request: AskRequest): Promise<AskResult>;
    /**
     * Deliver a direct user chat message to the thread (not wrapped as `QA:`).
     * @param request - the text and target thread.
     * @returns `sent` once admitted to the thread's inbox, or `archived`.
     */
    sendChat(request: SendChatRequest): Promise<SendChatResult>;
    private attachments;
    /** Refuse images the thread's message could not carry, so that a recorded message is not refused on delivery. */
    private checkImages;
    /** @returns the thread's current model when it is known not to read images. */
    private textOnlyModel;
    private ready;
    private conversation;
    private decision;
    private archived;
    private track;
    private background;
    private locate;
    private locateStored;
    private locateAsk;
    private forget;
    private locateEntry;
    private locateAnswer;
    /** Stages only move forward, except that a lost message returns to `recorded`. */
    private advance;
    private deliver;
    /** Prompt admission takes image bytes, not stored references; it stores them again under the same content address. */
    private encoded;
    private resolve;
    /** A failed delivery leaves the message `recorded` and is tried again in the background. */
    private send;
    private attempt;
    /** After the last retry the message stays `recorded`; the start-up scan sends it. */
    private retry;
    /**
     * A pending message left the inbox and this service did not remove it. An edit or a re-steer puts it back within the
     * same call, so the check waits one microtask.
     */
    private discarded;
    /** A thread that was never told of the answer is not told of its retraction either: the untaken notice is taken back. */
    private retract;
    private running;
    private awaitTurnEnd;
    /** Writes `stoppedAt` once; a later call for the same cancel changes nothing. */
    private stopped;
    private removeOwn;
    private restore;
    private resend;
    private pending;
    private removePending;
    private withdrawStop;
    /** The turn that claimed the message ended without logging it. */
    private lost;
    /** Runs when sessions can first be activated: nothing can be delivered, cancelled or read through this service before. */
    private scan;
    private reconcile;
}
//# sourceMappingURL=delivery.d.ts.map