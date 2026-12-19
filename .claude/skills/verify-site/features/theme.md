# Theme toggle

The sun and moon button in the sidebar switches between light and dark themes. The choice is stored and survives a reload.

## Sub-features

- `theme-toggle` switches the `<html>` class between `light` and `dark` in one click.
- `theme-persist` keeps the chosen theme after a reload.

## How to get to it (user POV)

- Choose the sun or moon button under the sidebar nav.

## Driving it with drive.cjs

Preconditions: server healthy. The browser emulates `prefers-color-scheme: light` with empty storage, which is a first visit on a light-mode device.

- **Toggle.** Run `node drive.cjs theme`. After `networkidle` it clicks `aside nav button` once. The `<html>` class goes from `light` to `dark` and `localStorage.theme` is `dark`.
- **Persist.** After a reload the class is still `dark`.
- **Proof.** `observed.classBefore`, `classAfter`, `storedTheme` and `theme-dark.png`.

## Gotchas

- **Known bug (fails in the baseline).** On a first visit the first click does nothing visible: it stores `light` while the page is already light. The second click switches to dark. The toggle decides from `localStorage`, which is empty until the first click, instead of from the resolved theme.
- The button has no accessible name, so the journey selects it structurally. Adding an `aria-label` would let it use `getByRole("button", { name })`.
- Clicking before hydration is a no-op. Always wait for `networkidle`.
