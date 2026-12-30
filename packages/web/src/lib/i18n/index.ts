
/**
 * The product speaks English and Korean (founder, 2026-08-31, reversing the
 * English-only ruling of 2026-08-22). One `preferredLocale` drives both what
 * the memory is WRITTEN in — signals, the top of mind, principles — and the
 * chrome around it. The catalogs enforce full key parity at compile time.
 */
export const supportedLocaleValues = ["en-US", "ko-KR"] as const;

export type SupportedLocale = (typeof supportedLocaleValues)[number];

export const DEFAULT_LOCALE: SupportedLocale = "en-US";
export const LOCALE_STORAGE_KEY = "waka.ui.locale";

export const supportedLocales: Array<{ code: SupportedLocale; label: string; nativeLabel: string }> = [
  { code: "en-US", label: "English", nativeLabel: "English" },
  { code: "ko-KR", label: "Korean", nativeLabel: "한국어" },
];

const supportedLocaleSet = new Set<string>(supportedLocaleValues);

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === "string" && supportedLocaleSet.has(value);
}

export function normalizeSupportedLocale(value: unknown): SupportedLocale {
  return isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}

export function readStoredLocale(): SupportedLocale {
  if (typeof window === "undefined") return DEFAULT_LOCALE;

  try {
    const stored = window.localStorage?.getItem?.(LOCALE_STORAGE_KEY);
    if (isSupportedLocale(stored)) return stored;
  } catch {
    // Ignore storage failures in privacy-mode browsers and tests.
  }

  const languages = window.navigator?.languages ?? [];
  for (const tag of [...languages, window.navigator?.language]) {
    const primary = tag?.split("-")[0]?.toLowerCase();
    if (primary === "ko") return "ko-KR";
    if (primary === "en") return "en-US";
  }
  return DEFAULT_LOCALE;
}

export function applyDocumentLocale(locale: SupportedLocale): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locale;
  const manifest = document.head?.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  /* `v=2`: the first ones were held for a year, so a phone would not have learned that WAKA takes pictures. `v=3`: what a long press on the icon offers. */
  const href = locale === "ko-KR" ? "/manifest.ko.webmanifest?v=3" : "/manifest.webmanifest?v=3";
  if (manifest && manifest.getAttribute("href") !== href) manifest.setAttribute("href", href);
}

export function writeStoredLocale(locale: SupportedLocale): void {
  applyDocumentLocale(locale);
  if (typeof window === "undefined") return;
  try {
    window.localStorage?.setItem?.(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Best-effort only; React state still applies the locale for this render.
  }
}

export type MessageKey = keyof typeof import("./messages/en-US.json");

/**
 * WHAT WAKA CAN SAY IS HANDED IN, NOT IMPORTED (2026-12-29). Both languages are
 * forty-six kilobytes on the line, and the first screen says eleven sentences
 * of them. So this file holds the words it is given: the first screen's own on
 * the first screen (`hello-words.ts`), then a whole language at a time
 * (`words.ts`).
 */
export const messageCatalogs: Record<SupportedLocale, Record<MessageKey, string>> = {
  "en-US": {} as Record<MessageKey, string>,
  "ko-KR": {} as Record<MessageKey, string>,
};

/** Adds words; what is held already stays. */
export function holdWords(locale: SupportedLocale, words: Partial<Record<MessageKey, string>>): void {
  Object.assign(messageCatalogs[locale], words);
}

const whole = new Set<SupportedLocale>();
/** A whole language is here. */
export function holdLanguage(locale: SupportedLocale, words: Record<MessageKey, string>): void {
  holdWords(locale, words);
  whole.add(locale);
}
export const speaks = (locale: SupportedLocale): boolean => whole.has(locale);

let lacking: (locale: SupportedLocale) => void = () => undefined;
/** Told when something was to be said in a language that is not here yet. */
export function onLacking(tell: (locale: SupportedLocale) => void): void { lacking = tell; }

/** Whether a stored string is a catalogue key — for values written to disk
    as keys, where an older copy may still hold the sentence itself. */
export function isMessageKey(value: unknown): value is MessageKey {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(messageCatalogs[speaks(DEFAULT_LOCALE) ? DEFAULT_LOCALE : "ko-KR"], value);
}

export function t(locale: unknown, key: MessageKey): string {
  const wanted = normalizeSupportedLocale(locale), line = messageCatalogs[wanted][key];
  if (line !== undefined || speaks(wanted)) return line;
  lacking(wanted);
  return messageCatalogs[wanted === "en-US" ? "ko-KR" : "en-US"][key];
}

type MessageValues = Record<string, string | number>;

function formatPluralChoice(count: number, options: string): string {
  const oneMatch = options.match(/one \{([^{}]*)\}/u);
  const otherMatch = options.match(/other \{([^{}]*)\}/u);
  return count === 1 ? (oneMatch?.[1] ?? otherMatch?.[1] ?? "") : (otherMatch?.[1] ?? oneMatch?.[1] ?? "");
}

export function formatMessage(
  locale: SupportedLocale | null | undefined,
  key: MessageKey,
  values: MessageValues = {},
): string {
  return t(locale, key)
    .replace(/\{(\w+),\s*plural,\s*((?:(?:one|other) \{[^{}]*\}\s*)+)\}/gu, (_match, name: string, options: string) => {
      const count = Number(values[name]);
      return formatPluralChoice(Number.isFinite(count) ? count : 0, options);
    })
    .replace(/\{(\w+)\}/gu, (_match, name: string) => String(values[name] ?? ""));
}
