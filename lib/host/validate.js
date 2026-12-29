import { MAX_SUMMARY_WORDS, normalizeSummaryText, summaryWordCount } from "./text-summary.js";
/** The most options the Host can letter, A to Z. */
export const MAX_OPTIONS = 26;
/**
 * Write the letter of an option by its position.
 * @param index - zero-based position in the options as given.
 * @returns `A` for 0, `B` for 1, and so on.
 */
export function letterOf(index) {
    return String.fromCodePoint(65 + index);
}
/**
 * Check title, options, recommendation and comment.
 * @param content - a decision's content as a thread gave it.
 * @returns one sentence per problem; empty when the content is valid.
 */
export function validateDecisionContent(content) {
    const problems = [];
    if (content.title.trim() === '')
        problems.push('The title is empty.');
    if (content.summary !== undefined) {
        const clean = normalizeSummaryText(content.summary);
        if (clean === '')
            problems.push('The summary is empty.');
        else if (summaryWordCount(clean) > MAX_SUMMARY_WORDS) {
            problems.push(`The summary has ${summaryWordCount(clean)} words; it must be ${MAX_SUMMARY_WORDS} words or fewer.`);
        }
    }
    if (content.options.length < 2)
        problems.push('Give at least two options.');
    if (content.options.length > MAX_OPTIONS)
        problems.push(`Give at most ${MAX_OPTIONS} options.`);
    const letters = content.options.slice(0, MAX_OPTIONS).map((option, index) => {
        const letter = letterOf(index);
        if (option.text.trim() === '')
            problems.push(`Option ${letter} has no text.`);
        return letter;
    });
    const recommended = content.recommendation.option.trim().toUpperCase();
    if (!letters.includes(recommended)) {
        problems.push(`The recommendation names option "${content.recommendation.option}", which is not one of the options.`);
    }
    const comment = content.comment;
    if (comment !== undefined) {
        const missing = ['author', 'date', 'url', 'text'].filter(field => comment[field].trim() === '');
        if (missing.length > 0)
            problems.push(`The comment has no ${missing.join(', ')}.`);
    }
    return problems;
}
//# sourceMappingURL=validate.js.map