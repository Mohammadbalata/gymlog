# GymLog

A personal, offline-first gym notebook (PWA). Records exercise name, weight (kg), reps, sets and date, with a personal Push / Pull / Legs plan: exercise library, workout templates, weekly schedule, and "last time" hints. Arabic RTL interface, dark theme, built for iPhone.

No accounts, no servers, no network requests after the first load. All data lives in IndexedDB on the device.

## Quick start

```bash
npm install
npm run dev          # development server (service worker disabled in dev)
npm run build        # typecheck + production build into dist/
npm run preview      # serve dist/ on your LAN, to test the real PWA build
npm test             # unit tests (repository, backup, validation)
npm run test:e2e     # browser tests in an iPhone-sized viewport (needs: npx playwright install chromium)
```

## Install on iPhone

A PWA must be installed from an **HTTPS** address the first time. After that it runs offline.

1. Deploy `dist/` to any static HTTPS host (GitHub Pages, Netlify, Cloudflare Pages, Vercel…). The app uses relative paths and hash routing, so it works from any sub-path and needs no rewrite rules.
2. Open the URL in **Safari** on the iPhone (other iOS browsers can't install PWAs on older iOS versions).
3. Wait a few seconds so everything is cached, then tap **Share → Add to Home Screen → Add**.
4. Open GymLog from the home-screen icon. Check **Settings → العمل بدون إنترنت: جاهز ✓**.
5. Test it: switch on Airplane Mode, close the app fully, and reopen it.

**Updates:** a new version is downloaded in the background and applied the next time the app is fully closed and reopened.

## Backups (important)

Your workouts are stored only on this device. iOS keeps data for installed home-screen apps, but it isn't guaranteed in every case (for example, deleting the app, "Clear History and Website Data", or the device running very low on storage). **Export a backup regularly.** The home screen reminds you when the last backup is more than 14 days old.

**Create a backup:** Settings → **تصدير نسخة احتياطية**. On iPhone the share sheet opens: choose **Save to Files** (iCloud Drive is ideal) or AirDrop it. The file is named `gymlog-backup-YYYY-MM-DD.json`.

**Restore:** Settings → **استعادة من نسخة احتياطية** → pick the JSON file → confirm.

- The file is fully validated (structure, values, links between records) **before** anything is written. An invalid file changes nothing.
- The import runs in a single database transaction: either all of it is applied or none of it.
- It **merges** and never overwrites or deletes:
  - records that already exist (same id) are skipped, so importing the same file twice creates no duplicates;
  - if a backup workout falls on a date that already has a different workout, its exercises are added to that day's workout.
- To restore onto a fresh device: install the app, then import.

**Clear all data:** Settings → **حذف جميع البيانات**. You have to type `حذف` to confirm.

## Technical notes

| Area | Choice |
|---|---|
| UI | React 19 + TypeScript (strict) + Tailwind CSS v4, system fonts (SF Arabic on iOS), inline SVG icons |
| Storage | IndexedDB via Dexie (`src/db/database.ts`) |
| Data access | `src/db/workoutRepository.ts`: every write goes through here and multi-record changes run in transactions. `src/db/backupService.ts` handles export, validation, import and clear |
| Reactivity | `dexie-react-hooks` `useLiveQuery`: screens update after any write |
| Routing | Tiny hash router (`src/hooks/useHashRoute.ts`), with no dependency and no server rewrites |
| Offline | `vite-plugin-pwa` (Workbox `generateSW`): all built assets are precached, and navigation falls back to the cached `index.html` |

### Data model (Dexie schema v2)

```
libraryExercises  { id, name (unique, case-insensitive), category: PUSH|PULL|LEGS, createdAt, updatedAt }   "My Exercises"
templates         { id, name, category, createdAt, updatedAt }
templateExercises { id, templateId, exerciseId → libraryExercises, order }
schedule          { weekday (0=Sun … 6=Sat), plan: PUSH|PULL|LEGS|REST, templateId | null }

workouts (sessions) { id, date (YYYY-MM-DD, unique), status: in_progress|completed, startedAt, completedAt,
                      templateId, templateNameSnapshot, categorySnapshot, createdAt, updatedAt }
  └─ exercises      { id, workoutId, name (snapshot), libraryExerciseId | null, order, createdAt }
       └─ sets      { id, exerciseId, weight, reps, setNumber, createdAt, updatedAt }
```

- **Snapshots:** starting a workout copies the template's exercises (with their current names) into the session. Later template or library edits never change recorded workouts. Editing a recorded workout never changes a template.
- **Stable links:** a session exercise keeps `libraryExerciseId` even after that library exercise is deleted, so its history stays linked. Deleting a library exercise only removes it from the library and from templates.
- **Weekly plan:** seeded once (Sat PUSH, Sun PULL, Mon LEGS, Tue REST, Wed PUSH, Thu PULL, Fri REST) and stored in `schedule`; nothing in the UI hardcodes it. The first template of a category is assigned to that category's empty days; after that, each day is assigned independently (e.g. PUSH A on Saturday, PUSH B on Wednesday). The weekday comes from the device's local time.
- **One session per day**, enforced by a unique index. "Start" resumes today's session instead of creating a duplicate. A session's template can be switched only while it has no recorded sets.
- **Previous performance:** the sets of the most recent *completed* session before this one that contains the same exercise. Linked exercises match by library id, so the history is shared across templates and survives renames. Older entries that have no id (recorded before v2, or typed as free text) match by name, ignoring case. It is shown as a hint and as placeholders, and is never written into today's workout.
- Validation: name is not empty; weight is ≥ 0 and allows decimals (12.5 / 17.5 / 22.5); reps is a positive integer. Arabic-Indic digits and `٫`/`,` decimal separators are accepted.

#### Migration v1 → v2

The migration only adds things: no table is dropped, renamed or recreated. Existing rows gain the new fields:

- past workouts become `completed` (today's stays `in_progress`);
- exercises get `libraryExerciseId: null`;
- sets get `updatedAt = createdAt`;
- the schedule is seeded.

It runs inside IndexedDB's versionchange transaction, so if it fails the database stays at v1, untouched. `tests/migration.test.ts` builds a real v1 database and checks the upgrade.

### Data entry

- Every valid change is saved immediately. There is no save button.
- **Add set** copies today's previous set, so usually only one number changes. The first set starts empty, with last time's numbers shown as placeholders.
- Tap **إنهاء التمرين** to mark a session completed. Only completed sessions count as previous performance. A completed session can be reopened.
- The workout date can be changed from the calendar icon, which is useful for logging a past session.
- The bottom nav is `position: fixed`, respects the safe area, and every page reserves room for it (`--nav-h`, `pb-nav`, `scroll-padding-bottom`). On touch devices it steps aside while the keyboard is open, so it never covers the field you're typing in.

### Backup format

```json
{ "app": "gymlog", "schemaVersion": 2, "exportedAt": "ISO-8601",
  "workouts": [...], "exercises": [...], "sets": [...],
  "libraryExercises": [...], "templates": [...], "templateExercises": [...], "schedule": [...] }
```

Version 1 files still import: the missing fields are filled the same way as in the migration. The import never overwrites anything:

- a library exercise with the same name as an existing one merges into it, and references are remapped;
- a template that already exists keeps its own exercises;
- a schedule day is filled from the backup only if no template is assigned to it on this device.

### Project layout

```
src/
  components/{layout,workout,exercise,common,ppl}/
  pages/        HomePage, WorkoutPage, HistoryPage, ExercisesPage, TemplatesPage, TemplateEditPage, SettingsPage
  db/           database.ts (schema + migration), workoutRepository.ts, libraryRepository.ts, templateRepository.ts, backupService.ts
  domain/       schedule.ts (default plan, weekday → template resolution)
  hooks/        live queries, router, autosave field
  types/  utils/  styles/
tests/          Vitest + fake-indexeddb
e2e/            Playwright (iPhone 14 viewport, includes offline reload)
scripts/        generate-icons.mjs (dependency-free PNG icon generator)
```

## Tests

- **Unit (`npm test`)** covers the v1 → v2 migration on a real v1 database, the exercise library, templates (reordering, duplicating, deleting), the weekly schedule (REST days, one template on several days, different templates on Saturday and Wednesday), template snapshots, resume without duplicates, previous performance (by id, after renames and deletes, unfinished sessions excluded), and v1/v2 backups with the no-overwrite rules. It also covers: one workout per date (even with concurrent calls), adding, editing and deleting exercises and sets, renumbering, cascade deletes, validation, history summaries, export → clear → import round trip, duplicate-free re-import, same-date merge, rejection of malformed files, and rollback when an import fails.
- **E2E (`npm run test:e2e`)** covers the full workflow in an iPhone-sized viewport: create a workout, add exercises (Arabic and English), add, edit and delete sets, reject invalid input, reload and check persistence, **go offline and reload**, keep editing offline, export, clear all, import, re-import without duplicates, and edit and delete a past workout. It also checks RTL rendering. `e2e/ppl.spec.ts` runs the full PPL flow with a fixed clock: build the library, build a template, get the Saturday suggestion, log sets, finish, then on Wednesday **offline** check that last time's sets appear. It also covers renaming and deleting a library exercise with history kept, REST days, manual template choice, and the fixed nav (it doesn't move on scroll, never covers the last control, and hides while typing).

E2E runs in Chromium. Still check on a real iPhone (Safari and the installed app), using the steps above.
