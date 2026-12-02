/** Grow a text box with its text, wrapped lines included. */
import { useLayoutEffect, type RefObject } from 'react'

/**
 * Keep a text box as tall as its text; the stylesheet's `max-height` caps it, and it scrolls from there.
 * @param area - the text box.
 * @param text - its current text; the height is measured again whenever it changes.
 */
export function useAutoGrow(area: RefObject<HTMLTextAreaElement | null>, text: string): void {
  useLayoutEffect(() => {
    const element = area.current as HTMLTextAreaElement
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight}px`
  }, [area, text])
}
