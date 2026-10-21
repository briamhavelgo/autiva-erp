# Autiva Product UI

## 1. Direction

Autiva uses a restrained operational interface for dealership work. Fiscal screens favor legibility, traceable status and explicit consequences over decoration.

## 2. Tokens

- Colors come from `packages/ui/src/theme.css`: `background`, `foreground`, `muted`, `border`, `brand`, `success`, `warning`, `info` and `destructive`.
- Typography uses the application font stack and the existing Tailwind type scale. Fiscal identifiers use the mono utility where alignment helps verification.
- Spacing follows the existing 4 px Tailwind scale. Page sections use `space-y-6`; form groups use `gap-2` or `gap-4`.
- Surfaces use the shared border, background and radius tokens. Shadows remain limited to printable document previews.

## 3. Layout

- Dashboard pages use `PageHeader` followed by vertically spaced sections.
- Forms use one column on mobile and two columns from `md` where labels remain readable.
- Status rows wrap. Tables and long fiscal identifiers must not create horizontal page overflow.
- The ERP shell owns scrolling; nested content preserves `min-h-0` where it participates in flex layout.

## 4. Interaction and accessibility

- Every input has a visible `Label` or `HelpLabel` and a stable `htmlFor` relationship.
- Destructive or fiscal finalization actions use an explicit dialog and describe the accounting consequence.
- Pending actions disable their submit control and state the active operation.
- Status never depends on color alone; `Badge` text names the state.
- Keyboard focus uses the shared component focus ring. No decorative motion is added to operational screens.

## 5. Primitives

- `PageHeader`: page title and concise operational description.
- `Card` / `CardContent`: one coherent configuration or workflow section.
- `Input`, `Label`, `HelpLabel`, `Checkbox`, `Select`: shared form controls with default, focus, disabled and invalid states.
- `Button`: primary save action; outline for secondary/retry; destructive for revocation.
- `Badge`: success, warning, info, destructive and secondary fiscal states.
- `FormDialog` / `ConfirmDialog`: creation and irreversible state changes.
- `DataTable`: searchable operational lists; server pagination for large fiscal histories.

## 6. Responsive behavior

- Required coverage: 390 px mobile, 768 px tablet and 1440 px desktop.
- Configuration cards stack on mobile. Action rows wrap and keep each control at least 40 px high.
- Operational `DataTable` lists render as stacked cards below 768 px; secondary columns are hidden with `hideOnMobile`. Printable documents preserve Letter proportions and may expose a horizontal detail scroller on small screens outside print mode.

## 7. Accepted debt

- The ERP retains the current shared Tailwind and shadcn-derived component layer. This document codifies that system and does not introduce a visual redesign.
