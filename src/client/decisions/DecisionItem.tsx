/** One decision: the full item while it is open, one line once it is answered. */
import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { decisionMarkdown, joined, withoutHeadings } from '../../host/markdown.ts'
import type { DecisionRecord } from '../../host/types.ts'
import type { DecisionsActions } from '../contract.ts'
import { ItemMarkdown, labelledMarkdown } from '../shared/ItemMarkdown.tsx'
import { swallowClicks } from '../shared/swallowClicks.ts'
import { useHeldTop } from '../shared/useHeldTop.ts'
import { decisionWords } from '../shared/words.ts'
import { AnswerMarker } from './AnswerMarker.tsx'
import css from './decisions.module.css'
import { FollowUps } from './FollowUps.tsx'
import { itemOperations } from './item-actions.ts'
import { markerOf } from './marker-state.ts'
import { OptionList } from './OptionList.tsx'
import type { ItemNotice, ItemUi } from './view-store.ts'

const NOTICE_KEY = {
  stale: 'decisions.notice.stale',
  archived: 'decisions.notice.archived',
  failed: 'decisions.notice.failed',
} as const satisfies Record<ItemNotice, string>

/** Props of one decision. The item reads nothing else from where it is mounted. */
export interface DecisionItemProps {
  readonly item: DecisionRecord
  /** The item's label, for example `D8`. */
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
  /** The surface the item is on; sent with every answer and follow-up. */
  readonly from: 'view' | 'page'
  /** The item's view state. */
  readonly ui: ItemUi
  /** Change the item's view state. */
  readonly onUi: (patch: Partial<ItemUi>) => void
  /** The requests of the `decisions` Remote. */
  readonly requests: DecisionsActions
}

/**
 * Render one decision and send what the user does to it.
 * @param props - the decision, its label, the copy, its view state and the requests.
 * @returns the item as the file writes it, with its options as buttons and its two boxes; or, once answered, the one
 * line that retracts the answer on a click and brings the item back as it was.
 */
export function DecisionItem(props: DecisionItemProps): ReactElement {
  const { item, label, t, ui, labels } = props
  const [optionDraft, setOptionDraft] = useState('')
  const [followDraft, setFollowDraft] = useState('')
  const marker = markerOf(item)
  const words = useMemo(() => decisionWords(t), [t])
  const markdown = decisionMarkdown(item, label, words)
  const operations = itemOperations(item, { actions: props.requests, from: props.from, onUi: props.onUi })
  const busy = ui.pending !== null
  const place = marker.kind === 'open' ? 'open' : 'marker'
  const article = useRef<HTMLElement>(null)
  const shownPlace = useRef(place)
  useHeldTop(article, props.from === 'view' ? place : 'page')
  const acted = useRef(false)
  useEffect(() => {
    const swapped = shownPlace.current !== place
    shownPlace.current = place
    if (busy) {
      acted.current = true
      return
    }
    // The control the user acted on is gone with the swap; without this, keyboard focus falls to the page.
    const refocus = swapped && acted.current
    acted.current = false
    const shown = article.current as HTMLElement
    const focused = document.activeElement
    if (!refocus || (focused !== document.body && !shown.contains(focused))) return
    shown.querySelector<HTMLElement>('button, [data-option]')?.focus()
  }, [place, busy])
  const cancelSwallow = useRef<() => void>(() => {})
  useEffect(() => () => { cancelSwallow.current() }, [])
  const notice = ui.notice !== null && <div className={css.notice} role="alert">{t(NOTICE_KEY[ui.notice])}</div>
  const shell = (state: string, children: ReactNode): ReactElement => (
    <article ref={article} className={css.item} data-decision={label} data-item-id={item.id} data-state={state}>{children}{notice}</article>
  )
  if (marker.kind !== 'open') {
    return shell('answered', (
      <AnswerMarker marker={marker} label={label} t={t} busy={busy} onRetract={(answer) => { void operations.retract(answer.id) }} />
    ))
  }
  const sent = (): void => {
    cancelSwallow.current()
    cancelSwallow.current = swallowClicks(article.current as HTMLElement)
  }
  return shell('open', (
    <>
      <ItemMarkdown text={joined([markdown.heading, markdown.comment, labelledMarkdown(`**${words.context}**`, withoutHeadings(item.context)), `**${words.options}**`])} labels={labels} headed />
      <OptionList item={item} t={t} labels={labels} pending={ui.pending} draft={optionDraft} onDraft={setOptionDraft}
        onOption={(letter) => {
          sent()
          void operations.answerOption(letter)
        }}
        onText={(text) => {
          sent()
          void operations.answerText(text).then((recorded) => { if (recorded) setOptionDraft('') })
        }} />
      {markdown.drafts !== undefined && <ItemMarkdown text={markdown.drafts} labels={labels} />}
      <FollowUps item={item} markdown={markdown} t={t} labels={labels} draft={followDraft} onDraft={setFollowDraft} busy={busy}
        onAsk={(text) => { void operations.followUp(text).then((recorded) => { if (recorded) setFollowDraft('') }) }} />
      <ItemMarkdown text={markdown.recommendation} labels={labels} />
    </>
  ))
}
