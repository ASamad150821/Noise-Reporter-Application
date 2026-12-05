# Bugs found by the tests

Writing the Cypress suite exposed two real bugs in the first version of the app. Both are fixed, and the tests that found them stay in the suite as regression tests.

| # | Bug | Severity | Found by | Status |
|---|---|---|---|---|
| 1 | The shared `Button` ignored its `disabled` prop, so Continue and Submit were always clickable | High: every validation gate on the form could be skipped | Cypress button-state tests (and an ESLint warning) | Fixed |
| 2 | **Back** on the noise type page did nothing | Medium: a user could not go back to the start | Cypress navigation test | Fixed |

---

## Bug 1: Buttons ignored `disabled`

**Where:** `src/components/Button.tsx`

**Steps to reproduce (original build)**

1. Open `/noise-type` without choosing a noise type.
2. Look at the **Continue** button. It is greyed out.
3. Click it anyway.

**Expected:** nothing happens until a noise type is chosen.
**Actual:** the app moved to the next page. The same happened on every other page with a gated button (noise details, your details, summary).

**Root cause:** `Button` pulls `disabled` out of its props by name so it can be used for styling:

```tsx
export function Button({ variant = 'primary', className = '', disabled, children, ...rest }: ButtonProps) {
```

Because `disabled` is destructured, it is no longer part of `...rest`. The first version never put it back on the `<button>` element, so the browser never saw it. The Tailwind `disabled:` styles come from the attribute too, so the button was never greyed out either.

**Fix:** pass it through explicitly:

```tsx
<button className={`${base} ${styles} ${className}`} disabled={disabled} {...rest}>
```

**Caught by:** `02-noise-type.cy.ts` › *disables the Continue button until a noise type is chosen* (`should('be.disabled')`), plus the equivalent checks on the noise details, your details and summary pages. An ESLint warning (`'disabled' is defined but never used`) also pointed at it.

**Proof the tests guard it:** with `disabled={disabled}` removed again, the suite fails 5 tests across 4 specs (noise type 1, noise details 2, your details 1, summary 1).

---

## Bug 2: Back button on the noise type page went nowhere

**Where:** `src/pages/NoiseType.tsx`

**Steps to reproduce (original build)**

1. Open `/noise-type`.
2. Click **Back**.

**Expected:** the app returns to the start page (`/`).
**Actual:** nothing visibly happened.

**Root cause:** the Back handler navigated to `"/noise-type"`, the page the user was already on:

```tsx
<Button variant="secondary" onClick={() => navigate("/noise-type")}>Back</Button>
```

**Fix:** navigate to the previous page:

```tsx
<Button variant="secondary" onClick={() => navigate("/")}>Back</Button>
```

**Caught by:** `02-noise-type.cy.ts` › *goes back to the start page* (`cy.location('pathname').should('eq', '/')`).

**Proof the test guards it:** with the handler pointing at `/noise-type` again, that one test fails and the other 24 pass.

---

## What this shows

Both bugs were invisible from reading the page, and neither was caught by the type-checker: the code was valid TypeScript. They only show up when something actually clicks the buttons and checks the result, which is what end-to-end tests are for. Each test asserts both the "before" and "after" state (disabled, then enabled), so a button that is *never* disabled cannot pass.
