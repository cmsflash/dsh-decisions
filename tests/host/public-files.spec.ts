/** Committed source, fixtures and generated artifacts cannot carry the builder's home checkout or identity. */
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { userInfo } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

it('finds no home path or builder username in any tracked file', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const listed = spawnSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
  if (listed.error !== undefined) throw listed.error
  if (listed.status !== 0) throw new Error(listed.stderr)
  expect(listed.stdout.trim()).not.toBe('')
  const builder = userInfo()
  const forbidden = [
    ...['home', 'Users'].map(part => `${path.sep}${part}${path.sep}`),
    path.dirname(builder.homedir) + path.sep,
    builder.username,
  ]
  for (const file of listed.stdout.trim().split('\n')) {
    const text = await readFile(path.join(root, file), 'utf8')
    for (const value of forbidden) {
      expect(text.includes(value), `${file} contains a forbidden path or identity`).toBe(false)
    }
  }
})
