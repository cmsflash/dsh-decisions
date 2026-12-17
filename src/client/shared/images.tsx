/** Attached images: the context a view provides, the strip under a question or an answer, and the images of a box. */
import {
  createContext, useContext, useEffect, useMemo, useRef, useState,
  type ChangeEvent, type ClipboardEvent, type DragEvent, type ReactElement, type ReactNode,
} from 'react'
import { z } from 'zod'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { attachedImageShape } from '../../host/image-schema.ts'
import { joined } from '../../host/markdown.ts'
import type { AttachedImage } from '../../host/types.ts'
import { IMAGE_TYPES, isImageFile, type ImageSupport } from '../data/images.ts'
import { readDraft, writeDraft } from './drafts.ts'
import { ItemMarkdown } from './ItemMarkdown.tsx'
import css from './images.module.css'

interface ImageContextValue {
  readonly support: ImageSupport
  readonly t: TranslateNS<'decisions'>
}

const ImageContext = createContext<ImageContextValue | undefined>(undefined)

/**
 * Give the items below what they need to attach and show images.
 * @param props.support - the image support; when absent, boxes have no attach controls and stored images are not shown.
 * @param props.t - the namespace's translator.
 * @param props.children - the view.
 * @returns the children.
 */
export function ImagesProvider(props: {
  readonly support: ImageSupport | undefined
  readonly t: TranslateNS<'decisions'>
  readonly children: ReactNode
}): ReactElement {
  const { support, t } = props
  const value = useMemo(() => support === undefined ? undefined : { support, t }, [support, t])
  return <ImageContext.Provider value={value}>{props.children}</ImageContext.Provider>
}

function displayName(image: { readonly name?: string | undefined }, t: TranslateNS<'decisions'>): string {
  return image.name ?? t('images.image')
}

function StoredImage({ sessionId, image, context }: {
  readonly sessionId: SessionId
  readonly image: AttachedImage
  readonly context: ImageContextValue
}): ReactElement {
  const [url, setUrl] = useState<string | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [visible, setVisible] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [failed, setFailed] = useState(false)
  const { support, t } = context
  useEffect(() => {
    let live = true
    setFailed(false)
    support.load(sessionId, image).then(
      (loaded) => { if (live) setUrl(loaded) },
      () => { if (live) setFailed(true) },
    )
    return () => { live = false }
  }, [support, sessionId, image])
  const name = displayName(image, t)
  if (failed) return <span className={css.tile} data-image-state="error" title={t('images.loadFailed', { name })}>{name}</span>
  if (url === null) return <span className={css.tile} data-image-state="loading" aria-label={name} />
  const close = () => { dialog.current!.close() }
  const backdropClose = (event: { readonly target: EventTarget; readonly currentTarget: EventTarget }) => {
    if (event.target === event.currentTarget) close()
  }
  const baseWidth = `min(${image.width}px, 92vw, (100dvh - 110px) * ${image.width / image.height})`
  return (
    <>
      <a
        className={css.tile}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title={t('images.open', { name })}
        data-image-state="ready"
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          setVisible(true)
          dialog.current!.showModal()
        }}
      >
        <img className={css.image} src={url} alt={name} />
      </a>
      <dialog
        ref={dialog}
        className={css.preview}
        aria-label={name}
        onClose={() => { setVisible(false); setZoom(1) }}
        onClick={backdropClose}
      >
        <div className={css.controls}>
          <button type="button" className={css.controlButton} disabled={zoom === 1} onClick={() => setZoom(zoom - 1)}>−</button>
          <button type="button" className={css.zoomReadout} disabled={zoom === 1} onClick={() => setZoom(1)}>{zoom * 100}%</button>
          <button type="button" className={css.controlButton} disabled={zoom === 5} onClick={() => setZoom(zoom + 1)}>+</button>
          <span className={css.divider} aria-hidden="true" />
          <a className={css.openLink} href={url} target="_blank" rel="noopener noreferrer">{t('images.open', { name })} ↗</a>
          <button type="button" className={css.controlButton} aria-label={t('images.close')} onClick={close}>×</button>
        </div>
        {visible && (
          <div className={css.viewport} onClick={backdropClose}>
            <img className={css.previewImage} src={url} alt={name} style={{ width: `calc(${baseWidth} * ${zoom})` }} />
          </div>
        )}
      </dialog>
    </>
  )
}

/**
 * Show the images attached to a question or an answer.
 * @param props.sessionId - the thread the images were uploaded to.
 * @param props.images - the images, in the order attached.
 * @returns a row of thumbnails that open the full image, or nothing when there are none or no view provides support.
 */
export function ImageStrip(props: {
  readonly sessionId: SessionId
  readonly images: readonly AttachedImage[] | undefined
}): ReactElement | null {
  const context = useContext(ImageContext)
  if (context === undefined || props.images === undefined || props.images.length === 0) return null
  return (
    <div className={css.strip} data-images="">
      {props.images.map((image, index) => (
        <StoredImage key={`${index}:${image.attachmentId}`} sessionId={props.sessionId} image={image} context={context} />
      ))}
    </div>
  )
}

/**
 * Tell whether any of the questions carries images on its question or answer, so a body without them keeps its single Markdown piece.
 * @param entries - the questions.
 * @returns whether one has an image.
 */
export function withImages(entries: readonly {
  readonly images?: readonly AttachedImage[] | undefined
  readonly answerImages?: readonly AttachedImage[] | undefined
}[]): boolean {
  return entries.some(entry => (entry.images?.length ?? 0) > 0 || (entry.answerImages?.length ?? 0) > 0)
}

/**
 * Show one question, any images attached to it, its answer, and any images attached to that answer.
 * @param props.question - the question's Markdown line.
 * @param props.answer - the answer's Markdown, when there is one.
 * @param props.images - the images attached to the question.
 * @param props.answerImages - the images attached to the answer.
 * @param props.sessionId - the thread the images were uploaded to.
 * @param props.labels - the Markdown labels of the surface.
 * @returns one Markdown piece without images; with images, the text split around each thumbnail strip.
 */
export function EntryText(props: {
  readonly question: string
  readonly answer: string | undefined
  readonly images: readonly AttachedImage[] | undefined
  readonly answerImages?: readonly AttachedImage[] | undefined
  readonly sessionId: SessionId
  readonly labels: MarkdownLabels
}): ReactElement {
  const questionImages = (props.images?.length ?? 0) > 0
  const answerImages = (props.answerImages?.length ?? 0) > 0
  if (!questionImages && !answerImages) {
    return <ItemMarkdown text={joined([props.question, props.answer])} labels={props.labels} />
  }
  return (
    <>
      {questionImages ? (
        <>
          <ItemMarkdown text={props.question} labels={props.labels} />
          <ImageStrip sessionId={props.sessionId} images={props.images} />
          {props.answer !== undefined && <ItemMarkdown text={props.answer} labels={props.labels} />}
        </>
      ) : (
        <ItemMarkdown text={joined([props.question, props.answer])} labels={props.labels} />
      )}
      {answerImages && <ImageStrip sessionId={props.sessionId} images={props.answerImages} />}
    </>
  )
}

/**
 * Explain a refused answer or question that carried images.
 * @param error - the Remote error of the request.
 * @param t - the copy.
 * @returns the explanation when the thread's model cannot read images, otherwise nothing, so the caller's generic line shows.
 */
export function sendFailureText(error: { readonly code: string; readonly details?: unknown }, t: TranslateNS<'decisions'>): string | undefined {
  if (error.code !== 'decisions/images-unreadable') return undefined
  const model = (error.details as { readonly model?: unknown } | undefined)?.model
  return t('images.unreadable', { model: typeof model === 'string' ? model : '' })
}

interface DraftBase {
  readonly id: string
  readonly name: string
  /** Browser URL of the file as picked; absent for an image restored from a saved draft. */
  readonly preview?: string
}

/** One image of a box: uploading, stored, or refused by the Host. */
type DraftImage =
  | DraftBase & { readonly status: 'uploading' }
  | DraftBase & { readonly status: 'ready'; readonly image: AttachedImage }
  | DraftBase & { readonly status: 'error'; readonly message: string }

const savedImages = z.array(z.object(attachedImageShape))

function restore(key: string): DraftImage[] {
  const saved = readDraft(key)
  if (saved === '') return []
  try {
    const parsed = savedImages.safeParse(JSON.parse(saved))
    if (!parsed.success) return []
    return parsed.data.map((image, index) => ({
      id: `saved:${index}:${image.attachmentId}`, name: image.name ?? '', status: 'ready' as const, image,
    }))
  } catch (_error: unknown) {
    // A saved draft that is not JSON is discarded like one that fails its schema.
    return []
  }
}

function ready(items: readonly DraftImage[]): AttachedImage[] {
  return items.flatMap(item => item.status === 'ready' ? [item.image] : [])
}

let nextId = 0

/** The images of one box and the controls that add them. */
export interface ImageInput {
  /** The stored images, in the order attached. */
  readonly images: readonly AttachedImage[]
  /** An image is still uploading or was refused: the box cannot send until it is done or removed. */
  readonly blocking: boolean
  /** Remove every image and the saved copy, after a send was recorded. */
  clear(): void
  /** Spread on the box: dropping image files attaches them. */
  readonly boxProps: { readonly onDragOver?: (event: DragEvent) => void; readonly onDrop?: (event: DragEvent) => void }
  /** Spread on the text area: pasting image files attaches them. */
  readonly areaProps: { readonly onPaste?: (event: ClipboardEvent) => void }
  /** The thumbnails, shown above the text. */
  readonly strip: ReactNode
  /** The attach button, shown before the send button. */
  readonly button: ReactNode
}

function hasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer.types).includes('Files')
}

/**
 * Hold the images of one box, saved in browser storage beside its text once stored.
 * @param key - storage suffix of the box's saved images.
 * @param sessionId - the thread the images are uploaded to.
 * @returns the images and the controls; without image support, no images and no controls.
 */
export function useImageInput(key: string, sessionId: SessionId): ImageInput {
  const context = useContext(ImageContext)
  const upload = context?.support.upload
  const [items, setItems] = useState<DraftImage[]>(() => restore(key))
  const [trackedKey, setTrackedKey] = useState(key)
  if (trackedKey !== key) {
    setTrackedKey(key)
    setItems(restore(key))
  }
  const live = useRef(new Set<string>())
  const previews = useRef(new Set<string>())
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    live.current = new Set(items.map(item => item.id))
    const images = ready(items)
    writeDraft(key, images.length === 0 ? '' : JSON.stringify(images))
  }, [items, key])
  useEffect(() => {
    const created = previews.current
    return () => {
      for (const url of created) URL.revokeObjectURL(url)
      created.clear()
    }
  }, [])
  const images = ready(items)
  const blocking = items.some(item => item.status !== 'ready')
  // Without upload support the box is text only, and images saved by another page stay saved and unsent.
  if (context === undefined || upload === undefined) {
    return { images: [], blocking: false, clear: () => {}, boxProps: {}, areaProps: {}, strip: null, button: null }
  }
  const add = (files: readonly File[]): void => {
    const added = files.filter(isImageFile).map((file): DraftImage & { readonly file: File } => {
      const preview = URL.createObjectURL(file)
      previews.current.add(preview)
      nextId += 1
      return { id: `new:${nextId}`, name: file.name, preview, status: 'uploading', file }
    })
    if (added.length === 0) return
    setItems(current => [...current, ...added.map(({ file: _file, ...item }) => item)])
    for (const item of added) {
      live.current.add(item.id)
      void upload(sessionId, item.file).then((outcome) => {
        if (!live.current.has(item.id)) return
        setItems(current => current.map(existing => existing.id !== item.id ? existing : outcome.ok
          ? { ...existing, status: 'ready', image: outcome.image }
          : { ...existing, status: 'error', message: outcome.message }))
      })
    }
  }
  const remove = (id: string): void => {
    live.current.delete(id)
    setItems((current) => {
      const removed = current.find(item => item.id === id)
      if (removed?.preview !== undefined) {
        URL.revokeObjectURL(removed.preview)
        previews.current.delete(removed.preview)
      }
      return current.filter(item => item.id !== id)
    })
  }
  const { t } = context
  const strip = items.length === 0 ? null : (
    <div className={css.draft} data-draft-images="">
      {items.map((item) => {
        const name = item.name === '' ? t('images.image') : item.name
        const title = item.status === 'uploading' ? t('images.uploading', { name })
          : item.status === 'error' ? t('images.failed', { name, reason: item.message }) : name
        return (
          <span key={item.id} className={css.tile} data-image-state={item.status} title={title}>
            {item.preview === undefined && item.status === 'ready'
              ? <DraftStored sessionId={sessionId} image={item.image} support={context.support} name={name} />
              : <img className={css.image} src={item.preview} alt={name} />}
            <button type="button" className={css.remove} aria-label={t('images.remove', { name })} onClick={() => { remove(item.id) }}>
              <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                <path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          </span>
        )
      })}
    </div>
  )
  const button = (
    <>
      <input ref={picker} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden data-image-picker=""
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          add(Array.from(event.target.files!))
          event.target.value = ''
        }} />
      <button type="button" className={css.attach} aria-label={t('images.attach')} title={t('images.attach')}
        onClick={() => { picker.current?.click() }}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <rect x="2" y="3" width="12" height="10" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="5.75" cy="6.25" r="1.1" fill="currentColor" />
          <path d="M2.5 11.5 6.5 8l2.5 2 2-1.5 2.5 2" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      </button>
    </>
  )
  return {
    images,
    blocking,
    clear: () => {
      for (const item of items) if (item.preview !== undefined) URL.revokeObjectURL(item.preview)
      live.current.clear()
      setItems([])
    },
    boxProps: {
      onDragOver: (event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      },
      onDrop: (event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        add(Array.from(event.dataTransfer.files))
      },
    },
    areaProps: {
      onPaste: (event) => {
        const files = Array.from(event.clipboardData.files).filter(isImageFile)
        if (files.length === 0) return
        // Copying an image from a page also puts its address on the clipboard as text; the image alone is kept.
        event.preventDefault()
        add(files)
      },
    },
    strip,
    button,
  }
}

function DraftStored({ sessionId, image, support, name }: {
  readonly sessionId: SessionId
  readonly image: AttachedImage
  readonly support: ImageSupport
  readonly name: string
}): ReactElement | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    support.load(sessionId, image).then((loaded) => { if (live) setUrl(loaded) }, () => {})
    return () => { live = false }
  }, [support, sessionId, image])
  return url === null ? null : <img className={css.image} src={url} alt={name} />
}
