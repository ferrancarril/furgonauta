# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Furgonauta: an offline Windows desktop app (Tauri 2 + Rust + SQLite, React + TypeScript + Mantine)
for a small transport company (~23 workers, ~10 vehicles) that delivers furniture and appliances. One
user, an older, non-technical person, on his own laptop. The README has the feature list and where
data lives.

- **Everything the user sees is in Spanish**, in plain words (no jargon), and so are code comments,
  commit messages and the README. Keep it that way.
- No code signing (the owner doesn't want to pay for it). The installer is unsigned NSIS, per user.
- Never put real company data (workers, DNIs, salaries, plates…) in the repo, tests or commits: the
  repo may become public. Demo and test data are invented (`src-tauri/src/seed.rs`).

## Commands

```sh
npm ci                     # frontend deps
npm run app                # dev app with the real data folder (hot reload)
npm run demo               # dev app with a separate demo DB, auto-seeded (use this to try things)
npm run typecheck          # tsc --noEmit
npm run build              # typecheck + vite build (dist/ is needed before any cargo build/test)
npm run bindings           # regenerate src/bindings.ts after changing a Rust type the UI uses
npm run installer          # NSIS installer in src-tauri/target/release/bundle/nsis/

cd src-tauri
cargo test                                  # all backend tests (also rewrites src/bindings.ts)
cargo test dashboard::tests::reminds        # one test (filter by path/name substring)
cargo clippy --all-targets -- -D warnings   # CI treats warnings as errors
```

- `tauri::generate_context!` needs `dist/` to exist, so on a fresh checkout run `npm run build` before
  `cargo test`.
- While the dev app is running on Windows its exe is locked, so a `cargo test` that relinks it can fail.
  Use another target dir for tests then (`CARGO_TARGET_DIR=<somewhere outside the repo>`); never
  leave a build folder inside the repo.
- Env vars: `FURGONAUTA_DEMO=1` (same as `--demo`), `FURGONAUTA_DATA_DIR=<dir>` (isolated data
  folder, used for end-to-end tests).

## CI and releases

`.github/workflows/ci.yml` runs on Windows for pushes to `main` and for PRs: `npm run build`,
`cargo test --locked`, a check that `src/bindings.ts` is unchanged, `clippy -D warnings`, and the
installer (uploaded as an artifact). Pushing a tag `vX.Y.Z` also creates a GitHub Release with
`Furgonauta_X.Y.Z_x64-setup.exe`; the job fails if the tag doesn't match the built version.

- **In-app updates** (`tauri-plugin-updater`, `src/components/UpdateFooter.tsx`): the app reads
  `latest.json` from the latest Release. On tags, CI builds with `src-tauri/tauri.release.conf.json`
  (`createUpdaterArtifacts`) and the secrets `TAURI_SIGNING_PRIVATE_KEY` /
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` to produce the `.sig`, and the release job writes
  `latest.json`. Normal builds aren't signed. Keep `@tauri-apps/plugin-updater` and the crate on the
  same minor version. Never commit the private key; only the public one goes in `tauri.conf.json`.
- `src-tauri/windows/installer-hooks.nsh` (NSIS hooks, UTF-8 with BOM): when updating from the app, the
  installer waits for the old `furgonauta.exe` to be free before Tauri's Restart Manager check, which
  otherwise could abort with «Permisos insuficientes para cerrar Furgonauta» while the old app is still closing.

- To release, bump `version` in **all three**: `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`,
  `package.json`.
- `tauri build` refuses to run if the npm `@tauri-apps/api` and the Rust `tauri` crate differ in
  minor version. The npm packages are pinned with `~2.12.x` for that reason; upgrade both sides
  together.
- Actions are pinned by commit SHA with the version in a comment.

## Architecture

### Backend (`src-tauri/src`)

- **One module per domain** (`vehicles`, `odometer`, `employees`, `fuel`, `expenses`, `teams`,
  `absences`, `documents`, `invoices`, `analytics`, `dashboard`, `backup`, `exports`, `imports`,
  `trash`, `settings`). Each has plain functions taking `&rusqlite::Connection` and its own `#[cfg(test)]`
  tests against `db::open_in_memory()`. Test fixtures such as `vehicles::tests::sample` and
  `employees::tests::sample` are reused across modules.
- **`commands.rs`** is a thin `#[tauri::command(async)]` layer: lock `AppState.db` (one
  `Mutex<Connection>`), call the domain function. A new command must also be registered in the
  `invoke_handler` list in `lib.rs` and get a typed wrapper in `src/api.ts`.
- **Transactions:** use `util::atomic` / `util::Atomic` (SAVEPOINT based, so they nest), never
  `conn.transaction()`. Domain functions call each other inside one another's transactions, and the
  Excel import runs real create functions inside `util::dry_run` (rolled back) to build its preview.
- **Storage conventions:** money in integer cents (`*_cents`), litres in hundredths
  (`liters_centis`), dates as ISO `YYYY-MM-DD` text, months as `YYYY-MM`. Fixed-value strings are
  enforced by SQL `CHECK`s and exposed to TS as unions via `#[ts(type = "...")]`.
- **Migrations:** `src-tauri/migrations/NNN_*.sql`, listed in `db.rs` `MIGRATIONS` and applied by
  `PRAGMA user_version`. Never edit a published migration; add a new file and append it to the
  list. Before migrating, `db::open` saves a copy to `copias/antes-de-actualizar-v{N}-…`. It refuses
  a DB newer than the app. When the schema changes, update `seed.rs` too (demo mode must still
  start).
- **Costs change over time:** monthly costs live in `vehicle_cost_history` /
  `employee_cost_history` (`valid_from`), and retirement in `deactivated_on`. Analytics and dashboard
  totals must use `vehicles::costs_at` / `employees::cost_at` and the histories, not the current
  value on the row, or raising a fee would rewrite past months.
- **Deleting goes through the trash:** `trash::delete(conn, table, id, summary)` stores the whole row
  as JSON and returns a trash id that the UI uses for "Deshacer". Only tables in `trash::TABLES` can
  be trashed. `trash::purge` deletes rows and attachment files after `KEEP_DAYS` (90); a new table
  with files must be added to the purge list in `lib.rs`. Restore only writes the columns present
  in the saved JSON, so a column added later must have a default. That's why multi-part records
  such as `special_jobs` keep their members as JSON columns rather than child tables.
- **Who works where on a date:** `teams` rows are either `fijo` (the usual team of a vehicle; a new
  one closes the previous ones the day before) or `sustitucion` (a few dated days). A substitution
  never modifies the fixed teams: it is resolved when reading, so on its dates its vehicle and the
  people it takes leave their fixed team, and deleting or editing it needs no repair. Overlaps are
  checked only within the same kind. `special_jobs` (any people and vehicles for a date range) work
  the same way. Use `teams::people_on` / `teams::of_vehicle_on` (special job > substitution >
  fixed), and `src/lib/teams.ts` in the UI, never the raw rows. Migration 010 has a Rust data step
  (`db::data_fixes`) that joined the pieces an older version had cut.
  Absences nobody covers (someone absent on a working day who is still on a team or special job) come
  from `coverage::check`, which walks day by day with those same rules; both Inicio and Equipos use it.
  When the driver and the helper of a team are both away on a day, that is not a gap but a parked
  vehicle (`Parked`): teams take holidays together on purpose. Inicio counts a parked vehicle's km as up
  to date for that day. A one-person team whose driver is away is still a gap.
  `coverage::plan` gives each vehicle's status per day (complete, no helper, no driver, parked…) with the
  reason for each missing seat, including people moved to another vehicle by a substitution; the board
  in Equipos (`TeamPlan.tsx`) shows it.
- **Odometer:** a reading with `reset = 1` starts a new count. Never compute distance as
  max − min. Use `odometer::km_between`, which adds up the gaps between consecutive readings and
  skips the jump at a reset.
  A reading is what the odometer shows at the **end** of `reading_date`. Readings taken in the morning
  before leaving belong to the previous working day (`calendar::previous_work_day`: a day some active
  worker works that is not a holiday); the km screen offers both and Inicio counts a vehicle as up to
  date from that day on.
- **Counting absence days:** use `calendar::Calendar`, which knows the `holidays` table, each
  employee's `work_days` (ISO weekday digits, `"12345"` = Mon–Fri) and the
  `vacations.counting` setting (`naturales`/`laborables`), which a worker's own
  `employees.vacation_counting` overrides (`calendar::vacation_counting_for`). Holiday balances go through
  `absences::vacation_days_in_range`; sick leave (`baja`) is always counted in calendar days
  (`days_in_range`), the way the Seguridad Social counts it.
- **Holiday proposals** (`calendar::usual_holidays`) are computed from rules for any year: fixed national
  days, Jueves/Viernes Santo, 28 Feb, Sunday holidays moved to Monday (Andalucía), and for Sevilla
  capital the Miércoles de Feria (Easter + 17) and Corpus (Easter + 60). The user reviews them in a
  dialog and is told to check BOJA/BOE before saving. `CHECKED_YEARS` lists years compared against the
  published calendar; the test `usual_holidays_match_what_was_published` holds those dates. When a new
  year is published (autumn), add it to both. Legal leave reasons and their days live in
  `src/lib/leave.ts` (Estatuto de los Trabajadores, art. 37).
- **Invoices** (`invoices`): issuers (the owner as autónomo, his company…), clients, templates and
  invoices. A draft has no number; issuing gives the next number of the issuer's series in date order and
  stores a snapshot of issuer and client data. SQL triggers forbid changing (except `paid_on`) or deleting
  an issued invoice: mistakes are fixed with a corrective invoice (`rectify_invoice`) in its own series.
  Rates are in hundredths of a percent (`vat_bp`, `irpf_bp`: 2100 = 21 %); the totals maths is mirrored
  in `src/lib/invoices.ts`. The PDF is written by `pdf.rs` (no dependencies: the standard Helvetica
  fonts, WinAnsi text) with the layout in `invoice_pdf.rs`. Verifactu is not implemented yet.
- **Vehicle papers** are ordinary documents (`owner_type = 'vehiculo'`) linked by type name: the vehicle
  form lists them per type (`VehicleDocuments.tsx`, types from `DOCUMENT_TYPES` in `lib/labels.ts`) and
  uploads new ones after the vehicle is saved, without `expires_on` (insurance and ITV already warn).
- **Files** (ticket and expense photos, archived documents) live under `adjuntos/{tickets,gastos,documentos}`
  in the data folder, referenced by file name in the DB. Backup zips use `/` paths so they restore on
  any OS.
- **Data folder:** Tauri `app_data_dir()` for identifier `es.furgonauta` (`demo/` inside it in demo
  mode). On start, `adopt_legacy_data_dir` renames the folder of the app's old name
  (`es.gestiontransportes.app`) if the new one doesn't exist yet.

### TS types come from Rust

`src/bindings.ts` is generated by the test in `src-tauri/src/bindings.rs` (ts-rs 11). A new struct
the UI needs must be added to the `decls![...]` list there. `bigint` is rewritten to `number`. Use
`#[ts(optional = nullable)]` for optional input fields. `src/api.ts` re-exports these types and
wraps every `invoke`. Don't hand-edit `bindings.ts`; CI fails if it is stale.

### Frontend (`src`)

- No router. `App.tsx` holds the current `Page` plus an optional `NavIntent` (`action: "new"`,
  `vehicleId`, `employeeId`, `tab`) so other screens can open a specific record or form. Dashboard
  alerts are clickable through `alertTarget()` in `DashboardPage.tsx`, which routes by
  `subject` / `vehicleId` / `employeeId`. Keep it in sync when adding a new kind of alert in
  `dashboard.rs`.
- Shared UX helpers, to be used instead of browser dialogs:
  - `lib/undo.tsx` (`deleteWithUndo`): delete with an undo notification.
  - `lib/confirm.tsx` (`confirmAction`): Mantine confirmation modal.
  - `lib/dirty.ts`: `useDirty(id, isDirty)` on forms or sheets with unsaved input; navigation in
    `App.tsx` awaits `confirmDiscard()`.
  - `components/CreatableSelect.tsx`: use it (not a plain `Select`) for any list of vehicles, workers,
    issuers or clients. Its last option, «Añadir…», opens that record's form on top and picks the new
    record; the form's `onSaved` returns the saved record for that. Pass the parent's reload as
    `onCreated`.
  - `lib/suggest.ts` (`showAllWhenChosen`): give it as `filter` to an `Autocomplete` of suggestions so
    reopening it after choosing still lists everything.
- Global behaviour set in `main.tsx`: larger font sizes (the user is older), modals don't close on an
  outside click, and Ctrl+Enter submits the focused form. List rows open their edit form on click
  (`className="clickable-row"`); their action-menu cell calls `stopPropagation` because React bubbles
  portal clicks.
- Photos are downscaled in the browser before upload (`lib/files.ts` `preparePhoto`); PDFs pass
  through.
- Formatting helpers are in `lib/format.ts` (Spanish number and date formats) and labels for enums in
  `lib/labels.ts`. Charts use a fixed categorical palette defined in `AnalyticsPage.tsx`; keep the
  order.

### Guided tour (`src/tutorial`)

- One chapter per screen in `tutorial/chapters/*.ts`, listed in order in `chapters/index.ts`. A
  step lights up the element marked `data-tour="<id>"` (ids prefixed with the page; form Cancel buttons
  use `formulario-cancelar`). For Mantine inputs put it in `wrapperProps` so the label is included.
  `click` opens a tab before the step; `advanceOn: "click"` makes the user do it; steps inside a form the
  tour opened get `modal: true` and end on its Cancelar, so nothing is ever saved.
- **Every user-visible feature gets tour steps in the same change**, with `since` set to the version
  that will ship it. Users who already know an older version are offered only the steps newer than
  theirs (`tutorial.seen_version` in `settings`); people with data and no record count as knowing
  `BASELINE_VERSION` (0.2.0). Step ids are stable: renaming one doesn't make it "new" but drops its
  history, and changing `since` of an old step makes it show up as news again.
- The «Ayuda» page repeats everything, one chapter or one version's news; the sidebar button explains
  the current screen (`chapterForPage`). Text is for the owner: plain Spanish, button names in bold.

## Windows editing gotcha

On Windows, don't rewrite source files with PowerShell `Get-Content`/`Set-Content` (it double-encodes
UTF-8 and corrupts the Spanish accents). Use the Edit/Write tools, or .NET with explicit UTF-8.
