# Swara — check-in home redesign

Date: 2026-12-02
Status: approved in conversation, ready for a plan

## Intent and why

Swara's current Home is a menu: a greeting, three gradient action tiles, a "raga of the day" card, and a feedback card. It assumes the user already knows what to practise. Most people open the app in the evening with a voice that is tired, fine or strong — and no idea which of the twelve things to pick.

The new Home asks one question — **"How is your voice tonight?"** — and turns the answer into one recommended session and one button. The raga-of-the-day card is removed. Browsing moves behind an escape hatch, not in front of the user.

The look is "Ink & Cream": warm cream paper, a subtle grain, Instrument Serif italics for the big line, hairline rules, ink-filled buttons, and a floating pill tab bar. Dark mode is the same system inverted.

## Goals

- A user who opens the app at 7 pm knows exactly what to do within one tap.
- The recommendation changes with the answer, not just the copy.
- Rest is a legitimate answer and still counts toward the streak.
- One visual system across the shell (Home + tab bar), light and dark.
- Reduce brand surface: no purple/teal gradients, no glass cards, no glow.

## Non-goals

- Redesigning Sing, Practice, Progress, Settings or the auth pages in this change. They keep working; they inherit the new tokens where the tokens already exist.
- New audio features, new ragas, new backend endpoints.
- A new onboarding flow.
- Changing the streak algorithm.

## Anti-goals

- A check-in that feels like a gate before the app is usable.
- Adding a question that always returns the same generic session.
- Losing access to the practice library.
- A dark/light theme that looks like two different apps.

## Constraints

- Angular 21 standalone components, Ionic 8, Capacitor. The app is offline-capable (service worker + Capacitor); fonts must be self-hosted, not loaded from Google Fonts at runtime.
- `ThemeService` (`apps/mobile-app/src/app/core/services/theme.service.ts`) owns `data-theme` and persists `swara-theme`. Reuse it; do not add a second theme mechanism.
- Tabs are in `apps/mobile-app/src/app/tabs/tabs.component.ts` and currently use `IonTabBar` with a gradient centre button. Routes must not change.
- The session API accepts a free-form `mode` string (`api.service.createSession`), and `POST /streaks/checkin` counts any check-in regardless of mode. A drone/rest session can therefore keep the streak alive with no backend change.
- There is no dedicated tanpura/drone route. Tanpura lives inside the Metronome page (`/metronome`) and the Practice page.

## The screen

Home, top to bottom:

1. Status bar area, then the wordmark `S W A R A` (letterspaced) and an avatar circle on the right. The avatar links to `/profile`.
2. Greeting line: `Tuesday · 7:42 pm` (small caps, muted).
3. The question, Instrument Serif italic, two lines max: `How is your voice tonight?`
4. Supporting line, body: `One answer, and we choose the session. You can change it.`
5. Three full-width option rows separated by hairlines: `Tired`, `Fine`, `Strong`. Each has a radio circle on the left and a hint on the right (`SHORT · LOW`, `STEADY`, `FULL RANGE`).
6. Once an answer is selected: a hairline rule, then `SUGGESTED · N MIN`, a serif session name, one sentence of why, an ink button, and a centred italic link `Show other sessions`.
7. Footer when history exists: `STREAK · 12 DAYS` and `LAST · YAMAN`, small, muted.
8. Floating pill tab bar over the content.

### Home states

| State | When | Shows |
|---|---|---|
| A · question | No answer for today | Question + three options |
| B · answered | Answer chosen this visit | Selected option, rule, suggestion, primary button, escape hatch |
| C · returning | Answered earlier today | `You said Fine` + suggestion + `Resume warm-up`; `Change` reopens the options |
| D · in progress | A session started and not finished | Primary button becomes `Resume practice`; the suggestion stays visible |
| E · first run | No sessions, no streak | No footer; same question and options |

### Answer → session (v1, static rules)

| Answer | Suggestion | Destination |
|---|---|---|
| Tired | `Rest, then drone` · 5 min · no singing | `/metronome` (tanpura on, metronome muted), recorded as `mode: 'drone'` |
| Fine | `Gentle warm-up` · 8 min · low range | `/practice` preselected to its warm-up/alankar mode if it has one; otherwise `/sing` |
| Strong | The raga in progress, else `Yaman` (evening) · 12 min | `/practice` with `queryParams: { raga }` |

Copy per state is in the mock; keep it short and without exclamation marks.

### Copy rules

- Sentence case for questions and suggestions; small caps only for labels.
- No "AI", no "smart", no "personalised".
- Never promise that the app knows the user's body. "Suggested" is a suggestion.

## Visual system

### Tokens (light)

| Token | Value |
|---|---|
| background | `#F2EBDD` |
| surface | `#F9F4E9` |
| text / ink | `#1B1815` |
| muted text | `#6E6353` (AA on background; not `#8A7F6C`, which fails at small sizes) |
| hairline | `#DCD2BE` |
| accent | same as text (`#1B1815`); no coloured accent |

### Tokens (dark)

| Token | Value |
|---|---|
| background | `#14110D` |
| surface | `#1C1813` |
| text / ink | `#F3EADB` |
| muted text | `#A99A85` |
| hairline | `#2E261C` |
| accent | same as text |

Map these onto the existing `--swara-*` variables in `_themes.scss` so other screens inherit them. Do not hardcode colours in components.

### Type

- Display: **Instrument Serif**, italic for question and session names. Self-host one weight (~30–40 KB woff2) in `assets/fonts`, preloaded.
- Body/UI: **Inter** 400/500, self-hosted, subset to latin + the Devanagari strings already used elsewhere are not in this screen. Fallback `system-ui`.
- Sizes: question 33/1.12, session name 25/1.1, body 11/1.55, labels 8 with `.24em` tracking, options 13.
- Minimum body size 11 px at 320 px width; do not go below.

### Surface and texture

- Grain is a single inline SVG `feTurbulence` data URI at ~14% opacity, applied to the page root. No image asset.
- Hairlines are 1 px. Cards are square-ish (4 px radius) except the floating tab bar.
- No shadows except the tab bar and the device sheet.

### Floating tab bar

- Pill, 18 px inset from the sides and bottom, 58 px tall, radius 29.
- Background `rgba(250,245,235,.84)` with `backdrop-filter: blur(18px)` in light; `rgba(28,24,19,.82)` in dark. Solid fallback without blur.
- Five items: Home, Tala, Sing, Practice, You. Active item is ink-coloured with a 3 px dot under the label.
- Icons: 17 px, 1.6 stroke, line only. Reuse Ionicons where a match exists; otherwise inline SVG.
- Labels: `Tala` replaces `Metronome`, `You` replaces `Profile`. The tab routes stay `/metronome` and `/profile`.
- Safe area: bottom inset is added to the bar's offset, not to its height.

## Behaviour and data

- Store the answer locally: `swara-checkin` = `{ date: 'YYYY-MM-DD', answer: 'tired' | 'fine' | 'strong' }`. Use the user's local date, not UTC. Replace when the local date differs.
- No backend write for the answer itself in v1. It is a local decision aid, not a health record.
- Analytics via the existing `AnalyticsService`: `home_viewed`, `checkin_answered { answer }`, `suggestion_started { answer, session }`, `checkin_changed`.
- Session start behaviour is unchanged: existing pages record sessions and call `POST /streaks/checkin`.
- In-progress state is read from whatever the session pages already persist; if nothing exists, skip state D in v1.

## Accessibility

- The three options are a `role="radiogroup"` with `role="radio"`, `aria-checked`, and keyboard support (arrow keys move, Space selects). 44 px minimum row height.
- The question is the page's `h1`.
- Muted text uses the AA-safe token above.
- Respect `prefers-reduced-motion`; the only animation is a 120 ms opacity change on selection.
- The floating bar must not cover the last row: content gets 96 px bottom padding.

## Performance and offline

- Two font families, three files, subset, `font-display: swap`, preloaded.
- No runtime network calls added to Home except the existing ones.
- Grain is CSS, not an image request.
- Home bundle must not grow by more than ~10 KB gzipped (fonts excluded).

## Testing

- Unit: answer → suggestion mapping returns the expected session for all three answers.
- Unit: check-in gating — same local date shows state C; a new date shows state A; malformed storage falls back to A.
- Component: selecting an option reveals the suggestion and button; `Change` returns to the options; the primary button links to the correct route.
- No e2e for this change.

## Scope and sequencing

**In this change**
1. Design tokens + fonts + grain.
2. Floating tab bar.
3. Home check-in screen with states A–E, light and dark.
4. Navigation into the three destinations.

**Later**
- Restyle Sing / Practice / Progress / Settings with the same tokens.
- Persist the answer server-side if we ever want cross-device continuity.
- Replace the static rules with anything smarter.

## Calls made in this document (check these)

- Default theme stays what `ThemeService` already does (dark for users with no saved preference); the cream look is the light theme. If the cream identity should be the default, that is a one-line change and a product decision.
- `Tired` routes to Metronome because no drone screen exists. If that feels wrong, a dedicated drone screen is a separate piece of work.
- `Fine` uses the existing practice warm-up if one exists; the exact mode name is left to the builder.
- "Once a day" is the agreed rule; the answer is remembered for the local day.

## What shipped differently (2026-12-02)

- The streak / last-session footer was dropped from v1. Home makes no API calls, so there is no honest source for it. `STREAK · 12 DAYS` stays out until a cached value is worth the network cost.
- State C (returning) is the same screen with the stored answer preselected — no separate "You said Fine" line. Changing the answer is just tapping another row.
- State D (in-progress session) is not implemented; nothing persists an in-progress session.
- Suggested durations are copy, not bound to timers in the destination pages.
- `Tired` now works: Metronome accepts `?tab=tanpura`, and stopping a drone after one minute records a check-in for verified users, so rest keeps the streak. This adds `Metronome` to the change surface.
- The brand primary is now ink app-wide, and Metronome's hardcoded purple was replaced with theme vars. Sing and Practice still carry semantic red/green/amber, which is intended.
- Theme default is unchanged (`ThemeService` defaults to dark).
