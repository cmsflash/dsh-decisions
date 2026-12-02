/** Content rules the Host checks before a decision is stored. */
import type { DecisionContentInput } from './store.ts';
/** The most options the Host can letter, A to Z. */
export declare const MAX_OPTIONS = 26;
/**
 * Write the letter of an option by its position.
 * @param index - zero-based position in the options as given.
 * @returns `A` for 0, `B` for 1, and so on.
 */
export declare function letterOf(index: number): string;
/**
 * Check title, options, recommendation and comment.
 * @param content - a decision's content as a thread gave it.
 * @returns one sentence per problem; empty when the content is valid.
 */
export declare function validateDecisionContent(content: DecisionContentInput): string[];
//# sourceMappingURL=validate.d.ts.map