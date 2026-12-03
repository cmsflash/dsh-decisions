/** Guard against a click that lands on whatever moved under the pointer after an answer was sent. */

/** How long clicks are ignored after a send: the list jumps when an item shrinks to its marker. */
export const SWALLOW_MS = 500

/**
 * Ignore clicks on the answered item's own document container while its options shrink to a marker, so a second click
 * or a click under way cannot act on the marker or a neighbouring option. Tabs, sidebar, composer and page chrome are
 * outside that container. The listener removes itself on timeout or an explicit unmount.
 * @param item - the answered decision's article in the thread or a global/report row.
 * @param region - when supplied, suppress only pointer clicks inside these captured coordinates on `item` itself.
 * @returns stop listening before the timer elapses, which cancels the timer if it is still pending.
 */
export function swallowClicks(item: HTMLElement, region?: Readonly<Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>>): () => void {
  const surface = region === undefined ? item.parentElement ?? item : item
  const swallow = (event: Event): void => {
    if (region !== undefined) {
      if (!(event instanceof MouseEvent) || event.detail === 0 || event.clientX < region.left || event.clientX > region.right
        || event.clientY < region.top || event.clientY > region.bottom) return
    }
    event.stopPropagation()
    event.preventDefault()
  }
  surface.addEventListener('click', swallow, true)
  const done = (): void => {
    clearTimeout(timer)
    surface.removeEventListener('click', swallow, true)
  }
  const timer = window.setTimeout(done, SWALLOW_MS)
  return done
}
