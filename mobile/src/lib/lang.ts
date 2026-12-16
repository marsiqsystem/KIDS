import { useCallback, useSyncExternalStore } from "react";
import { readJson, writeJson } from "@/lib/store";
import { STRINGS } from "@/lib/strings";

/**
 * The app's language (16 Dec 2026, Umar: "the language the child chooses
 * should become the complete app language").
 *
 * One choice for the whole app: chosen on the guided way in, changed any time
 * in Profile → Language. It lives on the phone (the same key the way in has
 * always used, so a child who already chose one keeps it) and every screen
 * re-draws the moment it changes.
 *
 * Screens write their words in English and pass them through t(); the
 * English is the key into STRINGS (src/lib/strings.ts). A sentence with no
 * translation yet shows in English rather than not at all. Names, schools,
 * numbers and whatever the office wrote are never translated.
 */
export type Lang = "bn" | "hi" | "ur" | "en";
export const LANGS: Lang[] = ["bn", "hi", "ur", "en"];
export const LANG_NAME: Record<Lang, string> = { bn: "বাংলা", hi: "हिन्दी", ur: "اردو", en: "English" };

const KEY = "udaan.lang";
let current: Lang = readJson<Lang>(KEY) ?? "en";
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return current;
}

/** Was a language ever chosen on this phone? (The way in asks once.) */
export function langChosen(): boolean {
  return readJson<Lang>(KEY) != null;
}

export function setLang(l: Lang): void {
  writeJson(KEY, l);
  if (l === current) return;
  current = l;
  listeners.forEach((f) => f());
}

function subscribe(f: () => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}

/** `{name}` in the English and the translation is filled from vars. */
export function translate(en: string, lang: Lang, vars?: Record<string, string | number>): string {
  let out = (lang !== "en" && STRINGS[en]?.[lang]) || en;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

/**
 * The locale for Intl date and time formats: weekday and month names in the
 * chosen language, digits always 0–9 (nu-latn) so a time or a date reads the
 * same on every screen and in every language.
 */
export function dateLocale(lang: Lang = current): string {
  return lang === "en" ? "en-GB" : `${lang}-IN-u-nu-latn`;
}

/** t("Sign out") — the screen's words in the chosen language. */
export function useT() {
  const lang = useLang();
  return useCallback((en: string, vars?: Record<string, string | number>) => translate(en, lang, vars), [lang]);
}
