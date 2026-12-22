/** A one-line text box that grows as the user types and sends on Enter, with images pasted, dropped or picked. */
import { useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { AttachedImage } from '../../host/types.ts'
import { usePersistedDraft } from './drafts.ts'
import { useImageInput } from './images.tsx'
import css from './InlineInput.module.css'
import { useAutoGrow } from './useAutoGrow.ts'
import { useDelayedPending } from './WaitingStatus.tsx'

function isComposing(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
  // keyCode 229 is the legacy IME-composition signal engines emit without isComposing.
  return event.nativeEvent.isComposing || Reflect.get(event.nativeEvent, 'keyCode') === 229
}

/**
 * Render the inline box of an item.
 * @param props.draftKey - storage key preserving unsent text and images across view and thread switches.
 * @param props.sessionId - the thread images are uploaded to.
 * @param props.placeholder - text shown while the box is empty; also its accessible name.
 * @param props.sendLabel - accessible name of the send button.
 * @param props.onSend - receives the trimmed text, which may be empty when images are attached, and the images; the box is
 * disabled until it settles and keeps the text and images when it rejects.
 * @returns the box with its attach and send buttons.
 */
export function InlineInput(props: {
  readonly draftKey: string
  readonly sessionId: SessionId
  readonly placeholder: string
  readonly sendLabel: string
  readonly onSend: (text: string, images: readonly AttachedImage[]) => Promise<void>
  /** Which box of the item this is, for plugins that focus it. */
  readonly box?: 'follow-up'
}): ReactElement {
  const [text, setText] = usePersistedDraft(props.draftKey)
  const images = useImageInput(`${props.draftKey}.images`, props.sessionId)
  const [pending, setPending] = useState(false)
  const showSpinner = useDelayedPending(pending)
  const blocked = pending || images.blocking || (text.trim() === '' && images.images.length === 0)
  const area = useRef<HTMLTextAreaElement>(null)
  useAutoGrow(area, text)
  const send = (): void => {
    if (blocked) return
    setPending(true)
    void props.onSend(text.trim(), images.images).then(
      () => {
        setText('')
        images.clear()
      },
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
    <div className={css.box} data-box={props.box} data-sending={pending ? 'true' : undefined} {...images.boxProps}>
      {images.strip}
      <textarea ref={area} className={css.area} rows={1} value={text} placeholder={props.placeholder}
        aria-label={props.placeholder} disabled={pending} {...images.areaProps}
        onChange={(event) => { setText(event.target.value) }} onKeyDown={onKeyDown} />
      {images.button}
      <button type="button" className={css.send} aria-label={props.sendLabel} disabled={blocked} onClick={send}>
        {showSpinner ? (
          <span data-pending-spinner=""><StateDot state="ongoing" size={14} /></span>
        ) : (
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
    </div>
  )
}
