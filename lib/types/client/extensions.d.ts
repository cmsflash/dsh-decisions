import type { ExtensionPoint, ViewExtensions } from './contract.ts';
/**
 * Create one extension point.
 * @returns an empty list whose snapshot changes identity only when an entry is added or removed.
 */
export declare function createExtensionPoint<T>(): ExtensionPoint<T>;
/**
 * Create the extension points of one plugin lifetime.
 * @returns the four empty extension points of the Decisions and Q&A views.
 */
export declare function createViewExtensions(): ViewExtensions;
//# sourceMappingURL=extensions.d.ts.map