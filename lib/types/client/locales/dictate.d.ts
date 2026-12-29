/** Copy for inline and composer voice dictation. */
/** English dictation copy. */
export declare const en: {
    'dictate.start': string;
    'dictate.stop': string;
    'dictate.cancel': string;
    'dictate.dismiss': string;
    'dictate.retry': string;
    'dictate.insert': string;
    'dictate.noMic': string;
    'dictate.emptySpeech': string;
    'dictate.failed': string;
    'dictate.conflict': string;
};
/** Keys shared by every dictionary of the dictation surface. */
export type DictateKey = keyof typeof en;
/** Chinese dictation copy. */
export declare const zh: Record<DictateKey, string>;
/** Other shipped locales fall back to English strings until translated. */
export declare const ja: Record<DictateKey, string>;
export declare const es: Record<DictateKey, string>;
export declare const fr: Record<DictateKey, string>;
export declare const de: Record<DictateKey, string>;
export declare const ru: Record<DictateKey, string>;
export declare const pt: Record<DictateKey, string>;
//# sourceMappingURL=dictate.d.ts.map