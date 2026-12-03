/** The one-click archive control shown beside an open item's heading. */
import { useRef, type ReactElement } from 'react'
import { IconArchiveOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DecisionItemId } from '../../host/types.ts'
import { swallowClicks } from './swallowClicks.ts'
import { focusItemHeading } from './archive-focus.ts'
import css from './ArchiveButton.module.css'

/** Props of one item's archive control. */
export interface ArchiveButtonProps {
  readonly itemId: DecisionItemId
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly pending: boolean
  readonly onArchive: () => Promise<boolean>
  readonly onEmpty: () => void
}

/** Resolve the list whose controls need the removal guard. @param element - the clicked control. @returns the containing view or page, or the element itself. */
export function archiveRootOf(element: HTMLElement): HTMLElement {
  return element.closest<HTMLElement>('[data-decisions-view], [data-qa-view], [data-decisions-page]')
    ?? element.closest<HTMLElement>('section[aria-label], article') ?? element
}

function nextItem(button: HTMLElement, root: HTMLElement): HTMLElement | undefined {
  const controls = [...root.querySelectorAll<HTMLElement>('[data-archive-control]')]
  const current = controls.indexOf(button)
  if (current === -1) return undefined
  return [...controls.slice(current + 1), ...controls.slice(0, current)].find(control => control !== button)
}

/**
 * Render the shared archive glyph as an always-visible button, guarding the list against the row that moves under the pointer.
 * @param props - the item identity, accessible label, pending state and callbacks.
 * @returns the control; success focuses the next item or the archive disclosure when none remains.
 */
export function ArchiveButton(props: ArchiveButtonProps): ReactElement {
  const button = useRef<HTMLButtonElement>(null)
  const click = async (): Promise<void> => {
    const control = button.current
    /* v8 ignore next 2 -- a committed component cannot receive a click after its button ref is detached */
    if (control === null) return
    const root = archiveRootOf(control)
    const next = nextItem(control, root)
    const { left, right, top, bottom } = control.getBoundingClientRect()
    if (!await props.onArchive()) return
    swallowClicks(root, { left, right, top, bottom })
    if (next === undefined) {
      props.onEmpty()
      return
    }
    focusItemHeading(next.closest<HTMLElement>('[data-item-id], [data-page-item]') ?? next)
  }
  return (
    <button ref={button} type="button" className={css.control} data-archive-control={props.itemId}
      aria-label={props.t('archive.action', { label: props.label })} aria-busy={props.pending} disabled={props.pending}
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); void click() }}>
      <IconArchiveOutlineRegular />
    </button>
  )
}
