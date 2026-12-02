// @vitest-environment jsdom
/** An item that shrinks to its marker stays where it stood: the scroll adjustment and the trailing space, on a modelled scroller. */
import { useRef, type ReactElement } from 'react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { DecisionsActions } from '../../src/client/contract.ts'
import { DecisionItem } from '../../src/client/decisions/DecisionItem.tsx'
import { IDLE_ITEM } from '../../src/client/decisions/view-store.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import { itemMarkdownLabels } from '../../src/client/shared/ItemMarkdown.tsx'
import { holdTop, useHeldTop } from '../../src/client/shared/useHeldTop.ts'
import { answer } from './view-interactive-fixtures.client.ts'
import { decision } from './view-read-fixtures.client.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const VIEW_TOP = 100
const VIEW_HEIGHT = 500

/** A scroller whose scroll position the content's height limits, as a browser's does, and an item inside it. */
function modelled(scroller: HTMLElement, item: HTMLElement, layout: { content: number; itemTop: number }) {
  let stored = 0
  const space = (): HTMLElement | null => scroller.querySelector(':scope > [data-held-space]')
  const spaceHeight = (): number => Number.parseFloat(space()?.style.height ?? '0')
  const limit = (): number => Math.max(0, layout.content + spaceHeight() - VIEW_HEIGHT)
  scroller.style.overflowY = 'auto'
  Object.defineProperty(scroller, 'scrollTop', { configurable: true, get: () => Math.min(stored, limit()), set: (value: number) => { stored = Math.max(0, Math.min(value, limit())) } })
  vi.spyOn(scroller, 'getBoundingClientRect').mockImplementation(() => ({ top: VIEW_TOP, bottom: VIEW_TOP + VIEW_HEIGHT }) as DOMRect)
  vi.spyOn(item, 'getBoundingClientRect').mockImplementation(() => ({ top: VIEW_TOP + layout.itemTop - scroller.scrollTop }) as DOMRect)
  const place = (element: HTMLElement): void => {
    vi.spyOn(element, 'getBoundingClientRect').mockImplementation(() => ({ bottom: VIEW_TOP + layout.content + spaceHeight() - scroller.scrollTop }) as DOMRect)
  }
  return {
    layout, space, spaceHeight,
    top: () => item.getBoundingClientRect().top,
    /** Scroll as the user does: the browser then tells the page. */
    scrollTo: (value: number) => {
      scroller.scrollTop = value
      const held = space()
      if (held !== null) place(held)
      scroller.dispatchEvent(new Event('scroll'))
    },
  }
}

function pair(layout: { content: number; itemTop: number }) {
  const scroller = document.createElement('div')
  const item = document.createElement('article')
  scroller.append(item)
  document.body.append(scroller)
  return { scroller, item, ...modelled(scroller, item, layout) }
}

it('scrolls by the difference when the content around the item still allows it, and adds no space', () => {
  const m = pair({ content: 2000, itemTop: 800 })
  m.scroller.scrollTop = 600
  expect(m.top()).toBe(300)
  m.layout.itemTop = 700
  holdTop(m.item, 300)
  expect([m.scroller.scrollTop, m.top(), m.space()]).toEqual([500, 300, null])
  m.layout.itemTop = 950
  holdTop(m.item, 300)
  expect([m.scroller.scrollTop, m.top(), m.space()]).toEqual([750, 300, null])
  holdTop(m.item, 300.5)
  expect(m.scroller.scrollTop).toBe(750)
  m.scroller.remove()
})

it('keeps the height the item gave up as trailing space when the list became too short, and gives it up as the user scrolls away from the end', () => {
  const m = pair({ content: 1300, itemTop: 900 })
  m.scroller.scrollTop = 800
  expect(m.top()).toBe(200)
  m.layout.content = 700
  expect([m.scroller.scrollTop, m.top()], 'the browser pulls the content down').toEqual([200, 800])
  holdTop(m.item, 200)
  expect([m.top(), m.spaceHeight(), m.scroller.scrollTop]).toEqual([200, 600, 800])
  expect(m.scroller.lastElementChild).toBe(m.space())
  m.layout.content = 650
  holdTop(m.item, 200)
  expect([m.top(), m.spaceHeight(), m.scroller.querySelectorAll('[data-held-space]').length], 'a second item shrinks: the same space grows').toEqual([200, 650, 1])
  m.scrollTo(800)
  expect(m.spaceHeight(), 'still at the end').toBe(650)
  m.scrollTo(500)
  expect(m.spaceHeight()).toBe(350)
  m.scrollTo(100)
  expect(m.space()).toBeNull()
  m.scroller.dispatchEvent(new Event('scroll'))
  expect(m.scroller.scrollTop).toBe(100)
  m.scroller.remove()
})

it('brings an item whose top stood above the view to the view\'s top edge instead of leaving it out of sight', () => {
  const m = pair({ content: 3000, itemTop: 1000 })
  m.scroller.scrollTop = 1400
  expect(m.top()).toBe(-300)
  m.layout.content = 2000
  holdTop(m.item, -300)
  expect([m.top(), m.scroller.scrollTop, m.space()]).toEqual([VIEW_TOP, 1000, null])
  m.scroller.remove()
})

it('pushes an item that moved up at the very start of the list down by a margin of its own, which its next change takes back', () => {
  const m = pair({ content: 2000, itemTop: 0 })
  // The marker's own first block has a 16 px margin that the item's margin collapses with: only the excess moves it.
  const own = (): number => Math.max(0, Number.parseFloat(m.item.style.marginTop || '0') - 16)
  m.layout = Object.assign(m.layout, {})
  Object.defineProperty(m.layout, 'itemTop', { get: () => 16 + own() })
  expect(m.top()).toBe(VIEW_TOP + 16)
  holdTop(m.item, VIEW_TOP + 32)
  expect([m.top(), m.item.style.marginTop, m.scroller.scrollTop, m.space()]).toEqual([VIEW_TOP + 32, '32px', 0, null])
  holdTop(m.item, VIEW_TOP + 16)
  expect([m.top(), m.item.style.marginTop]).toEqual([VIEW_TOP + 16, ''])
  m.scroller.remove()
})

it('does nothing outside a scroller', () => {
  const lone = document.createElement('article')
  document.body.append(lone)
  vi.spyOn(lone, 'getBoundingClientRect').mockReturnValue({ top: 50 } as DOMRect)
  holdTop(lone, 10)
  expect(document.querySelector('[data-held-space]')).toBeNull()
  lone.remove()
})

it('scrolls the outer scroller when the view\'s own does not scroll, keeps the space inside the view, and forgets it when the view goes', () => {
  const outer = document.createElement('div')
  const inner = document.createElement('div')
  const item = document.createElement('article')
  inner.append(item)
  outer.append(inner)
  document.body.append(outer)
  inner.style.overflowY = 'scroll'
  vi.spyOn(inner, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 5000 } as DOMRect)
  Object.defineProperty(inner, 'scrollTop', { get: () => 0, set: () => {} })
  let stored = 0
  const layout = { content: 1300, itemTop: 900 }
  const spaceHeight = (): number => Number.parseFloat(inner.querySelector<HTMLElement>(':scope > [data-held-space]')?.style.height ?? '0')
  const limit = (): number => Math.max(0, layout.content + spaceHeight() - VIEW_HEIGHT)
  outer.style.overflowY = 'auto'
  Object.defineProperty(outer, 'scrollTop', { get: () => Math.min(stored, limit()), set: (value: number) => { stored = Math.max(0, Math.min(value, limit())) } })
  vi.spyOn(outer, 'getBoundingClientRect').mockImplementation(() => ({ top: VIEW_TOP, bottom: VIEW_TOP + VIEW_HEIGHT }) as DOMRect)
  vi.spyOn(item, 'getBoundingClientRect').mockImplementation(() => ({ top: VIEW_TOP + layout.itemTop - outer.scrollTop }) as DOMRect)
  outer.scrollTop = 800
  layout.content = 700
  holdTop(item, 200)
  const space = inner.querySelector<HTMLElement>(':scope > [data-held-space]')!
  expect([item.getBoundingClientRect().top, spaceHeight(), outer.scrollTop, space.parentElement]).toEqual([200, 600, 800, inner])
  vi.spyOn(space, 'getBoundingClientRect').mockImplementation(() => ({ bottom: VIEW_TOP + layout.content + spaceHeight() - outer.scrollTop }) as DOMRect)
  outer.scrollTop = 500
  outer.dispatchEvent(new Event('scroll'))
  expect(spaceHeight(), 'a scroll of the outer scroller releases it').toBe(300)
  inner.remove()
  const remove = vi.spyOn(outer, 'removeEventListener')
  outer.dispatchEvent(new Event('scroll'))
  expect(remove).toHaveBeenCalledExactlyOnceWith('scroll', expect.any(Function))
  outer.remove()
})

function Held(props: { readonly form: string }): ReactElement {
  const element = useRef<HTMLElement>(null)
  useHeldTop(element, props.form)
  return <article ref={element} data-form={props.form} />
}

/** A layout whose content is as tall as the item's drawn form makes it: it changes when the new form is committed, as in a browser. */
function byForm(item: HTMLElement, attribute: string, heights: Record<string, number>): { content: number; itemTop: number } {
  return { get content() { return heights[item.getAttribute(attribute) as string] as number }, itemTop: 900 }
}

it('adjusts only when the element is redrawn in another form', () => {
  const view = render(<div data-scroller=""><Held form="open" /></div>)
  const scroller = document.querySelector<HTMLElement>('[data-scroller]')!
  const item = scroller.querySelector('article')!
  const heights = { open: 1300, marker: 700 }
  const m = modelled(scroller, item, byForm(item, 'data-form', heights))
  scroller.scrollTop = 800
  heights.open = 1200
  view.rerender(<div data-scroller=""><Held form="open" /></div>)
  expect([m.top(), m.space()], 'a redraw in the same form is left to the browser').toEqual([300, null])
  view.rerender(<div data-scroller=""><Held form="marker" /></div>)
  expect([m.top(), m.spaceHeight()]).toEqual([300, 500])
})

function HeldRow(props: { readonly form: string; readonly body: boolean }): ReactElement {
  const row = useRef<HTMLElement>(null)
  useHeldTop(row, props.form, '[data-part]')
  return <section ref={row}>{props.form === 'open' && <header />}{props.body && <article data-part="" />}</section>
}

it('holds the named part of a container, as a page row holds its item when the row\'s heading goes, and the container itself without that part', () => {
  const view = render(<div data-scroller=""><HeldRow form="open" body /></div>)
  const scroller = document.querySelector<HTMLElement>('[data-scroller]')!
  const part = scroller.querySelector<HTMLElement>('[data-part]')!
  const section = scroller.querySelector('section')!
  // The part stands 60 px lower while the row's heading is drawn.
  const m = modelled(scroller, part, { get content() { return section.querySelector('header') === null ? 1940 : 2000 }, get itemTop() { return section.querySelector('header') === null ? 840 : 900 } })
  scroller.scrollTop = 700
  expect(m.top()).toBe(300)
  view.rerender(<div data-scroller=""><HeldRow form="settled" body /></div>)
  expect([m.top(), scroller.scrollTop, m.space()]).toEqual([300, 640, null])
  cleanup()
  const bare = render(<div data-scroller=""><HeldRow form="open" body={false} /></div>)
  const list = document.querySelector<HTMLElement>('[data-scroller]')!
  const row = list.querySelector('section')!
  const r = modelled(list, row, { content: 2000, get itemTop() { return row.querySelector('header') === null ? 800 : 900 } })
  list.scrollTop = 700
  bare.rerender(<div data-scroller=""><HeldRow form="settled" body={false} /></div>)
  expect([r.top(), list.scrollTop]).toEqual([300, 600])
})

const t = makeTranslate(dictionaries.en)
const labels = itemMarkdownLabels({ copy: 'Copy', copied: 'Copied', code: 'Code', wrap: 'Wrap', unwrap: 'Unwrap', footnotes: 'Footnotes' })

it('holds a decision that becomes its answer marker, and again when the answer is retracted', () => {
  const drawn = (record: ReturnType<typeof decision>): ReactElement => (
    <div data-scroller="">
      <DecisionItem item={record} label="D8" t={t} labels={labels} from="view" ui={IDLE_ITEM} onUi={() => {}}
        requests={{} as DecisionsActions} onEmptyArchive={() => {}} />
    </div>
  )
  const view = render(drawn(decision(8)))
  const scroller = document.querySelector<HTMLElement>('[data-scroller]')!
  const item = scroller.querySelector('article')!
  const m = modelled(scroller, item, byForm(item, 'data-state', { open: 1300, answered: 700 }))
  scroller.scrollTop = 800
  view.rerender(drawn(decision(8, { state: 'answered', answers: [answer()] })))
  expect([item.dataset.state, m.top(), m.spaceHeight()]).toEqual(['answered', 200, 600])
  view.rerender(drawn(decision(8, { answers: [answer({ cancel: { at: '2026-11-28T12:30:00.000Z', kind: 'stop' } })] })))
  expect([item.dataset.state, m.top()]).toEqual(['open', 200])
})
