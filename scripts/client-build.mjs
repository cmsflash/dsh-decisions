/** Build the standalone Web client for the module-loaded profile bundle. */
import { spawnSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeClientArtifacts, writeClientProvenance } from './build-provenance.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGE_ID = '@dsh-external/dsh-decisions'
const SHARED = new Set([
  'react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', '@deepseek-ai/cordis', 'zod', '@tanstack/react-virtual',
  '@deepseek-ai/dsh-client-store', '@deepseek-ai/dsh-client-ui-slots', '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-dockkit',
])

function cssModules() {
  return {
    name: 'dsh-decisions-css-modules',
    setup(build) {
      build.onLoad({ filter: /\.module\.css$/ }, () => ({ loader: 'local-css' }))
    },
  }
}

function resolveClientSources(checkout) {
  const require = createRequire(path.join(checkout, 'package.json'))
  const ts = require('typescript')
  const base = ts.readConfigFile(path.join(checkout, 'tsconfig.base.json'), ts.sys.readFile).config
  const mappings = base.compilerOptions.paths
  return {
    name: 'dsh-decisions-client-resolve',
    setup(build) {
      build.onResolve({ filter: /^(@deepseek-ai\/|@dsh-external\/|react|zod|@tanstack\/)/ }, (args) => {
        if (args.path === '@dsh-external/dsh-decisions/remote') return { path: path.join(root, 'src/host/remote-contribution.ts') }
        const bare = args.path.endsWith('/client') ? args.path.slice(0, -'/client'.length) : args.path
        if (SHARED.has(args.path) || SHARED.has(bare)) return { path: args.path, external: true }
        const targets = mappings[args.path]
        if (targets === undefined) return { errors: [{ text: `No checkout source mapping for ${args.path}` }] }
        let file = path.resolve(checkout, targets[0])
        if (existsSync(file) && statSync(file).isDirectory()) {
          for (const extension of ['ts', 'tsx']) {
            const candidate = path.join(file, `index.${extension}`)
            if (existsSync(candidate)) { file = candidate; break }
          }
        }
        if (!existsSync(file) || !statSync(file).isFile()) return { errors: [{ text: `Checkout source does not exist for ${args.path}: ${file}` }] }
        return { path: file }
      })
    },
  }
}

/**
 * Emit client declarations and the CommonJS browser factory with only app-provided imports external.
 * @param checkout - built DeepSeek Harness tree supplying public client APIs and source-only helper packages.
 * @returns void after `lib/client.js`, its map, declarations and bundle metadata are durable.
 */
export async function buildClient(checkout) {
  const declarations = spawnSync(process.execPath, [path.join(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.client.json'], { cwd: root, stdio: 'inherit' })
  if (declarations.status !== 0) throw new Error('Client declaration/typecheck failed')
  const require = createRequire(path.join(root, 'package.json'))
  const { build } = require('esbuild')
  const result = await build({
    entryPoints: [path.join(root, 'src/client/index.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'browser',
    target: 'es2022',
    outfile: path.join(root, 'lib/client.js'),
    sourcemap: true,
    metafile: true,
    jsx: 'automatic',
    plugins: [resolveClientSources(checkout), cssModules()],
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
    banner: {
      js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PACKAGE_ID)}, factory: (require) => {\nvar module = { exports: {} }; var exports = module.exports;`,
    },
    footer: { js: 'return module.exports; } });' },
  })
  const cssOutputs = Object.keys(result.metafile.outputs).filter(output => output.endsWith('.css'))
  if (cssOutputs.length !== 1) throw new Error(`Expected one combined client stylesheet, found ${cssOutputs.length}`)
  const cssText = await readFile(path.join(root, cssOutputs[0]), 'utf8')
  const bundlePath = path.join(root, 'lib/client.js')
  const bundle = await readFile(bundlePath, 'utf8')
  const install = [
    `const styleId = ${JSON.stringify(PACKAGE_ID)};`,
    "if (typeof document !== 'undefined') {",
    "  let tag = document.querySelector('style[data-plugin-decisions=' + JSON.stringify(styleId) + ']');",
    '  if (tag === null) {',
    '    tag = document.createElement("style");',
    '    tag.dataset.pluginDecisions = styleId;',
    '    document.head.appendChild(tag);',
    '  }',
    `  tag.textContent = ${JSON.stringify(cssText)};`,
    '}',
    'return module.exports; } });',
  ].join('\n')
  if (!bundle.includes('return module.exports; } });')) throw new Error('Client module wrapper is missing its return')
  await writeFile(bundlePath, bundle.replace('return module.exports; } });', install))
  await Promise.all(cssOutputs.flatMap(output => [rm(path.join(root, output), { force: true }), rm(path.join(root, `${output}.map`), { force: true })]))
  const metadata = result.metafile
  for (const output of Object.keys(metadata.outputs)) if (output.endsWith('.css') || output.endsWith('.css.map')) delete metadata.outputs[output]
  await normalizeClientArtifacts(checkout, metadata)
  await writeClientProvenance(checkout, metadata)
  const externals = new Set()
  for (const output of Object.values(metadata.outputs)) {
    for (const specifier of Object.keys(output.inputs ?? {})) {
      if (specifier.startsWith('node:') || specifier === '@deepseek-ai/dsh-llm' || specifier.includes('storage')) {
        throw new Error(`Host-only source in client bundle: ${specifier}`)
      }
    }
    for (const specifier of output.imports ?? []) {
      if (specifier.kind !== 'require-call') throw new Error(`Unexpected client import: ${specifier.path}`)
      if (specifier.external) externals.add(specifier.path)
    }
  }
  await writeFile(path.join(root, 'lib/client.externals.json'), `${JSON.stringify([...externals].sort(), null, 2)}\n`)
  console.log(`[dsh-decisions] built lib/client.js with ${externals.size} external app imports`)
}
