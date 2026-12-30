/** What the five areas of this package share: the data sources, the actions and the places one area adds to another's views. */
import type { ComponentType } from 'react';
import type { Context } from '@deepseek-ai/cordis';
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client';
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client';
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client';
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client';
import type { KeyedSnapshotSelectorHook, SnapshotSelectorHook, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { AgentsRequest, AgentsView, AnswerRequest, AnswerResult, ArchiveCountRequest, ArchiveCounts, ArchiveEntryRequest, ArchiveListRequest, ArchiveListView, ArchiveRequest, ArchivedItemRecord, AskRequest, CancelAnswerRequest, CancelAnswerResult, DecisionItemId, DecisionRecord, DropRequest, FollowUpRequest, ItemKind, ItemRecord, ItemSummary, QaFamilyRecord, RestoreRequest, QuestionResult, SendChatRequest, SendChatResult, ThreadSummary, ThreadView, TranscribeRequest, TranscribeResult } from '../host/types.ts';
import type { ImageSupport } from './data/images.ts';
import type { ReadAloudSupport } from './data/read-aloud.ts';
/** Ids of the conversation views registered by this plugin. */
export type DecisionsViewId = 'decisions' | 'qa' | 'on-the-go';
/** Tab order of the views: after Chat, before Trajectory (10). */
export declare const VIEW_ORDER: Readonly<Record<DecisionsViewId, number>>;
/** The catalog every surface reads: one `decisions/follow` subscription for the whole page. */
export interface CatalogSource {
    /** Identity-stable snapshot; a new object only when a frame changed something. */
    readonly state: ObservableSnapshot<CatalogState>;
    /**
     * Start following; idempotent.
     * @returns the disposer.
     */
    start(): () => void;
}
/** Catalog rows by thread. */
export interface CatalogState {
    readonly status: 'loading' | 'ready' | 'error';
    readonly threads: ReadonlyMap<SessionId, ThreadSummary>;
    readonly itemsBySession: ReadonlyMap<SessionId, readonly ItemSummary[]>;
}
/** Full item bodies of threads whose view or page row is open. */
export interface ThreadBodies {
    /**
     * @param sessionId - the thread.
     * @returns its source; it fetches on first use and again whenever a summary of that thread changes.
     */
    of(sessionId: SessionId): ObservableSnapshot<ThreadBodiesState>;
    /**
     * Fetch a thread's bodies again.
     * @param sessionId - the thread.
     */
    refresh(sessionId: SessionId): void;
}
/** One thread's bodies; `view` keeps the previous value while a fetch runs. */
export interface ThreadBodiesState {
    readonly status: 'loading' | 'ready' | 'error';
    readonly view: ThreadView | undefined;
}
/** The item kinds shown in the two archive lists. */
export type ArchiveKind = Extract<ItemKind, 'decision' | 'qa'>;
/** One archive list, whether it belongs to a thread or the global page. */
export interface ArchiveScope {
    readonly kind: ArchiveKind;
    readonly sessionId?: SessionId;
}
/** Loaded archive rows and the request state of one disclosure. */
export interface ArchiveListState {
    readonly supported: boolean;
    readonly status: 'idle' | 'loading' | 'ready' | 'error';
    readonly total: number;
    readonly items: readonly ArchivedItemRecord[];
    readonly nextCursor?: string;
    readonly loadingMore: boolean;
    readonly loadError: string | null | undefined;
    readonly errorPage: 'first' | 'next' | null;
    readonly restoring: ReadonlySet<DecisionItemId>;
    readonly restoreErrors: ReadonlyMap<DecisionItemId, string>;
}
/** On-demand archive pages shared by the thread views and the global page. */
export interface ArchiveSource {
    /** Whether this catalog connection has confirmed archive support. */
    readonly supported: boolean;
    /** Return one stable source without starting a request. */
    of(scope: ArchiveScope): ObservableSnapshot<ArchiveListState>;
    /** Open or reload the first page. */
    open(scope: ArchiveScope): void;
    /** Stop refreshing an opened list while its disclosure is closed. */
    close(scope: ArchiveScope): void;
    /** Append the next page when one exists. */
    more(scope: ArchiveScope): void;
    /** Restore one row; its live counterpart arrives through the ordinary stream. */
    restore(scope: ArchiveScope, itemId: DecisionItemId): Promise<boolean>;
    /** Probe support on connection and refresh watched counts on catalog changes. */
    start(): () => void;
}
/** One function per request; each returns the request's `RemoteResult`. */
export interface DecisionsActions {
    /** Attaching and showing images; absent where the views run without the application's services. */
    readonly images?: ImageSupport | undefined;
    /** Optional read-aloud client bridge; absent when `@dsh-external/dsh-read-aloud` is not mounted. */
    readonly readAloud?: ReadAloudSupport | undefined;
    /** Whether the current connection supports live archive controls and opt-in item reads. */
    readonly archiveSupported: boolean;
    archive(request: ArchiveRequest): Promise<RemoteResult<ArchivedItemRecord>>;
    archiveEntry(request: ArchiveEntryRequest): Promise<RemoteResult<DecisionRecord | QaFamilyRecord>>;
    archived(request: ArchiveListRequest): Promise<RemoteResult<ArchiveListView>>;
    archivedCount(request: ArchiveCountRequest): Promise<RemoteResult<ArchiveCounts>>;
    restore(request: RestoreRequest): Promise<RemoteResult<ItemRecord>>;
    answer(request: AnswerRequest): Promise<RemoteResult<AnswerResult>>;
    cancelAnswer(request: CancelAnswerRequest): Promise<RemoteResult<CancelAnswerResult>>;
    followUp(request: FollowUpRequest): Promise<RemoteResult<QuestionResult>>;
    ask(request: AskRequest): Promise<RemoteResult<QuestionResult>>;
    drop?(request: DropRequest): Promise<RemoteResult<ItemRecord | ArchivedItemRecord>>;
    sendChat?(request: SendChatRequest): Promise<RemoteResult<SendChatResult>>;
    transcribe?(request: TranscribeRequest): Promise<RemoteResult<TranscribeResult>>;
    agents?(request: AgentsRequest): Promise<RemoteResult<AgentsView>>;
    markSeen(sessionId: SessionId): Promise<RemoteResult<void>>;
    enable(sessionId: SessionId): Promise<RemoteResult<void>>;
}
/** A list other areas add to and the views render, in ascending `order`. */
export interface ExtensionPoint<T> {
    /**
     * Add one entry.
     * @param id - unique within the point; a second entry with the same id is an error.
     * @param order - position; equal orders keep registration order.
     * @param value - the entry.
     * @returns the disposer.
     */
    register(id: string, order: number, value: T): () => void;
    readonly entries: ObservableSnapshot<readonly ExtensionEntry<T>[]>;
}
/** One registered extension and the stable identity its React key uses. */
export interface ExtensionEntry<T> {
    readonly id: string;
    readonly value: T;
}
/** Data and narrow actions a page extension reads from its owning view. */
export interface ViewExtensionRuntime {
    readonly catalog: SnapshotSelectorHook<CatalogState>;
    readonly sessions: SnapshotSelectorHook<SessionListState>;
    readonly workspaces: SnapshotSelectorHook<WorkspaceSnapshot>;
    readonly statuses: SnapshotSelectorHook<SessionStatusSnapshot>;
    readonly bodies: KeyedSnapshotSelectorHook<ThreadBodiesState>;
    readonly archives: KeyedSnapshotSelectorHook<ArchiveListState | undefined>;
    readonly includeReports: SnapshotSelectorHook<Readonly<Record<string, boolean>>>;
    readonly setIncludeReports: (included: boolean) => void;
    readonly requests: DecisionsActions;
    readonly refresh: (sessionId: SessionId) => void;
    readonly openArchive: (sessionId: SessionId) => void;
    readonly closeArchive: (sessionId: SessionId) => void;
    readonly moreArchive: (sessionId: SessionId) => void;
    readonly restoreArchive: (sessionId: SessionId, itemId: DecisionItemId) => Promise<boolean>;
    /** Focus the current view's archive disclosure after its last live item leaves. */
    readonly focusArchive: (sessionId?: SessionId) => void;
    readonly focusRestored?: (itemId: DecisionItemId) => void;
    readonly openItem: AreaDeps['openItem'];
    readonly openFile: ((sessionId: SessionId, path: string, options?: {
        line?: number;
    }) => void) | undefined;
    readonly openExternalLink: (url: string) => void;
    readonly t: TranslateNS<'decisions'>;
}
/** Props of a toolbar control or a panel. */
export interface ViewExtensionProps {
    readonly sessionId: SessionId;
    readonly view: DecisionsViewId;
    readonly runtime?: ViewExtensionRuntime;
}
/** Where one area adds to the two views without editing their files. Both views render both. */
export interface ViewExtensions {
    /** Controls in the toolbar row at the top of a view. */
    readonly toolbar: ExtensionPoint<ComponentType<ViewExtensionProps>>;
    /** Panels below a view's item list. */
    readonly panels: ExtensionPoint<ComponentType<ViewExtensionProps>>;
}
/** What every area mount receives. */
export interface AreaDeps {
    readonly catalog: CatalogSource;
    readonly archives: ArchiveSource;
    readonly bodies: ThreadBodies;
    readonly actions: DecisionsActions;
    readonly extensions: ViewExtensions;
    /** Open a thread with the application's ordinary session navigation. */
    readonly openItem: (sessionId: SessionId) => void;
}
/** Registers one area's contributions for the lifetime of the plugin context. */
export type AreaMount = (ctx: Context, deps: AreaDeps) => void;
//# sourceMappingURL=contract.d.ts.map