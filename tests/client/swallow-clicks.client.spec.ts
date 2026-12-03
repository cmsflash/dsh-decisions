// @vitest-environment jsdom
/** Clicks are debounced only in the answered item's document container, never across unrelated controls. */
import { fireEvent } from '@testing-library/dom'
import { afterEach, expect, it, vi } from 'vitest'
import { swallowClicks, SWALLOW_MS } from '../../src/client/shared/swallowClicks.ts'

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

function fixture() {
  const item = document.createElement('article')
  const container = document.createElement('div')
  container.append(item)
  document.body.append(container)
  const outside = document.createElement('button')
  const outsideHandler = vi.fn()
  outside.addEventListener('click', outsideHandler)
  document.body.append(outside)
  return { item, outside, outsideHandler }
}

it('swallows the marker in the same list during the window, not outside controls or later retraction', () => {
  vi.useFakeTimers()
  const { item, outside, outsideHandler } = fixture()
  const marker = document.createElement('button')
  marker.dataset.marker = 'answered'
  item.append(marker)
  const markers = vi.fn()
  marker.addEventListener('click', markers)
  swallowClicks(item)
  fireEvent.click(outside)
  expect(outsideHandler, 'a control outside the answered item list responds at once').toHaveBeenCalledOnce()
  fireEvent.click(marker)
  expect(markers, 'a click inside its list is guarded during the window').not.toHaveBeenCalled()
  vi.advanceTimersByTime(SWALLOW_MS)
  fireEvent.click(marker)
  expect(markers, 'the marker can be clicked to retract after the window').toHaveBeenCalledOnce()
})

it('removes the guard on disposer/unmount and clears its timer', () => {
  vi.useFakeTimers()
  const { item, outside, outsideHandler } = fixture()
  const original = item.parentElement!.removeEventListener.bind(item.parentElement!)
  const remove = vi.fn(original)
  item.parentElement!.removeEventListener = remove
  const dispose = swallowClicks(item)
  dispose()
  expect(remove).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
  fireEvent.click(outside)
  expect(outsideHandler).toHaveBeenCalledOnce()
  remove.mockRestore()
  expect(item).toBeDefined()
})

it('suppresses only actual pointer hits in the captured archive region on its own list', () => {
  vi.useFakeTimers()
  const root = document.createElement('main')
  const inside = document.createElement('button')
  const outside = document.createElement('button')
  root.append(inside, outside)
  document.body.append(root)
  const insideHits = vi.fn()
  const outsideHits = vi.fn()
  inside.addEventListener('click', insideHits)
  outside.addEventListener('click', outsideHits)
  const dispose = swallowClicks(root, { left: 100, right: 120, top: 40, bottom: 60 })
  fireEvent(inside, new MouseEvent('click', { bubbles: true, detail: 1, clientX: 110, clientY: 50 }))
  expect(insideHits, 'a fast second pointer click under the removed control is guarded').not.toHaveBeenCalled()
  fireEvent(outside, new MouseEvent('click', { bubbles: true, detail: 1, clientX: 140, clientY: 50 }))
  expect(outsideHits, 'a pointer hit outside the captured region responds at once').toHaveBeenCalledOnce()
  fireEvent.click(inside, { clientX: 110, clientY: 50, detail: 0 })
  expect(insideHits, 'keyboard-generated zero-detail clicks are not swallowed').toHaveBeenCalledOnce()
  vi.advanceTimersByTime(SWALLOW_MS)
  fireEvent(inside, new MouseEvent('click', { bubbles: true, detail: 1, clientX: 110, clientY: 50 }))
  expect(insideHits).toHaveBeenCalledTimes(2)
  dispose()
})

it('uses the item itself when it has no parent container yet', () => {
  vi.useFakeTimers()
  const item = document.createElement('article')
  const marker = vi.fn()
  item.addEventListener('click', marker)
  swallowClicks(item)
  fireEvent.click(item)
  expect(marker).not.toHaveBeenCalled()
  vi.advanceTimersByTime(SWALLOW_MS)
  fireEvent.click(item)
  expect(marker).toHaveBeenCalledOnce()
})
