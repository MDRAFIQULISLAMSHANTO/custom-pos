# Stage 1: Palette and Design Tokens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the all-black primary with one standard blue accent, fold `info` into it, retire `brand` purple from the UI, and make every screen follow that one palette. The owner then reviews sample screens before stages 2-6.

**Architecture:** Tokens live only in `src/app/globals.css` (`:root` values, exposed to Tailwind through `@theme inline`). Components switch from `bg-foreground` selection fills to `bg-primary`. A unit test reads the CSS and scans the source, so a later stage cannot quietly drift off the palette.

**Tech Stack:** Next.js 16, Tailwind CSS v4 (no config file), shadcn/ui (`radix-nova`), Vitest (`unit` project), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-pos-redesign-design.md` (section "Visual system").

This is plan 1 of 6. Stages 2-6 (counter, launcher and shell, remaining screens, accounting, demo-data manager) each get their own plan after the owner reviews this stage.

## Global Constraints

- Accent `--primary` `#0B63CE`; `--primary-hover` `#0952AB`; `--primary-soft` `#E7F0FC`. White on `#0B63CE` must be at least 4.5:1.
- `--info` = `#0B63CE`, `--info-soft` = `#E7F0FC`, `--info-text` = `#0952AB` (info merges into the accent).
- Neutrals and success, warning, danger values: unchanged from current `globals.css`.
- `brand` (`#6647f0`) is used only by `src/components/app/brand-mark.tsx` (the logo).
- No raw hex in `src/app/**` or `src/components/app/**`, except `src/app/layout.tsx` (`themeColor` meta).
- Print routes (`src/app/print/**`) stay black on white: no `primary`, `info` or `brand` classes there.
- No gradients. No new dependencies. All UI text through i18n (no copy changes in this stage).
- `src/components/ui/**` is vendored, but `button.tsx` and `badge.tsx` are already project-styled and may be edited for tokens only.
- The database is the hosted Supabase project; e2e runs create test rows there (demo project, acceptable).

## Review Focus

1. **Focus ring on an accent button.** The ring and the button are the same blue. The outline must sit outside the button (`outline-offset: 2px`) so keyboard focus stays visible. Pinned in Task 2 (CSS assertion).
2. **Print output picks up the accent.** A receipt or invoice printed in blue on a thermal printer reads poorly. Pinned in Task 1 (scan of `src/app/print/**`).
3. **"Info" status pill looks like a button.** Info pills and primary buttons are now the same blue. Pills keep the soft fill and accent-text color, never the solid fill. Pinned in Task 3 (scan: no `bg-info` solid fill in `src/app/**`, `src/components/app/**`).
4. **Selected chip vs disabled chip.** A disabled solid-accent control at 50% opacity must not read as selected. Checked in the Task 4 screenshots (payment-method chips on `/sell`).
5. **360px phone.** The new active-tab fill must not add width or cause horizontal scroll. Pinned by the existing `noHorizontalScroll(page)` e2e checks in Task 4.

---

### Task 0: Put the project under git

The folder is not a git repository, and CLAUDE.md requires a commit per phase. **Ask the owner before running this.**

**Files:** none (repository metadata only)

- [ ] **Step 1: Initialise and commit the current state as a baseline**

```bash
git init
git add -A
git commit -m "chore: baseline before redesign"
```

Expected: commit created. Run `git status` and check that `.env.local` is **not** listed (it is gitignored by `.env*`).

---

### Task 1: Palette guard test (failing)

**Files:**
- Create: `src/lib/design-tokens.test.ts`

**Interfaces:**
- Produces: the test file later tasks must turn green. No runtime code.

- [ ] **Step 1: Write the failing test**

Helpers inside the test file: `cssVar(name): string` reads `:root` from `src/app/globals.css` (regex over the file; return the value lowercased). `contrast(hexA, hexB): number` is the WCAG relative-luminance ratio. `sourceFiles(dir): string[]` recursively lists `.ts`/`.tsx` under a directory.

```ts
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
  it("white text on the accent passes AA", () => {
    expect(contrast("#ffffff", cssVar("--primary"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(cssVar("--info-text"), cssVar("--info-soft"))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("source follows the palette", () => {
  const app = [...sourceFiles("src/app"), ...sourceFiles("src/components/app")];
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
```

Normalise path separators to `/` before `endsWith` (Windows).

- [ ] **Step 2: Run it and check it fails**

Run: `npx vitest run --project unit src/lib/design-tokens.test.ts`
Expected: FAIL. `--primary` is `#202020`, `--primary-hover` is missing, `bg-foreground` is found in `app-shell.tsx`, `filters.tsx`, `tabs.tsx`, `needs-attention.tsx`, and raw hex in `label-sheet.tsx`. If the print-route assertion already passes, keep it: it is a guard.

- [ ] **Step 3: Commit**

```bash
git add src/lib/design-tokens.test.ts
git commit -m "test: palette guard for stage 1 redesign"
```

---

### Task 2: Tokens and DESIGN.md §1

**Files:**
- Modify: `src/app/globals.css` (`@theme inline` block and `:root`)
- Modify: `DESIGN.md` §1 (Color)

**Interfaces:**
- Produces Tailwind utilities: `bg-primary`, `bg-primary-hover`, `bg-primary-soft`, `text-primary`, `border-primary`, `ring-primary` (`--color-primary-hover`, `--color-primary-soft` added to `@theme inline`). Task 3 uses them.

- [ ] **Step 1: Change `:root` values**

`--primary`, `--ring`, `--sidebar-primary`, `--sidebar-ring` → `#0b63ce`. Add `--primary-hover: #0952ab` and `--primary-soft: #e7f0fc`. `--info` / `--info-soft` / `--info-text` → the values in Global Constraints. Keep `--brand*` (the logo still uses them). `--sidebar-accent` → `#e7f0fc`. Do not touch neutrals or success, warning, danger.

- [ ] **Step 2: Expose the new tokens and fix the focus outline**

In `@theme inline` add `--color-primary-hover: var(--primary-hover);` and `--color-primary-soft: var(--primary-soft);`. In `@layer base`, `:focus-visible` uses `outline: 2px solid var(--ring); outline-offset: 2px;` (Review Focus 1).

- [ ] **Step 3: Add the focus-ring assertion to the test**

```ts
it("draws focus outside the control", () => {
  expect(css).toMatch(/:focus-visible\s*{[^}]*outline:\s*2px solid var\(--ring\)[^}]*outline-offset:\s*2px/);
});
```

- [ ] **Step 4: Rewrite DESIGN.md §1**

Replace the "Rules" list. The primary action is `--primary` (`#0B63CE`) with white text. `info` is the accent family. `brand` purple appears only in the logo. Add `--primary`, `--primary-hover`, `--primary-soft` rows to a new "Accent" table. Change the `--foreground` row's "Use" to "Primary text" (no longer a button fill). Keep "no gradients", "no pure #000", and "never color alone".

- [ ] **Step 5: Run the palette tests**

Run: `npx vitest run --project unit src/lib/design-tokens.test.ts -t "palette|focus"`
Expected: the `palette` describe and the focus test PASS. `source follows the palette` still FAILS (Task 3).

- [ ] **Step 6: Commit**

```bash
git add src/app/globals.css DESIGN.md src/lib/design-tokens.test.ts
git commit -m "feat(design): blue accent tokens, info folded into accent"
```

---

### Task 3: Components follow the accent, and DESIGN.md §5–§10

**Files:**
- Modify: `src/components/ui/button.tsx` (variant classes only)
- Modify: `src/components/ui/badge.tsx` (variant classes only)
- Modify: `src/components/app/app-shell.tsx:50,74,135,234`
- Modify: `src/components/app/filters.tsx:162`
- Modify: `src/components/app/tabs.tsx:62,129`
- Modify: `src/components/app/needs-attention.tsx:35`
- Modify: `src/app/(app)/sell/quick-picks.tsx:71`
- Modify: `src/app/(app)/products/labels/label-sheet.tsx:94`
- Modify: every file using `variant="brand"` on `Badge` (find with `grep -rn 'variant="brand"' src`)
- Modify: `DESIGN.md` §5 (active tile, tabs, chips), §6, §7, §10

**Interfaces:**
- Consumes: the utilities from Task 2.
- Produces: the selected/active convention later stages follow. **Solid `bg-primary text-primary-foreground` means "the one in force"** (active rail tile, active bottom tab, chosen chip). `border-primary` is the TabBar underline. `bg-primary-soft text-info-text` is the soft selected state.

- [ ] **Step 1: Button and badge**

In `button.tsx`: `default` → `bg-primary text-primary-foreground hover:bg-primary-hover`. `secondary` hover → `hover:bg-input/60` (removes the raw `#e2e2e2`). `link` stays `text-info-text`. In `badge.tsx`: delete the `brand` variant, and change its call sites to `info`.

- [ ] **Step 2: Selected fills**

Replace each `bg-foreground … text-background` selected or active fill with `bg-primary text-primary-foreground` (and matching `hover:`):
- `app-shell.tsx` lines 50, 74 and 234
- `filters.tsx:162`
- `tabs.tsx:129`

Change the `tabs.tsx:62` underline to `border-primary text-foreground`. On `app-shell.tsx:135` (avatar) and `needs-attention.tsx:35` (count dot), use `bg-primary-soft text-info-text`. Change `quick-picks.tsx:71` to `border-primary/40 bg-primary-soft`. Change `label-sheet.tsx:94` from `border-[#d4d4d4]` to `border-input`.

- [ ] **Step 3: Run the guard**

Run: `npx vitest run --project unit src/lib/design-tokens.test.ts`
Expected: all PASS.

- [ ] **Step 4: Update DESIGN.md**

- **§5:** the active tile, the TabBar underline and the ChoiceChips chosen state use `--primary`, not `--foreground`. The Segmented selected option stays white on the `--muted` track.
- **§7:** status pills: `info` pills (Sent, In progress) use `--primary-soft` / `--info-text`.
- **§10:** "Keep one primary (dark) button per screen area" becomes "one primary (blue) button per screen area". Add: "Solid blue means the one in force; soft blue means selected; never a solid blue pill."

- [ ] **Step 5: Commit**

```bash
git add src DESIGN.md
git commit -m "feat(design): components use the blue accent for selection and actions"
```

---

### Task 4: Verify, and send the owner sample screens

**Files:** none changed unless a check fails (fix it in the file the failure names).

- [ ] **Step 1: Static checks**

Run: `npm run typecheck; npm run lint; npm run test`
Expected: all three exit 0.

- [ ] **Step 2: End-to-end**

Run: `npm run test:e2e`
Expected: all tests pass in both `phone-360` and `tablet-10in`, including every `noHorizontalScroll` check (Review Focus 5). No e2e asserts colors today, so any failure points to a real layout break.

- [ ] **Step 3: Capture the sample screens**

With `npm run dev` running, sign in as `sonapur.admin@moonstar.test` / `Admin@1234`. Take screenshots at 360×800 and 1280×800 of:
- `/dashboard`
- `/sell`, with one item in the cart and the payment chips visible (Review Focus 4)
- `/stock`
- `/print/receipt/<any sale id>` (Review Focus 2: must be black on white)

Save them under the session scratchpad. Send them to the owner with `SendUserFile`.

- [ ] **Step 4: Owner review gate**

Stop. Ask the owner to approve the palette on the screenshots. Stage 2 (counter and payment step) does not start until they do.

- [ ] **Step 5: Commit any fixes from Steps 1–2**

```bash
git add -A
git commit -m "stage 1: palette and design tokens"
```
