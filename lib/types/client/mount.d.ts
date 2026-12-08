/** Mount the Remote, the locale namespace, the data layer and the three areas for one plugin lifetime. */
import type { Context } from '@deepseek-ai/cordis';
import type { TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol';
import { type DecisionsBridge } from './bridge.ts';
import { type DecisionsKey } from './locales/index.ts';
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
    interface LocaleNamespaceMap {
        decisions: DecisionsKey;
    }
}
declare module '@deepseek-ai/cordis' {
    interface Context {
        decisionsBridge: DecisionsBridge;
    }
}
/** Registries and services available before this plugin mounts its Remote. */
export declare const inject: string[];
/**
 * Mount the Remote, then the UI for the same plugin lifetime.
 * @param ctx - Client plugin context.
 * @param contribution - Generated Remote descriptors supplied by the built entry.
 * @returns disposer removing the UI before the Remote contribution.
 */
export declare function mountDecisions(ctx: Context, contribution: TypertRemoteContribution): Promise<() => Promise<void>>;
//# sourceMappingURL=mount.d.ts.map