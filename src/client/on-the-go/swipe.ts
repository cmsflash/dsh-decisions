/** Pure horizontal swipe geometry and commit rules for the On the Go deck. */

export const SWIPE_SLOP_PX = 10
export const SWIPE_LOCK_RATIO = 1.15
export const SWIPE_GAP_PX = 16
export const SWIPE_SNAP_MS = 240
export const RESOLVE_CONFIRM_MS = 380
export const RESOLVE_SLIDE_MS = 280
export const CONTINUOUS_PLAY_DELAY_MS = 5000
export const SWIPE_VELOCITY_WINDOW_MS = 80
export const SWIPE_VELOCITY_PX_PER_MS = 0.35
export const SWIPE_FLICK_MIN_PX = 24
export const SWIPE_MIN_COMMIT_PX = 40
export const SWIPE_MAX_COMMIT_PX = 96
export const SWIPE_COMMIT_RATIO = 0.25

/** One timestamped horizontal pointer position sample. */
export interface SwipeSample {
  readonly x: number
  readonly t: number
}

/**
 * Decide whether pointer travel from the start point has locked to a horizontal swipe, vertical motion, or stayed within tap slop.
 * @param dx - horizontal travel in CSS pixels.
 * @param dy - vertical travel in CSS pixels.
 * @returns gesture axis classification.
 */
export function classifyMove(dx: number, dy: number): 'pending' | 'horizontal' | 'vertical' {
  if (Math.hypot(dx, dy) < SWIPE_SLOP_PX) return 'pending'
  return Math.abs(dx) > Math.abs(dy) * SWIPE_LOCK_RATIO ? 'horizontal' : 'vertical'
}

/**
 * Map raw finger travel to rendered track offset, applying rubber-band resistance past the first or last page.
 * @param dx - raw horizontal travel in CSS pixels.
 * @param viewportWidth - current swipe viewport width in CSS pixels.
 * @param canGoPrev - whether a previous page exists.
 * @param canGoNext - whether a next page exists.
 * @returns rendered horizontal track translation in CSS pixels.
 */
export function rubberBandOffset(dx: number, viewportWidth: number, canGoPrev: boolean, canGoNext: boolean): number {
  if ((dx > 0 && canGoPrev) || (dx < 0 && canGoNext)) return dx
  const basis = Math.max(viewportWidth * 0.45, 160)
  return (dx * basis) / (basis + Math.abs(dx) * 2.5)
}

/**
 * Compute horizontal release velocity in CSS pixels per millisecond from recent pointer samples.
 * @param samples - chronological samples recorded during the drag.
 * @returns signed velocity in px/ms, or 0 when insufficient samples exist.
 */
export function computeVelocity(samples: readonly SwipeSample[]): number {
  if (samples.length < 2) return 0
  const last = samples[samples.length - 1]!
  const cutoff = last.t - SWIPE_VELOCITY_WINDOW_MS
  let first = samples[samples.length - 2]!
  for (let i = samples.length - 3; i >= 0; i -= 1) {
    if (samples[i]!.t < cutoff) break
    first = samples[i]!
  }
  const dt = Math.max(1, last.t - first.t)
  return (last.x - first.x) / dt
}

/**
 * Choose whether releasing a drag advances (+1), retreats (-1), or snaps back (0).
 * @param dx - raw horizontal travel in CSS pixels.
 * @param velocityPxPerMs - horizontal release velocity in px/ms.
 * @param viewportWidth - current swipe viewport width in CSS pixels.
 * @param canGoPrev - whether a previous page exists.
 * @param canGoNext - whether a next page exists.
 * @returns target page index delta.
 */
export function decideSwipeTarget(
  dx: number,
  velocityPxPerMs: number,
  viewportWidth: number,
  canGoPrev: boolean,
  canGoNext: boolean,
): -1 | 0 | 1 {
  const commitPx = viewportWidth > 0
    ? Math.max(SWIPE_MIN_COMMIT_PX, Math.min(SWIPE_MAX_COMMIT_PX, viewportWidth * SWIPE_COMMIT_RATIO))
    : SWIPE_MIN_COMMIT_PX
  if (canGoNext && (dx <= -commitPx || (dx <= -SWIPE_FLICK_MIN_PX && velocityPxPerMs <= -SWIPE_VELOCITY_PX_PER_MS))) return 1
  if (canGoPrev && (dx >= commitPx || (dx >= SWIPE_FLICK_MIN_PX && velocityPxPerMs >= SWIPE_VELOCITY_PX_PER_MS))) return -1
  return 0
}

/**
 * Report whether the user has requested reduced motion.
 * @returns true when `prefers-reduced-motion: reduce` matches.
 */
export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
