/** Shared prop types and Markdown copy of page item bodies. */
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { ThreadBodiesState, ViewExtensionRuntime } from '../contract.ts';
/** What every expanded page item reads from its owning surface. */
export type PageItemFace = Pick<ViewExtensionRuntime, 'bodies' | 'statuses' | 'requests' | 'refresh' | 'focusArchive' | 'openItem' | 'openFile' | 'openExternalLink' | 't'>;
/** Placeholder shown before a keyed body source has its first snapshot. */
export declare const EMPTY_THREAD_BODIES: ThreadBodiesState;
/**
 * Build the Markdown chrome dictionary used by inline page bodies.
 * @param t - the decisions namespace translator.
 * @returns labels for code blocks and footnotes.
 */
export declare function pageMarkdownLabels(t: TranslateNS<'decisions'>): MarkdownLabels;
//# sourceMappingURL=shared.d.ts.map