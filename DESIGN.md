# CodeShield design rules

Read this before adding or changing UI. **Reuse first:** look in the lists below before writing anything new.

## Colour
- Tokens live in `src/app/globals.css`. Components never write a raw colour (`#…`, `rgb()`, `oklch()`).
- **Never one hue inside one element.** No tinted fill with matching text, icon or border.
  - Chosen item: solid ink (`.chip[aria-pressed="true"]`).
  - Severity or result: solid fill with contrasting text.
  - Status: neutral pill with its own coloured icon.
  - Message: neutral card with a solid icon disc.
- `--primary` is for actions and the brand. `--sev-*` is only for severity.
- Severity is defined once, in `src/components/severity.ts`: order, name, icon, colour. Never map it again.
- Colour never carries meaning alone: pair it with a name or an icon.

## Accounts
- Signed-in pages live in `src/app/(app)` and each calls `requireUser()`.
- Every API route calls `requireRole(req, …)`, except health, benchmarks and the sandbox targets.
- Every data function in `src/lib/db.ts` takes the user id first. Never query without it.

## Frame
- Public pages live in `src/app/(site)` and get `SiteHeader` and `SiteFooter`; long text uses `Article`.
- Signed-in pages get the slim footer in `AppShell`.
- Failures show `ErrorScreen`, never the raw error.
- When stored data changes, update `/privacy`.

## Logo
- `Mark` in the app, `src/app/icon.svg` for the tab, files with the wordmark in `brand/`.
- White on `--color-brand`; one-colour versions are for places that cannot show it.

## Shared pieces
| Need | Use |
|---|---|
| Page heading | `PageHeader` |
| Severity / status label | `SeverityBadge`, `StatusBadge` |
| Severity split | `SeverityBar` |
| Headline numbers | `Stats` |
| Messages, empty states | `Banner`, `Toast`, `EmptyState` |
| What to do next | `NextStep` |
| Code snippet | `Code` |
| Illustration | `Art.tsx` |
| Buttons, inputs, cards, rows, badges | `.btn*`, `.input`, `.card` (rows: `card divide-y overflow-hidden`), `.chip`, `.badge` |

Add a component only when a second place needs it.

## Surfaces and light
- Dark steps: background, card, elevated, muted. Borders are translucent hairlines.
- `.card` is for real objects (editor, graph, list). Separate plain sections with space or a hairline.
- One signature light (`.blade`) and one hero (`.hero`), on the landing page (`/`) only. Signed-in pages stay calm.
- Hero type: `clamp(2.75rem, 6vw, 5.25rem)`, tracking -0.045em, second half in muted text. Page titles: 36/48px; landing sections use `.landing-title`.
- Buttons are pills; cards have 16px corners.
- `icon.svg` is a heavier, solid version of the mark for tab size.

## Charts
- Thin bars, square at the baseline, 4px rounded data end, 2px gaps. No track behind a bar scaled to a maximum.
- Say the numbers in text, so touch and colour-blind readers get them.
- Text uses text colours, never the series colour. A mark that can be explored links to the filtered list.

## Layout and type
- One container, `max-w-[100rem]`. Controls are 36px high, 44px on touch.
- Geist for the interface, JetBrains Mono (slashed zero) for code.
- One primary button per screen.

## Motion
- Arrivals use `--ease-arrive`. Animate transform and opacity.
- Motion explains a change; loops are finite. Every effect has a reduced-motion answer.

## Before you finish
Run `npm test`, `npm run typecheck`, `npm run lint`. Check both themes from 360px to 2048px in a browser.
