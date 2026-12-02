/** The global answered row has no static padding, wrapper margins or held-top margin beyond the marker's own height. */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync(new URL('../../src/client/page/page.module.css', import.meta.url), 'utf8')

it('resets the global marker row wrappers without changing its touch target', () => {
  expect(css).toMatch(/\.settled\s*\{\s*padding:\s*0/u)
  expect(css).toMatch(/\.settled \.expanded\s*\{\s*margin-top:\s*0/u)
  expect(css).toMatch(/\.settled \.expanded\s*\{\s*margin-inline:\s*0/u)
  expect(css).toMatch(/\.settled \[data-item-document\]\s*\{\s*padding:\s*0/u)
  expect(css).toMatch(/\.summaryRow\s*\{[^}]*margin:\s*16px 0 32px/u)
  expect(readFileSync(new URL('../../src/client/page/DecisionRows.tsx', import.meta.url), 'utf8')).not.toContain('useHeldTop')
})
