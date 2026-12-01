// Translations. The English text is the key; `{name}` are placeholders; a text with a number has
// its forms in an object ({ one, other }). Texts the agent writes in English (progress, errors)
// are matched against messages.json, the same list the desktop app and the web console use.
import de from "./locales/de.json";
import es from "./locales/es.json";
import fr from "./locales/fr.json";
import it from "./locales/it.json";
import messages from "./locales/messages.json";
import ptBR from "./locales/pt-BR.json";

type Entry = string | { one?: string; other: string };

export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "de", name: "Deutsch" },
  { code: "es", name: "Español" },
  { code: "fr", name: "Français" },
  { code: "it", name: "Italiano" },
  { code: "pt-BR", name: "Português (Brasil)" },
];

const catalogs: Record<string, Record<string, Entry>> = { de, es, fr, it, "pt-BR": ptBR } as never;
const STORE = "savesync.language";

// Steam's language names → ours.
const STEAM: Record<string, string> = {
  english: "en",
  german: "de",
  spanish: "es",
  latam: "es",
  french: "fr",
  italian: "it",
  brazilian: "pt-BR",
  portuguese: "pt-BR",
};

declare const window: { LocalizationManager?: { m_rgLocalesToUse?: string[] } } & Window;

/** The language Steam shows its own menus in; else the browser's; else English. */
export function steamLanguage(): string {
  for (const l of window.LocalizationManager?.m_rgLocalesToUse ?? []) {
    const code = STEAM[l?.toLowerCase()] ?? fromLocale(l);
    if (code) return code;
  }
  for (const l of navigator.languages ?? [navigator.language]) {
    const code = l && fromLocale(l);
    if (code) return code;
  }
  return "en";
}

function fromLocale(locale: string | undefined): string | null {
  if (!locale) return null;
  const base = locale.toLowerCase().split(/[-_]/)[0];
  if (base === "pt") return "pt-BR";
  return LANGUAGES.some((l) => l.code === base) ? base : null;
}

function stored(): string | null {
  try {
    const v = localStorage.getItem(STORE);
    return v && LANGUAGES.some((l) => l.code === v) ? v : null;
  } catch {
    return null;
  }
}

let setting: string | null = stored();
let lang: string = setting ?? steamLanguage();

export function languageSetting(): string | null {
  return setting;
}

/** null: follow Steam. */
export function setLanguage(code: string | null) {
  setting = code;
  lang = code ?? steamLanguage();
  try {
    if (code) localStorage.setItem(STORE, code);
    else localStorage.removeItem(STORE);
  } catch {
    /* not kept */
  }
}

function fill(text: string, args?: Record<string, string | number>): string {
  if (!args) return text;
  return text.replace(/\{(\w+)\}/g, (m, k) => (k in args ? String(args[k]) : m));
}

export function t(key: string, args?: Record<string, string | number>): string {
  const e = catalogs[lang]?.[key];
  return fill(typeof e === "string" ? e : (e?.other ?? key), args);
}

export function tn(n: number, one: string, other: string, args?: Record<string, string | number>): string {
  const e = catalogs[lang]?.[one];
  const isOne = lang === "fr" || lang === "pt-BR" ? n <= 1 : n === 1;
  let text: string;
  if (e && typeof e === "object") text = (isOne ? e.one : undefined) ?? e.other;
  else if (typeof e === "string") text = e;
  else text = n === 1 ? one : other;
  return fill(text, { n, ...args });
}

function match(template: string, text: string): Record<string, string> | null {
  const names: string[] = [];
  const pattern = template.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\{(\w+)\\\}/g, (_, n) => {
    names.push(n);
    return "(.+?)";
  });
  const m = new RegExp(`^${pattern}$`, "s").exec(text);
  return m ? Object.fromEntries(names.map((n, i) => [n, m[i + 1]])) : null;
}

/** A text the agent or the server wrote in English. */
export function msg(text: string | null | undefined): string {
  if (!text) return "";
  if (lang === "en") return text;
  for (const template of messages as string[]) {
    const args = match(template, text);
    if (args) return t(template, args);
  }
  return t(text);
}
