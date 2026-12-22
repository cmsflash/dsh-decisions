/** The plain status line under an unanswered question. */
import type { ReactElement } from 'react';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { Delivery } from '../../host/types.ts';
/** Props of the waiting line beneath an unanswered question. */
export interface WaitingStatusProps {
    readonly stage: Delivery['stage'] | undefined;
    readonly running: boolean;
    readonly t: TranslateNS<'decisions'>;
}
/**
 * Tell whether an unanswered entry should display a waiting line.
 * @param answered - whether the entry already has an answer or a dispatched thread.
 * @param delivery - the entry's view-delivery tracking, when asked from a view or page.
 * @param running - whether the owning thread is currently running.
 * @param threadArchived - whether the owning thread is archived.
 * @returns `true` for live view-delivered questions and for any unanswered question while the thread runs.
 */
export declare function shouldShowWaitingStatus(answered: boolean, delivery: Delivery | undefined, running: boolean, threadArchived?: boolean): boolean;
/**
 * Render the plain gray status line beneath an unanswered question.
 * @param props - delivery stage, thread running state and translator.
 * @returns one gray line in normal body font with no spinner or shimmer.
 */
export declare function WaitingStatus({ stage, running, t }: WaitingStatusProps): ReactElement;
//# sourceMappingURL=WaitingStatus.d.ts.map