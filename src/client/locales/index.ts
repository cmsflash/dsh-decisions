/** The `decisions` locale namespace: the area dictionaries merged, with no key in two areas. */
import * as archive from './archive.ts'
import * as decisions from './decisions.ts'
import * as dictate from './dictate.ts'
import * as images from './images.ts'
import * as onTheGo from './on-the-go.ts'
import * as page from './page.ts'
import * as qa from './qa.ts'
import * as readAloud from './read-aloud.ts'
import * as shell from './shell.ts'

type Copy = Readonly<Record<string, string>>

/**
 * Merge two areas. The second parameter is `never` while a key belongs to both, so a duplicate key fails to
 * compile and one area can never replace another's copy.
 */
function join<A extends Copy, B extends Copy>(first: A, second: [Extract<keyof A, keyof B>] extends [never] ? B : never): A & B {
  return { ...first, ...second }
}

const en = join(join(join(join(join(join(join(join(shell.en, decisions.en), qa.en), page.en), archive.en), images.en), readAloud.en), onTheGo.en), dictate.en)

/** Every key of the namespace. */
export type DecisionsKey = keyof typeof en

type Locale = 'zh' | 'ja' | 'es' | 'fr' | 'de' | 'ru' | 'pt'

function merge(locale: Locale): Record<DecisionsKey, string> {
  return { ...shell[locale], ...decisions[locale], ...qa[locale], ...page[locale], ...archive[locale], ...images[locale], ...readAloud[locale], ...onTheGo[locale], ...dictate[locale] }
}

/** The namespace's dictionary in every locale the product ships. */
export const dictionaries: Readonly<Record<'en' | Locale, Record<DecisionsKey, string>>> = {
  en, zh: merge('zh'), ja: merge('ja'), es: merge('es'), fr: merge('fr'), de: merge('de'), ru: merge('ru'), pt: merge('pt'),
}
