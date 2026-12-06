# GymLog

A personal, offline-first gym notebook (PWA). Records exercise name, weight (kg), reps, sets and date: nothing else. Arabic RTL interface, dark theme, built for iPhone.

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

### Data model

```
Workout      { id, date (YYYY-MM-DD, unique), createdAt, updatedAt }
  └─ Exercise    { id, workoutId, name, order, createdAt }
       └─ ExerciseSet { id, exerciseId, weight, reps, setNumber, createdAt }
```

- One workout per calendar day, enforced by a unique index and a transactional get-or-create. "Start workout" reopens today's workout if it exists.
- Deleting a workout or exercise deletes its children in the same transaction. Deleting a set renumbers the rest.
- Validation: name is not empty; weight is ≥ 0 and allows decimals (12.5 / 17.5 / 22.5); reps is a positive integer. Arabic-Indic digits and `٫`/`,` decimal separators are accepted. Invalid input is highlighted and never saved.

### Data entry

- Every valid change is saved immediately. There is no save button.
- **Add set** copies the previous set, so usually only one number changes. The first set of an exercise uses the numbers from last time you did that exercise (matched by name, ignoring case), or opens an empty entry row.
- Each exercise shows a small "آخر مرة" (last time) line with your previous sets.
- The workout date can be changed from the calendar icon, which is useful for logging a past session.

### Backup format

```json
{ "app": "gymlog", "schemaVersion": 1, "exportedAt": "ISO-8601",
  "workouts": [...], "exercises": [...], "sets": [...] }
```

### Project layout

```
src/
  components/{layout,workout,exercise,common}/
  pages/        HomePage, WorkoutPage, HistoryPage, SettingsPage
  db/           database.ts, workoutRepository.ts, backupService.ts
  hooks/        live queries, router, autosave field
  types/  utils/  styles/
tests/          Vitest + fake-indexeddb
e2e/            Playwright (iPhone 14 viewport, includes offline reload)
scripts/        generate-icons.mjs (dependency-free PNG icon generator)
```

## Tests

- **Unit (`npm test`)** covers: one workout per date (even with concurrent calls), adding, editing and deleting exercises and sets, renumbering, cascade deletes, validation, history summaries, export → clear → import round trip, duplicate-free re-import, same-date merge, rejection of malformed files, and rollback when an import fails.
- **E2E (`npm run test:e2e`)** covers the full workflow in an iPhone-sized viewport: create a workout, add exercises (Arabic and English), add, edit and delete sets, reject invalid input, reload and check persistence, **go offline and reload**, keep editing offline, export, clear all, import, re-import without duplicates, and edit and delete a past workout. It also checks RTL rendering.

E2E runs in Chromium. Still check on a real iPhone (Safari and the installed app), using the steps above.
