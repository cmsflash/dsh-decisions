/** The Include Reports switch of a Manager's Decisions view. */
import type { ReactElement } from 'react';
import type { ViewExtensionProps } from '../contract.ts';
/**
 * Show the Include Reports switch only when this view's thread has nested Reports.
 * @param props - owning thread and the runtime its Decisions view supplies.
 * @returns the switch, an unavailable-composition sentence, or nothing outside a Manager's Decisions view.
 */
export declare function IncludeReports({ sessionId, view, runtime }: ViewExtensionProps): ReactElement | null;
//# sourceMappingURL=IncludeReports.d.ts.map