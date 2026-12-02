import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = path.dirname(fileURLToPath(import.meta.url))
const { checkout } = JSON.parse(readFileSync(path.join(root, '.dsh/checkout.json'), 'utf8')) as { checkout: string }
const sourcePaths = JSON.parse(readFileSync(path.join(root, '.dsh/source-paths.json'), 'utf8')) as Record<string, string[]>
const checkoutRequire = createRequire(path.join(checkout, 'packages/client/ui-renderer/package.json'))
const { standardDecoratorPlugin, vitestExecArgv } = await import(pathToFileURL(path.join(checkout, 'vitest.shared.ts')).href)
const aliases = Object.entries(sourcePaths).map(([specifier, targets]) => {
  if (!specifier.includes('*')) return { find: specifier, replacement: targets[0]! }
  return {
    find: new RegExp(`^${specifier.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('(.*)')}$`, 'u'),
    replacement: targets[0]!.replaceAll('*', '$1'),
  }
})
for (const packageName of ['react', 'react-dom']) {
  aliases.push({ find: packageName, replacement: path.dirname(checkoutRequire.resolve(`${packageName}/package.json`)) })
}
aliases.push({ find: '@testing-library/react', replacement: checkoutRequire.resolve('@testing-library/react') })
aliases.push({ find: '@dsh-external/dsh-decisions/remote', replacement: path.join(root, 'src/host/remote-contribution.ts') })
aliases.sort((left, right) => String(right.find).length - String(left.find).length)

export default defineConfig({
  plugins: [standardDecoratorPlugin(), {
    name: 'dsh-decisions-test-css-modules',
    enforce: 'pre' as const,
    async load(id: string) {
      if (!id.endsWith('.module.css')) return
      const specifier = path.relative(root, id)
      let hash = 7
      for (const character of specifier) hash = (hash * 31 + character.charCodeAt(0)) | 0
      const suffix = Math.abs(hash).toString(36).slice(0, 6)
      const map: Record<string, string> = {}
      const source = await readFile(id, 'utf8')
      source.replace(/\.([A-Za-z_][\w-]*)/gu, (whole, name: string) => {
        if (!/^\d/u.test(name)) map[name] = `dsh_decisions_${name}_${suffix}`
        return whole
      })
      return `export default ${JSON.stringify(map)}`
    },
  }],
  resolve: { alias: aliases, dedupe: ['react', 'react-dom'] },
  server: { fs: { strict: false, allow: [root, checkout] } },
  test: {
    include: ['tests/client/**/*.spec.{ts,tsx}'],
    setupFiles: [path.join(checkout, 'scripts/test-proxy-environment.ts'), path.join(checkout, 'scripts/test-dom-environment.ts')],
    pool: 'forks',
    execArgv: vitestExecArgv,
    maxWorkers: 4,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      provider: 'v8',
      all: true,
      include: ['src/client/**/*.{ts,tsx}'],
      thresholds: { perFile: true, statements: 100, branches: 100, functions: 100, lines: 100 },
      reporter: ['text'],
    },
  },
})
