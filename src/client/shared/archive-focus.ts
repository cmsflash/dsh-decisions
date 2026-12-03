/** Focus targets shared by archiving and restoring an item. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { DecisionItemId } from '../../host/types.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/**
 * Focus the heading of one live item, making it programmatically focusable without adding a tab stop.
 * @param item - the item's article or global summary row.
 * @returns whether a heading existed and received focus.
 */
export function focusItemHeading(item: HTMLElement): boolean {
  const heading = item.querySelector<HTMLElement>('h2, [data-qa-entry] strong, [aria-expanded], summary')
  if (heading === null) return false
  if (heading.tagName !== 'BUTTON' && heading.tagName !== 'SUMMARY' && heading.tagName !== 'A') heading.tabIndex = -1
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
 * @returns the root ref and callbacks for archived disclosure and restored-item focus.
 */
export function useArchiveFocus(defaultSessionId?: SessionId): {
  readonly root: (node: HTMLElement | null) => void
  readonly focusArchive: (sessionId?: SessionId) => void
  readonly focusRestored: (itemId: DecisionItemId) => void
} {
  const root = useRef<HTMLElement>(null)
  const [pending, setPending] = useState<SessionId | null | undefined>()
  useEffect(() => {
    if (pending === undefined) return
    const disclosures = [...(root.current?.querySelectorAll<HTMLElement>('[data-archive-disclosure]') ?? [])]
    const disclosure = disclosures.find(candidate => pending === null || candidate.getAttribute('data-archive-scope') === pending)
    if (disclosure === undefined) return
    disclosure.focus()
    setPending(undefined)
  })
  const focusArchive = useCallback((sessionId?: SessionId) => { setPending(sessionId ?? defaultSessionId ?? null) }, [defaultSessionId])
  const [restored, setRestored] = useState<DecisionItemId | undefined>()
  useEffect(() => {
    if (restored !== undefined && focusRestoredHeading(restored)) setRestored(undefined)
  })
  return { root: (node) => { root.current = node }, focusArchive, focusRestored: setRestored }
}
