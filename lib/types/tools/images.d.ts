import type { Agent } from '@deepseek-ai/dsh-agent';
import type { AttachedImage } from '../types.ts';
import type { ToolDeps } from './deps.ts';
/**
 * Turn attachment ids and local image file paths into verified stored image references.
 * @param deps - the store and plugin context, providing the attachment store.
 * @param agent - the calling thread, whose session events supply attachment metadata for `sha256:...` ids.
 * @param refs - attachment ids (`sha256:...`) or absolute local image paths.
 * @param signal - cancellation signal for attachment and file reads.
 * @returns the resolved stored references, or `undefined` when none were given.
 */
export declare function resolveToolImages(deps: ToolDeps, agent: Agent, refs: readonly string[] | undefined, signal: AbortSignal): Promise<readonly AttachedImage[] | undefined>;
//# sourceMappingURL=images.d.ts.map