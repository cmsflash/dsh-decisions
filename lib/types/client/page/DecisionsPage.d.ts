/** The page of open decisions and live Q&A across every thread. */
import { type ReactElement } from 'react';
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { ArchiveKind, ArchiveListState, CatalogState, DecisionsActions, ThreadBodiesState, AreaDeps } from '../contract.ts';
import type { DecisionItemId } from '../../host/types.ts';
/** What the page area injects into its root panel. */
export interface DecisionsPageInjected {
    readonly hooks: {
        readonly catalog: ObservableSnapshot<CatalogState>;
    };
    readonly keyedHooks: {
        readonly bodies: (key: string) => ObservableSnapshot<ThreadBodiesState>;
        readonly archive: (key: string) => ObservableSnapshot<ArchiveListState>;
    };
    readonly requests: DecisionsActions;
    readonly refresh: (sessionId: SessionId) => void;
    readonly openArchive: (kind: ArchiveKind) => void;
    readonly closeArchive: (kind: ArchiveKind) => void;
    readonly moreArchive: (kind: ArchiveKind) => void;
    readonly restoreArchive: (kind: ArchiveKind, itemId: DecisionItemId) => Promise<boolean>;
    readonly openItem: AreaDeps['openItem'];
    readonly openFile: ((sessionId: SessionId, path: string, options?: {
        line?: number;
    }) => void) | undefined;
    readonly openExternalLink: (url: string) => void;
}
/** Root and injected props of the global Decisions page. */
export type DecisionsPageProps = PropsRuntime<'main'> & InjectFace<DecisionsPageInjected> & PropsLocale<'decisions'>;
/**
 * Render cross-thread decisions and Q&A from the one shared catalog.
 * @param props - catalog, session/workspace hooks, per-thread body hooks and actions.
 * @returns both page views, their filters and archived section.
 */
export declare function DecisionsPage(props: DecisionsPageProps): ReactElement;
//# sourceMappingURL=DecisionsPage.d.ts.map