/** Global On the Go view with a big top Decisions / Q&A toggle and the shared On the Go deck. */
import { type ReactElement } from 'react';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
import { type PageItemFace } from './shared.ts';
/** Props of {@link GlobalOnTheGo}. */
export interface GlobalOnTheGoProps {
    readonly decisionSessionIds: readonly SessionId[];
    readonly qaSessionIds: readonly SessionId[];
    readonly decisionCount: number;
    readonly qaCount: number;
    readonly titleOf: (sessionId: SessionId) => string;
    readonly face: PageItemFace;
}
/** Render Global On the Go with the giant Decisions / Q&A top toggle (D3: A). */
export declare function GlobalOnTheGo({ decisionSessionIds, qaSessionIds, decisionCount, qaCount, titleOf, face, }: GlobalOnTheGoProps): ReactElement;
//# sourceMappingURL=GlobalOnTheGo.d.ts.map