/** Animate the global decision's own retract button and the rows that move up beneath it. */

const STIFFNESS = 380
const DAMPING = 0.8
const OMEGA = Math.sqrt(STIFFNESS)
const DAMPED = OMEGA * Math.sqrt(1 - DAMPING * DAMPING)
const EFFECTS_OMEGA = Math.sqrt(1600)
const EFFECTS_DURATION_MS = 220
const STEPS = 30
const MAX_LIST_LIFT_PX = 340
const MIN_LIST_LIFT_PX = 120
const MID_FLIGHT_SCALE = 0.1

/** Duration of the Material 3 Expressive spatial spring. */
export const COLLAPSE_DURATION_MS = 500

/** What the user activated to resolve the decision. */
export type CollapseTrigger =
  | { readonly kind: 'option'; readonly letter: string }
  | { readonly kind: 'text' }

/** Source text metrics before the expanded row disappears. */
export interface TypographySnapshot {
  readonly rect: DOMRect
  readonly fontFamily: string
  readonly fontSize: string
  readonly fontWeight: string
  readonly fontStyle: string
  readonly letterSpacing: string
  readonly color: string
}

/** Geometry and outgoing content of the expanded row at submission. */
export interface CollapseMotionOrigin {
  readonly scroller: HTMLElement
  readonly rowRect: DOMRect
  readonly label: TypographySnapshot | null
  readonly answer: TypographySnapshot | null
  readonly ghost: HTMLElement
}

/**
 * Evaluate Material 3 Expressive's default spatial spring.
 * @param seconds - elapsed time in seconds.
 * @returns progress from zero toward one with about 1.5% overshoot.
 */
export function m3SpatialSpring(seconds: number): number {
  const decay = Math.exp(-DAMPING * OMEGA * seconds)
  return 1 - decay * (Math.cos(DAMPED * seconds) + DAMPING * OMEGA / DAMPED * Math.sin(DAMPED * seconds))
}

/**
 * Evaluate Material 3 Expressive's critically damped effects spring.
 * @param seconds - elapsed time in seconds.
 * @returns typography progress without overshoot, about 91% at 100 ms and 99.7% at 200 ms.
 */
export function m3EffectsSpring(seconds: number): number {
  const x = EFFECTS_OMEGA * seconds
  return 1 - (1 + x) * Math.exp(-x)
}

const travel = Array.from({ length: STEPS + 1 }, (_, i) =>
  i === STEPS ? 0 : 1 - m3SpatialSpring(i / STEPS * COLLAPSE_DURATION_MS / 1000))
const effects = Array.from({ length: STEPS + 1 }, (_, i) => {
  const seconds = i / STEPS * EFFECTS_DURATION_MS / 1000
  return { progress: i === STEPS ? 1 : m3EffectsSpring(seconds), position: m3SpatialSpring(seconds) }
})

function snapshot(element: HTMLElement | null): TypographySnapshot | null {
  if (element === null) return null
  const style = getComputedStyle(element)
  return {
    rect: element.getBoundingClientRect(), fontFamily: style.fontFamily, fontSize: style.fontSize,
    fontWeight: style.fontWeight, fontStyle: style.fontStyle, letterSpacing: style.letterSpacing, color: style.color,
  }
}

/**
 * Capture an expanded global row for a local answer.
 * @param row - the summary row.
 * @param article - the inner decision article.
 * @param scroller - the global list's scroll container.
 * @param alignTop - whether the heading has scrolled above the viewport.
 * @param trigger - submitted option or text box.
 * @returns the outgoing content, or `undefined` for reduced motion or absent Web Animations support.
 */
export function captureCollapseOrigin(
  row: HTMLElement,
  article: HTMLElement,
  scroller: HTMLElement,
  alignTop: boolean,
  trigger: CollapseTrigger,
): CollapseMotionOrigin | undefined {
  if (typeof row.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
  const label = alignTop ? '[data-options-label]' : '[data-page-label]'
  const answer = trigger.kind === 'option'
    ? `[data-option="${trigger.letter}"] [data-option-char]`
    : '[data-box="answer"] textarea'
  const ghost = row.cloneNode(true) as HTMLElement
  ghost.removeAttribute('data-page-item')
  for (const identified of ghost.querySelectorAll('[id]')) identified.removeAttribute('id')
  for (const item of ghost.querySelectorAll('[data-item-id], [data-decision]')) {
    item.removeAttribute('data-item-id')
    item.removeAttribute('data-decision')
  }
  for (const source of ghost.querySelectorAll<HTMLElement>(`${label}, ${answer}`)) source.style.visibility = 'hidden'
  return {
    scroller, rowRect: row.getBoundingClientRect(), ghost,
    label: snapshot(row.querySelector(label)), answer: snapshot(article.querySelector(answer)),
  }
}

function followingElements(row: HTMLElement, bottomLimit: number): HTMLElement[] {
  const result: HTMLElement[] = []
  const collectSiblings = (start: Element | null): void => {
    for (let next = start; next !== null; next = next.nextElementSibling) {
      if (!(next instanceof HTMLElement)) continue
      if (next.getBoundingClientRect().top > bottomLimit) break
      result.push(next)
    }
  }
  collectSiblings(row.nextElementSibling)
  collectSiblings(row.parentElement?.nextElementSibling ?? null)
  return result
}

interface Offset { readonly x: number; readonly y: number }

function offset(source: TypographySnapshot | null, part: HTMLElement): Offset {
  if (source === null) return { x: 0, y: 0 }
  const target = part.getBoundingClientRect()
  return { x: source.rect.left - target.left, y: source.rect.top - target.top }
}

// A composited transform can change text antialiasing even at zero translation. Keep the actual text in normal
// paint throughout the landing, with the offsets relative to its final layout snapped to device pixels.
function move(element: Element, { x, y }: Offset): Animation {
  const ratio = window.devicePixelRatio
  const frames = travel.map(remaining => ({
    left: `${Math.round(x * remaining * ratio) / ratio}px`,
    top: `${Math.round(y * remaining * ratio) / ratio}px`,
  }))
  return element.animate(frames, COLLAPSE_DURATION_MS)
}

function morph(
  part: HTMLElement, source: TypographySnapshot | null, delta: Offset, overlay: HTMLElement, view: DOMRect,
): Animation[] {
  if (source === null) return []
  const { fontSize, color } = getComputedStyle(part)
  const end = Number.parseFloat(fontSize) || 14
  const start = Number.parseFloat(source.fontSize) || end
  const sizes = effects.map(({ progress }) => {
    const size = start + (end - start) * progress
    return `${size * (1 + 4 * MID_FLIGHT_SCALE * progress * (1 - progress))}px`
  })

  // Crossfade the source weight early in flight: non-variable fonts step between weights.
  const outgoing = overlay.ownerDocument.createElement('span')
  outgoing.textContent = part.textContent
  const { rect, ...style } = source
  Object.assign(outgoing.style, style, { lineHeight: `${rect.height}px` })
  overlay.append(outgoing)
  const from = outgoing.animate(effects.map(({ progress, position }, i) => ({
    left: `${rect.left - view.left - delta.x * position}px`,
    top: `${rect.top - view.top - delta.y * position}px`,
    fontSize: sizes[i], opacity: 1 - progress,
  })), { duration: EFFECTS_DURATION_MS, fill: 'forwards' })
  const to = part.animate(effects.map(({ progress }, i) => ({
    fontSize: sizes[i], color: `color-mix(in srgb, ${color} ${progress * 100}%, transparent)`,
  })), EFFECTS_DURATION_MS)
  return [from, to]
}

/**
 * Move the rendered marker into place. Only the outgoing decision and its source weights are copies.
 * @param row - the answered global row after scroll adjustment.
 * @param origin - geometry and typography at submission.
 * @param alignTop - whether to bring up the following rows with the marker.
 * @param onAnimating - receives `true` on start and `false` at completion or cancellation.
 * @returns an idempotent cancel function, or `undefined` when the marker is absent.
 */
export function playCollapseMotion(
  row: HTMLElement,
  origin: CollapseMotionOrigin,
  alignTop: boolean,
  onAnimating: (active: boolean) => void,
): (() => void) | undefined {
  const marker = row.querySelector<HTMLElement>('[data-marker="answered"]')
  const label = marker?.querySelector<HTMLElement>('[data-marker-part="label"]')
  const answer = marker?.querySelector<HTMLElement>('[data-marker-part="answer"]')
  const separator = marker?.querySelector<HTMLElement>('[data-marker-part="separator"]')
  const undo = marker?.querySelector('svg')
  if (!marker || !label || !answer || !separator || !undo) return undefined

  const { scroller, ghost, rowRect } = origin
  const view = scroller.getBoundingClientRect()
  const startLabel = offset(origin.label, label)
  const startAnswer = offset(origin.answer, answer)
  const mid = { x: (startLabel.x + startAnswer.x) / 2, y: (startLabel.y + startAnswer.y) / 2 }
  const ink = getComputedStyle(marker).color
  const following = alignTop ? followingElements(row, view.bottom + MAX_LIST_LIFT_PX) : []

  // Fade a cover, not the rows: even a fully opaque animation layer can change text rendering.
  const overlay = scroller.ownerDocument.createElement('div')
  overlay.setAttribute('data-collapse-overlay', alignTop ? 'scroll' : 'local')
  overlay.setAttribute('aria-hidden', 'true')
  overlay.inert = true
  overlay.style.top = `${scroller.scrollTop}px`
  ghost.style.left = `${rowRect.left - view.left}px`
  ghost.style.top = `${rowRect.top - view.top}px`
  ghost.style.width = `${rowRect.width}px`
  overlay.append(ghost)
  scroller.append(overlay)

  const exit = overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
    delay: 110, duration: 180, easing: 'ease-in-out', fill: 'forwards',
  })
  exit.onfinish = () => { overlay.remove() }
  const primary = move(label, startLabel)
  const animations = [
    primary, move(answer, startAnswer), move(separator, mid), move(undo, { x: startLabel.x - 6, y: startLabel.y }),
    ...morph(label, origin.label, startLabel, overlay, view), ...morph(answer, origin.answer, startAnswer, overlay, view),
    separator.animate({ color: ['transparent', ink] }, { delay: 136, duration: 204, easing: 'ease-in-out', fill: 'backwards' }),
    undo.animate({ color: ['transparent', ink] }, { delay: 109, duration: 231, easing: 'ease-in-out', fill: 'backwards' }),
    exit,
    ghost.animate([{ opacity: 1, top: ghost.style.top }, { opacity: 0, top: `${rowRect.top - view.top - 28}px` }],
      { duration: 140, easing: 'cubic-bezier(0.3, 0, 1, 1)', fill: 'forwards' }),
  ]
  const lift = Math.min(MAX_LIST_LIFT_PX, Math.max(MIN_LIST_LIFT_PX, startAnswer.y))
  for (const element of following) animations.push(move(element, { x: 0, y: lift }))

  let finished = false
  const finish = (): void => {
    if (finished) return
    finished = true
    for (const animation of animations) animation.cancel()
    overlay.remove()
    onAnimating(false)
  }
  primary.onfinish = finish
  onAnimating(true)
  return finish
}
