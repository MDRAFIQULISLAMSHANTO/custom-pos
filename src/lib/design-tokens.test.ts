import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Guards the palette in DESIGN.md §1: one blue accent, info folded into it,
// brand purple only in the logo, print routes black on white. Reads the CSS and
// scans the source, so a later screen cannot quietly drift off the palette.

const read = (file: string) => readFileSync(file, "utf8");
const css = read("src/app/globals.css");
const root = css.match(/:root\s*{([^}]*)}/)?.[1] ?? "";

function cssVar(name: string): string {
  const m = root.match(new RegExp(`${name}:\\s*([^;]+);`));
  return (m?.[1] ?? "").trim().toLowerCase();
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name).replaceAll("\\", "/");
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("palette", () => {
  it("uses the blue accent for primary", () => {
    expect(cssVar("--primary")).toBe("#0b63ce");
    expect(cssVar("--primary-hover")).toBe("#0952ab");
    expect(cssVar("--primary-soft")).toBe("#e7f0fc");
    expect(cssVar("--primary-foreground")).toBe("#ffffff");
  });

  it("folds info, ring and sidebar-primary into the accent", () => {
    expect(cssVar("--info")).toBe("#0b63ce");
    expect(cssVar("--info-soft")).toBe("#e7f0fc");
    expect(cssVar("--info-text")).toBe("#0952ab");
    expect(cssVar("--ring")).toBe("#0b63ce");
    expect(cssVar("--sidebar-primary")).toBe("#0b63ce");
  });

  it("keeps the state colors", () => {
    expect(cssVar("--success")).toBe("#00c07a");
    expect(cssVar("--warning")).toBe("#f59e0b");
    expect(cssVar("--danger")).toBe("#e5484d");
  });

  it("draws focus outside the control", () => {
    expect(css).toMatch(/:focus-visible\s*{[^}]*outline:\s*2px solid var\(--ring\)[^}]*outline-offset:\s*2px/);
  });

  it("white text on the accent passes AA", () => {
    expect(contrast("#ffffff", cssVar("--primary"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(cssVar("--info-text"), cssVar("--info-soft"))).toBeGreaterThanOrEqual(4.5);
  });

  // Validated with the dataviz palette validator (adjacent CVD ΔE ≥ 11.8,
  // normal-vision ΔE ≥ 20.5 on white). Order is part of the safety: do not
  // reorder or swap a hue without re-running it.
  it("uses the validated categorical chart order", () => {
    expect([1, 2, 3, 4, 5].map((n) => cssVar(`--chart-${n}`))).toEqual(["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"]);
  });
});

describe("source follows the palette", () => {
  const app = [...sourceFiles("src/app"), ...sourceFiles("src/components/app")].filter(
    (f) => !f.endsWith(".test.ts"),
  );

  it("has no raw hex outside layout.tsx", () => {
    const bad = app.filter((f) => !f.endsWith("src/app/layout.tsx") && /#[0-9a-fA-F]{6}\b/.test(read(f)));
    expect(bad).toEqual([]);
  });

  it("uses brand only in the logo", () => {
    const bad = app.filter((f) => !f.endsWith("brand-mark.tsx") && /\b[a-z]+-brand(-soft|-text)?\b/.test(read(f)));
    expect(bad).toEqual([]);
  });

  it("uses the accent, not foreground, as the selected fill", () => {
    const bad = app.filter((f) => /\bbg-foreground\b/.test(read(f)));
    expect(bad).toEqual([]);
  });

  it("never uses a solid info fill (pills stay soft)", () => {
    const bad = app.filter((f) => /\bbg-info\b(?!-)/.test(read(f)));
    expect(bad).toEqual([]);
  });

  it("keeps print routes black on white", () => {
    const bad = sourceFiles("src/app/print").filter((f) => /\b[a-z]+-(primary|info|brand)\b/.test(read(f)));
    expect(bad).toEqual([]);
  });
});
