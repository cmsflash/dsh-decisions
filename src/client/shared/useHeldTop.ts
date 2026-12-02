/** Keep an item where it stood when it shrinks to its one-line marker, or grows back. */
import { useLayoutEffect, useRef, type RefObject } from 'react'

const SPACE = 'data-held-space'

function offset(element: HTMLElement, target: number): number {
  return element.getBoundingClientRect().top - target
}

/**
 * The trailing space at the end of the nearest scroller's content, created on first use. It gives itself up as the user
 * scrolls any of the scrollers away from the end, and goes with the view that holds it.
 */
function heldSpace(scrollers: readonly HTMLElement[]): HTMLElement {
  const holder = scrollers[0] as HTMLElement
  const existing = [...holder.children].find((child): child is HTMLElement => child instanceof HTMLElement && child.hasAttribute(SPACE))
  if (existing !== undefined) return existing
  const space = holder.ownerDocument.createElement('div')
  space.setAttribute(SPACE, '')
  space.style.height = '0px'
  holder.append(space)
  const forget = (): void => { for (const scroller of scrollers) scroller.removeEventListener('scroll', release) }
  const release = (): void => {
    if (!space.isConnected) {
      forget()
      return
    }
    const hidden = space.getBoundingClientRect().bottom - Math.min(...scrollers.map(scroller => scroller.getBoundingClientRect().bottom))
    if (hidden <= 0) return
    const left = Math.max(0, Number.parseFloat(space.style.height) - hidden)
    space.style.height = `${left}px`
    if (left > 0) return
    forget()
    space.remove()
  }
  for (const scroller of scrollers) scroller.addEventListener('scroll', release, { passive: true })
  return space
}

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
export function holdTop(element: HTMLElement, topBefore: number): void {
  const scrollers: HTMLElement[] = []
  for (let ancestor = element.parentElement; ancestor !== null; ancestor = ancestor.parentElement) {
    const overflow = getComputedStyle(ancestor).overflowY
    if (overflow === 'auto' || overflow === 'scroll') scrollers.push(ancestor)
  }
  if (scrollers.length === 0) return
  element.style.marginTop = ''
  const target = Math.max(topBefore, ...scrollers.map(scroller => scroller.getBoundingClientRect().top))
  const scroll = (): boolean => {
    for (const scroller of scrollers) {
      if (Math.abs(offset(element, target)) < 1) return true
      scroller.scrollTop += offset(element, target)
    }
    return Math.abs(offset(element, target)) < 1
  }
  if (scroll()) return
  const missing = offset(element, target)
  if (missing < 0) {
    // At the very start nothing can be scrolled down: the element is pushed down by a margin of its own instead. The
    // margin collapses with its first block's, so it is raised until the top arrives.
    for (let attempt = 0, margin = 0; attempt < 3 && offset(element, target) <= -1; attempt += 1) {
      margin -= offset(element, target)
      element.style.marginTop = `${margin}px`
    }
    return
  }
  const space = heldSpace(scrollers)
  space.style.height = `${Number.parseFloat(space.style.height) + missing}px`
  scroll()
}

/**
 * Hold an element's top in place across a change of its form.
 * @param element - the element, or a container of it.
 * @param form - a value that changes exactly when the element is redrawn in another form, such as `open` to `marker`.
 * @param inner - CSS selector of the part of the container to hold; the container itself where nothing matches.
 */
export function useHeldTop(element: RefObject<HTMLElement | null>, form: string, inner?: string): void {
  const held = (): HTMLElement | undefined => {
    const container = element.current ?? undefined
    return inner === undefined ? container : container?.querySelector<HTMLElement>(inner) ?? container
  }
  // Read before the commit: where the element stood while it was still drawn in its previous form.
  const topBefore = held()?.getBoundingClientRect().top
  const drawn = useRef(form)
  useLayoutEffect(() => {
    if (drawn.current === form) return
    drawn.current = form
    holdTop(held() as HTMLElement, topBefore as number)
  })
}
