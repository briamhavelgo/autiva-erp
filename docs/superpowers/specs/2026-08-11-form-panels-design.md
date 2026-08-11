# Form Panels

## Goal

Make the unused space below the vehicle and sales creation forms feel intentional without changing the dashboard layout or form behavior.

## Design

Keep the existing full-height dashboard. Wrap each form in the same visual panel already used by Configuration:

- rounded border
- `bg-card` background
- `p-6` spacing
- `shadow-sm`

Apply this only to `inventory/new/page.tsx` and `sales/new/page.tsx`. Keep `VehicleForm`, `OrderForm`, server actions, validation, and data flow unchanged.

## Verification

Run ERP typecheck and lint, then inspect the final diff for unrelated changes.
