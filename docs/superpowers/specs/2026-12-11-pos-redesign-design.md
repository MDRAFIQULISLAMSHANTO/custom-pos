# Moon Star's POS: redesign, accounting views, demo-data manager

Date: 2026-12-11. Status: approved 11 Dec 2026, with the owner's palette change. Size: project (staged).

## Intent and why

The client (a depot and four sub-dealer shops in Bangladesh) needs a system everyone, from counter staff to the depot owner, can use daily without training. The app is functionally complete (36 screens, 12 migrations, 92 e2e tests) but its look and structure are a plain list-of-pages. The owner wants an Odoo-POS-grade experience: fast counter, clear navigation, readable money. They also want to see the system with rich data, and to add, remove and reset that data from Settings.

Why now: the owner is about to show it to the client. First impression and daily ease matter most.

## Goals

1. New visual system (tokens, type, components), applied to every screen, mobile first (360px), tablet and desktop.
2. Odoo-style structure: app launcher home, role-aware apps, and an Odoo-POS-style counter (product grid, order lines, numpad, full-screen payment step).
3. A simple Accounting app (views over existing data) in plain words: journals by payment method, partner ledgers (dues), day book, profit and loss, cash and bank position.
4. Richer demo data and a Settings "Demo data" manager: add, remove, reset. Never touches real data.
5. All client requirements stay intact: depot and sub-dealer hierarchy, own-business vs partnership rules, expiry lock, permanent vs flying customers, incentives, stock-only selling, no sale at 0 stock, payment methods, Bangla-ready i18n.

## Non-goals

- No real double-entry accounting (no chart of accounts or journal entries). Terms are borrowed from accounting; the books are not.
- No change to money or stock logic (integer paisa, `stock_movements`, RPC-in-transaction, RLS, audit).
- No new dependencies unless a screen demands one (ask first, per CLAUDE.md).
- Dark theme, Bangla translations (stay English now), offline mode: out of scope.

## Anti-goals (a failure even if it works)

- Accounting jargon a shopkeeper cannot read (say "Money in", not "Credit").
- Counter slower than today: any sale must take no more taps than now.
- Demo reset that deletes real shop data, or a reset available to staff.
- Broken e2e tests left red.

## Constraints

- CLAUDE.md rules 1-10 hold. Rule 7: all text via i18n. Rule 9: 360px, one-handed counter. `src/components/ui/**` stays vendored.
- `DESIGN.md` is the source of truth for visuals. This project rewrites it first (owner's decision), then follows the new version exactly.
- Never edit applied migrations; add new ones. Run `npm run db:types` after.
- Database: hosted Supabase (project rijqoutninqhnlevtbty). Migrations and seeds applied with a script over the session pooler, not the Supabase CLI (not installed). Migration application to the hosted DB needs the owner's yes each time.
- Demo users have known passwords (`Admin@1234`); acceptable for demo only.

## Approaches considered

- **A. Reskin and restructure only.** Safest, leaves accounting as is.
- **B. A plus a simple accounting layer, read-only views over existing tables.** Chosen by the owner.
- **C. Rebuild on real double-entry.** Rewrites every money function and test; no counter user needs it. Rejected.

## Design

### Visual system (rewrite DESIGN.md first)

Owner's decision (11 Dec): one simple, standard accent color, and every screen follows one fixed palette, with no one-off colors.

Palette (my call on exact values, within that decision):

| Role | Token | Value | Use |
| --- | --- | --- | --- |
| Accent | `--primary` | `#0B63CE` | Primary buttons, active nav, selected chip, focus ring, links. White text on it passes AA (5.4:1) |
| Accent hover | `--primary-hover` | `#0952AB` | Hover and pressed |
| Accent soft | `--primary-soft` | `#E7F0FC` | Selected row, active tab fill |
| Neutrals | unchanged | see current DESIGN.md | Canvas, surface, band, text, borders |
| Success | unchanged | `#00c07a` / `#e6f9f1` / `#00744a` | Paid, in stock, cash matches |
| Warning | unchanged | `#f59e0b` / `#fff6e5` / `#8a5300` | Low stock, expiring, grace |
| Danger | unchanged | `#e5484d` / `#fdecec` / `#c4272d` | Errors, owed money, out of stock, expired |

`info` merges into the accent (same blue family). `brand` purple is retired from the UI and kept only in the logo. No gradients; no raw hex in components. State colors (success, warning, danger) stay as defined. Larger touch targets (min 44px, counter keys 56px). One font pair retained (Plus Jakarta Sans display, Inter body, Noto Sans Bengali). Odoo-like cards, list rows with status pills, sticky action bars on mobile. Exact tokens decided in the DESIGN.md step and shown to the owner before screens are rebuilt.

### Navigation

- Home = app launcher: tiles for Sell, Stock, Purchases, Customers, Accounting, Reports, Settings, filtered by role and shop type through `src/lib/nav.ts` (single source, no inline gating).
- Phone: bottom tabs per role (as today), launcher for the rest. Tablet and desktop: slim sidebar plus top bar with shop name, expiry countdown, user menu.

### Counter (Sell)

Product grid with category chips and barcode scan field; order panel with lines, quantity stepper, customer picker (permanent or flying), incentive line, retail or wholesale toggle (wholesale needs the approval PIN, already built); numpad; Pay button opens a full-screen payment step: split across journals (cash, bKash, Nagad, Rocket, bank), change due, "put on due" for permanent customers. Same RPCs as today. 0-stock items disabled.

### Accounting app (views and read RPCs over existing tables)

| Screen | Plain-word title | Source |
| --- | --- | --- |
| Journals | Cash and wallets (cash, bKash, Nagad, Rocket, bank): money in, money out, balance | existing payments and cash tables |
| Partner ledger | Who owes whom: customers owe the shop; shop owes the depot | existing dues and ledger |
| Day book | Everything that happened in money today | sales, payments, expenses, purchases |
| Profit and loss | What we earned and spent this month | existing reports |
| Cash and bank position | Where the money is right now | journals |

Exact table and RPC names are the builder's to confirm from the schema.

### Demo data manager (Settings, depot admin only)

New migration adds admin-gated RPCs: `demo_seed()` adds a rich, tagged demo set, `demo_remove()` removes only rows tagged demo, `demo_reset()` removes then re-adds. Rows are tagged (for example a `is_demo` flag or a demo batch id) so real data is never matched. Every call writes `audit_log`. Seed grows to roughly 60 products across categories, 25 customers, 30 days of sales, purchases, returns, damaged stock, dues, and several payment methods.

### Staging (each stage shippable, tests green before the next)

1. DESIGN.md rewrite, tokens, base components. Owner reviews a sample screen.
2. Counter and payment step.
3. Launcher, navigation, shell.
4. Remaining screens (stock, products, purchases, invoices, customers, suppliers, returns, damaged, expenses, cash, reports, shops, staff, settings, login, locked, print routes).
5. Accounting app.
6. Demo-data manager and larger seed.

## Left to the builder

Exact tokens and accent color, component names, table and RPC names for the accounting views, tag mechanism for demo rows, e2e selector updates, copy text (English, via i18n).

## My calls to check

- Accent is blue `#0B63CE`; `info` merged into it; `brand` purple retired from the UI.
- Home becomes a launcher with tiles.
- Demo data is tagged, not truncated.
- Staged delivery, with owner review after stage 1.
