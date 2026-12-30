import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Guards the palette in DESIGN.md §1: olive for actions, lime only on olive,
// print routes black on white. Reads the CSS and scans the source, so a later
// screen cannot quietly drift off the palette.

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
  it("uses olive for primary", () => {
    expect(cssVar("--primary")).toBe("#2f3d14");
    expect(cssVar("--primary-hover")).toBe("#252f0f");
    expect(cssVar("--primary-soft")).toBe("#eaebe7");
    expect(cssVar("--primary-foreground")).toBe("#ffffff");
    expect(cssVar("--ring")).toBe("#2f3d14");
    expect(cssVar("--sidebar-primary")).toBe("#2f3d14");
  });

  it("keeps the neutrals of the style guide", () => {
    expect(cssVar("--foreground")).toBe("#1b2409");
    expect(cssVar("--background")).toBe("#ffffff");
    expect(cssVar("--surface")).toBe("#f9f9f9");
    expect(cssVar("--border")).toBe("#ebebeb");
    expect(cssVar("--input")).toBe("#6b6b6b");
  });

  it("keeps the state colors", () => {
    expect(cssVar("--success")).toBe("#1a7544");
    expect(cssVar("--warning")).toBe("#b75310");
    expect(cssVar("--danger")).toBe("#d02533");
    expect(cssVar("--info")).toBe("#335cff");
  });

  it("draws focus outside the control", () => {
    expect(css).toMatch(/:focus-visible\s*{[^}]*outline:\s*2px solid var\(--ring\)[^}]*outline-offset:\s*2px/);
  });

  it("text passes AA on what it sits on", () => {
    expect(contrast("#ffffff", cssVar("--primary"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(cssVar("--foreground"), cssVar("--lime"))).toBeGreaterThanOrEqual(4.5);
    for (const s of ["success", "warning", "danger", "info"]) {
      expect(contrast(cssVar(`--${s}-text`), cssVar(`--${s}-soft`))).toBeGreaterThanOrEqual(4.5);
    }
    for (const t of ["--muted-foreground", "--subtle-foreground"]) {
      expect(contrast(cssVar(t), cssVar("--surface"))).toBeGreaterThanOrEqual(4.5);
    }
  });

  // Validated with the dataviz palette validator on white (adjacent CVD ΔE ≥ 18,
  // normal-vision ΔE ≥ 26). Order is part of the safety: do not reorder or swap
  // a hue without re-running it. The last hue is under 3:1, so slices stay labelled.
  it("uses the validated categorical chart order", () => {
    expect([1, 2, 3, 4, 5].map((n) => cssVar(`--chart-${n}`))).toEqual(["#4f6b1a", "#6f8dff", "#d0672a", "#8a4fbf", "#d9a514"]);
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

  // Lime is unreadable on white. It lives in the receipt panel's own classes in
  // globals.css, where the background is always olive.
  it("uses lime only through the payable panel", () => {
    const bad = app.filter((f) => /\b[a-z]+-lime\b/.test(read(f)));
    expect(bad).toEqual([]);
  });

  it("takes icons from one place", () => {
    const bad = [...app, ...sourceFiles("src/components/ui"), "src/lib/nav.ts"].filter((f) => /from "lucide-react"/.test(read(f)));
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
