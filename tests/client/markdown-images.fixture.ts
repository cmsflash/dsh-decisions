import { expect } from 'vitest'
import { act, fireEvent } from '@testing-library/react'

export const IMAGE_ALT = 'Local diagram'
export const IMAGE_PATH = '/workspaces/example/diagram.png'
export const IMAGE_MARKDOWN = `![${IMAGE_ALT}](<${IMAGE_PATH}>)`

/** Check the app's resolved image source, then the fallback when loading that source fails. */
export async function assertLocalImage(root: ParentNode): Promise<void> {
  const image = root.querySelector('img')
  if (image === null) throw new Error('Expected the item to render the local Markdown image')
  expect(image.getAttribute('alt')).toBe(IMAGE_ALT)
  const url = new URL(image.src)
  expect(url.pathname).toBe('/api/file')
  expect(url.searchParams.get('path')).toBe(IMAGE_PATH)
  expect(url.searchParams.has('load')).toBe(true)
  await act(async () => { fireEvent.error(image) })
  expect(root.querySelector('img')).toBeNull()
  expect(root.textContent).toContain(IMAGE_ALT)
}
