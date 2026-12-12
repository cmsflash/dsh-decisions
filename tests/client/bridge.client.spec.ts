// @vitest-environment jsdom
/** The bridge another plugin uses to answer items and bring one into view. */
import { Context } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DecisionItemId } from '../../src/host/types.ts'
import { createBridge } from '../../src/client/bridge.ts'
import { dictionaries } from '../../src/client/locales/index.ts'
import type { AreaDeps } from '../../src/client/contract.ts'

const ID = 'item-1' as DecisionItemId

function setup() {
  const ctx = new Context()
  ctx.provide('locale', new LocaleRuntime(ctx) as never)
  ctx.effect(() => ctx.locale.register('decisions', dictionaries))
  const answer = vi.fn()
  const cancelAnswer = vi.fn()
  const of = vi.fn(() => 'bodies')
  const deps = {
    catalog: { state: 'catalog' },
    bodies: { of },
    actions: { answer, cancelAnswer },
  } as unknown as AreaDeps
  const created = createBridge(ctx, deps)
  return { ctx, deps, of, answer, cancelAnswer, ...created }
}

function tabs(selected: 'Decisions' | 'Q&A' | null): { decisions: HTMLElement; qa: HTMLElement } {
  document.body.innerHTML = `<div data-conversation-tabs><button role="tab" aria-selected="${selected === 'Decisions'}">Decisions</button><button role="tab" aria-selected="${selected === 'Q&A'}">Q&amp;A</button></div>`
  const [decisions, qa] = [...document.querySelectorAll<HTMLElement>('[role="tab"]')]
  return { decisions: decisions!, qa: qa! }
}

function view(kind: 'decisions' | 'qa', withItem: boolean): HTMLElement {
  const root = document.createElement('div')
  root.setAttribute(kind === 'decisions' ? 'data-decisions-view' : 'data-qa-view', '')
  if (withItem) {
    root.innerHTML = `<article data-item-id="${ID}"><form data-box="answer"><textarea></textarea></form><div data-box="follow-up"><textarea></textarea></div></article>`
  }
  document.body.appendChild(root)
  return root
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => { callback(performance.now()) }, 5))
})

afterEach(() => {
  document.body.innerHTML = ''
  document.head.innerHTML = ''
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('passes the data sources and the two answer requests through', () => {
  const { bridge, of, answer, cancelAnswer } = setup()
  expect(bridge.catalog).toBe('catalog')
  expect(bridge.bodies('s1' as never)).toBe('bodies')
  expect(of).toHaveBeenCalledWith('s1')
  expect(bridge.actions).toEqual({ answer, cancelAnswer })
})

it('presses the view tab, then scrolls to the item and focuses the box asked for', async () => {
  const { bridge } = setup()
  const { decisions } = tabs(null)
  const click = vi.spyOn(decisions, 'click')
  const shown = bridge.show('decisions', ID, 'follow-up')
  view('decisions', true)
  expect(await shown).toBe(true)
  expect(click).toHaveBeenCalledOnce()
  const item = document.querySelector('article')!
  expect(item.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' })
  expect(document.activeElement).toBe(item.querySelector('[data-box="follow-up"] textarea'))
})

it('leaves a selected tab alone and scrolls to an item without a box to its top', async () => {
  const { bridge } = setup()
  const { qa } = tabs('Q&A')
  const click = vi.spyOn(qa, 'click')
  view('qa', true)
  expect(await bridge.show('qa', ID)).toBe(true)
  expect(click).not.toHaveBeenCalled()
  expect(document.querySelector('article')!.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' })
  expect(document.activeElement).toBe(document.body)
})

it('opens a view without an item', async () => {
  const { bridge } = setup()
  tabs('Q&A')
  view('qa', false)
  expect(await bridge.show('qa')).toBe(true)
})

it('reports false when the tab, the view or the item does not appear', async () => {
  const { bridge } = setup()
  document.body.innerHTML = ''
  expect(await bridge.show('decisions', ID)).toBe(false)
  tabs('Decisions')
  expect(await bridge.show('decisions', ID)).toBe(false)
  view('decisions', false)
  expect(await bridge.show('decisions', ID)).toBe(false)
}, 10_000)

it('scrolls to a shown item and does nothing for an absent one', () => {
  const { bridge } = setup()
  bridge.reveal(ID)
  view('qa', true)
  bridge.reveal(ID)
  expect(document.querySelector('article')!.scrollIntoView).toHaveBeenCalledOnce()
})

it('outlines one item at a time, keeps the outline across re-renders, and removes it on dispose', async () => {
  const { bridge, dispose } = setup()
  const style = document.head.querySelector<HTMLStyleElement>('style[data-plugin="@dsh-external/dsh-decisions/bridge"]')!
  const root = view('decisions', true)
  bridge.mark(ID)
  expect(root.querySelector('article')!.getAttribute('data-bridge-active')).toBe('active')
  bridge.mark(ID)
  expect(root.querySelector('article')!.getAttribute('data-bridge-active')).toBe('active')
  bridge.mark(ID, 'quiet')
  expect(root.querySelector('article')!.getAttribute('data-bridge-active')).toBe('quiet')
  expect(style.textContent).toMatch(/\[data-bridge-active="quiet"\]::after \{[^}]*background: color-mix\(in srgb, var\(--dsw-focus-ring-color[^}]*5%, transparent\)/)
  bridge.mark(ID)
  root.innerHTML = `<article data-item-id="${ID}"></article><article data-item-id="other" data-bridge-active=""></article>`
  await Promise.resolve()
  expect([...root.querySelectorAll('[data-bridge-active]')].map(e => e.getAttribute('data-item-id'))).toEqual([ID])
  bridge.mark(null)
  expect(root.querySelector('[data-bridge-active]')).toBeNull()
  bridge.mark(ID)
  dispose()
  expect(root.querySelector('[data-bridge-active]')).toBeNull()
  expect(style.isConnected).toBe(false)
})

it('stretches the box over wide tables that leave the item, and refits on resize', () => {
  const { bridge, dispose } = setup()
  const root = view('decisions', true)
  const article = root.querySelector('article')!
  article.innerHTML = '<div class="md-table-wide"></div><div class="md-table-wide"></div>'
  const [wide, hidden] = [...article.querySelectorAll<HTMLElement>('.md-table-wide')]
  const rect = (left: number, width: number) => ({ left, right: left + width, width, top: 0, bottom: 10, height: 10, x: left, y: 0, toJSON() {} })
  let tableLeft = 100
  article.getBoundingClientRect = () => rect(300, 700) as DOMRect
  wide!.getBoundingClientRect = () => rect(tableLeft, 1200) as DOMRect
  hidden!.getBoundingClientRect = () => rect(0, 0) as DOMRect
  bridge.mark(ID)
  expect(article.style.getPropertyValue('--mark-left')).toBe('-200px')
  expect(article.style.getPropertyValue('--mark-right')).toBe('-300px')
  bridge.mark(ID)
  expect(article.style.getPropertyValue('--mark-left')).toBe('-200px')
  tableLeft = 250
  window.dispatchEvent(new Event('resize'))
  expect(article.style.getPropertyValue('--mark-left')).toBe('-50px')
  expect(article.style.getPropertyValue('--mark-right')).toBe('-450px')
  bridge.mark(null)
  window.dispatchEvent(new Event('resize'))
  dispose()
})
