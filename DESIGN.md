# Moon Star's Traders POS: design system

A working tool for a depot and its shops, used all day on Android tablets and phones at a shop counter. The look is a calm grayscale canvas, one standard blue accent for actions and selection, tight lists and status pills, and color otherwise used only to signal state (ok, warning, error).

Derived from an earlier marketing-site style reference (grayscale palette, pill geometry, Plus Jakarta Sans + Inter, 4px grid, flat elevation) and adapted for an app: an app-sized type scale, semantic state colors, a Bangla font, Tailwind-safe tokens and the components a POS needs.

**Theme:** light only. **Component library:** shadcn/ui (Radix primitives), restyled with the tokens below. Use only shadcn components listed in §6; add another only when a screen needs it and it fits these rules.

---

## 1. Color

All colors are CSS variables in `src/app/globals.css` and exposed to Tailwind through `@theme inline`. Use the semantic names in components, never raw hex. Every screen follows this one palette: no one-off colors. `src/lib/design-tokens.test.ts` enforces it.

### Accent

One blue, for the thing you can do and the thing that is chosen.

| Token | Value | Use |
| --- | --- | --- |
| `--primary` | `#0B63CE` | Primary buttons, active nav tile and tab, chosen chip, focus ring. White text on it is 5.4:1 |
| `--primary-hover` | `#0952AB` | Hover and pressed state of a primary control |
| `--primary-soft` | `#E7F0FC` | Soft selected state: selected row, avatar, count dot |

### Neutrals

| Token | Value | Use |
| --- | --- | --- |
| `--background` | `#ffffff` | Page canvas |
| `--surface` | `#f8f9fa` | Cards, secondary panels, table header rows |
| `--band` | `#f3f4f7` | App background behind cards on tablet, section bands |
| `--foreground` | `#202020` | Primary text |
| `--muted-foreground` | `#646464` | Secondary text, labels, nav labels |
| `--subtle-foreground` | `#838383` | Tertiary text, meta, placeholders, disabled text |
| `--border` | `#eaeaee` | Default border (cards, list rows, buttons) |
| `--input` | `#d8d8de` | Input outlines, hairlines |
| `--muted` | `#eeeeee` | Neutral chip and badge fill, hover fill |

### State colors

Each state has a strong color (icons, outlines, focus), a soft fill (pill and banner background) and a text color that passes WCAG AA on the soft fill and on white.

| State | Strong | Soft fill | Text | Use |
| --- | --- | --- | --- | --- |
| `success` | `#00c07a` | `#e6f9f1` | `#00744a` | Received, paid, cash matches, in stock |
| `warning` | `#f59e0b` | `#fff6e5` | `#8a5300` | Shortage, low stock, expiring soon, grace period, returned bucket |
| `danger` | `#e5484d` | `#fdecec` | `#c4272d` | Errors, negative differences, damaged bucket, expired, out of stock |
| `info` | `#0B63CE` | `#E7F0FC` | `#0952AB` | The accent family: links, sent/in-progress pills |

`brand` purple (`#6647f0`) survives only in the logo (`brand-mark.tsx`). It is never UI: not a button, a badge or a fill.

Rules:
- The primary action is always `--primary` (#0B63CE) with white text.
- Solid blue means "the one in force" (the active tile, the chosen chip). Soft blue means selected. A status pill is never solid blue, so it never looks like a button.
- Money that is owed or negative uses `danger` text; never color alone. Always show the sign (`−৳300`).
- Do not use pure `#000` for text or large fills.
- No gradients anywhere in the app.

## 2. Typography

| Family | Token | Use |
| --- | --- | --- |
| Plus Jakarta Sans | `--font-display` | Page titles, card titles, stat numbers, button labels. Never below 14px |
| Inter | `--font-sans` | Body, tables, forms, captions (12–16px) |
| Noto Sans Bengali | appended to both stacks | All Bangla text (the Latin fonts have no Bengali glyphs) |
| JetBrains Mono | `--font-mono` | Barcodes, bill numbers, references (TX123), uppercase meta labels |

All money and quantities use `font-variant-numeric: tabular-nums` (`.tabular-nums`), right-aligned in tables.

Tracking is tokenised, not hard-coded: `tracking-title` (-0.01em, 18px titles), `tracking-heading` (-0.02em, 20px), `tracking-display` (-0.03em, 24px and up). Body text carries `--tracking-body` (-0.01em) from the `body` rule, so it needs no class.

### App type scale

Sizes live in `src/app/globals.css` as four classes and three figure classes.
**A component never sets a heading size itself** — it picks the class. That is
the only way a scale survives contact with thirty-six screens.

| Role | Class | Family | Size / line height | Weight | Tracking |
| --- | --- | --- | --- | --- | --- |
| caption | `text-xs` | Inter | 12 / 16 | 400–500 | 0 |
| meta label | `meta-label` | Mono | 11 / 16, uppercase | 500 | 0.06em |
| field label | `field-label` | Inter | 12 / 16 | 500 | 0 |
| body-sm | `text-[13px]` | Inter | 13 / 18 | 400–500 | −0.01em |
| body | `text-sm` | Inter | 14 / 20 | 400 | −0.01em |
| card title | `text-card-title` | Jakarta | 14 / 20 | 600 | −0.01em |
| section title | `text-section-title` | Jakarta | 14 / 20 → 15 / 22 (≥768px) | 700 | −0.01em |
| page title | `text-page-title` | Jakarta | 18 / 24 → 20 / 28 (≥768px) | 700 | −0.02em |
| page description | `text-page-description` | Inter | 13 / 18, muted | 400 | −0.01em |

Figures, in three steps, and a screen earns only one of the largest:

| Role | Class | Size / line height (phone → ≥768px) |
| --- | --- | --- |
| hero | `figure-hero` | 26 / 32 → 30 / 36 |
| default | `figure-default` | 19 / 26 → 22 / 28 |
| compact | `figure-compact` | 16 / 22 |
| POS total | `pos-total` | 28 / 34, weight 800 |

Tables are 13px with 11px mono column headers and 44px rows. Lists on phones
are 13px titles over 12px meta.

**This is a dense working tool, not a marketing page.** A depot admin reads
twenty rows and four figures at once; type set two steps larger says the
screen has little to say. The counter total is the single exception, because
it is read standing up and it is the number a customer pays.

Inputs use 16px text on phones (prevents zoom on focus).

## 3. Space, size and shape

- **Base unit 4px.** Use Tailwind's default spacing scale (`p-1` = 4px, `p-4` = 16px). Do not redefine `--spacing-*`.
- **Gutters:** 16px on phones, 24px from 768px. Page content max width 1200px.
- **Gaps:** 8–12px inside a group, 16px between cards, 24–32px between sections.
- **Card padding:** 16px phone, 20–24px tablet.
- **Touch targets:** at least 44×44px. POS action buttons and the scan input are 48px tall; the Charge button is 56px.

| Element | Radius |
| --- | --- |
| Buttons, badges, chips, segmented tracks | 9999px (pill) |
| Nav tiles in the rail | 12px |
| Inputs, selects, textareas | 9px |
| Cards, list groups, table wrappers | 12px |
| Sheets, dialogs, drawers | 20px (top corners only for bottom sheets) |

## 4. Elevation and motion

- Flat first: cards are a 1px `--border` outline on white, or a `--surface` fill. No card shadows.
- Only floating layers (popover, dropdown, dialog, sheet, toast) use `--shadow-float`: `0 1px 1px -0.5px rgb(18 43 165 / 0.04), 0 3px 3px -1.5px rgb(18 43 165 / 0.04), 0 6px 6px -3px rgb(18 43 165 / 0.04), 0 12px 12px -6px rgb(18 43 165 / 0.04), 0 0 0 1px rgb(0 0 0 / 0.04)`.
- Never stack more than two surface levels.
- Motion: 150ms for hover and press, 250ms for sheets and dialogs, easing `cubic-bezier(0.33, 1, 0.68, 1)`. No looping animations except the spinner. Respect `prefers-reduced-motion`.
- Focus: 2px `info` ring with 2px offset on every focusable element.

## 5. Layout

### App shell
- **Phone (<768px):** top bar (shop name, role badge, user menu) + bottom tab bar with up to 4 role-specific tabs + "More" (opens a sheet with the remaining nav). Each tab is an icon over its label.
- **Tablet and desktop (≥768px):** an 88px left rail, content on `--band` with white cards.
- **The rail is icon over label.** Every item is a tile: an 18px icon with its
  name directly underneath at 10.5px, centred, wrapping to two lines. Read as
  a column, a row of icon-then-text reads as a list of words with a decoration
  in front of each; stacked, the icon is what the eye lands on and the label
  confirms it. It also costs 88px instead of 240px, and the content gets the
  difference — which on a 1280px tablet is a whole table column.
- **Groups are told apart by a hairline, not a heading.** At 88px a heading
  would be an abbreviation, and eight of them would cost more height than the
  links they label. The phone sheet, which has the width, still names them.
- The active tile is a `--primary` fill with white text and a
  slightly heavier icon stroke; hover is `--muted`. One solid tile at a time.
  The active bottom tab on a phone takes the same `--primary` fill behind its icon.
- **The primary action lives in the app bar, not the rail.** "Start selling"
  above a "Sell" link was the same destination twice. It is hidden on the
  selling screen itself, and on phones the bottom tab bar carries it.
- Every page: page title row (title + primary action on the right; on phones the primary action may become a full-width button below the title).

### Navigation groups
Nav lives in `src/lib/nav.ts`, in eight groups of **at most four items each**:

| Group | Heading (phone sheet) | Placement |
| --- | --- | --- |
| `home` | — | First in the rail |
| `counter` | Counter | |
| `stock` | Stock | |
| `deliveries` | Deliveries | Goods moving between depot and shop, from either side |
| `buying` | Buying | |
| `money` | Money | |
| `manage` | Manage | |
| `admin` | — | Pinned below a divider at the foot of the rail |

### Selling screen (one-handed on a phone)
- Scan input pinned at the top, always focused, 48px, with a camera button on its right.
- Cart as a list of rows: name, unit price, quantity stepper (− qty +), line total.
- Sticky bottom bar: item count, total (POS total style), and a 56px full-width Charge button within thumb reach.
- Customer picker and retail/wholesale toggle sit above the cart as compact pills.
- **Quick-add shelf** below the cart: in-stock products as 2–4 column tiles (name, price, remaining), with a filter box in its own header. The scanner is the fast path, but unbarcoded goods must not cost three taps through a dialog. Tiles already in the cart carry a blue outline on a `--primary-soft` fill; a tile at zero remaining is disabled, not hidden.
- Payment opens as a bottom sheet (phone) or right sheet (tablet).
- Tablet: cart on the left (60%), payment and summary panel on the right (40%).

### Figures and what is wrong
- **Hero stat:** at most one per screen — the figure the screen is about, in the larger `hero` size, spanning two columns of the stat grid.
- **Delta chip** beside a stat value: percent against the comparison period, `success` or `danger` by whether that direction is good *for that figure* (`goodWhen`), `muted` under half a percent. No base period means no chip; a change from zero is not a percentage.
- **Needs attention panel** (`components/app/needs-attention.tsx`) carries all urgency on a dashboard, ranked `danger` → `warning` → `info`, each row an icon in a soft disc, a title naming the amount or count, one sentence of why it matters, and a link to where it is fixed. Its footer lists the checks that passed, and is hidden entirely when none did.
- Because that panel ranks things, **stat cards on a dashboard are not tinted**. A grid half-filled with amber ranks nothing. `tone` stays for a card that is the only signal on its screen.

### Section rail
A screen with more than about five sub-views (Reports) puts them in a vertical rail (13rem, sticky) on ≥768px with the content beside it, and a single horizontally scrolling pill strip below 768px — `SectionNav` in `components/app/filters.tsx`. Its filters sit in their own `--surface` strip above the content, not loose above the page.

### Paper, not outlines

Cards are `card-surface`: white, 12px, a 1px hairline at 5% and a two-step shadow. A plain grey border on a white card against a near-white page gives no figure/ground at all, which is most of why the old screens read as unfinished. Nothing else carries a shadow — there is one elevation, and it belongs to content blocks.

### Figures

Three sizes, and a screen earns only one of the largest:
- `hero` (44px): the single figure the screen is about.
- `default` (28px): a figure that stands alone in a grid.
- `compact` (20px): a count in a row of counts.

Labels above figures are `field-label` — 13px, medium, sentence case. `meta-label` (11px mono uppercase) is for table column headers and form captions only; a screen with eleven of them is a wall of system tags.

Tone on a stat card is a **3px left edge**, never a filled card. A tinted block the size of a card reads as an error even when it is a warning.

A zero amount renders dimmed (`Money` does this). A table column of full-strength `৳0.00` makes the reader check every cell to find the one that is not zero.

### Breakdown

Figures that are parts of one total — ageing buckets, a cash position, a profit stack — go in `Breakdown` (`components/app/breakdown.tsx`): heading and total on top, then label-left amount-right rows, an optional single pill for the one thing worth acting on, and an optional footer.

Never as a row of stat cards. Parts rendered as peers claim to be headlines, and a seven-figure amount at stat size clips the card it sits in — which is exactly how the dues report shipped.

### Charts

`TrendBars` is the only chart: one bar per calendar day including zero days, a dashed halfway mark, two axis captions, and colour on the last bar alone. It renders on the server with plain elements, so it costs no client JavaScript.

`SalesChart` (`components/app/sales-chart.tsx`) is the dashboard's interactive version: one series, one axis, one bar per day (per month past 62 days), all in `--chart-1`, with the bar under the pointer or keyboard focus in `--info-text`. Its readout sits **above** the plot (never a floating tooltip over the bars), so a phone gets it by tapping. The chart is one tab stop; the arrow keys walk the bars; a hidden table carries every figure for screen readers.

`RankBars` (`components/app/rank-bars.tsx`) is a ranked list — sales by shop, top products — with a thin `--chart-1` bar on a `--band` track under each row. Every row prints its own figure and is a link to the screen behind it.

The chart palette `--chart-1` … `--chart-5` is blue, orange, aqua, yellow, magenta (`#257de0 #f47230 #00b894 #f2a600 #ee7fac`), validated for colour-blind separation in this order — do not reorder or swap a hue without re-running the validator (`design-tokens.test.ts` pins it). Four of the five are under 3:1 on white, so a chart using them always labels its parts. A category keeps its colour whatever the period holds: payment methods are always passed in the same fixed order, zeros included.

The scale's ceiling is `niceMax` — the next round number — never the tallest bar's own amount, which is a data point pretending to be a scale. Fewer than three periods is not a trend and draws nothing.

`SplitBar` is for one total split by where it sits: a stacked proportion bar over a legend, using `--chart-1` … `--chart-5`. The bar answers "mostly bank or mostly drawer?" without reading a figure; the legend answers "how much". Every slice is labelled — colour is never the only carrier.

`HeroTrend` combines the two things a day starts with: the headline figure with its delta, and the month of days behind it, over a divided footer of up to three related figures.

### Dashboard

The admin dashboard reads top to bottom as: greeting → **Quick actions** (a horizontally scrolling row; dialogs open in place, the rest are links; one solid button, the rest outline) → the filter strip (period, and for the depot, shop; the URL carries it) → **Key figures** (six linked `StatCard`s, each against the previous period of equal length) → sales chart beside Needs attention → three cards (sales by shop or payment methods, top products, …) → shops at a glance (busiest eight, with an in-row action) → lists. Every figure opens the screen behind it.

### Filter strip

Filters for the view on screen sit together in a `Toolbar` (`components/app/card-section.tsx`): one `--surface` strip with a 12px-radius border directly under the title, controls aligned to the baseline on the left, and the row count right-aligned in muted tabular figures. Loose selects and a bare search box floating over the page is what made these screens read as cluttered.

A tab strip is not a filter: it switches which view you are on, so it stays **above** the Toolbar, full-bleed and horizontally scrollable on a phone. Only the current view's filters go inside the strip. A screen with no filters gets no strip — a bordered box holding nothing but a row count is chrome for its own sake, so the count goes out on its own, right-aligned above the table.

### Tabs, segments and chips

Three controls that were all shipping as the same detached outline pill, whose
selected state was a grey fill one shade off its own hover fill. Nothing
announced where you were. They are now told apart by what they *do*
(`components/app/tabs.tsx`):

- **`TabBar`** — switches which **view** you are on: a different set of rows,
  a different page of the same subject (Depot products / Our products, invoice
  status, the tabs on a shop). One line of 13px labels over a hairline, the
  current one carrying a 2px underline in `--primary` and full-strength
  text. Optional count pill per tab, so "Shortage 15" is answerable without
  opening it. Full-bleed and scrolling on a phone, inside the gutter from
  768px. It sits above the filter strip and never inside it.
- **`Segmented`** — picks a **value** from two or three fixed options: retail
  or wholesale, daily / monthly / yearly, cash or due. A recessed `--muted`
  track with the chosen option lifted out of it in white, 9999px, 36px tall.
  It reads as one control, which is what it is.
- **`ChoiceChips`** — the same job when the options are too many or too
  variable in length to share a track (payment methods run to five, and they
  are translated). Outline pills that wrap, the chosen one taking the solid
  `--primary` fill the rest of the app uses for "this is the one in force".

Never use a `Button` row, a bare `ToggleGroup`, or a `Select` for any of the
three.

### Facts strip

A document (an invoice, a sale, a purchase, a return, a product's stock) opens with `Facts` (`components/app/card-section.tsx`): a labelled `<dl>` in a card above the detail, 2 columns on a phone and 2/3/4 on a tablet following the number of items. Each fact is a `meta-label` over a semibold value.

Figures belong here, not in the page description. Three balances run together into a sentence read as prose; the same three as facts read as figures.

### Lists and tables
- Phones: lists of `Item` rows (title, meta line, right-aligned amount), no horizontal scroll.
- Tablets: `Table` inside a 12px-radius bordered wrapper; header row on `--surface`, 12px meta-label style.
- Empty states use `Empty` with one sentence and one action.
- **Loading says so.** Every screen here is live money and stock read per user, so a navigation waits on the database. `src/app/(app)/loading.tsx` holds the content region with a skeleton while it does; the chrome never flickers, because it lives in the layout.

## 6. Components (shadcn/ui)

| Need | shadcn component | Notes |
| --- | --- | --- |
| Actions | Button, Button Group | Variants: `default` (blue `--primary` pill, `--primary-hover` on hover), `outline` (1px border pill), `ghost`, `secondary` (`--muted` fill), `destructive` (danger fill). Sizes `sm` 36px, `default` 44px, `lg` 48px, `xl` 56px |
| Forms | Field, Label, Input, Input Group, Textarea, Native Select, Select, Checkbox, Switch, Radio Group | Errors show below the field in `danger` text with an icon |
| PIN entry | Input OTP | 6 boxes, numeric keyboard (`inputMode="numeric"`) |
| Search pickers | Command, Combobox, Popover | Customer by phone, product by name or barcode |
| View switch | `TabBar` (`components/app/tabs.tsx`) | Which view a screen is showing. Never for a value |
| Choices | `Segmented` (2–3 fixed options), `ChoiceChips` (many, wrapping) | Retail/wholesale, period, payment methods |
| Overlays | Dialog, Alert Dialog, Sheet, Drawer | Alert Dialog for anything that cannot be undone, and for anything that shuts other people out of their work |

### Confirming a consequence

"Are you sure?" never told anyone what they were sure about. When an action
changes what other people can do — pausing a shop, locking it, closing it —
the Alert Dialog carries a two-column `Now / After` table: one row per thing
that changes, left what is true now, right what will be true after, the right
side in `warning` text where it takes something away. State the dates and the
figures outright (`Expires 13 Apr 2028`), never "this may affect your
subscription". `PauseSubscription` in `app/(app)/shops/shop-forms.tsx` is the
reference.
| Feedback | Alert, Sonner (toast), Badge, Spinner, Skeleton, Progress, Empty | Badge = status pill (§7); ranked alerts use Needs attention (§5) |
| Data | Table, Card, Item, Separator, Tabs, Pagination | |
| Navigation | Sidebar, Dropdown Menu, Breadcrumb, Tooltip | |
| Dates | native `<input type="date">` styled as Input | Business dates are Asia/Dhaka |

## 7. Status pills

Badge, pill-shaped, 12px weight 600, padding 2px 10px, soft fill + state text color.

| Status | State |
| --- | --- |
| Invoice sent, In transit, Open | info (`--primary-soft` fill, `--info-text` text) |
| Received, Paid, Matched, Active | success |
| Received with shortage, Low stock, Expiring soon, Read-only (grace), Returned | warning |
| Damaged, Expired, Revoked, Out of stock, Difference | danger |
| Draft, Closed, Neutral | muted (`--muted` fill, `--muted-foreground` text) |
| Role (Depot admin, Shop admin, Staff), Gift (incentive line) | info |

## 8. Money and numbers

- Display money with `formatBDT()`: `৳` prefix, lakh grouping, two decimals (`৳1,00,000.00`).
- Stat cards use `formatBDTCompact()`, which drops `.00` on whole taka (`৳1,00,000`) so six- and seven-figure amounts fit a two-up card grid at 360px. It keeps paisa when there are any.
- Quantities are whole pieces, tabular, no decimals.
- Negative amounts: `−৳300.00` in `danger` text.

## 9. Print

- **Receipt:** 80mm thermal, `@page { size: 80mm auto; margin: 0 }`, 72mm printable width, Inter 12px, mono for bill number, no colors. Thermal paper has no greys, so rank by size and weight, and separate with hairline rules rather than rows of dashes. In order: centred shop block → rule → bill number (mono) and time → served by, customer → rule → item lines (name and amount on one row, `qty × unit` beneath in 11px) → heavy rule → **Total** at 18px extra-bold with the item count under it → rule → one row per payment, then cash received and change → heavy rule → balance due (baki) whenever the sale went on credit → rule → thanks.
- **Reports, invoices, ledgers:** A4 portrait, 15mm margins, black on white, header with shop name, period and print time (Asia/Dhaka). Tables are ruled horizontally only — 0.75pt under the header row and above the totals row, 0.5pt at 30% between rows. No vertical rules and no outer box: a full grid reads as a form to fill in.
- **Barcode labels:** grid of labels at the chosen size; product name (Inter 9–10px), price, barcode.
- Hide app chrome in print (`print:hidden`).

## 10. Do and don't

**Do**
- Keep one primary (blue) button per screen area.
- Solid blue means the one in force; soft blue means selected. Never a solid blue pill.
- Show state with an icon and text, not color alone.
- Keep the scan input focused on the selling screen after every action.
- Use pills for every button, chip and badge.

**Don't**
- Don't use brand violet anywhere but the logo.
- Don't use `--foreground` as a fill: it is text.
- Don't add gradients, glows or decorative animations.
- Don't use Plus Jakarta Sans below 14px.
- Don't use letter spacing wider than 0 except on uppercase mono meta labels.
- Don't hard-code text; every string goes through i18n.
