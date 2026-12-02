/** Client-safe result parsers and JSON Schema codecs for the Decisions Remote methods. */
import { z } from 'zod'
import type { TypertRemoteCodecSpec } from '@deepseek-ai/dsh-typert-protocol'

const PACKAGE = '@dsh-external/dsh-decisions'
const actor = z.enum(['thread', 'user', 'host'])
const givenIn = z.enum(['view', 'page', 'chat', 'relay', 'import'])
const urgencyTier = z.enum(['now', 'soon', 'no_clock', 'low'])
const number = z.number().int().min(1)
const letter = z.string().regex(/^[A-Z]$/u)

const delivery = z.object({
  requestId: z.string(),
  stage: z.enum(['recorded', 'sent', 'read']),
  sentAt: z.string().exactOptional(),
  readAt: z.string().exactOptional(),
}).strict()

const origin = z.object({ thread: z.string(), label: z.string() }).strict()
const links = z.object({
  origin: origin.exactOptional(),
  supersedes: z.array(number).exactOptional(),
  supersededBy: number.exactOptional(),
}).strict()

const decisionContent = z.object({
  title: z.string().min(1),
  comment: z.object({ author: z.string(), date: z.string(), url: z.string(), text: z.string() }).strict().exactOptional(),
  context: z.string(),
  options: z.array(z.object({
    letter,
    text: z.string(),
    draftReply: z.string().exactOptional(),
    irreversible: z.boolean().exactOptional(),
  }).strict()),
  recommendation: z.object({ option: z.string(), reason: z.string() }).strict(),
}).strict()

const qaEntry = z.object({
  index: z.number().int().min(0),
  question: z.string(),
  askedAt: z.string(),
  askedIn: givenIn,
  answer: z.string().exactOptional(),
  answeredAt: z.string().exactOptional(),
  dispatchedTo: z.string().exactOptional(),
  dropped: z.object({ at: z.string(), by: actor }).strict().exactOptional(),
  origin: origin.exactOptional(),
  delivery: delivery.exactOptional(),
}).strict()

const decisionAnswer = z.object({
  id: z.string(),
  at: z.string(),
  words: z.string(),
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
  }).strict().exactOptional(),
}).strict()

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
}).strict()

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
  consequence: z.object({ status: z.enum(['acting', 'done']), text: z.string(), at: z.string() }).strict().exactOptional(),
  urgency: z.object({ tier: urgencyTier, reason: z.string().exactOptional() }).strict().exactOptional(),
  links,
  raisedAt: z.string(),
  updatedAt: z.string(),
  closedAt: z.string().exactOptional(),
  history: z.array(historyEntry),
}).strict()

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
}).strict()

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
}).strict()

const itemRecord = z.discriminatedUnion('kind', [decisionRecord, qaFamilyRecord, logEntryRecord])
const questionRecord = z.discriminatedUnion('kind', [decisionRecord, qaFamilyRecord])
const archiveFields = {
  archivedAt: z.string(),
  archivedReason: z.enum(['done', 'closed', 'dropped', 'user']),
}
const archivedDecisionRecord = decisionRecord.extend(archiveFields).strict()
const archivedQaFamilyRecord = qaFamilyRecord.extend(archiveFields).strict()
const archivedLogEntryRecord = logEntryRecord.extend(archiveFields).strict()
const archivedItemRecord = z.discriminatedUnion('kind', [archivedDecisionRecord, archivedQaFamilyRecord, archivedLogEntryRecord])
const readableItemRecord = z.union([itemRecord, archivedItemRecord])
const readableDecisionRecord = z.union([decisionRecord, archivedDecisionRecord])
const readableQuestionRecord = z.union([questionRecord, archivedDecisionRecord, archivedQaFamilyRecord])
const archiveCounts = z.object({ decision: z.number().int().min(0), qa: z.number().int().min(0), log: z.number().int().min(0) }).strict()

const legacy = z.object({
  migratedAt: z.string(),
  decisionsPath: z.string().exactOptional(),
  qaPath: z.string().exactOptional(),
  logPath: z.string().exactOptional(),
}).strict()
const threadSummary = z.object({
  sessionId: z.string(),
  enabled: z.boolean(),
  letters: z.object({ decision: letter, qa: letter, log: letter }).strict(),
  qaSeenAt: z.string().exactOptional(),
  legacy: legacy.exactOptional(),
  archived: archiveCounts,
}).strict()
const itemSummary = z.object({
  id: z.string(),
  sessionId: z.string(),
  kind: z.enum(['decision', 'qa', 'log']),
  number,
  label: z.string(),
  title: z.string(),
  state: z.enum(['open', 'answered', 'dropped', 'closed', 'live', 'logged']),
  move: z.enum(['user', 'thread', 'report', 'none']),
  urgency: urgencyTier.exactOptional(),
  unseenAnswer: z.boolean().exactOptional(),
  raisedAt: z.string(),
  importedAt: z.string().exactOptional(),
  updatedAt: z.string(),
  archivedAt: z.string().exactOptional(),
  archivedReason: z.enum(['done', 'closed', 'dropped', 'user']).exactOptional(),
}).strict()

const follow = z.discriminatedUnion('type', [
  z.object({ type: z.literal('baseline'), threads: z.array(threadSummary), items: z.array(itemSummary) }).strict(),
  z.object({ type: z.literal('item'), item: itemSummary }).strict(),
  z.object({ type: z.literal('item-removed'), id: z.string(), sessionId: z.string() }).strict(),
  z.object({ type: z.literal('thread'), thread: threadSummary }).strict(),
  z.object({ type: z.literal('thread-removed'), sessionId: z.string() }).strict(),
])
const answer = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('recorded'), answerId: z.string(), item: readableDecisionRecord }).strict(),
  z.object({ outcome: z.literal('stale'), item: readableDecisionRecord }).strict(),
  z.object({ outcome: z.literal('not_open'), item: readableDecisionRecord }).strict(),
  z.object({ outcome: z.literal('archived'), item: readableDecisionRecord }).strict(),
])
const cancelAnswer = z.object({
  outcome: z.enum(['undone', 'stop_sent', 'too_late', 'not_cancellable']),
  item: readableDecisionRecord,
}).strict()
const followUp = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('recorded'), label: z.string(), item: readableQuestionRecord }).strict(),
  z.object({ outcome: z.literal('not_open'), item: readableQuestionRecord.nullable() }).strict(),
  z.object({ outcome: z.literal('archived'), item: readableQuestionRecord.nullable() }).strict(),
  z.object({ outcome: z.literal('sent'), item: z.literal(null) }).strict(),
])
const ask = z.object({ outcome: z.enum(['sent', 'archived']), item: z.literal(null) }).strict()

/** Schemas of successful unary values and each `decisions/follow` stream frame, keyed by method name. */
export const remoteResultSchemas = {
  follow,
  thread: z.object({ thread: threadSummary.nullable(), items: z.array(itemRecord) }).strict(),
  item: readableItemRecord.nullable(),
  history: z.object({ items: z.array(readableItemRecord), nextCursor: z.string().exactOptional() }).strict(),
  answer,
  cancelAnswer,
  followUp,
  ask,
  drop: readableItemRecord,
  restore: itemRecord,
  archived: z.object({ items: z.array(archivedItemRecord), nextCursor: z.string().exactOptional() }).strict(),
  archive: archivedItemRecord,
  markSeen: z.void(),
  export: z.object({ markdown: z.string() }).strict(),
  enable: z.void(),
  import: z.object({
    outcome: z.enum(['imported', 'dry_run', 'refused']),
    labels: z.array(z.string()),
    problems: z.array(z.string()),
  }).strict(),
} as const

/**
 * Build a strict Remote codec and retain an explicit projection failure when Zod has no JSON Schema representation.
 * @param symbol - package-local result or frame symbol.
 * @param schema - parser of the successful unary value or stream frame.
 * @returns the codec with its fully qualified type symbol and, when representable, its JSON Schema.
 */
export function resultJsonSchema(symbol: string, schema: z.ZodType): TypertRemoteCodecSpec {
  try {
    return {
      mode: 'strict', typeSymbol: `${PACKAGE}#${symbol}`, create: () => schema, jsonSchema: z.toJSONSchema(schema),
    }
  } catch (error) {
    return {
      mode: 'strict', typeSymbol: `${PACKAGE}#${symbol}`, create: () => schema,
      jsonSchemaError: `JSON Schema projection failed: ${String(error)}`,
    }
  }
}
