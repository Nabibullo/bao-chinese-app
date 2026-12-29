# Guest Full Free Access — Design

**Date:** 2026-12-30  
**Repository:** `Nabibullo/bao-chinese-app`  
**Status:** Proposed — awaiting approval before implementation

## Intent

Let visitors explore all published non-Premium learning content in Bao Chinese without creating an account. Premium lessons and Premium-only features remain protected. Guest activity is temporary and must not become persistent progress.

## Goals

- Guest users can browse all six HSK levels and open every published lesson that is not marked Premium.
- Guest users cannot access Premium lessons or Premium-only vocabulary/features.
- Guest users can use the free vocabulary scope currently available to a non-Premium account; Premium vocabulary remains locked.
- Lesson exercises and scoring work for guests without creating or updating account progress.
- Completed lesson indicators exist only in the current in-memory guest session.
- Exiting guest mode clears guest progress and guest-only state. Reloading the page also starts a fresh, unauthenticated session.
- Authenticated lesson, curriculum, vocabulary, and Premium authorization behavior remains unchanged.

## Non-goals

- No guest account, database row, cookie, localStorage, or server-side guest-progress persistence.
- No automatic transfer of guest progress into a newly created account.
- No changes to paid subscriptions, Premium entitlements, or the existing authenticated free-account limits.
- No access to unpublished lessons or administrative content.

## Proposed approach

Use dedicated public guest API routes rather than weakening authentication on existing student APIs:

- Add a guest curriculum endpoint that returns published lessons across HSK 1–6 with Premium flags and no user progress.
- Add a guest lesson endpoint that returns exercises only for a published, non-Premium lesson.
- Add a guest completion endpoint that validates and scores answers without writing progress to the database.
- Add a guest vocabulary endpoint that applies the same non-Premium vocabulary restrictions as a free account.
- Update the guest UI to browse HSK levels, show Premium locks, and open eligible free lessons and vocabulary.
- Keep completed lesson IDs in JavaScript memory only. Remove the existing `bao_guest_done` localStorage read/write behavior and clear guest state on exit/reload.
- Keep the existing authenticated APIs and their authorization checks intact.

## Security and behavior constraints

- Server-side checks are authoritative; hiding Premium cards in the UI is not sufficient.
- Guest endpoints must reject Premium lesson IDs even if called directly.
- Guest completion must never call the authenticated progress-writing path.
- Guest curriculum responses must not expose private user data or progress.
- Missing/unpublished lesson IDs return the existing not-found behavior; Premium lesson access returns the established Premium-required behavior.
- Guest mode is not a security boundary for content already delivered to the browser; it is an access tier enforced by the server APIs.

## Acceptance criteria

1. A fresh visitor can see published HSK 1–6 curriculum.
2. Every published non-Premium lesson can be opened and completed as a guest.
3. Premium lessons remain inaccessible through both UI and direct API requests.
4. The guest vocabulary view shows only the free vocabulary scope; Premium-only vocabulary remains inaccessible.
5. Guest lesson results show a score but do not create persistent lesson progress or XP.
6. Completed lesson markers remain visible while navigating within the same guest session.
7. Exiting guest mode clears guest completion markers and guest state.
8. Reloading the page does not restore guest mode or guest progress.
9. Existing authenticated and Premium flows continue to work unchanged.
