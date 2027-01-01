/** Rules every stylesheet of this package keeps: nothing leaks out of a CSS Module, and touch targets are large enough. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const SOURCE = fileURLToPath(new URL('../../src', import.meta.url))

function stylesheets(directory = SOURCE): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return stylesheets(path)
    return entry.name.endsWith('.css') ? [path] : []
  })
}

interface Rule {
  readonly selector: string
  readonly body: string
  /** The at-rule the rule sits in, or an empty string. */
  readonly media: string
}

function rules(css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, ' ')
  const found: Rule[] = []
  let media = ''
  for (const [, prelude = '', selectors = '', body = '', close = ''] of text.matchAll(/(@[^{]+)\{|([^{}@]+)\{([^{}]*)\}|(\})/g)) {
    if (prelude !== '') media = prelude.trim()
    else if (close !== '') media = ''
    else for (const selector of selectors.split(',')) found.push({ selector: selector.trim(), body, media })
  }
  return found
}

/**
 * A selector is scoped when a local class limits where it can match. CSS Modules rename classes only, so a
 * selector made of element names alone (`table`, `th, td`) applies to the whole application.
 */
function unscoped(selector: string): boolean {
  return !/\.[A-Za-z_]/.test(selector.replace(/:global\([^)]*\)/g, ''))
}

const sheets = stylesheets().map(path => ({ path, rules: rules(readFileSync(path, 'utf8')) }))

it('finds the stylesheets of every area', () => {
  expect(sheets.map(sheet => sheet.path.slice(SOURCE.length + 1)).sort()).toEqual([
    'client/archive/archive.module.css',
    'client/decisions/decisions.module.css', 'client/on-the-go/on-the-go.module.css',
    'client/page/page.module.css', 'client/qa/qa.module.css',
    'client/shared/ArchiveButton.module.css',
    'client/shared/ComposerVoiceInput.module.css',
    'client/shared/InlineInput.module.css', 'client/shared/ItemMarkdown.module.css',
    'client/shared/ReadAloudButton.module.css', 'client/shared/WaitingStatus.module.css',
    'client/shared/dictation.module.css',
    'client/shared/images.module.css',
  ])
  expect(sheets.every(sheet => sheet.rules.length > 0)).toBe(true)
})

it('tells a bare element selector from a scoped one', () => {
  const parsed = rules('/* c */ table { a: b } th, .x td { a: b } @media (hover: hover) { .y:hover { a: b } p { a: b } } @keyframes spin { to { transform: rotate(360deg); } } :global(.z) li { a: b }')
  expect(parsed.filter(rule => !rule.media.startsWith('@keyframes') && unscoped(rule.selector)).map(rule => rule.selector))
    .toEqual(['table', 'th', 'p', ':global(.z) li'])
  expect(parsed.find(rule => rule.selector === 'p')?.media).toBe('@media (hover: hover)')
  expect(parsed.find(rule => rule.selector === 'to')?.media).toBe('@keyframes spin')
  expect(parsed.find(rule => rule.selector === ':global(.z) li')?.media).toBe('')
})

it('scopes every selector of the package by a local class', () => {
  const leaks = sheets.flatMap(sheet => sheet.rules
    .filter(rule => !rule.media.startsWith('@keyframes') && unscoped(rule.selector))
    .map(rule => `${sheet.path}: ${rule.selector}`))
  expect(leaks).toEqual([])
  expect(declared('ArchiveButton.module.css', '.spinner')).toMatch(/animation:\s*spin\s+1s\s+linear\s+infinite/)
  expect(declared('ArchiveButton.module.css', '.spinner', '@media (prefers-reduced-motion: reduce)')).toMatch(/animation:\s*none/)
  expect(declared('decisions.module.css', '.letterSpinner')).toMatch(/animation:\s*spin\s+1s\s+linear\s+infinite/)
  expect(declared('decisions.module.css', '.letterSpinner', '@media (prefers-reduced-motion: reduce)')).toMatch(/animation:\s*none/)
  expect(declared('InlineInput.module.css', '.spinner')).toMatch(/animation:\s*spin\s+1s\s+linear\s+infinite/)
  expect(declared('InlineInput.module.css', '.spinner', '@media (prefers-reduced-motion: reduce)')).toMatch(/animation:\s*none/)
})

it('gives every control the user taps at least 44 px under a coarse pointer', () => {
  const coarse = new Map<string, string>()
  for (const sheet of sheets) {
    for (const rule of sheet.rules) {
      if (rule.media !== '@media (pointer: coarse)') continue
      const key = `${sheet.path.slice(SOURCE.length + 1)} ${rule.selector}`
      coarse.set(key, `${coarse.get(key) ?? ''};${rule.body}`)
    }
  }
  const targets = [
    'client/archive/archive.module.css .disclosure', 'client/archive/archive.module.css .recordToggle',
    'client/archive/archive.module.css .action', 'client/archive/archive.module.css .more',
    'client/shared/ArchiveButton.module.css .control',
    'client/decisions/decisions.module.css .button', 'client/decisions/decisions.module.css .markerButton',
    'client/page/page.module.css .filter', 'client/page/page.module.css .filterActive', 'client/page/page.module.css .summaryToggle',
    'client/page/page.module.css .openThread', 'client/page/page.module.css .button',
    'client/qa/qa.module.css .button',
  ]
  for (const target of targets) expect(coarse.get(target), target).toMatch(/min-height:\s*44px/)
  expect(declared('decisions.module.css', '.option'), 'an option row is 44 px high for every pointer').toMatch(/min-height:\s*44px/)
  expect(coarse.get('client/shared/InlineInput.module.css .send')).toMatch(/width:\s*44px;\s*height:\s*44px/)
  expect(coarse.get('client/shared/InlineInput.module.css .area'), 'a 24 px line plus 10 px each side: the Decisions boxes and the Q&A follow-up line alike')
    .toMatch(/padding-block:\s*10px;\s*font-size:\s*16px/)
  expect(declared('InlineInput.module.css', '.area'), 'no added height for a fine pointer').toMatch(/padding:\s*0;/)
  expect(sheets.find(sheet => sheet.path.endsWith('qa.module.css'))!.rules.filter(rule => /composer|\.card|\.frame/u.test(rule.selector)),
    'the Q&A input is the chat composer: this package styles none of it').toEqual([])
})

function declared(file: string, selector: string, media = ''): string {
  const sheet = sheets.find(candidate => candidate.path.endsWith(file))!
  return sheet.rules.filter(rule => rule.selector === selector && rule.media === media).map(rule => rule.body).join(';')
}

it('scrolls the page in one flex-child container that fills the panel below the shell-reserved Back inset', () => {
  const page = declared('page.module.css', '.page')
  expect(page).toMatch(/display:\s*flex/)
  expect(page).toMatch(/flex-direction:\s*column/)
  expect(page).toMatch(/height:\s*100%/)
  expect(page).toMatch(/overflow:\s*hidden/)
  const scroller = declared('page.module.css', '.pageScroll')
  expect(scroller).toMatch(/flex:\s*1/)
  expect(scroller).toMatch(/min-height:\s*0/)
  expect(scroller).toMatch(/overflow-x:\s*clip/)
  expect(scroller).toMatch(/overflow-y:\s*auto/)
  expect(scroller).toMatch(/container-type:\s*inline-size/)
  expect(scroller).not.toMatch(/height:\s*100%/)
  const sheet = sheets.find(candidate => candidate.path.endsWith('page.module.css'))!
  expect(sheet.rules.filter(rule => rule.selector.includes('data-overlay')), 'no leftover overlay-mode offset: the shell reserves the inset').toEqual([])
})

it('stops a focused control above the docked composer', () => {
  for (const file of ['decisions.module.css', 'qa.module.css']) {
    expect(declared(file, '.root :focus'), file).toMatch(/scroll-margin-bottom:\s*calc\(var\(--dsh-composer-height, 0px\) \+ 12px\)/)
  }
})

it('draws the options as one bordered list of rows that are buttons with unselectable text, and the column at the chat\'s width', () => {
  const list = declared('decisions.module.css', '.options')
  expect(list).toMatch(/border:\s*0\.5px solid var\(--dsw-alias-border-l2\);\s*border-radius:\s*var\(--dsw-radius-md\)/)
  expect(list).toMatch(/list-style:\s*none/)
  expect(list, 'the list stands a paragraph\'s distance under the Options. label').toMatch(/margin:\s*16px 0/)
  expect(declared('decisions.module.css', '.optionRow + .optionRow')).toMatch(/border-top:\s*0\.5px solid var\(--dsw-alias-border-l2\)/)
  const row = declared('decisions.module.css', '.option')
  expect(row).toMatch(/padding:\s*10px 12px;\s*cursor:\s*pointer;\s*-webkit-user-select:\s*none;\s*user-select:\s*none/)
  expect(sheets.flatMap(sheet => sheet.rules).filter(rule => /user-select/.test(rule.body)).map(rule => rule.selector), 'nothing else is unselectable')
    .toEqual(['.option', '.modeBtn', '.threadJump', '.peekBtn', '.playBar', '.continuousBtn', '.dropBtn', '.playOrb', '.letterTile', '.voiceBtn', '.quietRow'])
  expect(declared('decisions.module.css', '.option[aria-busy=\'true\']')).toMatch(/background:\s*var\(--dsw-alias-interactive-bg-hover\)/)
  expect(declared('decisions.module.css', '.option:not([aria-disabled=\'true\']):hover', '@media (hover: hover)')).toMatch(/background:/)
  expect(declared('decisions.module.css', '.option:focus-visible')).toMatch(/outline:/)
  expect(declared('decisions.module.css', '.letter')).toMatch(/font:\s*var\(--dsw-font-markdown-base\);\s*font-weight:\s*600/)
  expect(declared('decisions.module.css', '.optionRow > form'), 'the text box is a row: the list is its frame')
    .toMatch(/margin:\s*0;\s*padding:\s*10px 12px;\s*box-shadow:\s*none/)
  for (const file of ['decisions.module.css', 'qa.module.css']) {
    expect(declared(file, '.column'), file).toMatch(/max-width:\s*calc\(var\(--dsh-chat-content-width\) \+ 24px\)/)
  }
})

it('draws the marker\'s local undo arrow with no transform', () => {
  expect(declared('decisions.module.css', '.undo').trim()).toBe('flex: none;')
  expect(sheets.flatMap(sheet => sheet.rules).filter(rule => /transform:\s*scaleX/u.test(rule.body))).toEqual([])
  expect(declared('decisions.module.css', '.markerButton')).toMatch(/display:\s*flex;\s*align-items:\s*center;\s*gap:\s*6px/)
})

it('has no rule left for what the file never had: menus, notes, folds, drop markers, armed options', () => {
  const classes = ['actions', 'note', 'toggle', 'heading', 'drafts', 'link', 'boxBullet', 'folded', 'trigger', 'references', 'chip', 'record', 'entry']
  const gone = new RegExp(`data-armed|data-recommended|data-folded|\\.(${classes.join('|')})\\b`, 'u')
  const left = sheets.flatMap(sheet => sheet.rules.filter(rule => gone.test(rule.selector))
    .map(rule => `${sheet.path.slice(SOURCE.length + 1)} ${rule.selector}`))
  expect(left).toEqual([])
  for (const file of ['decisions.module.css', 'qa.module.css']) {
    expect(sheets.find(sheet => sheet.path.endsWith(file))!.rules.filter(rule => rule.media === '@media (hover: none)'), file).toEqual([])
  }
})

it('keeps a file link a word of its line, draws input hairlines at half a pixel, and widens a page item on a phone', () => {
  expect(declared('ItemMarkdown.module.css', '.piece button[class*=\'fileLink\']')).toMatch(/border-top-width:\s*0;\s*border-bottom-width:\s*0;\s*line-height:\s*inherit/)
  expect(declared('ItemMarkdown.module.css', '.piece button[class*=\'fileLink\'] > svg')).toMatch(/height:\s*1em;\s*vertical-align:\s*-0\.15em/)
  expect(declared('InlineInput.module.css', '.box')).toMatch(/box-shadow:\s*0 0\.5px 0 /)
  expect(declared('InlineInput.module.css', '.box:focus-within')).toMatch(/box-shadow:\s*0 0\.5px 0 /)
  expect(declared('page.module.css', '.expanded', '@media (max-width: 640px)')).toMatch(/margin-inline:\s*-20px/)
})

const CHECKOUT = JSON.parse(readFileSync(new URL('../../.dsh/checkout.json', import.meta.url), 'utf8')).checkout as string
const PRIMITIVES = join(CHECKOUT, 'packages/client')

function foreign(path: string, selector: string): string {
  return rules(readFileSync(join(PRIMITIVES, path), 'utf8')).filter(rule => rule.selector === selector && rule.media === '').map(rule => rule.body).join(';')
}

function declarations(body: string): string[] {
  return body.split(';').map(declaration => declaration.replace(/\s+/g, ' ').trim()).filter(declaration => declaration !== '').sort()
}

it('holds items in a container with the declarations of the file viewer\'s Markdown document', () => {
  const viewer = declarations(foreign('ui-sidebar-documentpreview/src/client/markdown/MarkdownBody.module.css', '.document'))
  expect(viewer).toEqual(['font-family: var(--dsw-font, inherit)', 'min-width: 0', 'padding: 10px 12px', 'white-space: normal'])
  expect(declarations(declared('ItemMarkdown.module.css', '.document'))).toEqual(viewer)
})

it('gives a piece the margins its blocks have in the middle of a document', () => {
  const sheet = 'ui-primitives/src/client/markdown/MarkdownText.module.css'
  expect(foreign(sheet, '.markdown p')).toMatch(/margin:\s*16px 0/)
  expect(foreign(sheet, '.markdown h2')).toMatch(/margin:\s*32px 0 16px/)
  expect(foreign(sheet, '.markdown > *:first-child')).toMatch(/margin-top:\s*0 !important/)
  expect(foreign(sheet, '.markdown > *:last-child')).toMatch(/margin-bottom:\s*0 !important/)
  expect(declared('ItemMarkdown.module.css', '.piece')).toMatch(/margin:\s*16px 0/)
  expect(declared('ItemMarkdown.module.css', '.headed')).toMatch(/margin-top:\s*32px/)
  expect(declared('decisions.module.css', '.optionText > div'), 'an option\'s text is its row\'s own line').toMatch(/margin:\s*0/)
})

it('writes the marker, inline box, and answering line in the Markdown body type, with no border or background of their own', () => {
  const plain: [string, string][] = [
    ['decisions.module.css', '.markerButton'], ['InlineInput.module.css', '.area'], ['WaitingStatus.module.css', '.waitRow'],
  ]
  for (const [file, selector] of plain) {
    expect(declared(file, selector), `${file} ${selector}`).toMatch(/font:\s*var\(--dsw-font-markdown-base\)/)
    expect(declared(file, selector), `${file} ${selector}`).not.toMatch(/border(-radius)?:\s*[^0\s]|background:\s*[^n\s]/)
  }
  expect(declared('WaitingStatus.module.css', '.waitRow')).toMatch(/color:\s*var\(--dsw-alias-label-tertiary\)/)
  for (const file of ['decisions.module.css', 'qa.module.css']) {
    expect(declared(file, '.item'), file).not.toMatch(/border|padding|background/)
    expect(declared(file, '.column'), file).not.toMatch(/display|gap/)
  }
})

it('widens four-or-more-column tables up to the scroll pane while keeping option-row tables contained', () => {
  for (const file of ['decisions.module.css', 'qa.module.css']) {
    const scroll = declared(file, '.scroll')
    expect(scroll, file).toMatch(/container-type:\s*inline-size/)
    expect(scroll, file).toMatch(/overflow-x:\s*clip/)
    expect(scroll, file).toMatch(/--decisions-table-edge:\s*12px/)
  }
  for (const host of ['data-decisions-view', 'data-qa-view', 'data-decisions-page']) {
    const wide = declared('ItemMarkdown.module.css', `:global([${host}]) .piece :global(.md-table-wide)`)
    expect(wide, host).toMatch(/width:\s*calc\(100% \+ var\(--dsh-table-lead\) \+ var\(--dsh-table-trail\)\)/)
    expect(wide, host).toMatch(/margin-left:\s*calc\(-1 \* var\(--dsh-table-lead\)\)/)
    expect(wide, host).toMatch(/padding-left:\s*var\(--dsh-table-lead\)/)
    expect(wide, host).toMatch(/--dsh-table-max-width:\s*var\(--dsh-table-pane\)/)
  }
  const optionTable = declared('decisions.module.css', '.options .optionRow .optionText :global(.md-table-wide)')
  expect(optionTable).toMatch(/--dsh-table-max-width:\s*100%/)
  expect(optionTable).toMatch(/margin-left:\s*0/)
  expect(optionTable).toMatch(/padding-left:\s*0/)
})

it('prevents text selection and touch callouts on every On the Go button', () => {
  for (const selector of ['.modeBtn', '.threadJump', '.peekBtn', '.playBar', '.continuousBtn', '.dropBtn', '.playOrb', '.letterTile', '.voiceBtn', '.quietRow']) {
    const body = declared('on-the-go.module.css', selector)
    expect(body, selector).toMatch(/-webkit-user-select:\s*none/)
    expect(body, selector).toMatch(/(?:^|[;\s])user-select:\s*none/)
    expect(body, selector).toMatch(/-webkit-touch-callout:\s*none/)
  }
})

it('lays out summaryToggle as a block button with a grid body under a coarse pointer so wrapped titles never overlap metadata', () => {
  expect(declared('page.module.css', '.summaryToggle')).toMatch(/display:\s*block/)
  expect(declared('page.module.css', '.summaryToggle')).not.toMatch(/display:\s*flex/)
  const coarseBody = declared('page.module.css', '.summaryToggleBody', '@media (pointer: coarse)')
  expect(coarseBody).toMatch(/display:\s*grid/)
  expect(coarseBody).toMatch(/grid-template-columns:\s*auto minmax\(0, 1fr\)/)
  expect(declared('page.module.css', '.summaryToggleBody:has(> .itemLabel:only-child)', '@media (pointer: coarse)'))
    .toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/)
})
