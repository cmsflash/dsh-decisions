/** Host-side thread snapshot extraction for the global On the Go Agents deck. */
import type { Context } from '@deepseek-ai/cordis';
import type { SessionEvent, SessionId, TurnEndReason } from '@deepseek-ai/dsh-session/types';
import type { AgentThreadSnapshot, AgentsView } from './types.ts';
/**
 * Tell whether a user-role message carries an inter-agent `[agent-drafted: ...]` header.
 * @param text - concatenated text blocks of the message.
 * @returns true when the message is agent-to-agent communication rather than a direct human turn.
 */
export declare function isAgentDraftedMessage(text: string): boolean;
/**
 * Format a non-completed `turn/end` reason as a concise error/interruption type label.
 * @param reason - the turn end reason from the session log.
 * @returns concise error/interruption type string, or `undefined` when the turn completed normally.
 */
export declare function formatTurnEndError(reason: TurnEndReason): string | undefined;
/**
 * Derive one thread's Agents-deck snapshot (timestamps, last human turn, and last assistant reply or error type) from its events.
 * @param sessionId - thread id.
 * @param events - ordered session log events.
 * @param running - whether the thread's live agent is currently running.
 * @returns extracted snapshot for sorting, Q&A-style display, and read-aloud.
 */
export declare function extractAgentThreadSnapshot(sessionId: SessionId, events: readonly SessionEvent[], running: boolean): AgentThreadSnapshot;
/**
 * Observe one session without waking a cold thread and extract its Agents-deck snapshot.
 * @param ctx - Host plugin context with `agents` and `sessionQuery`.
 * @param sessionId - thread to inspect.
 * @returns snapshot, or `undefined` when the session no longer exists.
 */
export declare function readAgentThreadSnapshot(ctx: Context, sessionId: SessionId): Promise<AgentThreadSnapshot | undefined>;
/**
 * Read Agents-deck snapshots for a batch of session ids with bounded concurrency.
 * @param ctx - Host plugin context.
 * @param sessionIds - requested session ids.
 * @returns resolved snapshots for all existing sessions, preserving order.
 */
export declare function readAgentThreads(ctx: Context, sessionIds: readonly SessionId[]): Promise<AgentsView>;
/**
 * Build spoken Markdown for an Agents-deck card via `dsh-read-aloud`.
 * @param ctx - Host plugin context.
 * @param sessionId - thread id.
 * @returns Markdown speech payload, or `undefined` when the thread has no answer yet.
 */
export declare function resolveAgentSpeech(ctx: Context, sessionId: SessionId): Promise<{
    readonly text: string;
    readonly kind: 'markdown';
} | undefined>;
//# sourceMappingURL=agents-deck.d.ts.map