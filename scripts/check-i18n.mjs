// Fails when a text the plugin shows has no translation in one of the languages.
// The texts: the first string of every t("…") and tn(n, "…", …) call, the errors main.py
// raises, and messages.json (what the agent writes).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../", import.meta.url).pathname;
const locales = join(root, "src/locales");
const langs = ["de", "es", "fr", "it", "pt-BR"];

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "locales" ? [] : files(p);
    return /\.tsx?$/.test(n) && n !== "i18n.ts" ? [p] : [];
  });
}

const str = String.raw`'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"`;
const call = new RegExp(String.raw`(?<![\w.])(?:t\(\s*|tn\([^,()]*(?:\([^()]*\))?[^,()]*,\s*)(?:${str})`, "g");
const keys = new Set(JSON.parse(readFileSync(join(locales, "messages.json"), "utf8")));
for (const f of files(join(root, "src"))) {
  for (const m of readFileSync(f, "utf8").matchAll(call)) keys.add((m[1] ?? m[2]).replace(/\\(['"\\])/g, "$1"));
}
for (const m of readFileSync(join(root, "main.py"), "utf8").matchAll(/ValueError\("([^"]+)"\)/g)) keys.add(m[1]);

const missing = [];
for (const lang of langs) {
  const catalog = JSON.parse(readFileSync(join(locales, `${lang}.json`), "utf8"));
  for (const k of keys) if (/[A-Za-z]/.test(k) && !(k in catalog)) missing.push(`${lang}: ${JSON.stringify(k)}`);
}
if (missing.length) {
  console.error(`Not translated (add them to src/locales):\n${missing.join("\n")}`);
  process.exit(1);
}
console.log(`i18n: ${keys.size} texts in ${langs.length + 1} languages`);
