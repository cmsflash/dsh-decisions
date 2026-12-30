var __addDisposableResource = (this && this.__addDisposableResource) || function (env, value, async) {
    if (value !== null && value !== void 0) {
        if (typeof value !== "object" && typeof value !== "function") throw new TypeError("Object expected.");
        var dispose, inner;
        if (async) {
            if (!Symbol.asyncDispose) throw new TypeError("Symbol.asyncDispose is not defined.");
            dispose = value[Symbol.asyncDispose];
        }
        if (dispose === void 0) {
            if (!Symbol.dispose) throw new TypeError("Symbol.dispose is not defined.");
            dispose = value[Symbol.dispose];
            if (async) inner = dispose;
        }
        if (typeof dispose !== "function") throw new TypeError("Object not disposable.");
        if (inner) dispose = function() { try { inner.call(this); } catch (e) { return Promise.reject(e); } };
        env.stack.push({ value: value, dispose: dispose, async: async });
    }
    else if (async) {
        env.stack.push({ async: true });
    }
    return value;
};
var __disposeResources = (this && this.__disposeResources) || (function (SuppressedError) {
    return function (env) {
        function fail(e) {
            env.error = env.hasError ? new SuppressedError(e, env.error, "An error was suppressed during disposal.") : e;
            env.hasError = true;
        }
        var r, s = 0;
        function next() {
            while (r = env.stack.pop()) {
                try {
                    if (!r.async && s === 1) return s = 0, env.stack.push(r), Promise.resolve().then(next);
                    if (r.dispose) {
                        var result = r.dispose.call(r.value);
                        if (r.async) return s |= 2, Promise.resolve(result).then(next, function(e) { fail(e); return next(); });
                    }
                    else s |= 1;
                }
                catch (e) {
                    fail(e);
                }
            }
            if (s === 1) return env.hasError ? Promise.reject(env.error) : Promise.resolve();
            if (env.hasError) throw env.error;
        }
        return next();
    };
})(typeof SuppressedError === "function" ? SuppressedError : function (error, suppressed, message) {
    var e = new Error(message);
    return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
});
import { SessionQueryError } from '@deepseek-ai/dsh-session-query';
import { withoutHeadings } from "./markdown.js";
const AGENT_DRAFTED_PREFIX = /^\s*\[agent-drafted:/u;
const READ_CONCURRENCY = 8;
function extractText(content) {
    let result = '';
    for (const block of content) {
        if (block.type === 'text' && typeof block.text === 'string')
            result += block.text;
    }
    return result;
}
/**
 * Tell whether a user-role message carries an inter-agent `[agent-drafted: ...]` header.
 * @param text - concatenated text blocks of the message.
 * @returns true when the message is agent-to-agent communication rather than a direct human turn.
 */
export function isAgentDraftedMessage(text) {
    return AGENT_DRAFTED_PREFIX.test(text);
}
const TURN_END_ERRORS = {
    interrupted: 'Interrupted',
    aborted: 'Aborted',
    'max-tokens': 'Max tokens',
    blocked: 'Blocked',
    forked: 'Forked',
};
/**
 * Format a non-completed `turn/end` reason as a concise error/interruption type label.
 * @param reason - the turn end reason from the session log.
 * @returns concise error/interruption type string, or `undefined` when the turn completed normally.
 */
export function formatTurnEndError(reason) {
    if (reason.kind === 'completed')
        return undefined;
    if (reason.kind === 'error') {
        const code = reason.error.code.trim();
        return code === '' ? 'Error' : code;
    }
    return TURN_END_ERRORS[reason.kind] ?? reason.kind;
}
/**
 * Derive one thread's Agents-deck snapshot (timestamps, last human turn, and last assistant reply or error type) from its events.
 * @param sessionId - thread id.
 * @param events - ordered session log events.
 * @param running - whether the thread's live agent is currently running.
 * @returns extracted snapshot for sorting, Q&A-style display, and read-aloud.
 */
export function extractAgentThreadSnapshot(sessionId, events, running) {
    let lastHumanTurn;
    let lastAssistantText;
    let lastTurnEnd;
    let lastTurnStart;
    for (let index = events.length - 1; index >= 0; index -= 1) {
        const event = events[index];
        if (lastHumanTurn === undefined && event.type === 'user/message' && event.data.source.kind === 'user') {
            const raw = extractText(event.data.content);
            if (!isAgentDraftedMessage(raw)) {
                lastHumanTurn = { seq: event.seq, time: event.time, text: raw.trim() };
            }
        }
        else if (lastAssistantText === undefined && event.type === 'assistant/message') {
            const text = extractText(event.data.message.content).trim();
            if (text !== '') {
                lastAssistantText = { seq: event.seq, time: event.time, text };
            }
        }
        else if (lastTurnEnd === undefined && event.type === 'turn/end') {
            lastTurnEnd = { seq: event.seq, time: event.time, turn: event.data.turn, reason: event.data.reason };
        }
        else if (lastTurnStart === undefined && event.type === 'turn/start') {
            lastTurnStart = { seq: event.seq, time: event.time, turn: event.data.turn };
        }
        if (lastHumanTurn !== undefined && lastAssistantText !== undefined && lastTurnEnd !== undefined && lastTurnStart !== undefined) {
            break;
        }
    }
    const assistantAfterHuman = lastAssistantText !== undefined
        && (lastHumanTurn === undefined || lastAssistantText.seq > lastHumanTurn.seq)
        ? lastAssistantText
        : undefined;
    let lastAgentTurnAt;
    let answer;
    let answerKey;
    let errorType;
    if (running) {
        lastAgentTurnAt = lastTurnEnd?.time ?? lastAssistantText?.time;
        if (assistantAfterHuman !== undefined) {
            answer = assistantAfterHuman.text;
            answerKey = `msg:${assistantAfterHuman.seq}`;
        }
    }
    else if (lastTurnEnd !== undefined && (lastTurnStart === undefined || lastTurnEnd.turn >= lastTurnStart.turn)) {
        lastAgentTurnAt = lastTurnEnd.time;
        const formattedError = formatTurnEndError(lastTurnEnd.reason);
        if (formattedError !== undefined) {
            errorType = formattedError;
            answer = formattedError;
            answerKey = `turn-end:${lastTurnEnd.seq}`;
        }
        else if (assistantAfterHuman !== undefined) {
            answer = assistantAfterHuman.text;
            answerKey = `msg:${assistantAfterHuman.seq}`;
        }
    }
    else if (lastTurnStart !== undefined) {
        errorType = 'Interrupted';
        answer = 'Interrupted';
        answerKey = `interrupted:${lastTurnStart.seq}`;
        lastAgentTurnAt = lastAssistantText?.time ?? lastTurnStart.time;
    }
    else {
        lastAgentTurnAt = lastAssistantText?.time;
        if (assistantAfterHuman !== undefined) {
            answer = assistantAfterHuman.text;
            answerKey = `msg:${assistantAfterHuman.seq}`;
        }
    }
    return {
        sessionId,
        running,
        ...lastHumanTurn === undefined ? {} : { lastHumanTurnAt: lastHumanTurn.time, question: lastHumanTurn.text },
        ...lastAgentTurnAt === undefined ? {} : { lastAgentTurnAt },
        ...answer === undefined ? {} : { answer },
        ...answerKey === undefined ? {} : { answerKey },
        ...errorType === undefined ? {} : { errorType },
    };
}
/**
 * Observe one session without waking a cold thread and extract its Agents-deck snapshot.
 * @param ctx - Host plugin context with `agents` and `sessionQuery`.
 * @param sessionId - thread to inspect.
 * @returns snapshot, or `undefined` when the session no longer exists.
 */
export async function readAgentThreadSnapshot(ctx, sessionId) {
    try {
        const env_1 = { stack: [], error: void 0, hasError: false };
        try {
            const observed = __addDisposableResource(env_1, await ctx.sessionQuery.observeSession(sessionId, { projectionMode: 'none' }), false);
            const running = ctx.agents.get(sessionId)?.status === 'running';
            return extractAgentThreadSnapshot(sessionId, observed.events, running);
        }
        catch (e_1) {
            env_1.error = e_1;
            env_1.hasError = true;
        }
        finally {
            __disposeResources(env_1);
        }
    }
    catch (error) {
        if (error instanceof SessionQueryError && error.code === 'SESSION_QUERY_SESSION_NOT_FOUND')
            return undefined;
        throw error;
    }
}
/**
 * Read Agents-deck snapshots for a batch of session ids with bounded concurrency.
 * @param ctx - Host plugin context.
 * @param sessionIds - requested session ids.
 * @returns resolved snapshots for all existing sessions, preserving order.
 */
export async function readAgentThreads(ctx, sessionIds) {
    const unique = [...new Set(sessionIds)];
    const results = new Array(unique.length);
    let nextIndex = 0;
    const workerCount = Math.min(READ_CONCURRENCY, unique.length);
    const workers = Array.from({ length: workerCount }, async () => {
        while (nextIndex < unique.length) {
            const current = nextIndex;
            nextIndex += 1;
            results[current] = await readAgentThreadSnapshot(ctx, unique[current]);
        }
    });
    await Promise.all(workers);
    return { threads: results.filter((item) => item !== undefined) };
}
/**
 * Build spoken Markdown for an Agents-deck card via `dsh-read-aloud`.
 * @param ctx - Host plugin context.
 * @param sessionId - thread id.
 * @returns Markdown speech payload, or `undefined` when the thread has no answer yet.
 */
export async function resolveAgentSpeech(ctx, sessionId) {
    const snapshot = await readAgentThreadSnapshot(ctx, sessionId);
    if (snapshot?.answer === undefined)
        return undefined;
    const answer = withoutHeadings(snapshot.answer);
    const text = snapshot.question !== undefined && snapshot.question !== ''
        ? `Question. ${snapshot.question}\n\nAnswer.\n\n${answer}`
        : `Answer.\n\n${answer}`;
    return { kind: 'markdown', text };
}
//# sourceMappingURL=agents-deck.js.map