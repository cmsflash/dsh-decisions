/** Thread-level On the Go tab unifying Decisions, Decision Follow-ups, Root Q&A, and Q&A Follow-ups. */
import { type ReactElement } from 'react';
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { CatalogState, DecisionsActions, ThreadBodiesState } from '../contract.ts';
import type { PlayDictationCue } from './chime.ts';
import type { StartRecorder } from './recorder.ts';
/** What the On the Go area injects into one thread's tab. */
export interface OnTheGoViewInjected {
    readonly hooks: {
        readonly catalog: ObservableSnapshot<CatalogState>;
        readonly bodies: ObservableSnapshot<ThreadBodiesState>;
    };
    readonly openFile: ((path: string, options?: {
        line?: number;
    }) => void) | undefined;
    readonly openExternalLink: (url: string) => void;
    readonly requests: DecisionsActions;
    readonly startRecorder?: StartRecorder | undefined;
    readonly playCue?: PlayDictationCue | undefined;
}
/** Full props of {@link OnTheGoView}. */
export type OnTheGoViewProps = ConvViewProps & InjectFace<OnTheGoViewInjected> & PropsLocale<'decisions'>;
/** Render the unified thread-level On the Go tab. */
export declare function OnTheGoView(props: OnTheGoViewProps): ReactElement;
//# sourceMappingURL=OnTheGoView.d.ts.map