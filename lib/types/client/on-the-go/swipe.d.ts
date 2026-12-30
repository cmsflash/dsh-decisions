/** Pure horizontal swipe geometry and commit rules for the On the Go deck. */
export declare const SWIPE_SLOP_PX = 10;
export declare const SWIPE_LOCK_RATIO = 1.15;
export declare const SWIPE_GAP_PX = 16;
export declare const SWIPE_SNAP_MS = 240;
export declare const RESOLVE_CONFIRM_MS = 380;
export declare const RESOLVE_SLIDE_MS = 280;
export declare const CONTINUOUS_PLAY_DELAY_MS = 5000;
export declare const SWIPE_VELOCITY_WINDOW_MS = 80;
export declare const SWIPE_VELOCITY_PX_PER_MS = 0.35;
export declare const SWIPE_FLICK_MIN_PX = 24;
export declare const SWIPE_MIN_COMMIT_PX = 40;
export declare const SWIPE_MAX_COMMIT_PX = 96;
export declare const SWIPE_COMMIT_RATIO = 0.25;
/** One timestamped horizontal pointer position sample. */
export interface SwipeSample {
    readonly x: number;
    readonly t: number;
}
/**
 * Decide whether pointer travel from the start point has locked to a horizontal swipe, vertical motion, or stayed within tap slop.
 * @param dx - horizontal travel in CSS pixels.
 * @param dy - vertical travel in CSS pixels.
 * @returns gesture axis classification.
 */
export declare function classifyMove(dx: number, dy: number): 'pending' | 'horizontal' | 'vertical';
/**
 * Map raw finger travel to rendered track offset, applying rubber-band resistance past the first or last page.
 * @param dx - raw horizontal travel in CSS pixels.
 * @param viewportWidth - current swipe viewport width in CSS pixels.
 * @param canGoPrev - whether a previous page exists.
 * @param canGoNext - whether a next page exists.
 * @returns rendered horizontal track translation in CSS pixels.
 */
export declare function rubberBandOffset(dx: number, viewportWidth: number, canGoPrev: boolean, canGoNext: boolean): number;
/**
 * Compute horizontal release velocity in CSS pixels per millisecond from recent pointer samples.
 * @param samples - chronological samples recorded during the drag.
 * @returns signed velocity in px/ms, or 0 when insufficient samples exist.
 */
export declare function computeVelocity(samples: readonly SwipeSample[]): number;
/**
 * Choose whether releasing a drag advances (+1), retreats (-1), or snaps back (0).
 * @param dx - raw horizontal travel in CSS pixels.
 * @param velocityPxPerMs - horizontal release velocity in px/ms.
 * @param viewportWidth - current swipe viewport width in CSS pixels.
 * @param canGoPrev - whether a previous page exists.
 * @param canGoNext - whether a next page exists.
 * @returns target page index delta.
 */
export declare function decideSwipeTarget(dx: number, velocityPxPerMs: number, viewportWidth: number, canGoPrev: boolean, canGoNext: boolean): -1 | 0 | 1;
/**
 * Report whether the user has requested reduced motion.
 * @returns true when `prefers-reduced-motion: reduce` matches.
 */
export declare function prefersReducedMotion(): boolean;
//# sourceMappingURL=swipe.d.ts.map