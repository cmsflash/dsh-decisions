import type { RemoteResult, RemoteStreamHandle } from '@deepseek-ai/dsh-typert-protocol';
import type { AnswerRequest, AnswerResult, AskRequest, AskResult, CancelAnswerRequest, CancelAnswerResult, DecisionItemId, DecisionsFollowFrame, DropRequest, ExportRequest, FollowUpRequest, HistoryRequest, HistoryView, ImportRequest, ImportResult, ItemRecord, QuestionResult, ThreadView } from './types.ts';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface TypertRemoteNamespace$6465636973696f6e73 {
        answer: (request: AnswerRequest) => Promise<RemoteResult<AnswerResult>>;
        ask: (request: AskRequest) => Promise<RemoteResult<AskResult>>;
        cancelAnswer: (request: CancelAnswerRequest) => Promise<RemoteResult<CancelAnswerResult>>;
        drop: (request: DropRequest) => Promise<RemoteResult<ItemRecord>>;
        enable: (sessionId: SessionId) => Promise<RemoteResult<void>>;
        export: (request: ExportRequest) => Promise<RemoteResult<{
            readonly markdown: string;
        }>>;
        follow: (signal?: AbortSignal) => RemoteStreamHandle<DecisionsFollowFrame, never>;
        followUp: (request: FollowUpRequest) => Promise<RemoteResult<QuestionResult>>;
        history: (request: HistoryRequest) => Promise<RemoteResult<HistoryView>>;
        import: (request: ImportRequest) => Promise<RemoteResult<ImportResult>>;
        item: (id: DecisionItemId) => Promise<RemoteResult<ItemRecord | null>>;
        markSeen: (sessionId: SessionId) => Promise<RemoteResult<void>>;
        restore: (request: DropRequest) => Promise<RemoteResult<ItemRecord>>;
        thread: (sessionId: SessionId) => Promise<RemoteResult<ThreadView>>;
    }
    interface TypertRemoteMap {
        'decisions/answer': (request: AnswerRequest) => Promise<RemoteResult<AnswerResult>>;
        'decisions/ask': (request: AskRequest) => Promise<RemoteResult<AskResult>>;
        'decisions/cancelAnswer': (request: CancelAnswerRequest) => Promise<RemoteResult<CancelAnswerResult>>;
        'decisions/drop': (request: DropRequest) => Promise<RemoteResult<ItemRecord>>;
        'decisions/enable': (sessionId: SessionId) => Promise<RemoteResult<void>>;
        'decisions/export': (request: ExportRequest) => Promise<RemoteResult<{
            readonly markdown: string;
        }>>;
        'decisions/follow': (signal?: AbortSignal) => RemoteStreamHandle<DecisionsFollowFrame, never>;
        'decisions/followUp': (request: FollowUpRequest) => Promise<RemoteResult<QuestionResult>>;
        'decisions/history': (request: HistoryRequest) => Promise<RemoteResult<HistoryView>>;
        'decisions/import': (request: ImportRequest) => Promise<RemoteResult<ImportResult>>;
        'decisions/item': (id: DecisionItemId) => Promise<RemoteResult<ItemRecord | null>>;
        'decisions/markSeen': (sessionId: SessionId) => Promise<RemoteResult<void>>;
        'decisions/restore': (request: DropRequest) => Promise<RemoteResult<ItemRecord>>;
        'decisions/thread': (sessionId: SessionId) => Promise<RemoteResult<ThreadView>>;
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