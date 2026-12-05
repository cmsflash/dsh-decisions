/**
 * Read one saved draft from browser storage.
 * @param key - storage suffix identifying the input.
 * @returns the saved text, or empty when absent or storage is unavailable.
 */
export declare function readDraft(key: string): string;
/**
 * Save one draft to browser storage; an empty draft removes the entry.
 * @param key - storage suffix identifying the input.
 * @param text - the text to store.
 */
export declare function writeDraft(key: string, text: string): void;
/**
 * React state mirrored to browser storage for one input key.
 * @param key - storage suffix identifying the input.
 * @returns the current text and a setter that updates state and storage together.
 */
export declare function usePersistedDraft(key: string): readonly [string, (next: string) => void];
//# sourceMappingURL=drafts.d.ts.map