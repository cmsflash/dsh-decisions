/** Markdown chrome copy used by Q&A answers. */
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { itemMarkdownLabels } from '../shared/ItemMarkdown.tsx'

/**
 * Build the localized Markdown controls for Q&A answers.
 * @param t - the `decisions` namespace translator.
 * @returns the localized labels expected by the shared item renderer.
 */
export function qaMarkdownLabels(t: TranslateNS<'decisions'>): MarkdownLabels {
  const localized = (key: 'copy' | 'copied' | 'code' | 'wrap' | 'unwrap' | 'footnotes'): string => t(`qa.markdown.${key}`)
  return itemMarkdownLabels({
    copy: localized('copy'), copied: localized('copied'), code: localized('code'),
    wrap: localized('wrap'), unwrap: localized('unwrap'), footnotes: localized('footnotes'),
  })
}
