/** Storage domain of the decision store and the schemas every stored record must pass. */
import { z } from 'zod'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import { attachedImageShape } from './image-schema.ts'
import type { ArchivedItemRecord, AttachedImage, DecisionAnswerId, DecisionItemId, ItemRecord, ThreadRecord } from './types.ts'

const instant = z.iso.datetime({ precision: 3 })
const sessionId = z.string().min(1).transform(SessionId)
const itemId = z.string().regex(/^dui_[0-9a-f]{32}$/u).transform(value => brandString<DecisionItemId>(value))
const answerId = z.string().regex(/^dua_[0-9a-f]{32}$/u).transform(value => brandString<DecisionAnswerId>(value))
const requestId = z.string().min(1).transform(value => brandString<SessionRequestId>(value))
const letter = z.string().regex(/^[A-Z]$/u)
const number = z.number().int().min(1)
const actor = z.enum(['thread', 'user', 'host'])
const givenIn = z.enum(['view', 'page', 'chat', 'relay', 'import'])
const urgencyTier = z.enum(['now', 'soon', 'no_clock', 'low'])

const delivery = z.object({
  requestId,
  stage: z.enum(['recorded', 'sent', 'read']),
  sentAt: instant.exactOptional(),
  readAt: instant.exactOptional(),
}).strict()

const attachedImage: z.ZodType<AttachedImage> = z.object(attachedImageShape).strict()

const images = z.array(attachedImage).min(1)

const origin = z.object({ thread: z.string(), label: z.string() }).strict()

const links = z.object({
  origin: origin.exactOptional(),
  supersedes: z.array(number).exactOptional(),
  supersededBy: number.exactOptional(),
}).strict()

const content = {
  title: z.string().min(1),
  summary: z.string().min(1).exactOptional(),
  comment: z.object({ author: z.string(), date: z.string(), url: z.string(), text: z.string() }).strict().exactOptional(),
  context: z.string(),
  options: z.array(z.object({
    letter,
    text: z.string(),
    draftReply: z.string().exactOptional(),
    irreversible: z.boolean().exactOptional(),
  }).strict()),
  recommendation: z.object({ option: z.string(), reason: z.string() }).strict(),
}

const qaEntry = z.object({
  index: z.number().int().min(0),
  question: z.string(),
  summary: z.string().min(1).exactOptional(),
  images: images.exactOptional(),
  askedAt: instant,
  askedIn: givenIn,
  answer: z.string().exactOptional(),
  answerImages: images.exactOptional(),
  answeredAt: instant.exactOptional(),
  dispatchedTo: z.string().exactOptional(),
  dropped: z.object({ at: instant, by: actor }).strict().exactOptional(),
  archivedAt: instant.exactOptional(),
  origin: origin.exactOptional(),
  delivery: delivery.exactOptional(),
}).strict()

const answer = z.object({
  id: answerId,
  at: instant,
  words: z.string(),
  images: images.exactOptional(),
  options: z.array(z.string()),
  revision: number,
  givenIn,
  relayedFrom: z.string().exactOptional(),
  delivery: delivery.exactOptional(),
  cancel: z.object({
    at: instant,
    kind: z.enum(['undone', 'stop', 'too_late']),
    delivery: delivery.exactOptional(),
    stoppedAt: instant.exactOptional(),
  }).strict().exactOptional(),
}).strict()

const historyEntry = z.object({
  at: instant,
  by: actor,
  what: z.enum([
    'raised', 'rewritten', 'follow_up_asked', 'follow_up_answered', 'follow_up_dispatched',
    'answered', 'answer_cancelled', 'acting', 'done', 'closed', 'reopened',
    'dropped', 'restored', 'waiting_on', 'urgency', 'imported', 'history_trimmed',
  ]),
  note: z.string().exactOptional(),
  entryIndex: z.number().int().min(1).exactOptional(),
  previous: z.object(content).strict().exactOptional(),
}).strict()

const decision = z.object({
  kind: z.literal('decision'),
  id: itemId,
  sessionId,
  number,
  ...content,
  revision: number,
  followUps: z.array(qaEntry),
  waitingOn: z.string().exactOptional(),
  state: z.enum(['open', 'answered', 'dropped', 'closed']),
  droppedFrom: z.enum(['open', 'answered', 'closed']).exactOptional(),
  closeReason: z.enum(['moot', 'handed_over', 'withdrawn', 'superseded']).exactOptional(),
  stateNote: z.string().exactOptional(),
  answers: z.array(answer),
  consequence: z.object({ status: z.enum(['acting', 'done']), text: z.string(), at: instant }).strict().exactOptional(),
  urgency: z.object({ tier: urgencyTier, reason: z.string().exactOptional() }).strict().exactOptional(),
  links,
  raisedAt: instant,
  updatedAt: instant,
  closedAt: instant.exactOptional(),
  history: z.array(historyEntry),
}).strict()

const qaFamily = z.object({
  kind: z.literal('qa'),
  id: itemId,
  sessionId,
  number,
  entries: z.array(qaEntry).min(1),
  about: z.string().exactOptional(),
  state: z.enum(['live', 'dropped']),
  links,
  raisedAt: instant,
  updatedAt: instant,
  history: z.array(historyEntry),
}).strict()

const logEntry = z.object({
  kind: z.literal('log'),
  id: itemId,
  sessionId,
  number,
  entryKind: z.enum(['call', 'instruction']),
  title: z.string().min(1),
  text: z.string(),
  reason: z.string().exactOptional(),
  at: instant,
  replaces: number.exactOptional(),
  loggedAt: instant,
}).strict()

const archiveFields = {
  archivedAt: instant,
  archivedReason: z.enum(['done', 'closed', 'dropped', 'user']),
}

/** Schema of one archived item, retaining the complete live record. */
export const archivedItemSchema: z.ZodType<ArchivedItemRecord> = recordSchema(z.discriminatedUnion('kind', [
  decision.extend(archiveFields).strict(),
  qaFamily.extend(archiveFields).strict(),
  logEntry.extend(archiveFields).strict(),
]))

const legacy = z.object({
  migratedAt: instant,
  decisionsPath: z.string().exactOptional(),
  qaPath: z.string().exactOptional(),
  logPath: z.string().exactOptional(),
}).strict()

const archiveMigration = z.object({ archiveMigration: z.number().int().min(0).max(1) }).strict()

function objectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function originalOrder<T>(raw: unknown, parsed: T): T {
  if (Array.isArray(raw) && Array.isArray(parsed)) return parsed.map((value, index) => originalOrder(raw[index], value)) as T
  if (!objectRecord(raw) || !objectRecord(parsed)) return parsed
  const ordered: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (key in parsed) ordered[key] = originalOrder(value, parsed[key])
  }
  /* v8 ignore next 3 -- the current record schemas declare no defaults; any future default follows source keys. */
  for (const [key, value] of Object.entries(parsed)) {
    if (!(key in raw)) ordered[key] = value
  }
  return ordered as T
}

/** Validate normally but retain the source document's key order through the migration's re-serialisation invariant. */
function recordSchema<T>(schema: z.ZodType<T>): z.ZodType<T> {
  let source: unknown
  // Zod runs this pair synchronously, so each transform sees the raw document its preprocess just accepted.
  const validated = z.preprocess((raw) => {
    source = raw
    return raw
  }, schema)
  return validated.transform(parsed => originalOrder(source, parsed))
}

/** Schema of one stored item, discriminated on `kind`. */
export const itemSchema: z.ZodType<ItemRecord> = recordSchema(z.discriminatedUnion('kind', [decision, qaFamily, logEntry]))

/** Schema of one stored thread record. */
export const threadSchema: z.ZodType<ThreadRecord> = z.object({
  sessionId,
  enabled: z.boolean(),
  enabledAt: instant.exactOptional(),
  enabledBy: z.enum(['skill', 'view']).exactOptional(),
  letters: z.object({ decision: letter, qa: letter, log: letter }).strict(),
  next: z.object({ decision: number, qa: number, log: number }).strict(),
  notices: z.array(z.object({
    at: instant,
    what: z.enum(['dropped', 'restored', 'answered', 'asked', 'retracted']),
    labels: z.array(z.string()),
    answerId: answerId.exactOptional(),
  }).strict()),
  qaSeenAt: instant.exactOptional(),
  legacy: legacy.exactOptional(),
}).strict()

/**
 * One file per record. A record that fails its schema is moved aside and skipped, so one bad file never stops
 * the store from opening; later fields must stay optional or defaulted while version 1 is accepted.
 */
export const decisionsDomain = defineDomain({
  name: 'decisions',
  version: 5,
  compatibleVersions: [1, 2, 3, 4],
  layout: 'per-record',
  invalidRecords: 'backup-and-skip',
  /** Value conversion runs once; per-record stamps alone cannot distinguish it from a restored finished record. */
  global: { schema: archiveMigration, initial: { archiveMigration: 0 } },
  tables: {
    threads: domainTable<SessionId, ThreadRecord>(threadSchema),
    items: domainTable<DecisionItemId, ItemRecord>(itemSchema),
    archive: domainTable<DecisionItemId, ArchivedItemRecord>(archivedItemSchema),
  },
})
