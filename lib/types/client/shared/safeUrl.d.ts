/** Which stored URLs may become a link. */
/**
 * Check a stored URL before it becomes an `href`.
 * @param url - a URL the model or an import supplied.
 * @returns the URL when its scheme is `http`, `https` or `mailto`; otherwise undefined, and the caller shows it as text.
 */
export declare function linkableUrl(url: string): string | undefined;
//# sourceMappingURL=safeUrl.d.ts.map