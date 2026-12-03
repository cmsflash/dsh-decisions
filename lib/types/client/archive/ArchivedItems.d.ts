/** An on-demand disclosure of archived decisions or Q&A families, with one Restore action per record. */
import { type ReactElement } from 'react';
import type { SnapshotSelectorHook, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import type { ArchivedItemRecord, DecisionItemId } from '../../host/types.ts';
import type { ArchiveListState, ArchiveScope } from '../contract.ts';
/** One thread's loaded archived records in a global group. */
export interface ArchiveGroup {
    readonly sessionId: SessionId;
    readonly title: string;
    readonly depth: number;
    readonly items: readonly ArchivedItemRecord[];
}
/** Props of one archive disclosure. */
export interface ArchivedItemsProps {
    readonly scope: ArchiveScope;
    readonly supported: boolean;
    readonly useArchive: SnapshotSelectorHook<ArchiveListState | undefined>;
    readonly open: () => void;
    readonly close: () => void;
    readonly more: () => void;
    readonly restore: (itemId: DecisionItemId) => Promise<boolean>;
    readonly focusRestored?: ((itemId: DecisionItemId) => void) | undefined;
    readonly t: TranslateNS<'decisions'>;
    readonly letterFor: (sessionId: SessionId) => string;
    readonly groups?: (items: readonly ArchivedItemRecord[]) => readonly ArchiveGroup[];
    readonly openItem?: ((sessionId: SessionId) => void) | undefined;
    readonly openFile?: ((sessionId: SessionId, path: string, options?: {
        line?: number;
    }) => void) | undefined;
    readonly openExternalLink: (url: string) => void;
}
/**
 * Render a plain archive disclosure, closed on every visit and loading only after it is opened.
 * @param props - archive source, grouping, localization and link actions.
 * @returns the disclosure, or nothing when unsupported or no archived record remains.
 */
export declare function ArchivedItems(props: ArchivedItemsProps): ReactElement | null;
//# sourceMappingURL=ArchivedItems.d.ts.map