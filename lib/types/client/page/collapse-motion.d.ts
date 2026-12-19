/** Animate the global decision's own retract button and the rows that move up beneath it. */
/** Duration of the Material 3 Expressive spatial spring. */
export declare const COLLAPSE_DURATION_MS = 500;
/** What the user activated to resolve the decision. */
export type CollapseTrigger = {
    readonly kind: 'option';
    readonly letter: string;
} | {
    readonly kind: 'text';
};
/** Source text metrics before the expanded row disappears. */
export interface TypographySnapshot {
    readonly rect: DOMRect;
    readonly fontFamily: string;
    readonly fontSize: string;
    readonly fontWeight: string;
    readonly fontStyle: string;
    readonly letterSpacing: string;
    readonly color: string;
}
/** Geometry and outgoing content of the expanded row at submission. */
export interface CollapseMotionOrigin {
    readonly scroller: HTMLElement;
    readonly rowRect: DOMRect;
    readonly label: TypographySnapshot | null;
    readonly answer: TypographySnapshot | null;
    readonly ghost: HTMLElement;
}
/**
 * Evaluate Material 3 Expressive's default spatial spring.
 * @param seconds - elapsed time in seconds.
 * @returns progress from zero toward one with about 1.5% overshoot.
 */
export declare function m3SpatialSpring(seconds: number): number;
/**
 * Evaluate Material 3 Expressive's critically damped effects spring.
 * @param seconds - elapsed time in seconds.
 * @returns typography progress without overshoot, about 91% at 100 ms and 99.7% at 200 ms.
 */
export declare function m3EffectsSpring(seconds: number): number;
/**
 * Capture an expanded global row for a local answer.
 * @param row - the summary row.
 * @param article - the inner decision article.
 * @param scroller - the global list's scroll container.
 * @param alignTop - whether the heading has scrolled above the viewport.
 * @param trigger - submitted option or text box.
 * @returns the outgoing content, or `undefined` for reduced motion or absent Web Animations support.
 */
export declare function captureCollapseOrigin(row: HTMLElement, article: HTMLElement, scroller: HTMLElement, alignTop: boolean, trigger: CollapseTrigger): CollapseMotionOrigin | undefined;
/**
 * Move the rendered marker into place. Only the outgoing decision and its source weights are copies.
 * @param row - the answered global row after scroll adjustment.
 * @param origin - geometry and typography at submission.
 * @param alignTop - whether to bring up the following rows with the marker.
 * @param onAnimating - receives `true` on start and `false` at completion or cancellation.
 * @returns an idempotent cancel function, or `undefined` when the marker is absent.
 */
export declare function playCollapseMotion(row: HTMLElement, origin: CollapseMotionOrigin, alignTop: boolean, onAnimating: (active: boolean) => void): (() => void) | undefined;
//# sourceMappingURL=collapse-motion.d.ts.map