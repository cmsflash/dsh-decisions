/** Focus targets shared by archiving and restoring an item. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { DecisionItemId } from '../../host/types.ts'

/**
 * Focus the heading of one live item, making it programmatically focusable without adding a tab stop.
 * @param item - the item's article or global summary row.
 * @returns whether a heading existed and received focus.
 */
export function focusItemHeading(item: HTMLElement): boolean {
  const heading = item.querySelector<HTMLElement>('h2, [data-qa-entry] strong, [aria-expanded], summary')
  if (heading === null) return false
  heading.tabIndex = -1
  heading.focus()
  return document.activeElement === heading
}

/**
 * Focus a restored item only after its live row exists; archived rows deliberately use another attribute.
 * @param itemId - the restored record's stable id.
 * @returns whether a live heading received focus.
 */
export function focusRestoredHeading(itemId: DecisionItemId): boolean {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-item-id], [data-page-item]')]
  const item = rows.find(row => (row.getAttribute('data-item-id') ?? row.getAttribute('data-page-item')) === itemId)
  return item === undefined ? false : focusItemHeading(item)
}

/**
 * Track one request to focus the archive disclosure after the last live row leaves.
 * @returns the root ref and the callback an item calls when no other live item remains.
 */
export function useArchiveFocus(): { readonly root: (node: HTMLElement | null) => void; readonly focusArchive: () => void } {
  const root = useRef<HTMLElement>(null)
  const [pending, setPending] = useState(false)
  useEffect(() => {
    if (!pending) return
    const disclosure = root.current?.querySelector<HTMLElement>('[data-archive-disclosure]')
    if (disclosure == null) return
    disclosure.focus()
    setPending(false)
  })
  const focusArchive = useCallback(() => { setPending(true) }, [])
  return { root: (node) => { root.current = node }, focusArchive }
}
