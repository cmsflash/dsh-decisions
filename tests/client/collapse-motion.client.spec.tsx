// @vitest-environment jsdom
/** Material 3 Expressive element-continuity motion when a global decision collapses to its marker. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CatalogState } from '../../src/client/contract.ts'
import {
  COLLAPSE_DURATION_MS, captureCollapseOrigin, m3EffectsSpring, m3SpatialSpring, playCollapseMotion,
} from '../../src/client/page/collapse-motion.ts'
import { DecisionsPage } from '../../src/client/page/DecisionsPage.tsx'
import { SID, decision, summary } from './view-read-fixtures.client.ts'
import { answer, ANSWERED_AT, delivery, ok } from './view-interactive-fixtures.client.ts'
import { pageBench } from './global-page-fixtures.client.tsx'

interface FakeAnimation {
  readonly target: Element
  readonly frames: Keyframe[]
  readonly options: KeyframeAnimationOptions | undefined
  readonly cancel: ReturnType<typeof vi.fn>
  onfinish: (() => void) | null
}

function installAnimateMock(): FakeAnimation[] {
  const created: FakeAnimation[] = []
  Element.prototype.animate = vi.fn(function (this: Element, frames: Keyframe[] | PropertyIndexedKeyframes | null, options?: number | KeyframeAnimationOptions) {
    const record: FakeAnimation = {
      target: this,
      frames: Array.isArray(frames) ? frames : [],
      options: typeof options === 'number' ? { duration: options } : options,
      cancel: vi.fn(),
      onfinish: null,
    }
    created.push(record)
    return record as never
  }) as never
  return created
}

const originalAnimate = Element.prototype.animate

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
})

afterEach(() => {
  Element.prototype.animate = originalAnimate
  cleanup()
  document.body.innerHTML = ''
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('evaluates Material 3 Expressive default spatial spring (stiffness 380, damping 0.8) with slight overshoot', () => {
  expect(m3SpatialSpring(0)).toBeCloseTo(0, 6)
  expect(m3SpatialSpring(0.269)).toBeGreaterThan(1.01)
  expect(m3SpatialSpring(0.269)).toBeLessThan(1.02)
  expect(Math.abs(m3SpatialSpring(COLLAPSE_DURATION_MS / 1000) - 1)).toBeLessThan(0.001)
  // Default effects spring (stiffness 1600, damping 1.0) is critically damped and front-loaded.
  expect(m3EffectsSpring(0)).toBeCloseTo(0, 6)
  expect(m3EffectsSpring(0.1)).toBeGreaterThan(0.9)
  expect(m3EffectsSpring(0.2)).toBeGreaterThan(0.995)
  expect(m3EffectsSpring(0.2)).toBeLessThanOrEqual(1)
})

it('skips motion capture when WAAPI is absent or prefers-reduced-motion is active', () => {
  const scroller = document.createElement('div')
  const row = document.createElement('article')
  const article = document.createElement('article')
  row.append(article)
  scroller.append(row)
  document.body.append(scroller)

  Element.prototype.animate = undefined as never
  expect(captureCollapseOrigin(row, article, scroller, true, { kind: 'option', letter: 'A' })).toBeUndefined()

  installAnimateMock()
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
  expect(captureCollapseOrigin(row, article, scroller, true, { kind: 'option', letter: 'A' })).toBeUndefined()
  scroller.remove()
})

function buildOpenFixture() {
  const scroller = document.createElement('div')
  const group = document.createElement('section')
  const row = document.createElement('article')
  row.setAttribute('data-page-item', 'dui_1')
  const pageLabel = document.createElement('span')
  pageLabel.setAttribute('data-page-label', '')
  pageLabel.textContent = 'D1'
  pageLabel.style.color = 'rgb(240, 240, 240)'
  const article = document.createElement('article')
  article.id = 'inner-id'
  const optionsLabel = document.createElement('span')
  optionsLabel.setAttribute('data-options-label', '')
  optionsLabel.textContent = 'D1'
  optionsLabel.style.color = 'rgb(180, 180, 180)'
  optionsLabel.style.fontSize = '16px'
  optionsLabel.style.fontWeight = '500'
  const option = document.createElement('div')
  option.setAttribute('data-option', 'A')
  const char = document.createElement('span')
  char.setAttribute('data-option-char', '')
  char.textContent = 'A'
  char.style.color = 'rgb(255, 255, 255)'
  char.style.fontSize = '14px'
  char.style.fontWeight = '600'
  option.append(char)
  const box = document.createElement('form')
  box.setAttribute('data-box', 'answer')
  const area = document.createElement('textarea')
  box.append(area)
  article.append(optionsLabel, option, box)
  row.append(pageLabel, article)

  const sibling1 = document.createElement('article')
  const siblingFar = document.createElement('article')
  const nextGroup = document.createElement('section')
  const svgNode = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  group.append(row, sibling1, svgNode, siblingFar)
  scroller.append(group, nextGroup)
  document.body.append(scroller)

  vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue({ left: 0, right: 800, top: 0, bottom: 600, width: 800, height: 600 } as DOMRect)
  vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ left: 40, top: -300, width: 700, height: 900 } as DOMRect)
  vi.spyOn(optionsLabel, 'getBoundingClientRect').mockReturnValue({ left: 60, top: 260, width: 20, height: 20 } as DOMRect)
  vi.spyOn(pageLabel, 'getBoundingClientRect').mockReturnValue({ left: 50, top: 100, width: 20, height: 20 } as DOMRect)
  vi.spyOn(char, 'getBoundingClientRect').mockReturnValue({ left: 78, top: 310, width: 12, height: 20 } as DOMRect)
  vi.spyOn(area, 'getBoundingClientRect').mockReturnValue({ left: 68, top: 420, width: 500, height: 36 } as DOMRect)
  vi.spyOn(sibling1, 'getBoundingClientRect').mockReturnValue({ left: 40, top: 80, width: 700, height: 60 } as DOMRect)
  vi.spyOn(siblingFar, 'getBoundingClientRect').mockReturnValue({ left: 40, top: 1400, width: 700, height: 60 } as DOMRect)
  vi.spyOn(nextGroup, 'getBoundingClientRect').mockReturnValue({ left: 40, top: 200, width: 700, height: 120 } as DOMRect)

  return { scroller, group, row, article, sibling1, siblingFar, nextGroup }
}

function attachMarker(row: HTMLElement) {
  const marker = document.createElement('button')
  marker.setAttribute('data-marker', 'answered')
  marker.style.color = 'rgb(150, 150, 150)'
  marker.style.fontSize = '14px'
  marker.style.fontWeight = '400'
  const undo = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  marker.append(undo)
  const part = (name: string, text: string, left: number) => {
    const span = document.createElement('span')
    span.dataset.markerPart = name
    span.textContent = text
    span.style.fontSize = '14px'
    marker.append(span)
    vi.spyOn(span, 'getBoundingClientRect').mockReturnValue(new DOMRect(left, 16, 20, 16))
    return span
  }
  row.replaceChildren(marker)
  return { marker, undo, label: part('label', 'D1', 66), separator: part('separator', ' · ', 86), answer: part('answer', 'A', 96) }
}

function movement(animations: FakeAnimation[], element: Element): FakeAnimation {
  return animations.find(a => a.target === element && a.options?.duration === COLLAPSE_DURATION_MS)!
}

it('moves the final glyphs and following rows without replacing or compositing the text at rest', () => {
  const created = installAnimateMock()
  const f = buildOpenFixture()
  const origin = captureCollapseOrigin(f.row, f.article, f.scroller, true, { kind: 'option', letter: 'A' })!
  expect(origin.ghost.hasAttribute('data-page-item')).toBe(false)
  expect(origin.ghost.querySelector('[id]')).toBeNull()
  expect(origin.ghost.querySelector<HTMLElement>('[data-options-label]')!.style.visibility).toBe('hidden')
  expect(origin.ghost.querySelector<HTMLElement>('[data-option="A"] [data-option-char]')!.style.visibility).toBe('hidden')
  expect(playCollapseMotion(f.row, origin, true, vi.fn())).toBeUndefined()

  const { marker, label, answer, separator, undo } = attachMarker(f.row)
  const onAnimating = vi.fn()
  const cancel = playCollapseMotion(f.row, origin, true, onAnimating)!
  expect(onAnimating).toHaveBeenCalledExactlyOnceWith(true)
  const overlay = f.scroller.querySelector<HTMLElement>('[data-collapse-overlay]')!
  expect(overlay.inert).toBe(true)
  expect(overlay.querySelectorAll('[data-marker-part]')).toHaveLength(0)
  const primary = movement(created, label)
  expect(primary.frames[0]).toMatchObject({ left: '-6px', top: '244px' })
  expect(movement(created, answer).frames[0]).toMatchObject({ left: '-18px', top: '294px' })
  for (const node of [label, answer, separator, undo, f.sibling1, f.nextGroup]) {
    const { frames } = movement(created, node)
    expect(frames.some(frame => Number.parseFloat(String(frame.top)) < 0)).toBe(true)
    expect(frames.slice(-2)).toEqual([{ left: '0px', top: '0px' }, { left: '0px', top: '0px' }])
    for (const { frames } of created.filter(a => a.target === node)) {
      expect(frames.some(frame => 'transform' in frame || 'opacity' in frame)).toBe(false)
    }
  }
  expect(created.map(a => a.target)).not.toContain(f.siblingFar)
  const font = created.find(a => a.target === label && a.frames[0]?.fontSize !== undefined)!
  expect(font.frames[0]!.fontSize).toBe('16px')
  expect(font.frames.at(-1)!.fontSize).toBe('14px')
  expect(font.options?.duration).toBeLessThan(COLLAPSE_DURATION_MS / 2)
  const weights = [...overlay.querySelectorAll<HTMLElement>(':scope > span')].map(span => span.style.fontWeight)
  expect(weights).toEqual(['500', '600'])
  created.find(a => a.target === overlay)!.onfinish!()
  expect(overlay.isConnected).toBe(false)
  expect(label.isConnected).toBe(true)
  primary.onfinish!()
  cancel()
  expect(onAnimating.mock.calls).toEqual([[true], [false]])
  expect(f.row.querySelector('[data-marker]')).toBe(marker)
  expect(marker.textContent).toBe('D1 · A')
  for (const animation of created) expect(animation.cancel).toHaveBeenCalledTimes(1)
  f.scroller.remove()
})

it('handles short in-view rows, text triggers, missing source elements, and detached parents without lifting following rows', () => {
  const created = installAnimateMock()
  const f = buildOpenFixture()
  const shortOrigin = captureCollapseOrigin(f.row, f.article, f.scroller, false, { kind: 'text' })!
  expect(shortOrigin.ghost.querySelector<HTMLElement>('[data-page-label]')!.style.visibility).toBe('hidden')
  expect(shortOrigin.ghost.querySelector<HTMLElement>('[data-option="A"] [data-option-char]')!.style.visibility).toBe('')

  const { label, answer } = attachMarker(f.row)
  const onAnimating = vi.fn()
  const cancel = playCollapseMotion(f.row, shortOrigin, false, onAnimating)!
  expect(movement(created, label).frames[0]!.top).toBe('84px')
  expect(movement(created, answer).frames[0]!.top).toBe('404px')
  expect(created.some(a => a.target === f.sibling1)).toBe(false)
  cancel()
  expect(onAnimating.mock.calls).toEqual([[true], [false]])
  expect(f.scroller.querySelector('[data-collapse-overlay]')).toBeNull()

  const bareRow = document.createElement('article')
  const bareArticle = document.createElement('article')
  bareRow.append(bareArticle)
  const bareOrigin = captureCollapseOrigin(bareRow, bareArticle, f.scroller, true, { kind: 'option', letter: 'Z' })!
  expect(bareOrigin.label).toBeNull()
  expect(bareOrigin.answer).toBeNull()
  const bare = attachMarker(bareRow)
  const bareCancel = playCollapseMotion(bareRow, bareOrigin, true, vi.fn())!
  expect(movement(created, bare.answer).frames[0]!.top).toBe('0px')
  bareCancel()

  for (const part of ['label', 'answer', 'separator', 'undo'] as const) {
    attachMarker(bareRow)[part].remove()
    expect(playCollapseMotion(bareRow, bareOrigin, false, vi.fn())).toBeUndefined()
  }
  f.scroller.remove()
})

it('keeps the same marker through catalog updates and animation completion, and cancels on unmount', async () => {
  const created = installAnimateMock()
  const sent = (number: number) => decision(number, {
    state: 'answered', updatedAt: '2026-11-28T13:00:00.000Z',
    answers: [answer({ delivery: delivery('sent', { sentAt: ANSWERED_AT }) })],
  })
  const makeCatalog = (...entries: ReturnType<typeof summary>[]): CatalogState => {
    const itemsBySession = new Map<SessionId, ReturnType<typeof summary>[]>()
    for (const entry of entries) itemsBySession.set(entry.sessionId, [...(itemsBySession.get(entry.sessionId) ?? []), entry])
    return { status: 'ready', threads: new Map(), itemsBySession }
  }
  const b = pageBench(makeCatalog(summary(1), summary(2)))
  b.setBodies(SID, [decision(1), decision(2)])
  b.actions.answer.mockResolvedValueOnce(ok({ outcome: 'recorded', answerId: 'dua_1' as never, item: sent(1) }))
  const view = render(<DecisionsPage {...b.props} />)
  const scroller = document.querySelector<HTMLElement>('[data-decisions-page] > div')!
  scroller.style.overflowY = 'auto'
  let scrollTop = 900
  Object.defineProperty(scroller, 'scrollTop', { configurable: true, get: () => scrollTop, set: (v: number) => { scrollTop = v } })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this === scroller) return { left: 0, right: 800, top: 0, bottom: 600, width: 800, height: 600 } as DOMRect
    if (this.getAttribute('data-page-item') === 'dui_1') return { left: 20, top: 200 - scrollTop, width: 700, height: 24 } as DOMRect
    return { left: 40, top: 100, width: 100, height: 24 } as DOMRect
  })

  fireEvent.click(screen.getByRole('button', { name: 'D1. Decision 1' }))
  expect(document.querySelector('[data-page-item="dui_1"] [data-options-label]')!.textContent).toBe('D1')
  fireEvent.click(document.querySelector('[data-page-item="dui_1"] [data-option="A"]')!)
  const marker = await screen.findByRole('button', { name: 'Retract the answer A to D1' })
  const label = marker.querySelector('[data-marker-part="label"]')!
  const answerPart = marker.querySelector('[data-marker-part="answer"]')!
  expect(answerPart.textContent).toBe('A')
  expect(movement(created, answerPart)).toBeDefined()
  expect(document.querySelector('[data-page-item="dui_1"]')!.hasAttribute('data-collapse-animating')).toBe(true)
  expect(scroller.querySelector('[data-collapse-overlay]')).not.toBeNull()

  act(() => {
    b.catalog.set(makeCatalog(summary(1, { state: 'answered', move: 'none' }), summary(2)))
    b.setBodies(SID, [sent(1), decision(2)])
  })
  expect(document.querySelector('[data-page-item="dui_1"]')!.hasAttribute('data-collapse-animating')).toBe(true)
  act(() => { movement(created, label).onfinish!() })
  expect(screen.getByRole('button', { name: 'Retract the answer A to D1' })).toBe(marker)
  expect(marker.querySelector('[data-marker-part="answer"]')).toBe(answerPart)
  expect(document.querySelector('[data-page-item="dui_1"]')!.hasAttribute('data-collapse-animating')).toBe(false)
  expect(scroller.querySelector('[data-collapse-overlay]')).toBeNull()

  act(() => {
    b.setBodies(SID, [
      decision(1, {
        state: 'answered', updatedAt: '2026-11-28T14:00:00.000Z',
        answers: [answer()], consequence: { status: 'done', text: 'merged', at: ANSWERED_AT },
      }),
      decision(2),
    ])
  })
  expect(document.querySelector('[data-page-item="dui_1"]')).toBeNull()

  b.actions.answer.mockResolvedValueOnce(ok({ outcome: 'recorded', answerId: 'dua_2' as never, item: sent(2) }))
  fireEvent.click(screen.getByRole('button', { name: 'D2. Decision 2' }))
  fireEvent.click(document.querySelector('[data-page-item="dui_2"] [data-option="A"]')!)
  await screen.findByRole('button', { name: 'Retract the answer A to D2' })
  expect(scroller.querySelector('[data-collapse-overlay]')).not.toBeNull()
  view.unmount()
  expect(document.querySelector('[data-collapse-overlay]')).toBeNull()
})
