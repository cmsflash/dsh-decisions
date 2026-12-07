/** Caller checks, label lookup and the closing notices line every tool uses. */
import type { Context } from '@deepseek-ai/cordis';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import { type ToolRunContext } from '@deepseek-ai/dsh-tools';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { DecisionStore } from '../store.ts';
import type { DecisionRecord, GivenIn, Instant, ItemRecord, QaFamilyRecord } from '../types.ts';
import type { ToolDeps } from './deps.ts';
/** An object without the keys whose value is `undefined`. */
export type Compact<T> = {
    [K in keyof T as undefined extends T[K] ? never : K]: T[K];
} & {
    [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>;
};
/**
 * Drop the keys a caller left out, so optional fields are absent instead of `undefined`.
 * @param value - an object whose optional values may be `undefined`.
 * @returns a copy without those keys.
 */
export declare function compact<T extends object>(value: T): Compact<T>;
/**
 * Whether an agent is a top-level thread: a live agent whose session is not a subagent. A side conversation
 * (a fork) counts, as the old registry's roots did.
 * @param ctx - the plugin context whose agent registry proves liveness.
 * @param agent - the agent to classify.
 * @returns whether the agent runs as a top-level thread.
 */
export declare function isTopLevel(ctx: Context, agent: Agent): boolean;
/**
 * Whether a thread reports directly to the human rather than to a Manager:
 * un-nested threads and detached Reports report directly; attached nested Reports do not.
 * Without a Workspace registry, every thread reports directly.
 * @param ctx - plugin context carrying the optional Workspace registry.
 * @param sessionId - the thread to classify.
 * @returns whether the thread is human-facing.
 */
export declare function isHumanFacingThread(ctx: Context, sessionId: SessionId): boolean;
/**
 * Refuse a call from code or from an agent that is not a top-level thread.
 * @param deps - the plugin context that knows the top-level agents.
 * @param exec - the call.
 * @param toolName - the tool's name, for the refusal sentence.
 * @returns the calling top-level agent.
 */
export declare function guardCaller(deps: ToolDeps, exec: ToolRunContext, toolName: string): Agent;
/**
 * Write the label a thread addresses an item by.
 * @param store - the store, for the owning thread's letters.
 * @param item - the item.
 * @param entryIndex - a follow-up's index; omitted names the item itself.
 * @returns the label, such as `D12` or `Q3.1`.
 */
export declare function labelOf(store: DecisionStore, item: ItemRecord, entryIndex?: number): string;
/**
 * Resolve a label the model gave.
 * @param store - the store.
 * @param sessionId - the calling thread.
 * @param label - a label the model gave.
 * @returns the item and, for a follow-up label, the entry index; throws `DECISIONS_UNKNOWN_LABEL` otherwise.
 */
export declare function requireItem(store: DecisionStore, sessionId: SessionId, label: string): {
    item: ItemRecord;
    entryIndex?: number;
};
/**
 * Resolve a label that must name a decision itself, not a question, a log entry or a follow-up.
 * @param store - the store.
 * @param sessionId - the calling thread.
 * @param label - a label the model gave.
 * @returns the decision and its label as the store writes it; throws `DECISIONS_UNKNOWN_LABEL` otherwise.
 */
export declare function requireDecision(store: DecisionStore, sessionId: SessionId, label: string, allowArchived?: boolean): {
    item: DecisionRecord;
    label: string;
};
/** Refuse a tool write to an archive copy, including calls that would otherwise be idempotent. */
export declare function requireNotArchived(store: DecisionStore, item: ItemRecord): void;
/**
 * Refuse a change that needs an open decision.
 * @param item - the decision.
 * @param label - its label, for the refusal sentence.
 * @param timeZone - IANA zone of the time in the sentence.
 */
export declare function requireOpen(item: DecisionRecord, label: string, timeZone: string): void;
/**
 * Refuse arguments the schema allows but the action cannot use.
 * @param sentence - what is missing or wrong.
 * @returns never: throws `DECISIONS_INVALID_CONTENT`.
 */
export declare function invalid(sentence: string): never;
/**
 * Read a time the model gave.
 * @param name - the parameter's name, for the refusal sentence.
 * @param value - the time as the model wrote it.
 * @returns the instant, or `undefined` when no time was given; throws `DECISIONS_INVALID_CONTENT` unless the text is
 * ISO 8601 with an offset or `Z`, optionally followed by a bracketed zone name, which is ignored.
 */
export declare function parseTime(name: string, value: string | undefined): Instant | undefined;
/**
 * End a successful result: the sentence, then what the user did since the thread's last tool call.
 * @param store - the store whose notices are taken.
 * @param sessionId - the calling thread.
 * @param sentence - the result sentence.
 * @param timeZone - IANA zone of the times in the notices line.
 * @returns the tool's output value.
 */
export declare function finish(store: DecisionStore, sessionId: SessionId, sentence: string, timeZone: string): Promise<{
    text: string;
}>;
/**
 * Name the place an action was taken in, as the user sees it.
 * @param givenIn - where the answer was given or the question asked.
 * @param view - the view of the item's kind.
 * @returns `the Decisions page`, or `the Decisions view` / `the Q&A view`.
 */
export declare function placeOf(givenIn: GivenIn, view: 'Decisions' | 'Q&A'): string;
/**
 * Refuse an id that names something other than a question.
 * @param label - the id the model gave.
 * @returns never: throws `DECISIONS_UNKNOWN_LABEL`.
 */
export declare function notQuestion(label: string): never;
/**
 * Refuse a change to a dropped item or follow-up.
 * @param item - the decision or family.
 * @param entryIndex - the follow-up concerned; `undefined` checks the item alone.
 * @param label - the id, for the refusal sentence.
 * @param timeZone - IANA zone of the time in the sentence.
 */
export declare function requireLive(item: DecisionRecord | QaFamilyRecord, entryIndex: number | undefined, label: string, timeZone: string): void;
/**
 * List the questions a thread still owes an answer.
 * @param store - the store.
 * @param sessionId - the thread.
 * @returns the ids of its questions and follow-ups that are neither answered nor dropped, in item order.
 */
export declare function unanswered(store: DecisionStore, sessionId: SessionId): string[];
/**
 * List the questions a thread still owes an answer that the user asked in a view or on the page.
 * @param store - the store.
 * @param sessionId - the thread.
 * @returns their ids, in item order.
 */
export declare function unansweredFromViews(store: DecisionStore, sessionId: SessionId): string[];
//# sourceMappingURL=shared.d.ts.map