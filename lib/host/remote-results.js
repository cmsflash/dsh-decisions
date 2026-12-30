/**
 * Client-safe result parsers and JSON Schema codecs for the Decisions Remote methods.
 * Result objects strip unknown object keys from future Hosts at every depth.
 */
import { z } from 'zod';
import { imageFieldsShape } from "./image-schema.js";
const PACKAGE = '@dsh-external/dsh-decisions';
const actor = z.enum(['thread', 'user', 'host']);
const givenIn = z.enum(['view', 'page', 'chat', 'relay', 'import']);
const urgencyTier = z.enum(['now', 'soon', 'no_clock', 'low']);
const number = z.number().int().min(1);
const letter = z.string().regex(/^[A-Z]$/u);
const delivery = z.object({
    requestId: z.string(),
    stage: z.enum(['recorded', 'sent', 'read']),
    sentAt: z.string().exactOptional(),
    readAt: z.string().exactOptional(),
}).strip();
const origin = z.object({ thread: z.string(), label: z.string() }).strip();
const images = z.array(z.object(imageFieldsShape).strip()).exactOptional();
const links = z.object({
    origin: origin.exactOptional(),
    supersedes: z.array(number).exactOptional(),
    supersededBy: number.exactOptional(),
}).strip();
const decisionContent = z.object({
    title: z.string().min(1),
    summary: z.string().min(1).exactOptional(),
    comment: z.object({ author: z.string(), date: z.string(), url: z.string(), text: z.string() }).strip().exactOptional(),
    context: z.string(),
    options: z.array(z.object({
        letter,
        text: z.string(),
        draftReply: z.string().exactOptional(),
        irreversible: z.boolean().exactOptional(),
    }).strip()),
    recommendation: z.object({ option: z.string(), reason: z.string() }).strip(),
}).strip();
const qaEntry = z.object({
    index: z.number().int().min(0),
    question: z.string(),
    summary: z.string().min(1).exactOptional(),
    images,
    askedAt: z.string(),
    askedIn: givenIn,
    answer: z.string().exactOptional(),
    answerImages: images,
    answeredAt: z.string().exactOptional(),
    dispatchedTo: z.string().exactOptional(),
    dropped: z.object({ at: z.string(), by: actor }).strip().exactOptional(),
    archivedAt: z.string().exactOptional(),
    origin: origin.exactOptional(),
    delivery: delivery.exactOptional(),
}).strip();
const decisionAnswer = z.object({
    id: z.string(),
    at: z.string(),
    words: z.string(),
    images,
    options: z.array(z.string()),
    revision: number,
    givenIn,
    relayedFrom: z.string().exactOptional(),
    delivery: delivery.exactOptional(),
    cancel: z.object({
        at: z.string(),
        kind: z.enum(['undone', 'stop', 'too_late']),
        delivery: delivery.exactOptional(),
        stoppedAt: z.string().exactOptional(),
    }).strip().exactOptional(),
}).strip();
const historyEntry = z.object({
    at: z.string(),
    by: actor,
    what: z.enum([
        'raised', 'rewritten', 'follow_up_asked', 'follow_up_answered', 'follow_up_dispatched',
        'answered', 'answer_cancelled', 'acting', 'done', 'closed', 'reopened',
        'dropped', 'restored', 'waiting_on', 'urgency', 'imported', 'history_trimmed',
    ]),
    note: z.string().exactOptional(),
    entryIndex: z.number().int().min(1).exactOptional(),
    previous: decisionContent.exactOptional(),
}).strip();
const decisionRecord = z.object({
    kind: z.literal('decision'),
    id: z.string(),
    sessionId: z.string(),
    number,
    ...decisionContent.shape,
    revision: number,
    followUps: z.array(qaEntry),
    waitingOn: z.string().exactOptional(),
    state: z.enum(['open', 'answered', 'dropped', 'closed']),
    droppedFrom: z.enum(['open', 'answered', 'closed']).exactOptional(),
    closeReason: z.enum(['moot', 'handed_over', 'withdrawn', 'superseded']).exactOptional(),
    stateNote: z.string().exactOptional(),
    answers: z.array(decisionAnswer),
    consequence: z.object({ status: z.enum(['acting', 'done']), text: z.string(), at: z.string() }).strip().exactOptional(),
    urgency: z.object({ tier: urgencyTier, reason: z.string().exactOptional() }).strip().exactOptional(),
    links,
    raisedAt: z.string(),
    updatedAt: z.string(),
    closedAt: z.string().exactOptional(),
    history: z.array(historyEntry),
}).strip();
const qaFamilyRecord = z.object({
    kind: z.literal('qa'),
    id: z.string(),
    sessionId: z.string(),
    number,
    entries: z.array(qaEntry).min(1),
    about: z.string().exactOptional(),
    state: z.enum(['live', 'dropped']),
    links,
    raisedAt: z.string(),
    updatedAt: z.string(),
    history: z.array(historyEntry),
}).strip();
const logEntryRecord = z.object({
    kind: z.literal('log'),
    id: z.string(),
    sessionId: z.string(),
    number,
    entryKind: z.enum(['call', 'instruction']),
    title: z.string().min(1),
    text: z.string(),
    reason: z.string().exactOptional(),
    at: z.string(),
    replaces: number.exactOptional(),
    loggedAt: z.string(),
}).strip();
const itemRecord = z.discriminatedUnion('kind', [decisionRecord, qaFamilyRecord, logEntryRecord]);
const questionRecord = z.discriminatedUnion('kind', [decisionRecord, qaFamilyRecord]);
const archiveFields = {
    archivedAt: z.string(),
    archivedReason: z.enum(['done', 'closed', 'dropped', 'user']),
};
const archivedDecisionRecord = decisionRecord.extend(archiveFields).strip();
const archivedQaFamilyRecord = qaFamilyRecord.extend({ ...archiveFields, answerOnly: z.literal(true).exactOptional() }).strip();
const archivedLogEntryRecord = logEntryRecord.extend(archiveFields).strip();
const archivedItemRecord = z.discriminatedUnion('kind', [archivedDecisionRecord, archivedQaFamilyRecord, archivedLogEntryRecord]);
// Stripping the live variant would also succeed for an archived record, so match the metadata-bearing variant first.
const readableItemRecord = z.union([archivedItemRecord, itemRecord]);
const archiveCounts = z.object({ decision: z.number().int().min(0), qa: z.number().int().min(0), log: z.number().int().min(0) }).strip();
const legacy = z.object({
    migratedAt: z.string(),
    decisionsPath: z.string().exactOptional(),
    qaPath: z.string().exactOptional(),
    logPath: z.string().exactOptional(),
}).strip();
const threadSummary = z.object({
    sessionId: z.string(),
    enabled: z.boolean(),
    letters: z.object({ decision: letter, qa: letter, log: letter }).strip(),
    qaSeenAt: z.string().exactOptional(),
    legacy: legacy.exactOptional(),
}).strip();
const itemSummary = z.object({
    id: z.string(),
    sessionId: z.string(),
    kind: z.enum(['decision', 'qa', 'log']),
    number,
    label: z.string(),
    title: z.string(),
    summary: z.string().exactOptional(),
    state: z.enum(['open', 'answered', 'dropped', 'closed', 'live', 'logged']),
    move: z.enum(['user', 'thread', 'report', 'none']),
    urgency: urgencyTier.exactOptional(),
    unseenAnswer: z.boolean().exactOptional(),
    raisedAt: z.string(),
    importedAt: z.string().exactOptional(),
    updatedAt: z.string(),
}).strip();
const follow = z.discriminatedUnion('type', [
    z.object({ type: z.literal('baseline'), threads: z.array(threadSummary), items: z.array(itemSummary) }).strip(),
    z.object({ type: z.literal('item'), item: itemSummary }).strip(),
    z.object({ type: z.literal('item-removed'), id: z.string(), sessionId: z.string() }).strip(),
    z.object({ type: z.literal('thread'), thread: threadSummary }).strip(),
    z.object({ type: z.literal('thread-removed'), sessionId: z.string() }).strip(),
]);
const answer = z.discriminatedUnion('outcome', [
    z.object({ outcome: z.literal('recorded'), answerId: z.string(), item: decisionRecord }).strip(),
    z.object({ outcome: z.literal('stale'), item: decisionRecord }).strip(),
    z.object({ outcome: z.literal('not_open'), item: decisionRecord }).strip(),
    z.object({ outcome: z.literal('archived'), item: decisionRecord }).strip(),
]);
const cancelAnswer = z.object({
    outcome: z.enum(['undone', 'stop_sent', 'too_late', 'not_cancellable']),
    item: decisionRecord,
}).strip();
const followUp = z.discriminatedUnion('outcome', [
    z.object({ outcome: z.literal('recorded'), label: z.string(), item: questionRecord }).strip(),
    z.object({ outcome: z.literal('not_open'), item: questionRecord.nullable() }).strip(),
    z.object({ outcome: z.literal('archived'), item: questionRecord.nullable() }).strip(),
    z.object({ outcome: z.literal('sent'), item: z.literal(null) }).strip(),
]);
const ask = z.object({ outcome: z.enum(['sent', 'archived']), item: z.literal(null) }).strip();
const agentThreadSnapshot = z.object({
    sessionId: z.string(),
    running: z.boolean(),
    lastHumanTurnAt: z.number().exactOptional(),
    lastAgentTurnAt: z.number().exactOptional(),
    question: z.string().exactOptional(),
    answer: z.string().exactOptional(),
    answerKey: z.string().exactOptional(),
    errorType: z.string().exactOptional(),
}).strip();
/** Schemas of successful unary values and each `decisions/follow` stream frame, keyed by method name. */
export const remoteResultSchemas = {
    follow,
    thread: z.object({ thread: threadSummary.nullable(), items: z.array(itemRecord) }).strip(),
    item: readableItemRecord.nullable(),
    history: z.object({ items: z.array(readableItemRecord), nextCursor: z.string().exactOptional() }).strip(),
    answer,
    cancelAnswer,
    followUp,
    ask,
    sendChat: z.object({ outcome: z.enum(['sent', 'archived']) }).strip(),
    transcribe: z.object({ text: z.string() }).strip(),
    agents: z.object({ threads: z.array(agentThreadSnapshot) }).strip(),
    drop: readableItemRecord,
    restore: itemRecord,
    archived: z.object({
        items: z.array(archivedItemRecord), total: z.number().int().min(0), nextCursor: z.string().exactOptional(),
    }).strip(),
    archivedCount: archiveCounts,
    archive: archivedItemRecord,
    archiveEntry: questionRecord,
    markSeen: z.void(),
    export: z.object({ markdown: z.string() }).strip(),
    enable: z.void(),
    import: z.object({
        outcome: z.enum(['imported', 'dry_run', 'refused']),
        labels: z.array(z.string()),
        problems: z.array(z.string()),
    }).strip(),
};
/**
 * Build a strict Remote codec and retain an explicit projection failure when Zod has no JSON Schema representation.
 * @param symbol - package-local result or frame symbol.
 * @param schema - parser of the successful unary value or stream frame.
 * @returns the codec with its fully qualified type symbol and, when representable, its JSON Schema.
 */
export function resultJsonSchema(symbol, schema) {
    try {
        return {
            mode: 'strict', typeSymbol: `${PACKAGE}#${symbol}`, create: () => schema, jsonSchema: z.toJSONSchema(schema),
        };
    }
    catch (error) {
        return {
            mode: 'strict', typeSymbol: `${PACKAGE}#${symbol}`, create: () => schema,
            jsonSchemaError: `JSON Schema projection failed: ${String(error)}`,
        };
    }
}
//# sourceMappingURL=remote-results.js.map