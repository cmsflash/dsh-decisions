/** A text box of an item that starts at one line; the item owns its text. */
import { useRef, type ReactElement } from 'react'
import boxCss from '../shared/InlineInput.module.css'
import { useAutoGrow } from '../shared/useAutoGrow.ts'

/** Props of an item's text box. */
export interface OptionBoxProps {
  readonly value: string
  readonly onChange: (value: string) => void
  /** Text shown while the box is empty; also its accessible name. */
  readonly placeholder: string
  /** Accessible name of the send button. */
  readonly sendLabel: string
  /** A request of the item is in flight: nothing can be sent. */
  readonly busy: boolean
  /** Send the trimmed text. */
  readonly onSend: (text: string) => void
}

/**
 * Render a text box of an item: Enter or the button sends, Shift+Enter breaks the line.
 * @param props - the text, its setter and the send callback.
 * @returns the box with its send button.
 */
export function OptionBox(props: OptionBoxProps): ReactElement {
  const text = props.value.trim()
  const blocked = props.busy || text === ''
  const area = useRef<HTMLTextAreaElement>(null)
  useAutoGrow(area, props.value)
  return (
    <form className={boxCss.box} onSubmit={(event) => {
      event.preventDefault()
      if (!blocked) props.onSend(text)
    }}>
      <textarea ref={area} className={boxCss.area} rows={1} value={props.value} placeholder={props.placeholder}
        aria-label={props.placeholder} readOnly={props.busy}
        onChange={(event) => { props.onChange(event.target.value) }}
        onKeyDown={(event) => {
          // keyCode 229 is the legacy IME-composition signal engines emit without isComposing.
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing
            || Reflect.get(event.nativeEvent, 'keyCode') === 229) return
          event.preventDefault()
          event.currentTarget.form?.requestSubmit()
        }} />
      <button type="submit" className={boxCss.send} aria-label={props.sendLabel} disabled={blocked}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </form>
  )
}
