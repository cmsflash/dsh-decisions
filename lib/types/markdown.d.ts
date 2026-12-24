/**
 * The one writer of an item's Markdown, in the layout of the old `decisions.md` and `qa.md` files. `decisions/export`
 * writes the text; the views render the same text piece by piece. The module imports types only, so a client may
 * load it.
 */
import type { DecisionRecord, Instant, ItemLinks, QaEntry, QaFamilyRecord } from './types.ts';
/** The words and formats an item's Markdown is written with. */
export interface ItemWords {
    /** Field labels with their full stop, for example `Context.`. */
    readonly comment: string;
    readonly context: string;
    readonly options: string;
    readonly draftReply: string;
    readonly followUps: string;
    readonly recommendation: string;
    /** The label of a question, for example `Q3 (Nov 12, 2:59 AM PST).`; a decision's follow-up has no label of its own. */
    readonly question: (label: string | undefined, time: string) => string;
    /** The label of an answer, for example `A.`. */
    readonly answer: string;
    /** Markdown shown in place of an answer the thread has not given. */
    readonly pending: string;
    /** Markdown shown in place of an answer another thread is working on; the title is not yet escaped. */
    readonly dispatched: (thread: string) => string;
    /** Words that name where a question was relayed from, added to its time; the title is not yet escaped. */
    readonly origin: (origin: NonNullable<ItemLinks['origin']>) => string;
    readonly time: (instant: Instant) => string;
    readonly commentDate: (date: string) => string;
    /** The URL a comment's source links to, or undefined when it must stay text. */
    readonly commentUrl: (url: string) => string | undefined;
}
/** One question and its answer. */
export interface EntryMarkdown {
    readonly index: number;
    readonly question: string;
    readonly answer: string;
    readonly answerHidden?: true;
}
/** A decision in the pieces of the old file, in file order. */
export interface DecisionMarkdown {
    readonly heading: string;
    readonly comment: string | undefined;
    readonly context: string;
    /** The label line and one bullet per option. */
    readonly options: string;
    readonly drafts: string | undefined;
    readonly followUpsLabel: string;
    readonly followUps: readonly EntryMarkdown[];
    readonly recommendation: string;
}
/**
 * Keep short labels inline, while giving a field that starts with a block construct room to open its block.
 * @param label - the field's Markdown label, normally bold.
 * @param content - field content with title hierarchies already stripped.
 * @returns content on the same line, or below a blank line before a leading block construct.
 */
export declare function labelledMarkdown(label: string, content: string): string;
/**
 * Write the headings inside an item's text as bold lines, as the old files allow no heading inside an item.
 * @param text - Markdown of one field.
 * @returns the text with every heading line outside a code fence made a bold line.
 */
export declare function withoutHeadings(text: string): string;
/**
 * Write text a person typed so that Markdown shows it exactly as typed.
 * @param text - the words, verbatim.
 * @returns Markdown whose rendered text is the words: every character Markdown reads as markup is escaped, a line break
 * stays a line break and an empty line a paragraph break.
 */
export declare function verbatim(text: string): string;
/**
 * Collect the draft replies of a decision, one per distinct text.
 * @param item - the decision.
 * @returns each draft with the letters of every option that carries it, in option order.
 */
export declare function draftReplies(item: DecisionRecord): {
    readonly letters: readonly string[];
    readonly text: string;
}[];
/**
 * Write one question and its answer.
 * @param entry - the question.
 * @param label - the question's own label, or undefined for a decision's follow-up.
 * @param words - the words and formats.
 * @param origin - where the question was relayed from.
 * @returns the two paragraphs. A question a person typed is written verbatim; an imported one is the old file's Markdown.
 */
export declare function entryMarkdown(entry: QaEntry, label: string | undefined, words: ItemWords, origin?: {
    readonly thread: string;
    readonly label: string;
} | undefined): EntryMarkdown;
/**
 * Write a decision.
 * @param item - the decision.
 * @param label - its label, for example `D8`.
 * @param words - the words and formats.
 * @returns the pieces, in file order: one draft reply runs on after its label, several are bullets, and a dropped
 * follow-up is left out.
 */
export declare function decisionMarkdown(item: DecisionRecord, label: string, words: ItemWords): DecisionMarkdown;
/**
 * Join pieces as the old files separate them.
 * @param pieces - Markdown pieces; undefined ones are left out.
 * @returns one text with a blank line between pieces.
 */
export declare function joined(pieces: readonly (string | undefined)[]): string;
/**
 * Write a decision as one text.
 * @param markdown - the pieces of the decision.
 * @returns the item as `decisions/export` writes it; the follow-ups label only when there are follow-ups.
 */
export declare function decisionText(markdown: DecisionMarkdown): string;
/** A root remains visible even when its answer is archived. */
export declare function questionVisible(entry: QaEntry): boolean;
/**
 * Write a Q&A family.
 * @param item - the family.
 * @param label - its label, for example `Q3`.
 * @param words - the words and formats.
 * @returns one entry per question that was not dropped, in order.
 */
export declare function familyMarkdown(item: QaFamilyRecord, label: string, words: ItemWords): EntryMarkdown[];
/**
 * Write a Q&A family as one text.
 * @param entries - the entries of the family.
 * @returns the family as `decisions/export` writes it.
 */
export declare function familyText(entries: readonly EntryMarkdown[]): string;
//# sourceMappingURL=markdown.d.ts.map