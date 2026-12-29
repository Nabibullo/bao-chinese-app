# Guest Full Free Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give guests access to all published non-Premium HSK 1–6 lessons and free vocabulary, while keeping progress session-only and Premium protected.

**Architecture:** Add dedicated unauthenticated guest API routes that reuse existing curriculum, lesson-exercise, scoring, and vocabulary primitives without invoking authenticated progress writes. Update the guest frontend to navigate the full curriculum and dictionary while keeping completion state in memory only.

**Tech Stack:** Node.js 24, native SQLite (`node:sqlite`), existing HTTP router, vanilla JavaScript frontend, Node built-in test runner.

**Spec:** `docs/superpowers/specs/2026-12-30-guest-full-free-access-design.md`

## Global Constraints

- Server-side checks are authoritative; hiding Premium cards in the UI is not sufficient.
- Guest endpoints must reject Premium lesson IDs even if called directly.
- Guest completion must never call the authenticated progress-writing path.
- Guest curriculum responses must not expose private user data or progress.
- Guest progress must not be stored in localStorage, cookies, database rows, or server-side session storage.
- Existing authenticated APIs and authorization behavior remain unchanged.

## Review Focus

- Premium lesson requested by ID directly: reject with Premium-required response; test guest lesson GET and POST.
- Unpublished or nonexistent lesson ID: return not found; test both guest lesson routes.
- Guest vocabulary requests a Premium level: reject using existing Premium-required semantics; test endpoint.
- Malformed or out-of-range pagination/search values: clamp/handle consistently with `listVocabulary`; test guest vocabulary.
- Reload or exit during guest session: guest state and completion markers do not rehydrate; test frontend state transitions and verify no `bao_guest_done` storage access remains.

---

### Task 1: Public guest curriculum and lesson APIs

**Files:**
- Modify: `server/store.mjs`
- Modify: `server.mjs`
- Create: `tests/guest-access.test.mjs` (or the repository's existing test location if one is present)

**Interfaces:**
- Add `getGuestCurriculumOverview()` returning the published HSK 1–6 curriculum with Premium flags, no user progress, and no private user data.
- Add a guest lesson lookup helper that returns exercises only when the lesson exists, is published, and is not Premium.
- Add guest completion logic that returns score/results with `guest: true` and `xpAwarded: 0`, without calling `completeLesson` or writing progress.
- Add public routes `GET /api/guest/curriculum`, `GET /api/guest/lessons/:id`, and `POST /api/guest/lessons/:id/complete`. Preserve or replace the legacy guest lesson-list route only as needed for compatibility.

- [ ] **Step 1: Write failing integration tests** for full HSK 1–6 curriculum visibility, non-Premium lesson access, Premium lesson denial on GET and POST, unpublished/nonexistent lesson denial, score response, and absence of database progress writes.
- [ ] **Step 2: Run tests and confirm they fail** for the missing guest API behavior.
- [ ] **Step 3: Implement the guest curriculum and lesson helpers/routes** using existing lesson selection and exercise generation primitives; ensure guest completion does not call authenticated completion.
- [ ] **Step 4: Run the focused tests and confirm they pass.**
- [ ] **Step 5: Run `node --check server.mjs && node --check server/store.mjs`.**

### Task 2: Guest free vocabulary API

**Files:**
- Modify: `server.mjs`
- Test: `tests/guest-access.test.mjs`

**Interfaces:**
- Add `GET /api/guest/vocabulary` using `listVocabulary({ ..., premium: false })`.
- The route must expose only the existing free vocabulary scope and must not bypass the level restriction.

- [ ] **Step 1: Add failing tests** for default free vocabulary, Premium level denial, and pagination/search parameters.
- [ ] **Step 2: Run the tests and confirm the new route is missing or rejects requests.**
- [ ] **Step 3: Implement the dedicated guest vocabulary route.**
- [ ] **Step 4: Run the focused tests and confirm they pass.**

### Task 3: Full guest curriculum, lesson navigation, and dictionary UI

**Files:**
- Modify: `bao.js`
- Test: `tests/guest-frontend.test.mjs` (or extend the existing test harness)

**Interfaces:**
- Guest home loads `/api/guest/curriculum`, renders HSK 1–6, and marks Premium lessons as locked.
- Guest lesson screen calls `/api/guest/lessons/:id` and handles Premium-required/not-found responses without exposing exercises.
- Guest vocabulary screen calls `/api/guest/vocabulary`; Premium vocabulary remains visibly locked.
- Guest routing supports `home`, `learn`, `lesson`, and `vocab` without changing authenticated navigation.

- [ ] **Step 1: Write failing frontend tests** for level navigation, free lesson links, Premium lock presentation, dictionary route, and guest API selection.
- [ ] **Step 2: Run tests and confirm the expected failures.**
- [ ] **Step 3: Implement guest curriculum and vocabulary UI with minimal changes to shared components.**
- [ ] **Step 4: Run frontend tests and `node --check bao.js`.**

### Task 4: Ephemeral guest progress and exit behavior

**Files:**
- Modify: `bao.js`
- Test: `tests/guest-frontend.test.mjs`

**Interfaces:**
- Replace persisted `guestDone` initialization with an in-memory empty set/list.
- On successful guest completion, update only in-memory state.
- On `guest-exit` and `guest-register`, clear guest progress and guest-only lesson state.
- Reload naturally resets to unauthenticated state with no guest progress.
- Remove all reads/writes of `bao_guest_done`.

- [ ] **Step 1: Add failing tests** proving guest completion is memory-only, exit clears it, and reload does not restore guest mode/progress.
- [ ] **Step 2: Run tests and confirm they fail against the current localStorage behavior.**
- [ ] **Step 3: Implement in-memory progress and explicit guest-state cleanup.**
- [ ] **Step 4: Run frontend tests and search the source to confirm `bao_guest_done` is absent.**

### Task 5: Full regression verification

**Files:**
- Modify: `.github/workflows/guest-mode-check.yml`
- Test: all guest access tests

- [ ] **Step 1: Extend CI** to run the Node test suite in addition to syntax checks.
- [ ] **Step 2: Run the full test suite and all syntax checks locally.**
- [ ] **Step 3: Review the diff against every acceptance criterion in the design spec.**
- [ ] **Step 4: Commit the implementation and open a pull request against `main`.**
- [ ] **Step 5: After merge/deploy, verify the live guest curriculum, free lesson completion, Premium denial, vocabulary limits, and progress reset in a fresh browser session.**
