/** A text box of an item that starts at one line; the item owns its text, the box its attached images. */
import { useRef, type ReactElement } from 'react'
import { IconLoadingOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { AttachedImage } from '../../host/types.ts'
import boxCss from '../shared/InlineInput.module.css'
import { useInlineDictation } from '../shared/dictation.tsx'
import { useImageInput } from '../shared/images.tsx'
import { useAutoGrow } from '../shared/useAutoGrow.ts'

/** Props of an item's text box. */
export interface OptionBoxProps {
  readonly value: string
  readonly onChange: (value: string) => void
  /** Storage suffix of the box's saved images. */
  readonly imagesKey: string
  /** The thread images are uploaded to. */
  readonly sessionId: SessionId
  /** Text shown while the box is empty; also its accessible name. */
  readonly placeholder: string
  /** Accessible name of the send button. */
  readonly sendLabel: string
  /** A request of the item is in flight: nothing can be sent. */
  readonly busy: boolean
  /** This box's own submit request is in flight. */
  readonly sending?: boolean
  /** Another control on the same item is in flight. */
  readonly dimmed?: boolean
  /** Send the trimmed text and the attached images; resolves whether it was recorded, which clears the images. */
  readonly onSend: (text: string, images: readonly AttachedImage[]) => Promise<boolean>
  /** Which box of the item this is, for plugins that focus it. */
  readonly box?: 'answer' | 'follow-up'
}

/**
 * Render a text box of an item: Enter or the button sends, Shift+Enter breaks the line. Images can be pasted, dropped or
 * picked; the text may then be empty.
 * @param props - the text, its setter and the send callback.
 * @returns the box with its attach and send buttons.
 */
export function OptionBox(props: OptionBoxProps): ReactElement {
  const text = props.value.trim()
  const images = useImageInput(props.imagesKey, props.sessionId)
  const area = useRef<HTMLTextAreaElement>(null)
  const dictation = useInlineDictation({ area, value: props.value, onChange: props.onChange, disabled: props.busy })
  const sending = props.sending === true
  const blocked = props.busy || images.blocking || dictation.blocking || (text === '' && images.images.length === 0)
  useAutoGrow(area, props.value)
  return (
    <form className={boxCss.box} data-box={props.box} data-sending={sending ? 'true' : undefined}
      data-dimmed={props.dimmed === true ? 'true' : undefined} {...images.boxProps} onSubmit={(event) => {
      event.preventDefault()
      if (blocked) return
      void props.onSend(text, images.images).then((recorded) => { if (recorded) images.clear() })
    }}>
      {images.strip}
      <textarea ref={area} className={boxCss.area} rows={1} value={props.value} placeholder={props.placeholder}
        aria-label={props.placeholder} readOnly={props.busy} {...images.areaProps}
        onChange={(event) => { props.onChange(event.target.value) }}
        onKeyDown={(event) => {
          // keyCode 229 is the legacy IME-composition signal engines emit without isComposing.
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing
            || Reflect.get(event.nativeEvent, 'keyCode') === 229) return
          event.preventDefault()
          event.currentTarget.form?.requestSubmit()
        }} />
      {images.button}
      {dictation.button}
      <button type="submit" className={boxCss.send} aria-label={props.sendLabel} disabled={blocked}>
        {sending && props.box === 'answer'
          ? <IconLoadingOutlineRegular className={boxCss.spinner} />
          : (
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
      </button>
      {dictation.notice}
    </form>
  )
}
