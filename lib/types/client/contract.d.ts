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
import type { AnswerRequest, AnswerResult, AskRequest, CancelAnswerRequest, CancelAnswerResult, FollowUpRequest, ItemSummary, QuestionResult, ThreadSummary, ThreadView } from '../host/types.ts';
/** Ids of the two conversation views. */
export type DecisionsViewId = 'decisions' | 'qa';
/** Tab order of the two views: after Chat, before Trajectory (10). */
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
/** One function per request; each returns the request's `RemoteResult`. */
export interface DecisionsActions {
    answer(request: AnswerRequest): Promise<RemoteResult<AnswerResult>>;
    cancelAnswer(request: CancelAnswerRequest): Promise<RemoteResult<CancelAnswerResult>>;
    followUp(request: FollowUpRequest): Promise<RemoteResult<QuestionResult>>;
    ask(request: AskRequest): Promise<RemoteResult<QuestionResult>>;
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
    readonly includeReports: SnapshotSelectorHook<Readonly<Record<string, boolean>>>;
    readonly setIncludeReports: (included: boolean) => void;
    readonly requests: DecisionsActions;
    readonly refresh: (sessionId: SessionId) => void;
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
    readonly bodies: ThreadBodies;
    readonly actions: DecisionsActions;
    readonly extensions: ViewExtensions;
    /** Open a thread with the application's ordinary session navigation. */
    readonly openItem: (sessionId: SessionId) => void;
}
/** Registers one area's contributions for the lifetime of the plugin context. */
export type AreaMount = (ctx: Context, deps: AreaDeps) => void;
//# sourceMappingURL=contract.d.ts.map