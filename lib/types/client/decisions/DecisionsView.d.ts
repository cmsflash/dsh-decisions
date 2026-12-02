/** The Decisions view of one thread: its open decisions, and the markers of what the user answered or dropped during the visit. */
import { type ComponentType, type ReactElement } from 'react';
import type { ObservableSnapshot, PropsStore } from '@deepseek-ai/dsh-client-store';
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { DecisionItemId } from '../../host/types.ts';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { AreaDeps, ArchiveListState, CatalogState, DecisionsActions, ExtensionEntry, ThreadBodiesState, ViewExtensionProps } from '../contract.ts';
import { type createDecisionsViewStore } from './view-store.ts';
/** What the decisions area injects into its view for one thread. */
export interface DecisionsViewInjected {
    hooks: {
        catalog: ObservableSnapshot<CatalogState>;
        bodies: ObservableSnapshot<ThreadBodiesState>;
        /** The thread's title; empty until it has one. */
        title: ObservableSnapshot<string>;
        toolbar: ObservableSnapshot<readonly ExtensionEntry<ComponentType<ViewExtensionProps>>[]>;
        panels: ObservableSnapshot<readonly ExtensionEntry<ComponentType<ViewExtensionProps>>[]>;
        archive: ObservableSnapshot<ArchiveListState>;
    };
    /** Open a local file link of an item; while absent, local links stay text. */
    openFile: ((path: string, options?: {
        line?: number;
    }) => void) | undefined;
    /** Open an HTTP(S) link of an item. */
    openExternalLink: (url: string) => void;
    /** The requests of the `decisions` Remote. */
    requests: DecisionsActions;
    /** Fetch this thread's item bodies again. */
    refresh: () => void;
    openArchive: () => void;
    closeArchive: () => void;
    moreArchive: () => void;
    restoreArchive: (itemId: DecisionItemId) => Promise<boolean>;
}
/** Additional sources the Decisions view supplies to page extensions. */
export interface DecisionsViewRuntimeInjected extends DecisionsViewInjected {
    hooks: DecisionsViewInjected['hooks'] & {
        reportPreferences: ObservableSnapshot<Readonly<Record<string, boolean>>>;
    };
    keyedHooks: {
        threadBodies: (key: string) => ObservableSnapshot<ThreadBodiesState>;
        archives: (key: string) => ObservableSnapshot<ArchiveListState>;
    };
    setIncludeReports: (included: boolean) => void;
    openFileThread: (sessionId: SessionId, path: string, options?: {
        line?: number;
    }) => void;
    openThreadArchive: (sessionId: SessionId) => void;
    closeThreadArchive: (sessionId: SessionId) => void;
    moreThreadArchive: (sessionId: SessionId) => void;
    restoreThreadArchive: (sessionId: SessionId, itemId: DecisionItemId) => Promise<boolean>;
    openItem: AreaDeps['openItem'];
    refreshThread: (sessionId: SessionId) => void;
}
/** Full props of the Decisions view. */
export type DecisionsViewProps = ConvViewProps & InjectFace<DecisionsViewRuntimeInjected> & PropsLocale<'decisions'> & PropsStore<ReturnType<typeof createDecisionsViewStore>>;
/**
 * Render the Decisions view of the current thread.
 * @param props - the thread's bodies and catalog hooks, the requests, the view store, the extension lists and the locale seat.
 * @returns the item list, or the empty, unused, loading or error state.
 */
export declare function DecisionsView(props: DecisionsViewProps): ReactElement;
//# sourceMappingURL=DecisionsView.d.ts.map