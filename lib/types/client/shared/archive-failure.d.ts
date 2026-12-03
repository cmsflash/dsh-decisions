/** Localize archive request failures from coded Remote results or thrown values. */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client';
/** Return the stable code of a Remote failure, including cross-module errors. */
export declare function archiveFailureCode(error: unknown): string | undefined;
/**
 * Human action and its item label for an archive failure.
 * @param t - the decisions translator.
 * @param code - coded failure, when the Host supplied one.
 * @param label - item label used by the fallback.
 * @param operation - which operation failed; list loading uses the broader fallback.
 * @returns localized alert text.
 */
export declare function archiveFailureMessage(t: TranslateNS<'decisions'>, code: string | undefined, label: string, operation: 'archive' | 'load' | 'restore'): string;
//# sourceMappingURL=archive-failure.d.ts.map