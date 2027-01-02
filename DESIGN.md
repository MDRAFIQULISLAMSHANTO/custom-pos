# Faiyaz: design system

The look of the POS for Moon Star's Traders and its shops, taken from the supplied Faiyaz prototype and Figma style guide. A tool used all day on tablets and phones at a counter: white paper, one deep olive for what you can do and what is chosen, one lime button that means "take the money", and colour otherwise only for state.

**Names.** *Faiyaz* is the product (sign-in, sidebar, printed logo; `common.appName`). *Moon Star's Traders* is the business that uses it (`common.businessName`, document headings, the depot's own name). Do not swap them.

`src/lib/design-tokens.test.ts` guards the palette and the rules marked **(tested)**.

---

## 1. Colour

All colours are CSS variables in `src/app/globals.css`. Use the semantic names, never a raw hex **(tested)**.

### Olive, the one accent

| Token | Value | Use |
| --- | --- | --- |
| `--primary` | `#2F3D14` | Primary buttons, selected tab line, focus ring, switches, the payable panel. White on it is above 11:1 |
| `--primary-hover` | `#252F0F` | Hover |
| `--primary-soft` | `#EAEBE7` | Selected chip, selected row, a shelf product already on the bill |
| `--foreground` | `#1B2409` | Night: all primary text, toasts, pressed state |

### Lime, one button

| Token | Value | Use |
| --- | --- | --- |
| `--lime` / `--lime-hover` | `#B8E14A` / `#A9D23C` | The fill of `payable-action` only: **Charge** and **Complete sale** |

Lime appears only on olive, always with Night text on it, and never as text, a badge or a fill on white. Components use the `payable` and `payable-action` utilities, never a `-lime` class **(tested)**.

### Neutrals

| Token | Value | Use |
| --- | --- | --- |
| `--background`, `--card` | `#FFFFFF` | Page, cards, bars |
| `--surface` | `#F9F9F9` | Sidebar, table headings, icon boxes |
| `--muted` | `#F5F5F5` | Row hover |
| `--border`, `--band` | `#EBEBEB` | Lines, card outline, segmented track, neutral pill, disabled fill |
| `--line-strong` | `#D1D1D1` | Outline buttons, unselected chips |
| `--input` | `#6B6B6B` | Outline of anything you type in or tick (5.3:1) |
| `--muted-foreground` | `#5C5C5C` | Secondary text |
| `--subtle-foreground` | `#6B6B6B` | Placeholders, meta |

### State

Four roles per state: strong (icons), soft (fill), line (outline), text (AA on soft and on white, **tested**).

| State | Strong | Soft | Line | Text | Use |
| --- | --- | --- | --- | --- | --- |
| `success` | `#1A7544` | `#E0FAEC` | `#C2F5DA` | `#0B4627` | Paid, received, active, change to give |
| `warning` | `#B75310` | `#FFF3EB` | `#FFD9C0` | `#71330A` | Due, shortage, low stock, expiring |
| `danger` | `#D02533` | `#FFEBEC` | `#FFC0C5` | `#681219` | Errors, negative money, locked, out of stock |
| `info` | `#335CFF` | `#EBF1FF` | `#C0D5FF` | `#122368` | Sent, open, a role |

Never colour alone: a sign, a word or an icon says it too. No gradients, no dark theme.

### Charts

`--chart-1` … `--chart-5` = `#4F6B1A #6F8DFF #D0672A #8A4FBF #D9A514`, checked for colour-blind separation in this order **(tested)**. The last one is under 3:1 on white, so every part is labelled. A category keeps its colour whatever the period holds.

## 2. Type

| Face | Token | Use |
| --- | --- | --- |
| Allo 500 / 600 | `font-display`, `font-mono` | Headings, labels, buttons, nav, amounts, codes |
| Urbanist | `font-sans` | Body text |
| Noto Sans Bengali | in every stack | Bangla |
| "Taka" (Allo, ৳ only) | first in `font-sans` | So the ৳ is one drawing everywhere |

Files are in `src/app/fonts`. A component never sets a heading or figure size itself; it picks a class.

| Role | Class | Size / line (phone → from 768px) |
| --- | --- | --- |
| page title | `text-page-title` | 24/30 → 28/34 |
| section title | `text-section-title` | 18/24 → 20/26 |
| card title | `text-card-title` | 16/20 |
| page description | `text-page-description` | 14/20, secondary |
| field label | `field-label` | 14/18, 500 |
| small label | `meta-label` | 13/18, 500 |
| hero figure | `figure-hero` | 28/34 → 32/38 |
| figure | `figure-default` | 24/30 → 28/34 |
| small figure | `figure-compact` | 18/24 |
| what the customer pays | `pos-total` | 32/36 |

Body 14px, meta 12px, inputs 16px on phones (stops zoom). Sentence case everywhere; no uppercase labels. Bangla headings get taller lines, already in the classes. Money and quantities are tabular and right-aligned in tables.

## 3. Shape and space

| Element | Radius |
| --- | --- |
| Buttons, inputs, selects, chips, segments, status pills | pill |
| Cards, tables | 16px (`card-surface`) |
| Dialogs, sheets | 20px |
| PIN boxes, alerts, nav items, menus, textareas, boxes inside a card | 12px |
| Icon boxes | 10px |

- 4px grid. Page gutter 16px phone, 24–32px from tablet. 16px between cards.
- Card padding 16px phone, 24px from 768px. **Rows in an edge-to-edge list use the same side padding as the card's title** (`px-4 md:px-6`), so title and rows line up.
- Controls: 36px `sm`, 44px default, 48px `lg` and every form field, 52px+ `xl` (Charge). Nothing you tap is under 44px on a phone.
- A card is white with a 1px line and **no shadow**. Only things that float (menu, dialog, sheet, toast) take `--shadow-float`.
- Focus: olive ring. Motion: 150ms press, 250ms sheets, none with `prefers-reduced-motion`.

## 4. Icons

Import from `@/components/icons`, never from `lucide-react` **(tested)**. The file holds the prototype's own set under the familiar names, with Lucide at stroke 1.5 filling gaps. 20px in buttons, nav and inputs; 16px in dense rows. A list card or KPI puts it in a 40px box on `--surface`.

## 5. Layout

- **From 1024px:** a 272px sidebar on `--surface` (logo, Dashboard, Apps, the role's daily screens, user menu at the foot) and a 72px top bar (shop, its type, language). The open item is white with an olive bar at the window's edge. A screen that is not a daily one shows under Apps while it is open.
- **Below 1024px:** 56px top bar (menu, shop, language, avatar) and a bottom bar of four role tabs plus More. The menu opens the full grouped list.
- `src/lib/nav.ts` decides what each role sees: groups, `DAILY`, `sidebarFor`, `mobileTabsFor`. Never gate a menu item inline.
- **A page:** round back button if it has a parent, title and one-line description, actions on the right (under the title on phones), tabs, filters, content. One olive button per area.
- Full-screen moments (locked shop, error) use `CenteredPage`. The idle lock covers everything and is lifted only by the PIN or password: not by a refresh, a new tab or `/login` (`src/lib/screen-lock.ts`).
- **Sign in:** form left, olive panel with the reversed logo right; phones show the form alone. A refused sign-in clears only the PIN or password.

### Selling

- **Tablet and desktop:** the product shelf left, the bill right. Scan field on top of the bill; customer and price level in its head; lines; then the olive **payable** panel with the receipt edge, the total and the lime Charge.
- **Phone:** scan, customer, bill, shelf in one column; the payable bar is fixed at the thumb.
- The shelf is a list: name, stock, price; category chips and a filter above it. A product on the bill is soft olive; at zero left it is disabled, not hidden.
- **Payment:** methods as outline buttons with icons, cash with quick notes, promo code; the olive panel says what is left or the change, and carries Complete sale. Right sheet from 768px, bottom sheet on phones.
- The scan field takes focus back after every action.

## 6. Components (`src/components/app`)

| Need | Use |
| --- | --- |
| Block with a title | `Section`; `bodyClassName="p-0"` for a list that runs edge to edge |
| Figure | `StatCard`: icon box, label, figure, change against the last period. A long amount steps down to fit; it is never cut |
| Parts of one total | `Breakdown` or `SplitBar`, not a row of cards |
| Facts of a document | `Facts` |
| List | `DataList`: rows on phones, a table from 768px that fits 1280px without scrolling sideways. Give it `sp` for sort arrows in the header and pages of 25; `printAll` prints every row |
| A record beside its list | A side sheet opened by the address (`?product=id`), so Back closes it |
| Save in a form | `SaveButton`: never grey. Pressed too early it marks each empty required field and says what is missing |
| A date | `DateInput`: shows `2 Jan 2027`, whatever the device's own format |
| A message that stays | `Notice`: neutral, info, warning or danger, with at most one action |
| What the entries add up to | `Sums` |
| What a change does | `BeforeAfter`: now, then after |
| Add products to a document | `ItemsEditor` with `ProductSearch`: scan or type in one field, matches right below |
| Filters | `FilterBar` and `filters.tsx`: pill fields inside the top of the list's own card, with the row count under them; behind a Filters button on phones. It sits directly before its `DataList` |
| Which **view** | `TabFilter`: segmented tabs, above the filters |
| Which **value**, 2–3 fixed options | `Segmented`: white pill in a grey track |
| Which value, many options | `ChoiceChips` |
| Nothing to show | `EmptyState`: icon, one sentence, one action |
| What is wrong, ranked | `NeedsAttention` |
| Over time | `SalesChart`; ranked: `RankBars` |

Charts: one series, one axis from zero, every day drawn including empty ones, readout above the plot, a hidden table for screen readers. Fewer than three periods draws nothing. Dashboard cards are not tinted; `NeedsAttention` carries the urgency.

**Fields.** The label sits on the edge of the box. A required field has a red star in its label; the star is not read out. An error is a sentence under the field.

**Words as actions.** A quiet action beside a title or in a row ("See all", "Open ledger") is `text-action`: underlined text, no box.

**Dialogs.** Title, one line of what it does, fields, then Cancel (outline) and the action (olive) at the right; stacked full width on phones with the action first. Two short fields may share a row; **a date never shares one on a phone.** Alert dialogs name the thing ("Clear this bill?"). When an action changes what others can do, show it with `BeforeAfter`.

**Toasts** are Night with white text, at the top.

## 7. Status pills

Soft fill, state text, a dot before the word.

| Status | State |
| --- | --- |
| Received, paid, matched, active, running | success |
| Shortage, low stock, expiring, grace, paused, returned | warning |
| Locked, expired, revoked, rejected, out of stock, difference | danger |
| Sent, in transit, open, a role | info |
| Draft, closed, shop type | neutral (`--band`, no dot) |

## 8. Money

- `formatBDT()`: `৳1,00,000`, and `৳99.50` when there are paisa. Never `.00`.
- Negative: `−৳300` in `danger-text`. A balance paid ahead is the word "Advance" and the amount, not a minus. A zero in a table is dimmed.
- Quantities are whole pieces.

Records have one name everywhere (`docNo`): `INV-0044`, `PUR-0318`, `RT-0063`. Bills keep `#`.

## 9. Print

Black on white, no greys for text **(tested)**, logo `public/brand/faiyaz-receipt-logo-black.svg` at the top. `AutoPrint` waits for it before opening the print dialog.

- **Roll (80 or 58mm):** `Roll`. Logo, shop, bill number and time, who served, lines, Total large, payments and change, balance due when on credit, thanks.
- **A4:** `A4` and `A4Table`. Logo and business left, document name and print time right; horizontal rules only.
- **Labels:** name, bars, number, price at the chosen size.

## 10. Never

- Lime outside the payable panel, or white text on lime.
- A second accent, a gradient, a card shadow, a tinted card for decoration.
- A cut figure or label. Text wraps; amounts step down.
- A hard-coded string; everything goes through i18n.
