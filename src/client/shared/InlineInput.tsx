/** A one-line text box that grows as the user types and sends on Enter. */
import { useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import { usePersistedDraft } from './drafts.ts'
import css from './InlineInput.module.css'
import { useAutoGrow } from './useAutoGrow.ts'

function isComposing(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
  // keyCode 229 is the legacy IME-composition signal engines emit without isComposing.
  return event.nativeEvent.isComposing || Reflect.get(event.nativeEvent, 'keyCode') === 229
}

/**
 * Render the inline box of an item.
 * @param props.draftKey - storage key preserving unsent text across view and thread switches.
 * @param props.placeholder - text shown while the box is empty; also its accessible name.
 * @param props.sendLabel - accessible name of the send button.
 * @param props.onSend - receives the trimmed text; the box is disabled until it settles and keeps the text when it rejects.
 * @returns the box with its send button.
 */
export function InlineInput(props: {
  readonly draftKey: string
  readonly placeholder: string
  readonly sendLabel: string
  readonly onSend: (text: string) => Promise<void>
}): ReactElement {
  const [text, setText] = usePersistedDraft(props.draftKey)
  const [pending, setPending] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  useAutoGrow(area, text)
  const send = (): void => {
    const trimmed = text.trim()
    if (trimmed === '' || pending) return
    setPending(true)
    void props.onSend(trimmed).then(
      () => { setText('') },
      // The caller reports the failure; the text stays for another try.
      () => {},
    ).finally(() => { setPending(false) })
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== 'Enter' || event.shiftKey || isComposing(event)) return
    event.preventDefault()
    send()
  }
  return (
    <div className={css.box}>
      <textarea ref={area} className={css.area} rows={1} value={text} placeholder={props.placeholder}
        aria-label={props.placeholder} disabled={pending}
        onChange={(event) => { setText(event.target.value) }} onKeyDown={onKeyDown} />
      <button type="button" className={css.send} aria-label={props.sendLabel} disabled={pending || text.trim() === ''} onClick={send}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  )
}
