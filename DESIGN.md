---
version: alpha
name: 'Fitness Tracker'
description: 'A personal, minimalist black-and-white workout, weight and daily-log tracker used one-handed, mid-set, mostly on a phone'
colors:
  background: '#ffffff'
  surface: '#fafafa'
  surface-raised: '#f2f2f2'
  border: '#e4e4e4'
  text: '#111111'
  muted: '#666666'
  primary: '#111111'
  on-primary: '#ffffff'
  accent: '#444444'
  on-accent: '#ffffff'
  danger: '#b42318'
  on-danger: '#ffffff'
  dark-background: '#0a0a0a'
  dark-surface: '#161616'
  dark-surface-raised: '#1e1e1e'
  dark-border: '#2c2c2c'
  dark-text: '#f2f2f2'
  dark-muted: '#a0a0a0'
  dark-primary: '#f2f2f2'
  dark-on-primary: '#0a0a0a'
  dark-accent: '#c8c8c8'
  dark-on-accent: '#000000'
  dark-danger: '#f97066'
  dark-on-danger: '#0a0a0a'
typography:
  stat:
    fontFamily: 'Geist'
    fontSize: '3.052rem'
    fontWeight: 300
    lineHeight: 1.1
    letterSpacing: '-0.02em'
  h1:
    fontFamily: 'Geist'
    fontSize: '1.953rem'
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: '-0.01em'
  h2:
    fontFamily: 'Geist'
    fontSize: '1.563rem'
    fontWeight: 600
    lineHeight: 1.25
  h3:
    fontFamily: 'Geist'
    fontSize: '1.25rem'
    fontWeight: 600
    lineHeight: 1.3
  body-md:
    fontFamily: 'Geist'
    fontSize: '1rem'
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: 'Geist'
    fontSize: '0.8rem'
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: 'Geist'
    fontSize: '1rem'
    fontWeight: 600
    lineHeight: 1.25
  overline:
    fontFamily: 'Geist'
    fontSize: '0.64rem'
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: '0.08em'
  data:
    fontFamily: 'JetBrains Mono'
    fontSize: '1.25rem'
    fontWeight: 600
    lineHeight: 1.2
  data-sm:
    fontFamily: 'JetBrains Mono'
    fontSize: '0.8rem'
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sm: '3px'
  md: '6px'
  lg: '12px'
  full: '9999px'
spacing:
  unit: '4px'
  xs: '4px'
  sm: '8px'
  md: '16px'
  lg: '24px'
  xl: '32px'
  gutter: '16px'
  control-height: '48px'
  control-padding: '20px'
  stepper-button: '56px'
  tap-min: '44px'
  tab-bar-height: '56px'
components:
  page:
    backgroundColor: '{colors.background}'
    textColor: '{colors.text}'
    typography: '{typography.body-md}'
  page-dark:
    backgroundColor: '{colors.dark-background}'
    textColor: '{colors.dark-text}'
    typography: '{typography.body-md}'
  card:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.text}'
    rounded: '{rounded.lg}'
    padding: '16px'
  card-dark:
    backgroundColor: '{colors.dark-surface}'
    textColor: '{colors.dark-text}'
    rounded: '{rounded.lg}'
    padding: '16px'
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    typography: '{typography.label}'
    rounded: '{rounded.md}'
    height: '48px'
    padding: '20px'
  button-primary-dark:
    backgroundColor: '{colors.dark-primary}'
    textColor: '{colors.dark-on-primary}'
    typography: '{typography.label}'
    rounded: '{rounded.md}'
    height: '48px'
    padding: '20px'
  button-secondary:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.text}'
    typography: '{typography.label}'
    rounded: '{rounded.md}'
    height: '48px'
    padding: '20px'
  button-secondary-dark:
    backgroundColor: '{colors.dark-surface}'
    textColor: '{colors.dark-text}'
    typography: '{typography.label}'
    rounded: '{rounded.md}'
    height: '48px'
    padding: '20px'
  input:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.text}'
    typography: '{typography.body-md}'
    rounded: '{rounded.md}'
    height: '48px'
    padding: '20px'
  input-dark:
    backgroundColor: '{colors.dark-surface}'
    textColor: '{colors.dark-text}'
    typography: '{typography.body-md}'
    rounded: '{rounded.md}'
    height: '48px'
    padding: '20px'
  stepper-button:
    backgroundColor: '{colors.surface-raised}'
    textColor: '{colors.text}'
    typography: '{typography.label}'
    rounded: '{rounded.md}'
    height: '56px'
  set-value:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.text}'
    typography: '{typography.data}'
    rounded: '{rounded.md}'
    height: '56px'
  chip:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.text}'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
    height: '44px'
  chip-selected:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    typography: '{typography.label}'
    rounded: '{rounded.full}'
    height: '44px'
  tab-bar:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.muted}'
    height: '56px'
  tab-active:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    typography: '{typography.overline}'
    rounded: '{rounded.full}'
  rest-timer:
    backgroundColor: '{colors.surface-raised}'
    textColor: '{colors.text}'
    typography: '{typography.data}'
    rounded: '{rounded.full}'
    height: '48px'
  badge:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.on-accent}'
    typography: '{typography.overline}'
    rounded: '{rounded.sm}'
    padding: '2px 8px'
  divider:
    backgroundColor: '{colors.border}'
    height: '1px'
---

# DESIGN.md: Fitness Tracker

> Design rules for a personal workout, weight and daily-log tracker. This file is the source of truth for colour, type, spacing, shape, motion and component behaviour. People and AI coding agents must follow it exactly and must not invent new values. It is based on the free Steadyfit monochrome design system from Made Good Designs, extended with gym-specific components.

## Overview

- **Product type:** Mobile-first PWA, also usable on tablet and desktop.
- **Personality:** Quiet, precise, premium. One idea per section. Numbers are the hero.
- **Themes:** light and dark, following the system setting, overridable with `data-theme`. Dark is the default look. Dark tokens are the `dark-*` colours and the `*-dark` components; any component without a `-dark` entry uses the same structure with the dark tokens swapped in.
- **Accessibility target:** WCAG 2.2 AA.
- **Context of use:** one-handed, mid-set, in a dim room, with sweaty fingers. Design for speed and big targets first, beauty second, and make both true.

### Rules for AI coding agents

1. Use only the tokens in this file. If something seems to need a new colour, size, radius or shadow, reuse the nearest token and leave a TODO comment instead of inventing one.
2. Reference colours through CSS variables (`var(--color-primary)`) or matching Tailwind classes. Never write raw hex in component code.
3. Build every interactive state: default, hover, active (pressed), focus-visible, disabled, loading.
4. Strict monochrome. The only non-grey colour is `danger`, used for destructive actions and errors, always paired with text and an icon.
5. Never convey state with colour alone. Use shape, fill, weight, border style and text (see State language).
6. Animate only `transform` and `opacity`. Respect `prefers-reduced-motion`.
7. Do not change behaviour, data or logic when doing visual work.
8. After each screen, report what changed, and list any place where you had to deviate from this file.
9. When a rule here conflicts with a framework or library default, this file wins.

## Colors

| Token            | Role                                 | Light     | Dark      |
| ---------------- | ------------------------------------ | --------- | --------- |
| `background`     | Page background                      | `#FFFFFF` | `#0A0A0A` |
| `surface`        | Cards, inputs, navigation            | `#FAFAFA` | `#161616` |
| `surface-raised` | Steppers, sheets, rest timer, toasts | `#F2F2F2` | `#1E1E1E` |
| `border`         | Hairlines, input borders             | `#E4E4E4` | `#2C2C2C` |
| `text`           | Body text and headings               | `#111111` | `#F2F2F2` |
| `muted`          | Secondary text, units, placeholders  | `#666666` | `#A0A0A0` |
| `primary`        | Main action, selected, done          | `#111111` | `#F2F2F2` |
| `on-primary`     | Text and icons on primary            | `#FFFFFF` | `#0A0A0A` |
| `accent`         | Focus ring, chart secondary, badges  | `#444444` | `#C8C8C8` |
| `on-accent`      | Text on accent                       | `#FFFFFF` | `#000000` |
| `danger`         | Delete and error only                | `#B42318` | `#F97066` |
| `on-danger`      | Text on danger fill                  | `#FFFFFF` | `#0A0A0A` |

Contrast measured for the Steadyfit base pairs passes AA: text on background 18.88:1 light and 17.68:1 dark, muted on background 5.74:1 light and 7.57:1 dark. Verify the `surface-raised` and `danger` pairs with a contrast checker before shipping, and keep every text pair at 4.5:1 or better.

### Colour rules

- One primary action per view uses `primary` fill with `on-primary` text.
- `accent` is for small highlights only. Never use it for body text.
- Muted text must never be used for something the user needs to act on.

## Typography

- **Text:** Geist (400 body, 600 labels and emphasis, 300 for large stat numerals).
- **Numbers in data:** JetBrains Mono (loads, reps, RIR, timers, table figures), with tabular figures.
- Use `font-variant-numeric: tabular-nums` on every number so columns never jiggle.
- Weights and reps display as the number in `data`, the unit (kg, reps) in `body-sm` and `muted` directly after it. Weight shows one decimal.
- Category labels use `overline`: uppercase, letter-spacing 0.08em, `muted`.
- Key stats (today's weight, 7-day average) use `stat`, light weight, large.
- Maximum text line length about 68 characters.
- Inputs must be at least 16px so mobile browsers do not zoom on focus.

| Token      | Size        | Use                          |
| ---------- | ----------- | ---------------------------- |
| `stat`     | 48.8px, 300 | Hero numbers                 |
| `h1`       | 31.3px      | Screen title                 |
| `h2`       | 25px        | Section title                |
| `h3`       | 20px        | Exercise name, card title    |
| `body-md`  | 16px        | Body, inputs, buttons        |
| `body-sm`  | 12.8px      | Captions, units, helper text |
| `overline` | 10.2px      | Category labels, tab labels  |
| `data`     | 20px mono   | Set values, timer            |
| `data-sm`  | 12.8px mono | Tables, chart labels         |

## Layout

Base unit 4px. Allowed spacing steps: 2, 4, 6, 8, 12, 16, 24, 32, 48 px.

- **Phone (default):** one column, 16px gutters, content max width 480px for the session logger, no horizontal scrolling at 320px.
- **Tablet (768px and up):** two columns where useful (list and detail), content max width 960px.
- **Desktop:** max content width 1100px, same components, more whitespace.
- **Safe areas:** pad for `env(safe-area-inset-*)` at the top and bottom. Content must clear the tab bar and the floating rest timer.
- **Thumb zone:** primary actions sit in the lower half of the screen. Never put the only way to continue at the top.
- **Density:** spacious. Controls 48px, stepper buttons 56px, minimum tap target 44px with 8px between targets.

## Elevation and depth

Flat. Hierarchy comes from `surface` on `background`, `surface-raised` for temporary layers, and 1px `border` outlines. No shadows (`--shadow-sm`, `--shadow-md`, `--shadow-lg` are all `none`). Bottom sheets and toasts use `surface-raised` with a 1px border.

## Shapes

| Token          | Value  | Use                                        |
| -------------- | ------ | ------------------------------------------ |
| `rounded.sm`   | 3px    | Badges, checkboxes                         |
| `rounded.md`   | 6px    | Buttons, inputs, steppers                  |
| `rounded.lg`   | 12px   | Cards, sheets (top corners)                |
| `rounded.full` | 9999px | Chips, tab pills, rest timer, done circles |

## State language (no colour needed)

| State                   | Appearance                                                        |
| ----------------------- | ----------------------------------------------------------------- |
| Done set                | Filled `primary` circle with a check mark                         |
| Pending set             | 1px `border` outlined circle                                      |
| Active set              | 2px `primary` outlined circle, row in `surface-raised`            |
| Warm-up set             | Small outlined "W" badge before the set number                    |
| Skipped set or exercise | Dashed `border`, muted text, "Skipped" label with reason          |
| PR                      | Small filled badge with the text "PR"                             |
| Selected                | Filled `primary` with `on-primary`                                |
| Disabled                | 50% opacity, no pointer events                                    |
| Error                   | `danger` text plus an icon and a message line, never colour alone |
| Offline or unsynced     | Small outlined dot and the text "Not synced"                      |

## Components

### Buttons

Height 48px, padding 20px, radius `rounded.md`, label `label`. Primary is filled; secondary is `surface` with a 1px `border`; ghost is text only. Hover shifts the fill about 8%, pressed scales to 0.98 and shifts a further 4%. Loading keeps its width and shows a spinner. Destructive buttons use `danger` text on secondary, and a confirm step before anything permanent.

### Session logger (the most important screen)

- **Header:** exercise name (`h3`), target line ("3 sets, 12-20 reps, RIR 0-2") in `muted`, and the previous session's numbers right below. The active exercise stays pinned at the top while scrolling.
- **Suggestion line:** one line with the suggested load and a short reason, in `body-sm`.
- **Set row:** set number, load stepper, reps field, RIR chips, done circle. Layout stacks into two lines on narrow phones; never shrink targets below 44px.
- **Load stepper:** minus and plus buttons of 56px with the value between them in `set-value` (mono, 20px), steps of 2.5, long-press to repeat, tap the number to type it. Numeric keypad (`inputmode="decimal"`).
- **Reps field:** `set-value`, `inputmode="numeric"`.
- **RIR chips:** 0, 1, 2, 3+ in a single row, 44px, one selected at a time.
- **Add set and Skip:** ghost buttons below the last set.
- **Completing a set:** the done circle fills with a 150ms check, a light haptic fires where supported, the rest timer starts automatically, and the next row becomes active.

### Rest timer

A floating pill above the tab bar, `surface-raised`, 1px border, 48px tall. Shows remaining time in `data` with a thin 2px progress ring in `primary`. Tap to add or subtract 15 seconds, swipe down or tap an X to dismiss. When it ends, the pill pulses once and vibrates where supported. Keep the screen awake during an active session.

### Tab bar

56px plus safe-area inset, `surface`, 1px top `border`. Five tabs: Today, Workout, Progress, Weight, More. Line icons 24px with `overline` labels always visible. The active tab is a `primary` pill with `on-primary` icon and label; inactive tabs are `muted`.

### Cards

`surface`, `rounded.lg`, 16px padding, 1px `border`. A card is tappable only when the whole card is one clear target with a visible focus ring.

### Inputs and forms

48px tall (56px for set values), `surface` fill, 1px `border`, `rounded.md`. A visible label above every field, helper text below in `body-sm` `muted`. Errors appear under the field with an icon and focus moves to the first invalid field.

### Bottom sheets (skip reasons, edit set, filters)

`surface-raised`, top corners `rounded.lg`, a drag handle, a focus trap, and Escape or swipe to close. Reason lists are large 48px rows.

### Toasts and undo

A snackbar above the tab bar and rest timer, `surface-raised`, 1px border, one line of text and an "Undo" ghost button, visible for 5 seconds. Every delete and skip must offer undo.

### Lists and tables

Header row `body-sm` 600 `muted`. Rows separated by `border`. Numbers in `data-sm`, right-aligned. History rows show date, plan day, duration and hard sets, with a PR badge when relevant.

### Empty states

One line icon, one sentence, one primary action. No illustrations.

### Loading

Skeletons in `surface-raised` with a slow shimmer (1.2s) instead of spinners. Disable the shimmer for reduced motion. Never let layout shift when data arrives.

## Charts

- Lines in `primary` at 2px. The 7-day average is a solid line; raw daily points are small dots in `muted`.
- Secondary series use `accent` and a dashed or hatched style, never colour.
- Targets and bands are shown as a light `surface-raised` band with a dashed edge.
- Minimal gridlines (`border`), labels in `data-sm` and `muted`, direct labels on the line instead of a legend where possible.
- Tooltips are `surface-raised` with a 1px border, showing the date and value in `data`.
- Charts load lazily and render a skeleton first.

## Screen blueprints

- **Today:** greeting-free. Today's plan day as `h1`, a one-line summary (exercises and sets), a primary "Start workout" button, then a compact card with today's weight entry and the 7-day average (`stat`). Rest days show only the daily log prompt.
- **Session logger:** as described above. The only primary button on the screen is the next logical action ("Finish workout" appears after the last set).
- **Weight and daily log:** weight field first, then steps, sleep, calories, protein. The chart shows daily dots, the 7-day average line and the weekly rate.
- **Progress:** per-exercise charts, PR list, weekly volume bars against target bands.
- **History:** a month-grouped list with filters, detail pages with edit and delete (with undo).
- **More:** plan, settings, export, theme.

## Motion

Motion confirms an action or shows where something came from. Fade and short slides of 4 to 8px. No bounces, no parallax.

| Token             | Value                              |
| ----------------- | ---------------------------------- |
| `--duration-fast` | 120ms (press, hover)               |
| `--duration-base` | 200ms (menus, toasts, tab changes) |
| `--duration-slow` | 320ms (sheets, dialogs)            |
| `--ease`          | `cubic-bezier(0.2, 0.8, 0.2, 1)`   |

With `prefers-reduced-motion: reduce`, replace movement with an instant change or a fade of 100ms or less.

## Performance rules for the UI

- Self-host Geist and JetBrains Mono as WOFF2 subsets (Latin only), with `font-display: swap` and a preload for the text font.
- Icons are inline SVG from one icon set (Lucide), 1.5px stroke, imported individually. No icon fonts.
- No photographs, gradients or background images in the core screens.
- Lazy-load routes and the chart library. Memoize set rows so typing in one field never re-renders the whole session.
- Render from the local cache first, then refresh in the background, and update the UI optimistically when logging.
- Reserve space for async content to avoid layout shift.

## Accessibility

- Text contrast at least 4.5:1, UI parts and focus rings at least 3:1.
- Visible focus on everything interactive: a 2px `accent` outline with a 2px offset.
- Touch targets 44px or larger with 8px spacing.
- Every icon-only button has an accessible name. Timers and sync status use `aria-live="polite"`.
- Fully usable with a keyboard and at 200% zoom. One `h1` per screen, headings in order.

## Tokens as CSS

```css
:root {
  --color-background: #ffffff;
  --color-surface: #fafafa;
  --color-surface-raised: #f2f2f2;
  --color-border: #e4e4e4;
  --color-text: #111111;
  --color-muted: #666666;
  --color-primary: #111111;
  --color-on-primary: #ffffff;
  --color-accent: #444444;
  --color-on-accent: #ffffff;
  --color-danger: #b42318;
  --color-on-danger: #ffffff;
  --font-text: 'Geist', system-ui, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, monospace;
  --text-overline: 0.64rem;
  --text-sm: 0.8rem;
  --text-base: 1rem;
  --text-h3: 1.25rem;
  --text-h2: 1.563rem;
  --text-h1: 1.953rem;
  --text-stat: 3.052rem;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-6: 24px;
  --space-8: 32px;
  --space-12: 48px;
  --radius-sm: 3px;
  --radius-md: 6px;
  --radius-lg: 12px;
  --radius-full: 9999px;
  --border-width: 1px;
  --shadow-sm: none;
  --shadow-md: none;
  --shadow-lg: none;
  --control-height: 48px;
  --stepper-button: 56px;
  --tap-min: 44px;
  --tab-bar-height: 56px;
  --duration-fast: 120ms;
  --duration-base: 200ms;
  --duration-slow: 320ms;
  --ease: cubic-bezier(0.2, 0.8, 0.2, 1);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) {
    --color-background: #0a0a0a;
    --color-surface: #161616;
    --color-surface-raised: #1e1e1e;
    --color-border: #2c2c2c;
    --color-text: #f2f2f2;
    --color-muted: #a0a0a0;
    --color-primary: #f2f2f2;
    --color-on-primary: #0a0a0a;
    --color-accent: #c8c8c8;
    --color-on-accent: #000000;
    --color-danger: #f97066;
    --color-on-danger: #0a0a0a;
  }
}
:root[data-theme='dark'] {
  --color-background: #0a0a0a;
  --color-surface: #161616;
  --color-surface-raised: #1e1e1e;
  --color-border: #2c2c2c;
  --color-text: #f2f2f2;
  --color-muted: #a0a0a0;
  --color-primary: #f2f2f2;
  --color-on-primary: #0a0a0a;
  --color-accent: #c8c8c8;
  --color-on-accent: #000000;
  --color-danger: #f97066;
  --color-on-danger: #0a0a0a;
}

body {
  font-variant-numeric: tabular-nums;
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

Check this file with `npx @google/design.md lint DESIGN.md`, and export tokens with `npx @google/design.md export --format css-tailwind DESIGN.md`.
