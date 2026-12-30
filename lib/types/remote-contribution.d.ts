import type { RemoteResult, RemoteStreamHandle } from '@deepseek-ai/dsh-typert-protocol';
import type { AgentsRequest, AgentsView, AnswerRequest, AnswerResult, ArchiveCountRequest, ArchiveCounts, ArchiveEntryRequest, ArchiveListRequest, ArchiveListView, ArchiveRequest, ArchivedItemRecord, AskRequest, AskResult, CancelAnswerRequest, CancelAnswerResult, DecisionItemId, DecisionRecord, DecisionsFollowFrame, DropRequest, ExportRequest, FollowUpRequest, HistoryRequest, HistoryView, ImportRequest, ImportResult, ItemRecord, ItemRequest, QaFamilyRecord, QuestionResult, RestoreRequest, SendChatRequest, SendChatResult, ThreadView, TranscribeRequest, TranscribeResult } from './types.ts';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface TypertRemoteNamespace$6465636973696f6e73 {
        agents: (request: AgentsRequest) => Promise<RemoteResult<AgentsView>>;
        answer: (request: AnswerRequest) => Promise<RemoteResult<AnswerResult>>;
        archive: (request: ArchiveRequest) => Promise<RemoteResult<ArchivedItemRecord>>;
        archiveEntry: (request: ArchiveEntryRequest) => Promise<RemoteResult<DecisionRecord | QaFamilyRecord>>;
        archived: (request: ArchiveListRequest) => Promise<RemoteResult<ArchiveListView>>;
        archivedCount: (request: ArchiveCountRequest) => Promise<RemoteResult<ArchiveCounts>>;
        ask: (request: AskRequest) => Promise<RemoteResult<AskResult>>;
        cancelAnswer: (request: CancelAnswerRequest) => Promise<RemoteResult<CancelAnswerResult>>;
        drop: (request: DropRequest) => Promise<RemoteResult<ItemRecord | ArchivedItemRecord>>;
        enable: (sessionId: SessionId) => Promise<RemoteResult<void>>;
        export: (request: ExportRequest) => Promise<RemoteResult<{
            readonly markdown: string;
        }>>;
        follow: (signal?: AbortSignal) => RemoteStreamHandle<DecisionsFollowFrame, never>;
        followUp: (request: FollowUpRequest) => Promise<RemoteResult<QuestionResult>>;
        history: (request: HistoryRequest) => Promise<RemoteResult<HistoryView>>;
        import: (request: ImportRequest) => Promise<RemoteResult<ImportResult>>;
        item: (id: DecisionItemId | ItemRequest) => Promise<RemoteResult<ItemRecord | ArchivedItemRecord | null>>;
        markSeen: (sessionId: SessionId) => Promise<RemoteResult<void>>;
        restore: (request: RestoreRequest) => Promise<RemoteResult<ItemRecord>>;
        sendChat: (request: SendChatRequest) => Promise<RemoteResult<SendChatResult>>;
        thread: (sessionId: SessionId) => Promise<RemoteResult<ThreadView>>;
        transcribe: (request: TranscribeRequest) => Promise<RemoteResult<TranscribeResult>>;
    }
    interface TypertRemoteMap {
        'decisions/agents': (request: AgentsRequest) => Promise<RemoteResult<AgentsView>>;
        'decisions/answer': (request: AnswerRequest) => Promise<RemoteResult<AnswerResult>>;
        'decisions/archive': (request: ArchiveRequest) => Promise<RemoteResult<ArchivedItemRecord>>;
        'decisions/archiveEntry': (request: ArchiveEntryRequest) => Promise<RemoteResult<DecisionRecord | QaFamilyRecord>>;
        'decisions/archived': (request: ArchiveListRequest) => Promise<RemoteResult<ArchiveListView>>;
        'decisions/archivedCount': (request: ArchiveCountRequest) => Promise<RemoteResult<ArchiveCounts>>;
        'decisions/ask': (request: AskRequest) => Promise<RemoteResult<AskResult>>;
        'decisions/cancelAnswer': (request: CancelAnswerRequest) => Promise<RemoteResult<CancelAnswerResult>>;
        'decisions/drop': (request: DropRequest) => Promise<RemoteResult<ItemRecord | ArchivedItemRecord>>;
        'decisions/enable': (sessionId: SessionId) => Promise<RemoteResult<void>>;
        'decisions/export': (request: ExportRequest) => Promise<RemoteResult<{
            readonly markdown: string;
        }>>;
        'decisions/follow': (signal?: AbortSignal) => RemoteStreamHandle<DecisionsFollowFrame, never>;
        'decisions/followUp': (request: FollowUpRequest) => Promise<RemoteResult<QuestionResult>>;
        'decisions/history': (request: HistoryRequest) => Promise<RemoteResult<HistoryView>>;
        'decisions/import': (request: ImportRequest) => Promise<RemoteResult<ImportResult>>;
        'decisions/item': (id: DecisionItemId | ItemRequest) => Promise<RemoteResult<ItemRecord | ArchivedItemRecord | null>>;
        'decisions/markSeen': (sessionId: SessionId) => Promise<RemoteResult<void>>;
        'decisions/restore': (request: RestoreRequest) => Promise<RemoteResult<ItemRecord>>;
        'decisions/sendChat': (request: SendChatRequest) => Promise<RemoteResult<SendChatResult>>;
        'decisions/thread': (sessionId: SessionId) => Promise<RemoteResult<ThreadView>>;
        'decisions/transcribe': (request: TranscribeRequest) => Promise<RemoteResult<TranscribeResult>>;
    }
    interface TypertRemoteNamespaceMap {
        decisions: TypertRemoteNamespace$6465636973696f6e73;
    }
}
/** Public `/api` endpoint names, including their implementation parameter order. */
export declare const DECISIONS_REMOTE_METHODS: readonly string[];
declare const _default: import("@deepseek-ai/dsh-typert-protocol").TypertRemoteInfo<Readonly<Record<string, import("@deepseek-ai/dsh-typert-protocol").TypertRemoteMethod<object, unknown, "unary", never, unknown> | import("@deepseek-ai/dsh-typert-protocol").TypertRemoteMethod<object, unknown, "stream", unknown, unknown>>>>;
export default _default;
//# sourceMappingURL=remote-contribution.d.ts.map