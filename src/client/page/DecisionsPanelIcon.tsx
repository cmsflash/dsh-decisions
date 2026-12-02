/** Decorative checklist occupant of the global Decisions sidebar entry. */
import { IconChecklistOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render the existing checklist glyph at the sidebar's requested size.
 * @param props - the sidebar's icon share.
 * @returns the decorative checklist icon.
 */
export function DecisionsPanelIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <IconChecklistOutlineRegular size={size} />
}
