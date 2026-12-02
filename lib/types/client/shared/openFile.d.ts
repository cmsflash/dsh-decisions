/** Resolve local Markdown links against a thread's current working directory and open them in the right Sidebar. */
import type { Context } from '@deepseek-ai/cordis';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
/**
 * Create local-file openers for item views.
 * @param ctx - Client plugin context with Session state and right-Sidebar navigation.
 * @returns a factory for one thread's opener, including optional line navigation.
 */
export declare function createOpenFile(ctx: Context): (sessionId: SessionId) => (path: string, options?: {
    line?: number;
}) => void;
//# sourceMappingURL=openFile.d.ts.map