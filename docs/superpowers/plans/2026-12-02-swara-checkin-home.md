# Swara Check-in Home — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Replace Swara's menu-style Home with a one-question check-in that recommends a single session, in the "Ink & Cream" visual system with a floating tab bar.

**Architecture:** Tokens and fonts are global (`styles/_themes.scss`, `styles/main.scss`). The tab bar is the existing Ionic `ion-tab-bar`, restyled into a floating pill so routing and accessibility stay intact. Home is a standalone Angular component with a small pure TypeScript module for the answer→suggestion mapping and per-day persistence, tested with `tsx --test`.

**Tech Stack:** Angular 21 standalone, Ionic 8, SCSS, Capacitor, `node:test` via `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-02-swara-checkin-home-design.md`

## Global Constraints

- Light: bg `#F2EBDD`, surface `#F9F4E9`, ink `#1B1815`, muted `#6E6353`, line `#DCD2BE`.
- Dark: bg `#14110D`, surface `#1C1813`, ink `#F3EADB`, muted `#A99A85`, line `#2E261C`.
- Fonts self-hosted in `apps/mobile-app/src/assets/fonts/`; no Google Fonts at runtime.
- Routes do not change. `Tala` still routes to `/metronome`, `You` to `/profile`.
- No new backend endpoints. Local date (`YYYY-MM-DD`) for the daily gate, not UTC.
- Muted text must use the AA-safe token above; never `#8A7F6C`.
- Content clears the floating bar by 96px.

## Review Focus

- A user reopening Home the same day: must see their previous answer selected, not a blank question.
- A user with a stale/malformed `swara-checkin` value: must fall back to the question, never throw.
- A user tapping a second option after the first: recommendation must update, not stack.
- The floating bar over short screens: last row must stay tappable.
- Dark mode grain and hairlines: must not become invisible or muddy.

---

### Task 1: Tokens, fonts, grain

**Files:**
- Modify: `apps/mobile-app/src/styles/_themes.scss`
- Modify: `apps/mobile-app/src/styles/main.scss`
- Create: `apps/mobile-app/src/assets/fonts/instrument-serif-italic.woff2`
- Create: `apps/mobile-app/src/assets/fonts/instrument-serif.woff2`
- Create: `apps/mobile-app/src/assets/fonts/inter.woff2`

**Interfaces:**
- Produces: CSS vars `--swara-bg-primary`, `--swara-text-primary`, `--swara-text-secondary`, `--swara-border`, `--swara-primary` for every later task.

- [x] **Step 1:** Download the three latin woff2 files from Google Fonts into `assets/fonts/`.
- [x] **Step 2:** Replace both theme blocks in `_themes.scss` with the values from the spec's token tables; set `--swara-primary` to ink and `--swara-secondary` to muted in each. Keep the pitch/note semantic colours.
- [x] **Step 3:** In `main.scss`, add `@font-face` for Instrument Serif (normal + italic) and Inter (400/500, same file), set `body { font-family: "Inter", ... }`, and add the grain overlay on `body::after` (inline `feTurbulence` data URI, `pointer-events:none`, `position:fixed`, low opacity).
- [x] **Step 4:** Serve and confirm Home renders cream with grain and no purple. Expected: no horizontal scroll, no flash of Times.
- [x] **Step 5:** Commit.

### Task 2: Floating tab bar

**Files:**
- Modify: `apps/mobile-app/src/app/tabs/tabs.component.ts`
- Modify: `apps/mobile-app/src/app/tabs/tabs.component.scss`

**Interfaces:**
- Consumes: theme vars from Task 1.
- Produces: a 58px floating pill bar; labels `Home / Tala / Sing / Practice / You`; active dot.

- [x] **Step 1:** Rename labels `Metronome → Tala`, `Profile → You`; remove the centre-button gradient class.
- [x] **Step 2:** Restyle `.swara-tab-bar` as `position:absolute; left/right:18px; bottom:calc(14px + safe-area); height:58px; border-radius:29px;` with `var(--swara-glass-bg)`, 1px border, blur, and shadow. Icon 17px, label 7.5px.
- [x] **Step 3:** Add the 3px active dot under the selected label via `ion-tab-button.tab-selected::after`; 44px minimum tap target.
- [x] **Step 4:** Verify each tab still navigates and the selected state follows the route.
- [x] **Step 5:** Commit.

### Task 3: Check-in logic and tests

**Files:**
- Create: `apps/mobile-app/src/app/pages/home/checkin.ts`
- Create: `apps/mobile-app/src/app/pages/home/checkin.spec.ts`

**Interfaces:**
- Produces:
  - `type VoiceAnswer = 'tired' | 'fine' | 'strong'`
  - `interface Suggestion { name: string; minutes: number; copy: string; cta: string; route: string; raga?: string }`
  - `const VOICE_OPTIONS: { id: VoiceAnswer; label: string; hint: string }[]`
  - `function suggestionFor(answer: VoiceAnswer, raga?: string): Suggestion`
  - `function dayKey(d: Date): string`
  - `function readAnswer(storage: Pick<Storage,'getItem'>, now: Date): VoiceAnswer | null`
  - `function saveAnswer(storage: Pick<Storage,'setItem'>, answer: VoiceAnswer, now: Date): void`

- [x] **Step 1:** Write failing tests: each answer maps to its name/minutes/route; `dayKey` is local not UTC; malformed JSON returns null; a stored answer from yesterday returns null; saving then reading the same day round-trips.
- [x] **Step 2:** Run `./node_modules/.bin/tsx --test apps/mobile-app/src/app/pages/home/checkin.spec.ts`; expect failures.
- [x] **Step 3:** Implement the module. Storage key `swara-checkin`, value `{ date, answer }`.
- [x] **Step 4:** Re-run; expect all pass.
- [x] **Step 5:** Commit.

### Task 4: Home screen

**Files:**
- Modify: `apps/mobile-app/src/app/pages/home/home.page.ts`
- Modify: `apps/mobile-app/src/app/pages/home/home.page.scss`

**Interfaces:**
- Consumes: Task 1 tokens, Task 3 functions, existing `AnalyticsService.logEvent`, `AuthService`.

- [x] **Step 1:** Replace the template with the check-in layout: wordmark + avatar, `Tuesday · 7:42 pm`, `h1`, lede, three `role="radio"` rows with `aria-checked`, hairline, suggestion block (label, serif name, copy, ink button, `Show other sessions`).
- [x] **Step 2:** Add component state: `answer` signal initialised from `readAnswer`; `choose()` saves, updates the signal, logs `checkin_answered`; `start()` logs and navigates (`/metronome`, `/sing`, `/practice` with `raga`).
- [x] **Step 3:** Style per the spec: 22px gutters, 33/1.12 serif question, 25 serif suggestion, 4px ink button, 96px bottom padding, light + dark from vars.
- [x] **Step 4:** Verify: first load shows the question; selecting updates the suggestion; reload preselects the same answer; keyboard arrows/space work on the radio group.
- [x] **Step 5:** Commit.

### Task 5: Build and lint

- [x] **Step 1:** `pnpm nx build mobile-app --configuration=local` — expect success.
- [x] **Step 2:** `pnpm nx lint mobile-app` — expect no new errors.
- [x] **Step 3:** `./node_modules/.bin/tsx --test apps/mobile-app/src/app/pages/home/checkin.spec.ts` — expect pass.
- [x] **Step 4:** Commit.
