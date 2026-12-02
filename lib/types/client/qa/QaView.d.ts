/** The Q&A view of one thread: question families and their follow-up inputs. */
import { type ReactElement } from 'react';
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { DecisionsViewInjected } from '../decisions/DecisionsView.tsx';
/** What the Q&A area injects into its view for one thread. */
export type QaViewInjected = DecisionsViewInjected;
/** Full props of the Q&A view. */
export type QaViewProps = ConvViewProps & InjectFace<QaViewInjected> & PropsLocale<'decisions'>;
/**
 * Render the Q&A view of the current thread.
 * @param props - the thread's bodies and catalog hooks, requests, extension lists and locale seat.
 * @returns the families, or the empty, loading or error state.
 */
export declare function QaView(props: QaViewProps): ReactElement;
//# sourceMappingURL=QaView.d.ts.map