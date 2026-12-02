import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = path.dirname(fileURLToPath(import.meta.url))
const { checkout } = JSON.parse(readFileSync(path.join(root, '.dsh/checkout.json'), 'utf8')) as { checkout: string }
const sourcePaths = JSON.parse(readFileSync(path.join(root, '.dsh/source-paths.json'), 'utf8')) as Record<string, string[]>
const { standardDecoratorPlugin } = await import(pathToFileURL(path.join(checkout, 'vitest.shared.ts')).href)
const aliases = Object.entries(sourcePaths).map(([specifier, targets]) => {
  if (!specifier.includes('*')) return { find: specifier, replacement: targets[0]! }
  return {
    find: new RegExp(`^${specifier.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('(.*)')}$`, 'u'),
    replacement: targets[0]!.replaceAll('*', '$1'),
  }
}).sort((left, right) => String(right.find).length - String(left.find).length)

export default defineConfig({
  plugins: [standardDecoratorPlugin()],
  resolve: { alias: aliases },
  server: { fs: { strict: false, allow: [root, checkout] } },
  test: {
    include: ['tests/host/**/*.spec.ts'],
    setupFiles: [path.join(checkout, 'scripts/test-proxy-environment.ts'), path.join(checkout, 'scripts/test-dom-environment.ts')],
    pool: 'forks',
    maxWorkers: 4,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      provider: 'v8',
      all: true,
      include: ['src/host/**/*.ts'],
      exclude: ['src/host/types.ts'],
      thresholds: { perFile: true, statements: 100, branches: 100, functions: 100, lines: 100 },
      reporter: ['text'],
    },
  },
})
