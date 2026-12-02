/** The questions and answers of one family, with an optional archive control on its first line. */
import { type ReactElement } from 'react';
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { QaFamilyRecord } from '../../host/types.ts';
/** Props of the shared family entries. */
export interface QaEntriesProps {
    readonly item: QaFamilyRecord;
    readonly label: string;
    readonly t: TranslateNS<'decisions'>;
    readonly labels: MarkdownLabels;
    /** Global page results retain their original numeric entry ids. */
    readonly entryIds?: 'label' | 'index';
    readonly archive?: ({
        readonly pending: boolean;
        readonly run: () => Promise<boolean>;
        readonly onEmpty: () => void;
    }) | undefined;
}
/**
 * Render the same entry bodies in a thread and on the global page.
 * @param props - the family, labels and optional archive action.
 * @returns question and answered lines, with the control only on the first visible line.
 */
export declare function QaEntries(props: QaEntriesProps): ReactElement;
//# sourceMappingURL=QaEntries.d.ts.map