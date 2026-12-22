/** One Q&A family: its questions and answers as the file writes them, and the line that asks a follow-up. */
import { type ReactElement } from 'react';
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { QaFamilyRecord } from '../../host/types.ts';
import type { DecisionsActions } from '../contract.ts';
/** Props of one Q&A family. */
export interface QaFamilyProps {
    readonly item: QaFamilyRecord;
    readonly label: string;
    readonly t: TranslateNS<'decisions'>;
    readonly labels: MarkdownLabels;
    readonly actions: DecisionsActions;
    readonly threadArchived?: boolean;
    readonly threadRunning?: boolean;
    readonly onEmptyArchive: () => void;
}
/**
 * Render one Q&A family.
 * @param props - the stored family, its thread-specific label, actions and Markdown chrome.
 * @returns each question that was not dropped with its answer, and the follow-up line. A question the thread has not
 * answered or dispatched has no answer line.
 */
export declare function QaFamily(props: QaFamilyProps): ReactElement | null;
//# sourceMappingURL=QaFamily.d.ts.map