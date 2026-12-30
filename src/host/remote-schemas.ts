/** Structural request parsers shared by the Host methods and the hand-written client contribution. */
import { z } from 'zod'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  AgentsRequest, AnswerRequest, ArchiveCountRequest, ArchiveEntryRequest, ArchiveListRequest, ArchiveRequest, AskRequest, CancelAnswerRequest, DecisionAnswerId, DecisionItemId,
  DropRequest, ExportRequest, FollowUpRequest, HistoryRequest, ImportRequest, ImportedDecision, ImportedEntry, ImportedQuestion, ItemRequest,
  RestoreRequest, SendChatRequest, TranscribeRequest,
} from './types.ts'
import { attachedImageShape } from './image-schema.ts'

const sessionId = z.string().transform(SessionId)
const itemId = z.string().transform(value => brandString<DecisionItemId>(value))
const answerId = z.string().transform(value => brandString<DecisionAnswerId>(value))
const from = z.enum(['view', 'page'])
const clientTimeZone = z.string().exactOptional()
const origin = z.object({ thread: z.string(), label: z.string() }).exactOptional()
const images = z.array(z.object(attachedImageShape)).exactOptional()
const importedEntry: z.ZodType<ImportedEntry> = z.object({
  index: z.number(),
  question: z.string(),
  summary: z.string().exactOptional(),
  askedAt: z.string().exactOptional(),
  answer: z.string().exactOptional(),
  dispatchedTo: z.string().exactOptional(),
  origin,
})
const importedDecision: z.ZodType<ImportedDecision> = z.object({
  number: z.number(),
  title: z.string(),
  summary: z.string().exactOptional(),
  comment: z.object({ author: z.string(), date: z.string(), url: z.string(), text: z.string() }).exactOptional(),
  context: z.string(),
  options: z.array(z.object({
    letter: z.string(),
    text: z.string(),
    draftReply: z.string().exactOptional(),
    irreversible: z.boolean().exactOptional(),
  })),
  recommendation: z.object({ option: z.string(), reason: z.string() }),
  followUps: z.array(importedEntry),
  waitingOn: z.string().exactOptional(),
  urgency: z.object({ tier: z.enum(['now', 'soon', 'no_clock', 'low']), reason: z.string().exactOptional() }).exactOptional(),
  origin,
  raisedAt: z.string().exactOptional(),
})
const importedQuestion: z.ZodType<ImportedQuestion> = z.object({
  number: z.number(),
  about: z.string().exactOptional(),
  entries: z.array(importedEntry),
  origin,
})
const historyRequest = z.object({
  sessionId, limit: z.number().exactOptional(), cursor: z.string().exactOptional(), withArchive: z.boolean().exactOptional(),
})
const answerRequest = z.object({
  itemId, revision: z.number(), option: z.string().exactOptional(), text: z.string().exactOptional(), images, from, clientTimeZone,
})
const cancelAnswerRequest = z.object({ itemId, answerId })
const followUpRequest = z.object({ itemId, text: z.string(), images, from, clientTimeZone })
const askRequest = z.object({ sessionId, text: z.string(), from, clientTimeZone })
const sendChatRequest = z.object({ sessionId, text: z.string(), from, clientTimeZone })
const transcribeRequest = z.object({ audioBase64: z.string(), mimeType: z.string(), language: z.string().exactOptional() })
const agentsRequest = z.object({ sessionIds: z.array(sessionId) })
const dropRequest = z.object({ itemId, entryIndex: z.number().exactOptional(), answerOnly: z.literal(true).exactOptional(), withArchive: z.boolean().exactOptional() })
const restoreRequest = z.object({ itemId, entryIndex: z.number().exactOptional(), answerOnly: z.literal(true).exactOptional() })
const archiveRequest = z.object({ itemId })
const archiveEntryRequest = z.object({ itemId, entryIndex: z.number().int().min(0), answeredAt: z.string().exactOptional() })
const itemRequest = z.union([itemId, z.object({ id: itemId, withArchive: z.literal(true) })])
const archiveFilter = {
  sessionId: sessionId.exactOptional(),
  kind: z.enum(['decision', 'qa', 'log']).exactOptional(),
}
const archiveCountRequest = z.object(archiveFilter)
const archiveListRequest = z.object({
  ...archiveFilter,
  limit: z.number().exactOptional(),
  cursor: z.string().exactOptional(),
})
const exportRequest = z.object({
  sessionId, title: z.string().exactOptional(), what: z.enum(['decisions', 'qa', 'log', 'item']), itemId: itemId.exactOptional(),
})
const importRequest = z.object({
  sessionId,
  letters: z.object({ decision: z.string().exactOptional(), qa: z.string().exactOptional(), log: z.string().exactOptional() }).exactOptional(),
  next: z.object({ decision: z.number(), qa: z.number(), log: z.number() }),
  decisions: z.array(importedDecision),
  questions: z.array(importedQuestion),
  legacy: z.object({
    migratedAt: z.string(), decisionsPath: z.string().exactOptional(), qaPath: z.string().exactOptional(), logPath: z.string().exactOptional(),
  }),
  dryRun: z.boolean().exactOptional(),
})

/** Schemas for each method's JSON arguments; `follow` has only transport cancellation. */
export const remoteRequestSchemas = {
  thread: sessionId,
  item: itemRequest satisfies z.ZodType<DecisionItemId | ItemRequest>,
  history: historyRequest satisfies z.ZodType<HistoryRequest>,
  answer: answerRequest satisfies z.ZodType<AnswerRequest>,
  cancelAnswer: cancelAnswerRequest satisfies z.ZodType<CancelAnswerRequest>,
  followUp: followUpRequest satisfies z.ZodType<FollowUpRequest>,
  ask: askRequest satisfies z.ZodType<AskRequest>,
  sendChat: sendChatRequest satisfies z.ZodType<SendChatRequest>,
  transcribe: transcribeRequest satisfies z.ZodType<TranscribeRequest>,
  agents: agentsRequest satisfies z.ZodType<AgentsRequest>,
  drop: dropRequest satisfies z.ZodType<DropRequest>,
  restore: restoreRequest satisfies z.ZodType<RestoreRequest>,
  archived: archiveListRequest satisfies z.ZodType<ArchiveListRequest>,
  archivedCount: archiveCountRequest satisfies z.ZodType<ArchiveCountRequest>,
  archive: archiveRequest satisfies z.ZodType<ArchiveRequest>,
  archiveEntry: archiveEntryRequest satisfies z.ZodType<ArchiveEntryRequest>,
  markSeen: sessionId,
  export: exportRequest satisfies z.ZodType<ExportRequest>,
  enable: sessionId,
  import: importRequest satisfies z.ZodType<ImportRequest>,
} as const
