import type { AttachedImage, DecisionRecord, Instant, ItemRecord, QaEntry, ThreadRecord } from './types.ts';
/**
 * Quote the user's words on one line.
 * @param words - the words, verbatim.
 * @returns the words in double quotes, with line breaks as spaces and cut at 120 characters.
 */
export declare function quote(words: string): string;
/**
 * Name the option letters an answer chose.
 * @param options - the letters.
 * @returns `option B`, `options A, C`, or an empty string when there are none.
 */
export declare function optionsPhrase(options: readonly string[]): string;
/**
 * Say what state a decision is in and since when.
 * @param item - the decision.
 * @param timeZone - IANA zone of the time.
 * @returns for example `answered Nov 28, 9:14 PM PST: "B, and restack"`.
 */
export declare function describeState(item: DecisionRecord, timeZone: string): string;
/**
 * Count the images the user attached.
 * @param images - the images, when any were attached.
 * @returns ` [1 image attached]`, ` [3 images attached]`, or an empty string.
 */
export declare function imagesNote(images: readonly AttachedImage[] | undefined): string;
/**
 * Name where one question was relayed from, for the parenthesis after its label.
 * @param origin - the thread and label, when the question was relayed.
 * @returns `; relayed from Atlas rollout Q24`, or an empty string.
 */
export declare function relayedFrom(origin: QaEntry['origin']): string;
/**
 * Write one item in full.
 * @param item - the item to show.
 * @param thread - the owning thread's record, for its letters.
 * @param timeZone - IANA zone of the times in the text.
 * @returns the item in the layout the user sees.
 */
export declare function renderItem(item: ItemRecord, thread: ThreadRecord, timeZone: string): string;
/**
 * Write a list of items.
 * @param items - the items to list, in the order to show them.
 * @param thread - the owning thread's record, for its letters.
 * @param timeZone - IANA zone of the times in the text.
 * @param now - the instant ages are counted to.
 * @returns one line per item: id, title, state, whose move it is, age, and the ids of its questions still unanswered.
 */
export declare function renderList(items: readonly ItemRecord[], thread: ThreadRecord, timeZone: string, now?: Instant): string;
//# sourceMappingURL=render.d.ts.map