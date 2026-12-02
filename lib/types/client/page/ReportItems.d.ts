/** Open items of nested Reports below a Manager's own Decisions view. */
import { type ReactElement } from 'react';
import type { ViewExtensionProps } from '../contract.ts';
/**
 * Render nested Reports' open decisions while Include Reports is on.
 * @param props - owning Manager thread and the runtime its Decisions view supplies.
 * @returns report groups, an unavailable-composition sentence, or nothing while the switch is off.
 */
export declare function ReportItems({ sessionId, view, runtime }: ViewExtensionProps): ReactElement | null;
//# sourceMappingURL=ReportItems.d.ts.map