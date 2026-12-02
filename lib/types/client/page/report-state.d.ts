/** Per-thread Include Reports preference shared by the toolbar switch and the panel below the Manager's own items. */
import { type ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
/**
 * Create the Include Reports preference source for one plugin lifetime.
 * @returns the preference source and its writer.
 */
export declare function createReportPreferenceStore(): {
    state: ObservableSnapshot<Readonly<Record<string, boolean>>>;
    set: (sessionId: SessionId, included: boolean) => void;
};
//# sourceMappingURL=report-state.d.ts.map