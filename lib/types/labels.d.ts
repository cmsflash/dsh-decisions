/** Labels a thread and the user address items by: `D12`, `D12.2`, `Q3`, `Q3.1`, `S14`. */
/** The parts of one label. */
export interface ParsedLabel {
    /** One capital letter. */
    readonly letter: string;
    readonly number: number;
    /** Present for a follow-up: `2` in `D12.2`. */
    readonly entryIndex?: number;
}
/**
 * Write the label of an item or of one of its follow-ups.
 * @param letter - the thread's letter for the item's kind.
 * @param number - the item's number.
 * @param entryIndex - a follow-up's index; omitted or 0 names the item itself.
 * @returns the label, such as `D12` or `Q3.1`.
 */
export declare function formatLabel(letter: string, number: number, entryIndex?: number): string;
/**
 * Read a label in either case, ignoring surrounding space.
 * @param text - candidate label.
 * @returns its parts with the letter in upper case, or `undefined` when the text is not a label.
 */
export declare function parseLabel(text: string): ParsedLabel | undefined;
//# sourceMappingURL=labels.d.ts.map