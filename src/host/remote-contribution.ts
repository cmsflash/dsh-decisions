/** Hand-written client descriptors for the gateway's decorator-marker Host dispatch. */
import { z } from 'zod'
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info'
import type { RemoteResult, RemoteStreamHandle, TypertRemoteCodecSpec, TypertRemoteSpec } from '@deepseek-ai/dsh-typert-protocol'
import type {
  AgentsRequest, AgentsView, AnswerRequest, AnswerResult, ArchiveCountRequest, ArchiveCounts, ArchiveEntryRequest, ArchiveListRequest, ArchiveListView, ArchiveRequest, ArchivedItemRecord,
  AskRequest, AskResult, CancelAnswerRequest, CancelAnswerResult, DecisionItemId, DecisionRecord, DecisionsFollowFrame, DropRequest, ExportRequest,
  FollowUpRequest, HistoryRequest, HistoryView, ImportRequest, ImportResult, ItemRecord, ItemRequest, QaFamilyRecord, QuestionResult, RestoreRequest,
  SendChatRequest, SendChatResult, ThreadView, TranscribeRequest, TranscribeResult,
} from './types.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { remoteRequestSchemas } from './remote-schemas.ts'
import { remoteResultSchemas, resultJsonSchema } from './remote-results.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespace$6465636973696f6e73 {
    agents: (request: AgentsRequest) => Promise<RemoteResult<AgentsView>>
    answer: (request: AnswerRequest) => Promise<RemoteResult<AnswerResult>>
    archive: (request: ArchiveRequest) => Promise<RemoteResult<ArchivedItemRecord>>
    archiveEntry: (request: ArchiveEntryRequest) => Promise<RemoteResult<DecisionRecord | QaFamilyRecord>>
    archived: (request: ArchiveListRequest) => Promise<RemoteResult<ArchiveListView>>
    archivedCount: (request: ArchiveCountRequest) => Promise<RemoteResult<ArchiveCounts>>
    ask: (request: AskRequest) => Promise<RemoteResult<AskResult>>
    cancelAnswer: (request: CancelAnswerRequest) => Promise<RemoteResult<CancelAnswerResult>>
    drop: (request: DropRequest) => Promise<RemoteResult<ItemRecord | ArchivedItemRecord>>
    enable: (sessionId: SessionId) => Promise<RemoteResult<void>>
    export: (request: ExportRequest) => Promise<RemoteResult<{ readonly markdown: string }>>
    follow: (signal?: AbortSignal) => RemoteStreamHandle<DecisionsFollowFrame, never>
    followUp: (request: FollowUpRequest) => Promise<RemoteResult<QuestionResult>>
    history: (request: HistoryRequest) => Promise<RemoteResult<HistoryView>>
    import: (request: ImportRequest) => Promise<RemoteResult<ImportResult>>
    item: (id: DecisionItemId | ItemRequest) => Promise<RemoteResult<ItemRecord | ArchivedItemRecord | null>>
    markSeen: (sessionId: SessionId) => Promise<RemoteResult<void>>
    restore: (request: RestoreRequest) => Promise<RemoteResult<ItemRecord>>
    sendChat: (request: SendChatRequest) => Promise<RemoteResult<SendChatResult>>
    thread: (sessionId: SessionId) => Promise<RemoteResult<ThreadView>>
    transcribe: (request: TranscribeRequest) => Promise<RemoteResult<TranscribeResult>>
  }
  interface TypertRemoteMap {
    'decisions/agents': (request: AgentsRequest) => Promise<RemoteResult<AgentsView>>
    'decisions/answer': (request: AnswerRequest) => Promise<RemoteResult<AnswerResult>>
    'decisions/archive': (request: ArchiveRequest) => Promise<RemoteResult<ArchivedItemRecord>>
    'decisions/archiveEntry': (request: ArchiveEntryRequest) => Promise<RemoteResult<DecisionRecord | QaFamilyRecord>>
    'decisions/archived': (request: ArchiveListRequest) => Promise<RemoteResult<ArchiveListView>>
    'decisions/archivedCount': (request: ArchiveCountRequest) => Promise<RemoteResult<ArchiveCounts>>
    'decisions/ask': (request: AskRequest) => Promise<RemoteResult<AskResult>>
    'decisions/cancelAnswer': (request: CancelAnswerRequest) => Promise<RemoteResult<CancelAnswerResult>>
    'decisions/drop': (request: DropRequest) => Promise<RemoteResult<ItemRecord | ArchivedItemRecord>>
    'decisions/enable': (sessionId: SessionId) => Promise<RemoteResult<void>>
    'decisions/export': (request: ExportRequest) => Promise<RemoteResult<{ readonly markdown: string }>>
    'decisions/follow': (signal?: AbortSignal) => RemoteStreamHandle<DecisionsFollowFrame, never>
    'decisions/followUp': (request: FollowUpRequest) => Promise<RemoteResult<QuestionResult>>
    'decisions/history': (request: HistoryRequest) => Promise<RemoteResult<HistoryView>>
    'decisions/import': (request: ImportRequest) => Promise<RemoteResult<ImportResult>>
    'decisions/item': (id: DecisionItemId | ItemRequest) => Promise<RemoteResult<ItemRecord | ArchivedItemRecord | null>>
    'decisions/markSeen': (sessionId: SessionId) => Promise<RemoteResult<void>>
    'decisions/restore': (request: RestoreRequest) => Promise<RemoteResult<ItemRecord>>
    'decisions/sendChat': (request: SendChatRequest) => Promise<RemoteResult<SendChatResult>>
    'decisions/thread': (sessionId: SessionId) => Promise<RemoteResult<ThreadView>>
    'decisions/transcribe': (request: TranscribeRequest) => Promise<RemoteResult<TranscribeResult>>
  }
  interface TypertRemoteNamespaceMap {
    decisions: TypertRemoteNamespace$6465636973696f6e73
  }
}

const PACKAGE = '@dsh-external/dsh-decisions'
type UnaryName = keyof typeof remoteRequestSchemas
function codec(symbol: string, schema: z.ZodType): TypertRemoteCodecSpec {
  return {
    mode: 'strict', typeSymbol: `${PACKAGE}#${symbol}`, create: () => schema,
    jsonSchema: inputProjection(schema),
  }
}
function result(name: keyof typeof remoteResultSchemas): TypertRemoteCodecSpec {
  return resultJsonSchema(name === 'follow' ? 'frame' : `result/${name}`, remoteResultSchemas[name])
}
function inputProjection(schema: z.ZodType): Record<string, unknown> {
  const projected = z.toJSONSchema(schema, { io: 'input' })
  return JSON.parse(JSON.stringify(projected), (_key, value: unknown) => {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)
      && Reflect.get(value, 'type') === 'object') {
      return { ...value, additionalProperties: true }
    }
    return value
  })
}
function parameter(name: string, schema: z.ZodType) {
  return {
    name, source: 'json' as const,
    codec: { mode: 'strict' as const, typeSymbol: `${PACKAGE}#parameter/${name}`, create: () => schema, jsonSchema: inputProjection(schema) },
    strictCodec: codec(`parameter/${name}`, schema),
  }
}
function unary(name: UnaryName) {
  return {
    service: 'decisions', invocation: { kind: 'direct' as const },
    parameters: [parameter(name === 'thread' || name === 'markSeen' || name === 'enable' ? 'sessionId' : name === 'item' ? 'id' : 'request', remoteRequestSchemas[name])],
    result: result(name),
  }
}

const spec: TypertRemoteSpec = {
  package: PACKAGE,
  methods: {
    'decisions/follow': {
      service: 'decisions', mode: 'stream', invocation: { kind: 'direct' }, parameters: [], cancellation: { parameter: 'signal' },
      result: result('follow'),
    },
    'decisions/archived': unary('archived'),
    'decisions/archivedCount': unary('archivedCount'),
    'decisions/archive': unary('archive'),
    'decisions/archiveEntry': unary('archiveEntry'),
    'decisions/thread': unary('thread'),
    'decisions/item': unary('item'),
    'decisions/history': unary('history'),
    'decisions/answer': unary('answer'),
    'decisions/cancelAnswer': unary('cancelAnswer'),
    'decisions/followUp': unary('followUp'),
    'decisions/ask': unary('ask'),
    'decisions/sendChat': unary('sendChat'),
    'decisions/transcribe': unary('transcribe'),
    'decisions/agents': unary('agents'),
    'decisions/drop': unary('drop'),
    'decisions/restore': unary('restore'),
    'decisions/markSeen': unary('markSeen'),
    'decisions/export': unary('export'),
    'decisions/enable': unary('enable'),
    'decisions/import': unary('import'),
  },
}

/** Public `/api` endpoint names, including their implementation parameter order. */
export const DECISIONS_REMOTE_METHODS = Object.freeze(Object.keys(spec.methods))
export default createTypertRemoteInfo(spec, z)
