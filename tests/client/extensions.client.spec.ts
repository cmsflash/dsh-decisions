// @vitest-environment jsdom
/** Extension points keep entries in order and tell subscribers only when the list changes. */
import { expect, it, vi } from 'vitest'
import { createExtensionPoint, createViewExtensions } from '../../src/client/extensions.ts'

it('lists entries by order, then by registration, and removes one through its disposer', () => {
  const point = createExtensionPoint<string>()
  const changes = vi.fn()
  const unsubscribe = point.entries.subscribe(changes)
  const empty = point.entries.getSnapshot()
  expect(empty).toEqual([])
  const late = point.register('late', 20, 'late')
  point.register('first', 10, 'first')
  point.register('second', 10, 'second')
  point.register('last', 30, 'last')
  expect(point.entries.getSnapshot()).toEqual([
    { id: 'first', order: 10, value: 'first' }, { id: 'second', order: 10, value: 'second' },
    { id: 'late', order: 20, value: 'late' }, { id: 'last', order: 30, value: 'last' },
  ])
  expect(changes).toHaveBeenCalledTimes(4)
  const before = point.entries.getSnapshot()
  expect(point.entries.getSnapshot()).toBe(before)
  late()
  expect(point.entries.getSnapshot()).toEqual([
    { id: 'first', order: 10, value: 'first' }, { id: 'second', order: 10, value: 'second' }, { id: 'last', order: 30, value: 'last' },
  ])
  late()
  expect(changes).toHaveBeenCalledTimes(5)
  unsubscribe()
  point.register('late', 20, 'late')
  expect(changes).toHaveBeenCalledTimes(5)
})

it('refuses a second entry with the same id', () => {
  const point = createExtensionPoint<number>()
  point.register('history', 10, 1)
  expect(() => point.register('history', 20, 2)).toThrow('decisions: an extension "history" is already registered')
  expect(point.entries.getSnapshot()).toEqual([{ id: 'history', order: 10, value: 1 }])
})

it('creates two independent empty points for the two views', () => {
  const extensions = createViewExtensions()
  expect(Object.keys(extensions)).toEqual(['toolbar', 'panels'])
  extensions.toolbar.register('copy', 10, () => null)
  expect(extensions.toolbar.entries.getSnapshot()).toHaveLength(1)
  expect(extensions.panels.entries.getSnapshot()).toHaveLength(0)
})
