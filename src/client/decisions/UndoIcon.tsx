/** The answer marker's plugin-local undo glyph. */
import type { ReactElement } from 'react'
import css from './decisions.module.css'

/**
 * Draw the undo arrow with the geometry chosen for the answer marker.
 * @returns a 14px decorative SVG with no accessible name of its own.
 */
export function UndoIcon(): ReactElement {
  return (
    <svg className={css.undo} width={14} height={14} viewBox="0 0 16 16" fill="none"
      strokeWidth={1} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path vectorEffect="non-scaling-stroke" d="M6 9.5L2.5 6L6 2.5" stroke="currentColor" />
      <path vectorEffect="non-scaling-stroke"
        d="M2.5 6H10C12.0711 6 13.75 7.67893 13.75 9.75C13.75 11.8211 12.0711 13.5 10 13.5H7" stroke="currentColor" />
    </svg>
  )
}
