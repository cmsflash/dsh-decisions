/** Delayed spinner timer for slow RPCs, and the quiet waiting line under unanswered questions. */
import { type ReactElement } from 'react';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { Delivery } from '../../host/types.ts';
/** Milliseconds an in-flight RPC waits before surfacing a spinner, avoiding flashes on fast local requests. */
export declare const SPINNER_DELAY_MS = 150;
/**
 * Delay surfacing a spinner while a request is in flight so fast requests do not flicker.
 * @param pending - whether the request is currently in flight.
 * @param delayMs - how long to wait before returning `true`.
 * @returns `true` only once `pending` has stayed true past `delayMs`.
 */
export declare function useDelayedPending(pending: boolean, delayMs?: number): boolean;
/** Props of the quiet waiting line beneath an unanswered question. */
export interface WaitingStatusProps {
    readonly stage: Delivery['stage'] | undefined;
    readonly running: boolean;
    readonly t: TranslateNS<'decisions'>;
}
/**
 * Tell whether an unanswered entry should display a quiet waiting line.
 * @param answered - whether the entry already has an answer or a dispatched thread.
 * @param delivery - the entry's view-delivery tracking, when asked from a view or page.
 * @param running - whether the owning thread is currently running.
 * @param threadArchived - whether the owning thread is archived.
 * @returns `true` for live view-delivered questions and for any unanswered question while the thread runs.
 */
export declare function shouldShowWaitingStatus(answered: boolean, delivery: Delivery | undefined, running: boolean, threadArchived?: boolean): boolean;
/**
 * Render the quiet status row beneath an unanswered question.
 * @param props - delivery stage, thread running state and translator.
 * @returns animated `StateDot` + `TextShimmer` while the thread runs; a static muted dot and label when idle.
 */
export declare function WaitingStatus({ stage, running, t }: WaitingStatusProps): ReactElement;
//# sourceMappingURL=WaitingStatus.d.ts.map