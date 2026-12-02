/** Keep an item where it stood when it shrinks to its one-line marker, or grows back. */
import { type RefObject } from 'react';
/**
 * Put an element's top back where it stood before its content changed.
 * @param element - the element, already drawn in its new form.
 * @param topBefore - its top in the viewport before the change.
 *
 * The scrollers around it are scrolled by the difference, nearest first. When the content has become too short to
 * scroll that far, the missing height is kept as trailing space at the end of the nearest scroller's content, which
 * shrinks as the user scrolls away from the end and goes with the view. When the element moved up and nothing can be
 * scrolled down, at the very start of the list, it gets a top margin until its next change of form. A top that stood
 * above the scrollers' visible top edge is brought to that edge instead, so the element is not left out of sight.
 */
export declare function holdTop(element: HTMLElement, topBefore: number): void;
/**
 * Hold an element's top in place across a change of its form.
 * @param element - the element, or a container of it.
 * @param form - a value that changes exactly when the element is redrawn in another form, such as `open` to `marker`.
 * @param inner - CSS selector of the part of the container to hold; the container itself where nothing matches.
 */
export declare function useHeldTop(element: RefObject<HTMLElement | null>, form: string, inner?: string): void;
//# sourceMappingURL=useHeldTop.d.ts.map