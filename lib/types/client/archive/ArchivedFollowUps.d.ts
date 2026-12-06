/** Inline disclosure of archived follow-ups under a decision or Q&A family, with per-entry Restore. */
import { type ReactElement } from 'react';
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { DecisionRecord, QaFamilyRecord } from '../../host/types.ts';
/** Outcome of restoring one archived follow-up. */
export type RestoreFollowUpResult = {
    readonly ok: true;
} | {
    readonly ok: false;
    readonly code?: string | undefined;
};
/** Props of the inline archived follow-ups disclosure. */
export interface ArchivedFollowUpsProps {
    readonly item: DecisionRecord | QaFamilyRecord;
    readonly label: string;
    readonly t: TranslateNS<'decisions'>;
    readonly labels: MarkdownLabels;
    /** Omit to render read-only rows (inside an archived parent item or an archived thread). */
    readonly onRestore?: ((entryIndex: number) => Promise<RestoreFollowUpResult>) | undefined;
    readonly onRestored?: ((entryIndex: number) => void) | undefined;
}
/**
 * Render an inline disclosure of archived follow-ups under a decision or Q&A family.
 * @param props - owning item, label, localization, Markdown chrome and optional restore handler.
 * @returns the disclosure, or nothing when no follow-up is archived.
 */
export declare function ArchivedFollowUps(props: ArchivedFollowUpsProps): ReactElement | null;
//# sourceMappingURL=ArchivedFollowUps.d.ts.map