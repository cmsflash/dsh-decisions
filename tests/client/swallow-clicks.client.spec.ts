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

it('suppresses archive re-clicks without swallowing the disclosure and ordinary controls', () => {
  vi.useFakeTimers()
  const root = document.createElement('main')
  const disclosure = document.createElement('button')
  const archive = document.createElement('button')
  archive.dataset.archiveControl = 'dui_2'
  root.append(disclosure, archive)
  document.body.append(root)
  const opens = vi.fn()
  const archives = vi.fn()
  disclosure.addEventListener('click', opens)
  archive.addEventListener('click', archives)
  const dispose = swallowClicks(root, 'archive')
  fireEvent.click(disclosure)
  expect(opens).toHaveBeenCalledOnce()
  fireEvent.click(archive)
  expect(archives).not.toHaveBeenCalled()
  vi.advanceTimersByTime(SWALLOW_MS)
  fireEvent.click(archive)
  expect(archives).toHaveBeenCalledOnce()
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
