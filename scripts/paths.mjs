import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function checkoutArgument(argv = process.argv.slice(2)) {
  const index = argv.indexOf('--checkout')
  if (index < 0 || argv[index + 1] === undefined) throw new Error('Usage: node scripts/paths.mjs --checkout <built DeepSeek Harness tree>')
  const checkout = path.resolve(argv[index + 1])
  for (const required of ['package.json', 'tsconfig.base.json', 'vitest.shared.ts']) {
    if (!existsSync(path.join(checkout, required))) throw new Error(`Not a DeepSeek Harness checkout: ${checkout} (missing ${required})`)
  }
  return checkout
}

function declarationTarget(checkout, specifier, target) {
  const source = path.resolve(checkout, target)
  const match = source.match(/^(.*?)\/src(?:\/|$)/u)
  if (match === null) return undefined
  const manifestPath = path.join(match[1], 'package.json')
  if (!existsSync(manifestPath)) return undefined
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const subpath = specifier === manifest.name ? '.' : `./${specifier.slice(manifest.name.length + 1)}`
  const entry = manifest.exports?.[subpath]
  const types = typeof entry === 'object' && entry !== null ? entry.types : undefined
  if (typeof types !== 'string') return undefined
  const declaration = path.resolve(match[1], types)
  return existsSync(declaration) ? declaration : undefined
}

export async function generatePaths(checkout) {
  const require = createRequire(path.join(checkout, 'package.json'))
  const ts = require('typescript')
  const basePath = path.join(checkout, 'tsconfig.base.json')
  const base = ts.readConfigFile(basePath, ts.sys.readFile).config
  if (base === undefined) throw new Error(`Cannot read ${basePath}`)
  const declarations = {}
  const sources = {}
  for (const [specifier, targets] of Object.entries(base.compilerOptions.paths)) {
    const declaration = declarationTarget(checkout, specifier, targets[0])
    if (declaration !== undefined) declarations[specifier] = [declaration]
    sources[specifier] = targets.map(target => path.resolve(checkout, target))
    const match = path.resolve(checkout, targets[0]).match(/^(.*?)\/src(?:\/|$)/u)
    const manifestPath = match === null ? '' : path.join(match[1], 'package.json')
    if (match !== null && existsSync(manifestPath) && !specifier.includes('*')) {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (manifest.name === specifier && manifest.exports?.['./src/*'] !== undefined) {
        sources[`${specifier}/src/*`] ??= [path.join(match[1], 'src', '*')]
      }
      const clientTypes = manifest.name === specifier && typeof manifest.exports?.['./client'] === 'object'
        ? manifest.exports['./client'].types : undefined
      if (typeof clientTypes === 'string' && existsSync(path.resolve(match[1], clientTypes))) {
        declarations[`${specifier}/client`] ??= [path.resolve(match[1], clientTypes)]
      }
    }
  }
  const helpers = {
    '@dsh-checkout/agent-loop-test-adapter': 'packages/core/agent-loop/tests/mock-adapter.ts',
    '@dsh-checkout/session-controller-test-remote': 'packages/api/session-controller/tests/test-remote.ts',
    '@dsh-checkout/storage-domain-test-memory': 'packages/storage/storage-domain/tests/helpers/memory-backend.ts',
  }
  for (const [specifier, target] of Object.entries(helpers)) {
    sources[specifier] = [path.join(checkout, target)]
    declarations[specifier] = [path.join(root, 'tests/fixtures/types/dsh-checkout.d.ts')]
  }
  const reactTypes = {
    react: 'react/index.d.ts', 'react/jsx-runtime': 'react/jsx-runtime.d.ts',
    'react-dom': 'react-dom/index.d.ts', 'react-dom/client': 'react-dom/client.d.ts',
  }
  for (const [specifier, target] of Object.entries(reactTypes)) {
    const declaration = path.join(checkout, 'node_modules/@types', target)
    if (existsSync(declaration)) declarations[specifier] = [declaration]
  }
  const outDir = path.join(root, '.dsh')
  await mkdir(outDir, { recursive: true })
  const common = {
    ...base.compilerOptions,
    composite: false,
    incremental: false,
    noEmit: true,
    skipLibCheck: true,
    typeRoots: [path.join(checkout, 'node_modules/@types')],
  }
  await Promise.all([
    writeFile(path.join(outDir, 'tsconfig.declarations.json'), `${JSON.stringify({ compilerOptions: { ...common, paths: declarations } }, null, 2)}\n`),
    writeFile(path.join(outDir, 'tsconfig.test.json'), `${JSON.stringify({
      compilerOptions: { ...common, paths: sources },
      include: ['../**/*', `${path.relative(outDir, checkout)}/**/*`],
    }, null, 2)}\n`),
    writeFile(path.join(outDir, 'source-paths.json'), `${JSON.stringify(sources, null, 2)}\n`),
    writeFile(path.join(outDir, 'checkout.json'), `${JSON.stringify({ checkout, mappedDeclarations: Object.keys(declarations).length, mappedSources: Object.keys(sources).length }, null, 2)}\n`),
  ])
  console.log(`[dsh-decisions] ${checkout}: ${Object.keys(declarations).length} declaration paths, ${Object.keys(sources).length} source paths`)
  return checkout
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await generatePaths(checkoutArgument())
}
