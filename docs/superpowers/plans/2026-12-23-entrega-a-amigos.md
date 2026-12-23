# Bloque 3 · Entrega a amigos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three to five friends use the app at the range for two weeks: any distance in three taps, a screen that stays on, a way to say what went wrong, and data that survives an accident.

**Architecture:** The sight screen already reads any distance from the URL (`?d=`); the new control only writes it. Keeping the screen on is a preference of the phone, next to theme and language. Comments are one more collection of the account module, isolated, exported and purged like the rest. Production is one Railway environment with a scheduled copy of the database outside Atlas.

**Tech Stack:** React 19, TanStack Router, Screen Wake Lock API, Hono + Zod, Mongoose, `mongodump`/`mongorestore`, Railway cron and bucket.

**Spec:** `docs/ACTION-PLAN.md` (Bloque 3, F3-01, F3-02, F1-48, F0-20 and F1-22 adjusted), RF-CAL-03, RF-X-11, RF-ACC-08.

## Global Constraints

- Spec and `docs/errors.md` before code. Spec text is never deleted: `[+]` new, `[~]` rewritten.
- What is calculated always shows `≈`; nothing calculated is stored.
- Targets ≥ 48 px; the sight screen fits 360 px with a wide system font.
- Distances travel in metres; the archer's unit exists only at the edge.
- Initial JS ≤ 180 KB gzip (174.3 KB at the start of the block).
- UI strings only in the ES (voseo) and EN catalogs.
- The repository is public: no email of the author, no dump and no address of the database in it, nor in its CI artifacts.
- One commit per finished task; one PR for the block, merged by the user.

## Review Focus

1. The archer works in yards and steps from a mark at 20 yd (18.288 m): +5 must land on the mark at 25 yd itself, not on an estimate beside it. (Task 1)
2. The archer clears the field to type another distance: the big reading must not jump to `4 m` while they are on their way to `47`. (Task 1)
3. The phone was locked and unlocked: the browser drops the wake lock by itself, and the switch still says "on". (Task 2)
4. A comment is sent, the answer is lost and the archer presses again: it must arrive once and count once. (Task 3)
5. A comment carries terminal control characters: listing it must not rewrite the author's terminal. (Task 3)

---

### Task 0: Spec and dictionary

**Files:** `docs/spec/SIGHT-MAPPER-SPEC.md` (RF-X-11 and RF-ACC-08 new; RF-CAL-03 already covers the free distance), `docs/DICCIONARIO.md` (`feedback`), `docs/errors.md` (`SM-CORE-429-001` also for comments), `docs/FUNCIONAL.md`, `docs/UX-UI.md` §4.2.

- [x] Texts written; no new error codes.
- [x] Commit `docs(docs): plan the delivery block step by step`.

### Task 1 (F3-01): Any distance from the sight screen

**Files:** new `apps/pwa/src/features/sight/quick-distance.tsx` + test; `sight.logic.ts` + test; `sight-screen.tsx`; both catalogs; `apps/pwa/e2e`.

**Produces:** `stepDistance(distanceM: number, delta: number, system: UnitSystem): number` in `sight.logic.ts`; `<QuickDistance distanceM system unit onChange />`.

- [x] `stepDistance` tests: `(40, 5, 'metric')` → 45; from 18.288 m in yards, +5 equals `readDistance('25', 'imperial')` exactly, for every whole yard from 1 to 328; a distance between two whole ones goes to the next whole one (`18.29` m, +1 → 19, −1 → 18, +5 → 23); clamped to 1 unit and to 300 m.
- [x] Row `−5 −1 [field] +1 +5` under the big reading. The field is the native decimal keyboard. What is typed applies 400 ms after the last key, or at once on Enter or on leaving the field; out of range or not a number says so and leaves the reading alone.
- [x] Without enough marks the reading says how many are missing (`SM-CALC-422-001/-002`, already in `calcFailureText`).
- [x] E2E: marks at 40 and 50, ask for 47 in three taps or fewer, `≈` on screen, same page. Axe clean.
- [x] Commit `feat(pwa): ask for any distance from the sight screen (F3-01)`.

### Task 2 (F3-02): The screen stays on

**Files:** new `apps/pwa/src/features/sight/keep-awake.tsx` + test; `app/preferences.ts` + test; `sight-screen.tsx`; catalogs.

**Produces:** `useWakeLock(active: boolean): void`; `keepAwake: boolean` and `setKeepAwake` in `usePreferences` (key `sm.keepAwake`, default off).

- [x] Tests with a fake `navigator.wakeLock`: asks once when on; asks again on `visibilitychange` to visible; releases on leaving the screen and on switching off, also when the request was still in flight; a refusal (low battery) breaks nothing; with no support there is no switch.
- [x] Commit `feat(pwa): keep the screen on at the range (F3-02)`.

### Task 3 (F1-48): Comments without a GitHub account

**Files:** `packages/schemas/src/account.ts`; account module (`domain/feedback.ts`, `application/send-feedback.ts`, `infrastructure/feedback-repository.ts`, `routes.ts`); migration `…-feedback-indexes.js`; `composition-root.ts`; tests (`feedback.test.ts`, attack, export, purge); `scripts/feedback.mjs` + test; PWA `features/feedback/`, route `_app.feedback.tsx`, menu.

**Produces:** `POST /api/v1/feedback` `{ id, message (1..1000, trimmed), appVersion (x.y.z) }` → 201 `{ id }`; `EXPORT_SCHEMA_VERSION = 4` with `feedback`.

- [x] API tests: 201 and stored with the session's `userId`; a `userId` in the body is ignored; sixth in 24 h → 429 `SM-CORE-429-001` with `retryAfterS`; a replay with the same key neither duplicates nor counts; in the export; gone after the purge; another archer never sees it.
- [x] Script lists date, version and message, newest last, with no ids and no control characters.
- [x] Screen: text area with the remaining count, says it needs signal, keeps the text on failure, thanks on success.
- [x] Commit `feat(account): send a comment from the app (F1-48)`.

### Task 4 (F0-20): Ready to go out, short of the accounts

**Files:** `docs/runbooks/release-mvp.md` rewritten for one environment; new `ops/backup/` (Dockerfile, `backup.sh`, `railway.json`), `scripts/check-restore.mjs` + test.

- [x] The backup service dumps, compresses, uploads to a private bucket with the date in its name and fails loudly on any step. No credentials in the image or the log.
- [x] `check-restore.mjs` compares counts per collection between two databases and exits 1 on a difference. The comparison is run once for real against a local replica set, and the whole trip in CI (there is no Docker on the author's computer).
- [x] The runbook says, step by step, what only the author can do.
- [x] Commit `feat(infra): copy the database every night and prove it comes back (F0-20)`.

### Task 5: Close

- [x] lint, typecheck, build, coverage, tooling tests, audit, Lighthouse, whole E2E.
- [x] BITACORA, ACTION-PLAN, CLAUDE.md. PR for the block.

## Decisions taken here, to confirm

1. **Native keyboard**, not our own keypad: it is the one every phone already has, and it costs no JS.
2. **Backups go to a private Railway bucket.** GitHub artifacts of a public repository can be downloaded by others. The alternative is a paid Atlas tier.
3. **No domain, no emails:** an archer who forgets the password cannot recover it alone. The runbook says so before inviting anyone; Google sign-in or a domain solves it later.
4. **Keep-awake starts off:** it costs battery, so the archer chooses it.

## Needs the author

Railway and Atlas accounts, secrets, the first deploy, the restore of a production copy, the phone test of F4-06, and the friends (F1-22).
