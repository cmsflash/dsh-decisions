/** Grow a text box with its text, wrapped lines included. */
import { type RefObject } from 'react';
/**
 * Keep a text box as tall as its text; the stylesheet's `max-height` caps it, and it scrolls from there.
 * @param area - the text box.
 * @param text - its current text; the height is measured again whenever it changes.
 */
export declare function useAutoGrow(area: RefObject<HTMLTextAreaElement | null>, text: string): void;
//# sourceMappingURL=useAutoGrow.d.ts.map