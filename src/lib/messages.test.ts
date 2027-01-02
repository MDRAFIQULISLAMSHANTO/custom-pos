import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Bangla falls back to English key by key, so a missing translation never
// breaks a screen; it just shows English to a Bangla reader. The client works
// in Bangla, so every English key must have one, with the same placeholders
// ({amount}, {count, plural, …}) or the formatter drops a figure.

const dir = (locale: string) => path.join(process.cwd(), "messages", locale);
type Tree = { [k: string]: string | Tree };

function leaves(tree: Tree, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === "string" ? [[prefix + k, v] as [string, string]] : leaves(v, `${prefix}${k}.`),
  );
}

/** Argument names an ICU message uses: `{name}` or `{name, plural, …}`, not the one-word text of a plural branch. */
function args(message: string): string[] {
  return [...new Set([...message.matchAll(/(?<!(?:=\d+|one|other)\s)\{\s*(\w+)\s*[,}]/g)].map((m) => m[1]!))].sort();
}

const namespaces = fs.readdirSync(dir("en")).filter((f) => f.endsWith(".json"));

describe("Bangla catalogue", () => {
  it.each(namespaces)("%s has every English key, with the same placeholders", (file) => {
    const en = leaves(JSON.parse(fs.readFileSync(path.join(dir("en"), file), "utf8")) as Tree);
    const bnFile = path.join(dir("bn"), file);
    const bn = new Map(fs.existsSync(bnFile) ? leaves(JSON.parse(fs.readFileSync(bnFile, "utf8")) as Tree) : []);

    const missing = en.filter(([k]) => !bn.has(k)).map(([k]) => k);
    expect(missing).toEqual([]);
    const mismatched = en.filter(([k, v]) => bn.has(k) && args(bn.get(k)!).join() !== args(v).join()).map(([k]) => k);
    expect(mismatched).toEqual([]);
  });
});
