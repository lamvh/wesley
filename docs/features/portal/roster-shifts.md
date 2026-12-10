# Roster & shifts

- **Route:** `/portal/roster` - `app/portal/roster/page.tsx` (async RSC → fetches real staff + saved assignments)
- **Section:** Portal · **Access:** all staff
- **Render:** RSC page reads `?week=YYYY-MM-DD` (defaults to the current Mon–Sun week), loads `getStaff()` + `getRosterAssignments()` → client `RosterView` (editable weekly grid, keyed per week)

## Purpose
Plan the week's shifts as a **real-staff × 7-day** grid. Each staff member (pulled live from the staff directory) gets a row, **banded and ordered by role group** (Nurse → HCA → Care Takers → Kitchen, defined in Staff → Roles & groups; see "Nurse/HCA group split" below), plus a trailing "Unassigned" band for roles in no group; assign one or more shift types per staff/day and see daily staffing totals.

## Layout
Header (title + week nav + **Export duty roster** + Publish) → shift-type legend bar → the scheduler table. The grid **starts empty** - there is no pre-filled/mock schedule.

## Sections & components
| Section | Component | Notes |
|---------|-----------|-------|
| Header | inline in `roster-view` | sub = `{week title} · {n} staff · {n} shifts assigned`; ‹ › week nav (navigate `?week=`, working), **Nhập từ ảnh** (opens the image-import modal), **Export duty roster** (opens the duty modal), **Publish roster** → "Published ✓" on click |
| Shift legend | `shift-legend` | one swatch + code + time per shift type - the **real** shift templates (Supabase `shift_templates`, managed in Staff → Shift templates) |
| Scheduler | `roster-grid` | `<table>` inside a bounded **vertical scroll box** (`max-h`, `overflow-auto`): navy header (# / Staff / 7 days) **sticky at top** + each group's band header row **sticky just below it**, so the weekday and group name stay visible while scrolling · staff rows **banded by role group** (each band led by a coloured header row: group label + member count, in group order, "Unassigned" band last) with continuous row numbering · totals footer "Staff on duty" |
| Day cell | `roster-cell` | shift chips (code+time, plus that assignment's **note** underneath; hovering one **fades every other shift type grid-wide**) or faint "+"; click opens the dropdown picker (`shift-picker-popover`) — toggle shift types, "Day off" clears, footer rows **"+ Ca mới"** (create a template) and **"✎ Ghi chú"** (per-shift notes). The picker is **portalled to `document.body` (fixed, anchored to the cell)** so the grid's scroll box never clips it; it closes on scroll/resize, and **on picking a shift**. **Role-constrained + grouped:** it only lists shifts whose role shares the staff member's role group, laid out in **Group → Role → shift** sections with headers (see `rosterPickersFor`); a staffer matching no shift falls back to the full list. Leads with a **"Thường làm"** shortcut of that staffer's most-assigned shifts — see below |
| Empty state | inline in `roster-view` | when no staff exist, a dashed card points to the Staff screen |
| Image import | `roster-import-modal` → `roster-import-preview` | **Nhập từ ảnh** opens an upload step (≤6 images, ≤5MB each) → `readRosterImages` has `claude-opus-5` read the printed sheet against a catalog of the live staff + templates → a staff × Mon–Sun read-back to check against the photo, with unresolved cells listed separately → `applyRosterImport` writes. Writes into the **week on screen**, never a date read off the photo. See "Bulk-filling a week from a printed sheet" below |
| Duty roster export | `duty-roster-modal` → `duty-roster-preview` → `duty-sheet-document` | **Export duty roster** opens a config modal (scope: single day / whole week only) → full-screen A4 print preview built from the live grid. Each A4 sheet is the shared **`DutySheetDocument`** (`components/portal/roster/duty-sheet-document.tsx`) — the **same component the public `/today` board renders**, so export and board are pixel-identical. Sheet chrome: navy + gold header rule, centred serif "Duty Roster" title with an italic "Daily staff assignments · MON 13/07/26" subtitle, a **Wesley | The Lodge** building header row, then shifts grouped under **centred band headers**, each band split into **two per-building columns** (Wesley left / The Lodge right) by the building each shift belongs to (`ShiftType.building`, from `shift_templates.building_id`) - empty column shows an em-dash. **Each shift is placed by the group of _its own role_** (`ShiftType.role → RoleDef.groupId → RoleGroup`), **not the staffer's roster band** - a staffer covering a shift outside their band (e.g. a nurse on a kitchen shift) appears under that shift's group. Bands render in group `sortOrder`; a shift whose role maps to no group (or is unrestricted) falls into a trailing **Unassigned** band. **Kitchen is a single band shared across both buildings** (fills the Wesley column, Lodge blank), held separate by `buildDutySheets` (any group whose label matches `isKitchen` from `lib/today-board.ts`) — matching `/today`. Names in caps; a dual-segment shift time prints one line per segment. `window.print()` / native print CSS renders exactly **one A4 page per day** (single-day export no longer spills onto a second page). Deep-linkable via `?duty=1`. Builder: `lib/duty-roster.ts` (`buildDutySheets`, returns `sections` + `kitchen`). **On-call re-added (2026-07-20)** as a read-only strip below the building header - sourced live from the roster grid's per-day on-call row (`onCallByDay`, resolved staff id → name), no separate modal input; **Chef stays dropped** per design v2.5 (never persisted, out of scope). **Default export scope is "day"** (`DUTY_DEFAULTS`, `lib/duty-roster.ts`) - opening the modal and printing without touching the toggle prints the current day only, matching the design source's default. **Eyebrow "Wesley Home & Care"**, **footer** just the date, right-aligned (both live in `DutySheetDocument`). |

## Data consumed
- **Staff rows:** `getStaff()` (Supabase `staff`, `StaffRecord`) - name/initials/color on the grid; roles + groups (`getRoles()` / `getRoleGroups()`, `lib/data/roles.ts`) drive the banding via `groupStaffForRoster()` (`lib/roster-grouping.ts`). A staffer whose roles span multiple groups bands into their **`rosterGroupId` override** when set (chosen in the Staff form); otherwise the **earliest eligible group** by sort order. Single-group staff are unambiguous and never need the override. **Within a band**, staff are ordered by their role priority (`staff_roles.sort_order`, set in Roles & groups) - e.g. Registered Nurses appear above Carers.
- **Saved assignments:** `getRosterAssignments(weekStartISO, weekEndISO)` (`lib/data/roster.ts`) → Supabase `roster_shifts` rows for the visible week, folded into a `RosterGrid`.
- **Shift vocabulary:** `getRosterShiftTypes()` (`lib/data/roster.ts`) → maps the real Supabase `shift_templates` for the roster's building (via `getShiftTemplates(BUILDING)`) into the `ShiftType` shape the legend/picker/grid consume; each carries its **`role`** for the per-staff picker constraint. Cells reference these template ids; an assignment whose template was deleted is skipped rather than crashing.
- **Per-staff pickers:** `rosterPickersFor(staff, roles, shiftTypes, groups)` (`lib/roster-grouping.ts`) → `staffId → RosterPickerGroup[]`: the same role-group filter (a shift is offered only to staff holding a role in the shift role's group; role-less shifts are unrestricted), then folded into **Group → Role → shift** sections. Each `RosterPickerGroup` has a role-group `label` header and `roles[]`; each `RosterPickerRole` has the role `label` sub-header + its `shifts`. Groups order by `RoleGroup.sortOrder`; roles by `RoleDef.sortOrder`. Shifts whose role maps to no group fall into a trailing **"Unassigned"** section; truly role-less shifts into a trailing **"Any role"** section. `roster-cell` renders the nested sections (group header → role sub-header → shift buttons).
- **Assigned-but-out-of-scope shifts:** a shift already assigned in a cell but not in that staffer's role-filtered options (e.g. the shift's role was removed from the staffer, or the staffer's role changed after assigning) is still surfaced in the picker under a trailing **"Assigned · other roles"** section — computed per-cell in `roster-cell` from `ids` vs the shift ids in `pickerDefs` — so it stays visible and can be toggled off (never silently stranded).
- **Scaffold/helpers:** `getRosterDays(weekStart)`, `dailyTotals()`, `totalShifts()`, `rosterWeekTitle()`, week helpers (`weekStartOf`, `toISODate`, `parseISODate`, `shiftWeek`) from `roster-schedule.ts`.

## Variants & states (client)
- `grid: RosterGrid` - `grid["{staffId}::{YYYY-MM-DD}"] = shiftId[]`, **seeded from `initialGrid`** (saved week). `RosterView` is keyed by `weekStartISO` so it reseeds when the week changes. `openCell` (open popover), `published` (label toggles).
- `onCallByDay: Record<dateISO, staffId>` - **seeded from `initialOnCallByDay`** (saved week), same reseed-on-week-change behaviour as `grid`.
- `dailyTotals` / `totalShifts` recompute from the grid on every edit (optimistic).

## Interactions
- Click cell → open picker; toggle a shift type → add/remove **and the picker closes**; "Day off" → clear (also closes). Closing on pick suits the data: only ~1.5% of filled cells hold more than one shift (max 2), so keeping the picker open cost a dismissing click on nearly every assignment. Stacking a second shift means reopening the cell.
- **Auto-save:** every toggle updates local state optimistically **and** calls a server action (`toggleRosterShift` / `clearRosterCell` in `lib/actions/roster.ts`) that upserts/deletes the `roster_shifts` row and `revalidatePath("/portal/roster")`.
- **On-call auto-save:** picking a name in the grid's On-call row updates local state optimistically **and** calls `setOnCallDay` / `clearOnCallDay` (`lib/actions/roster.ts`), which upsert/delete the `roster_on_call` row for that date.
- **On-call row shows no avatar (2026-08-03):** each day holds one name and the select already spells it out, so the badge (and its dashed empty-state circle) only ate the width the name needed in a 7-column row. `OnCallOption` is now `{ value, label }` — `initials`/`color` were dropped rather than left as data nothing reads. Staff rows keep their badge: there it is the only identifier in the column.
- **Week nav:** ‹ › push `?week=` ±7 days via the router; the RSC reloads that week's saved assignments (grid + on-call).
- **Copy last week:** toolbar **"Copy tuần trước"** copies every staffer's shifts **plus the On call row**; the **⟲** button that appears on a staff row when hovered copies just that person (their shifts + their own on-call days). See "Copy last week" below.
- **Staff detail:** clicking a row's avatar + name opens that staffer's editable detail form (the shared `StaffForm`). See "Staff detail from the roster" below.
- **Show / hide times:** toolbar **"Hiện giờ / Ẩn giờ"** toggles the time line on chips and in the picker. Off by default, and persisted — see "Shift times are opt-in" below.
- **Per-band coverage:** each band closes with a **"Ca đã xếp / cần"** row — see "Per-band daily coverage" below.
- **Approved leave** shows in the day cell as a dashed marker — see "Approved leave on the grid" below.
- **Nhập từ ảnh** → upload sheet photos → read-back to check → write. Two server actions with a human between them, and the write re-validates every id; see "Bulk-filling a week from a printed sheet" below.
- **Export duty roster** → config modal → A4 print preview (`window.print()`). Publish flips the button label (no persistence yet).

## Tokens
Shift types carry their own `color`/`tint`/`border` (**data** → inline style on chips/legend/picker swatches, sanctioned), set per-template via the swatch picker in Staff → Shift templates (`SHIFT_PALETTE`, `lib/actions/staff.ts`) — each shift template keeps its own distinct color, not derived from role. Table header `bg-navy-deep` + `text-cream`; totals `font-serif`.

## Bulk-filling a week from a printed sheet (2026-09-09)

The weekly roster arrives as a photo/screenshot of the Excel sheet ("STAFF ROSTER 07/09-13/09") — ~150 filled cells. Two ways in, sharing one resolver:

- **Portal → Roster → "Nhập từ ảnh"** (the normal path): upload the photos, Claude reads them, **you check the read-back, then it writes**. No terminal.
- **`scripts/db/import-roster-week.mts`** (the fallback): a hand-written JSON week file. Useful with no API key, for a week typed from something other than a photo, or to re-apply a corrected file verbatim.

### The in-app flow

1. **Upload** up to 6 images (PNG/JPEG/WebP/GIF, ≤5MB each — the API's own limits). Cropping per band (Nurse / HCA / 2nd staff / Kitchen) reads more reliably than one wide shot.
2. **Read** — `readRosterImages` (`lib/actions/roster-import.ts`) hands the images plus a **catalog of the live staff and shift templates** to `claude-opus-5` and gets back one record per filled cell. Nothing is written in this step.
3. **Check** — `RosterImportPreview` re-lays the result as staff × Mon–Sun so it can be compared against the photo, with everything unresolved listed separately in red.
4. **Write** — `applyRosterImport` upserts `roster_shifts` + `roster_on_call`. A checkbox switches to wiping the week first (re-import of a corrected sheet); the default merges.

**The model answers in short refs (`S01`, `T05`), not in the sheet's wording.** The catalog it receives numbers every staffer and template, and it replies with those refs; the server maps them back to real ids. Matching "The Lodge / Sen 6:45-15:15" to the `TL: Sen 6:45 - 15:15` template is exactly the judgement a model is good at and a string normalizer is bad at, and a two-character ref is far harder to mistranscribe than a uuid. An unmatched cell comes back with `ref: ""` plus the printed text, which then gets one more chance against the name matcher before being reported. The prompt is explicit that an empty ref is better than a forced one — an empty ref reaches the operator, a wrong one silently rosters the wrong person.

**The target week is the week on screen, never a date read off the photo.** The sheet's title carries no year ("07/09-13/09"), so trusting it would let one misread digit fill a week nobody was looking at. The extracted label is displayed next to the target week in the modal header instead, for the operator to eyeball.

**Preview before write is not optional, and the write re-validates.** Vision on a dense hand-annotated sheet is good, not infallible, and a wrong shift sends someone to work at the wrong hour. The plan travels through the client between the two actions, so `applyRosterImport` re-checks every staff id, shift id and date against the DB rather than trusting what came back.

**The result is merged into the grid's own state, not fetched again.** `grid`/`notes` are seeded client state and the view only remounts on a week change, so a `router.refresh()` would leave the grid stale; the modal hands its rows back and `applyImportLocally` folds them in (a "replace" import starts from empty, since those maps only ever hold the visible week).

### Name/shift resolution (`lib/roster-import.ts`, shared by both paths)

Each entry names its staff member and shift **by id or by the text on the sheet** — the image path supplies ids, the CLI path template names — and one resolver handles both, so a name that matches in one path matches in the other. Match keys lowercase and drop everything that is not a letter or digit, so the sheet's `N= 22:45 - 7:15` finds the `N: 22:45 - 7:15` template and en-dashes in `time_label` don't fight typed hyphens (verified: no two of the 38 live templates collide under that key). Staff match on `name` **or** `preferred_name` ("Minn" → Tran Ngoc Minh). Anything matching zero or 2+ rows becomes an issue rather than a guess — and **the CLI collects every issue before writing anything**, because a half-filled week is worse than an empty one. Two live staff share the name "Tran Quynh Trang" and two share "Tien Nguyen", so a CLI week file must name those rows unambiguously ("Ivy Trang"; "Nguyen Manh Tien" by full name). The same cell read twice (two overlapping photos of one sheet) collapses to one row, keeping whichever copy carried a note.

Verified by `scripts/db/verify-roster-import-resolver.mts` against the live staff/templates, read-only: **7/7 PASS** — ids/names/preferred names resolve alike, sheet punctuation is irrelevant, the ambiguous and unknown cases are reported rather than guessed, a duplicate read collapses with its note, weekday columns land on the right dates, and a non-Monday `weekStart` is rejected.

### CLI path

1. Write the week to `scripts/db/roster-weeks/<weekStart>.json` — one entry per staff row, one array of shift-template **names** per weekday column. `weekStart` is the Monday (validated); `buildingId` owns the week (rows may still use Lodge templates).
2. `npx tsx scripts/db/import-roster-week.mts scripts/db/roster-weeks/<weekStart>.json --dry` — resolves and prints the plan without writing.
3. Re-run without `--dry` to write; `--replace` wipes that building's week first, the default upserts.

### Sheet conventions worth knowing (they are also in the model's prompt)

- **`TL:` prefix = The Lodge**, not Team Leader — `TL:6:45 - 15:15` on the RN row is the Lodge RN template, `TL:N SHIFT` is `TL: Night shift`. The one genuine team-leader shift is spelled out ("Team Leader 16:00-20:00").
- **Two shifts in one cell** (`8:00-15:30 TL` + `16:15 -22:45 TL`, or Luna's Saturday) = two entries; the grid stores one row per shift.
- **A label on top of a shift** ("Orientation", written above `TL:15:00-22:30`) is a per-assignment note → `roster_shifts.note`.
- **The `On call` header row** is not a shift — it maps to `roster_on_call`.
- Only **Active** staff are offered to the matcher, matching the grid (a deactivated person holds no roster row). A new hire on the sheet has to exist in `staff` first — "Wei Zhang" (HCA, Wesley) was added on 2026-09-07 for that reason, with a blank week.

Week 2026-09-07 → 2026-09-13 was filled through the CLI path before the in-app path existed: **151 assignments + 7 on-call days, 2 notes**, all names resolved on the first dry run.

## Approved leave on the grid (2026-07-27)

A day cell shows a dashed **leave marker** (the request's type) when an approved leave request covers that staffer on that date, so the scheduler can see who is away while assigning.

**Only approved requests appear.** A pending one hasn't been agreed yet and must not read as settled leave.

**The marker sits above any shifts rather than replacing them.** A shift assigned on an approved day off is a real clash the scheduler needs to see, so it is called out rather than hidden: the marker turns from amber to rust and gains a ⚠ when the cell also holds shifts, with the count in its tooltip.

`getApprovedLeaveByDay(weekStartISO, weekEndISO)` (`lib/data/roster.ts`) returns `"{staffId}::{dateISO}" → leave type`. Requests are clamped to the visible week and walked a day at a time, so a request that starts before or ends after the week marks only the days inside it. An **open-ended** request (`to_date` null) runs from its start to the end of the week, matching how `getStaff()` decides who is on leave today. A read failure returns `{}` — the marks are decoration and must never fail the page.

`approveLeave`, `declineLeave` and `deleteLeave` (`lib/actions/staff.ts`) all revalidate `/portal/roster` as well as `/portal/staff`, since each of them changes what the grid should show. `saveLeave` does not: it creates a **Pending** request, which the roster deliberately ignores.

Verified by `scripts/db/verify-roster-approved-leave.mts` (throwaway staff row on 2099 dates, cleaned up): pending is invisible, a multi-day request expands inclusively, over-long requests clamp to the week, open-ended runs to the week's end, and leave in another week doesn't leak in.

No schema change — `leave_requests` already carried everything needed.

## Per-band daily coverage (2026-07-27)

Every band closes with a **"Ca đã xếp / cần"** row: for each day, how many shifts that band's staff are assigned against how many the band needs, so an under-covered day is visible without counting chips. A short day renders bold in `text-rust`.

The requirement is not a new setting — it comes from `shift_templates.req`, the headcount each template already records, summed per role group by `shiftRequirementByBand()` (`lib/roster-grouping.ts`). `req` is populated with real values (e.g. Registered Nurse has six templates at `req` 1). Templates with no role, or a role in no group, count towards the **Unassigned** band, matching where their staff land. `ShiftType` gained a `req` field to carry it through.

**Assumption:** every template runs every day. Templates carry no per-weekday schedule, so the requirement is a flat per-day figure. A band with no `req` recorded shows a bare count instead of an `n / m` ratio.

Note the two axes differ by design: the count is of shifts assigned to **staff in that band** (the rows directly above it), whereas the duty export groups each shift by **its own role's group**. A staffer covering a shift outside their band is counted here in their band, and printed there under the shift's group.

## Shift times are opt-in (2026-07-27)

Chips and picker rows can show a shift's `time` under its name, but **most templates are named after their own hours** — `6:45 - 15:15`, `TL: 16:15 - 22:45` — so the line simply repeats the name. It is therefore **off by default**, with a toolbar toggle to bring it back for the handful of templates that carry a real name (`Chef`, `Night`, `Morning + Stock`, `KH`).

The preference is stored in localStorage under `wesley.roster.showTimes`, because `RosterView` is keyed on the week and remounts on every week change — component state would reset each time the user paged forward.

It is read through `usePersistedToggle` (`lib/use-persisted-toggle.ts`), which wraps `useSyncExternalStore`. Seeding `useState` from localStorage desyncs hydration (the server has no such value), and writing it back in an effect trips `react-hooks/set-state-in-effect`; `useSyncExternalStore` is the hook built for exactly this — it serves the server snapshot for the first paint, then re-renders with the stored one.

## Deactivated staff (2026-07-27)

A staffer who has left is **deactivated, not deleted**: the "Đang làm việc" checkbox in the staff form (edit mode only) writes `staff.status = 'Inactive'`.

`activeStaff()` (`lib/data/staff.ts`) filters them out at the roster page, so they stop occupying a row — and, since the duty sheet is built from the same bands, stop appearing on the printed sheet. Their record, leave balances and shift history are untouched, and they remain listed in Staff → Team with a grey "Inactive" badge so they can be brought back.

`status` also carries the derived "On leave" value, which is never written to the DB (see "On leave is derived" in [staff.md](staff.md)); the form only ever writes `Active` or `Inactive`.

## Staff detail from the roster (2026-07-27)

The avatar + name in a roster row is a button: clicking it opens that staffer's detail form, editable in place, without leaving the roster.

It mounts the **same `StaffForm`** the Staff screen uses (`components/portal/staff/staff-form.tsx`) rather than a roster-local copy, so editing a staff member is defined in exactly one place. `StaffForm` is a self-contained modal that submits through `saveStaff` and closes itself on success, so the roster only supplies the target record and an `onClose`. It is mounted only while a target is set — the form derives all its state at mount, so switching rows has to remount it.

No extra server-side loading was needed: `/portal/roster` already loads `getStaff()`, `getRoles()` and `getRoleGroups()`, which is exactly what the form's `staff` / `roleOptions` / `roleDefs` / `groups` props require.

One change outside the roster was required: `saveStaff` and `deleteStaff` (`lib/actions/staff.ts`) previously revalidated only `/portal/staff`. They now revalidate `/portal/roster` as well — the roster renders the same records, and the **roles** it saves decide which band a staffer sits in, so an edit made from the roster has to land back on the grid. Only `grid` and `onCallByDay` are seeded client state in `RosterView`; `staff`, `roles` and `groups` are props, so they pick the revalidated data up without a remount.

Opening the form also dismisses any open cell picker, so it isn't left hanging behind the modal.

## Picker footer actions: "+ Ca mới" and "✎ Ghi chú" (2026-08-03)

The picker stays the **compact cell-anchored dropdown** — briefly a full-screen modal, reverted the same day: seeing the whole template tree at once wasn't worth turning every shift assignment into a full-screen takeover. The popover markup now lives in `components/portal/roster/shift-picker-popover.tsx` (`roster-cell.tsx` keeps the anchoring/portal and renders the cell chips), which is the one thing kept from that detour — the file had grown past 340 lines with both concerns in it. `POPOVER_W` is exported from the popover so the box's width and the cell's anchor maths can't drift apart.

Two footer rows sit **below the shift list's scroll area**, styled as dashed action rows so they don't read as another shift to assign:

- **"+ Ca mới"** opens the **same `ShiftTemplateForm`** the Staff screen's Shift-templates tab uses, so a template is defined in exactly one place. It is the only popup in the flow.
- **"✎ Ghi chú"** swaps the list for per-shift note inputs *in the same box* — see below. Disabled when the cell holds no shifts, with a title saying why: a note is attached to a shift, so there has to be one to attach it to.

- **Seeded with the staffer's role** (`defaultRole`, `st.roles[0]`, ignored when editing and when the role isn't in the registry). Without it the form defaults to `roles[0]`, and a shift saved under a role that staffer doesn't hold is filtered straight back out of the picker it was created from — the shift would appear to vanish.
- One change outside the roster, the same one the staff-form embed needed: `saveShiftTemplate` / `deleteShiftTemplate` (`lib/actions/staff.ts`) previously revalidated only `/portal/staff`, so a template created from the roster never reached the roster. They now revalidate `/portal/roster` too — correct regardless of where the edit was made, since templates are the picker's whole vocabulary. `shiftTypes` is a prop (only `grid` / `onCallByDay` are seeded state), so the new shift lands in the pickers without a remount and without losing unsaved grid edits.
- Opening it dismisses the picker first, matching how the staff form is opened from a row.

## Full-width grid + full-screen mode (2026-08-03)

Two separate things, both about giving a 7-column × ~38-row table the room it needs:

- **The 1180px cap is gone.** `RosterView`'s wrapper is now plain `w-full`, so the grid spans the whole content area. On a 1600px screen the cap was leaving ~700px of cream either side while the day cells stayed cramped. Only this screen changed; the rest of the portal keeps its own widths.
- **"Toàn màn hình" toolbar toggle** puts the roster in a `fixed inset-0` overlay over the portal chrome (sidebar + topbar), and back again.

Details worth keeping:

- **A fixed overlay, not the Fullscreen API.** No permission to request, nothing the browser can refuse, and Esc stays ours to handle — the API's own Esc would exit without the app knowing unless a `fullscreenchange` listener kept state in sync.
- **`z-[45]`** puts the overlay above the portal chrome (topbar `z-20`, mobile tab bar `z-30`, its sheet `z-40`) but **below the cell picker (`z-55`/`z-60`) and the modals (`z-200`/`z-400`)** — those must still open on top of it. Verified by screenshot: the picker dropdown renders over the overlay.
- **Height comes from flex, not arithmetic.** In-page the grid's scroll box keeps its `max-h-[calc(100vh-230px)]` cap; in the overlay `RosterGrid` takes `scrollClass="min-h-0 flex-1"` and fills whatever the header leaves, so there is no second magic number tracking the chrome's height.
- **Esc unwinds one layer at a time** — open cell picker first, then full-screen mode — and does nothing while a modal is up, since that surface owns the key and yanking full screen out from under it would be a surprise. The handler is deliberately re-bound each render: it reads five pieces of state and a stale closure would unwind the wrong layer.

## Hover a shift to trace it across the week (2026-08-03)

Hovering any shift chip fades every chip of a **different** shift type across the whole grid (`opacity-15`, 150ms), leaving that one shift type at full colour on every day and every staff row. The scheduler's two questions — *is this shift covered all week?* and *who is on it?* — become one glance instead of a cell-by-cell scan of a 7-column × ~38-row table where every shift carries its own colour.

- **State lives in `RosterGrid`**, not `RosterView`: a hover then re-renders only the table, not the toolbar/modals above it, and there is nothing to persist. `hoverShift` + `setHoverShift` pass down to each `RosterCell`; the chips own the `onMouseEnter`/`onMouseLeave`.
- **Leave badges are not dimmed.** They mark why a day *can't* be filled, which is exactly the context wanted while checking coverage — an empty Tuesday reads differently when the badge next to it says the person is on approved leave.
- Dimmed chips stay clickable and keep their layout; only opacity changes, so nothing shifts under the cursor.

## Per-assignment shift note (2026-08-03)

Free text shown **under the shift chip** in the cell, belonging to **that one assignment** — one staffer, one date, one shift. Two shifts on the same day carry independent notes; the same shift on another day, or for another staffer, is unaffected.

**It lives on `roster_shifts.note`, not `shift_templates`.** A note on the template is a note on the *shift type*, so "đổi ca với Mai" would repeat itself on every cell using that shift, in every week — the opposite of what the note is for. Consequences that fall out of that placement, all intentional: deleting the assignment takes the note with it, re-adding the shift starts blank rather than resurrecting the old note, and **"Copy tuần trước" does not carry notes forward** (the copy inserts fresh rows; a note like "đổi ca với Mai" is about that week, not the pattern).

- **Schema:** `alter table roster_shifts add column if not exists note text` (`0030_roster_shift_note.sql`). The column **was already present on the live DB** when the feature was built — no migration had ever created it, so this is pre-existing drift the migration now documents; `if not exists` makes it a no-op there and correct on a fresh database.
- **Read:** `getRosterAssignments` now returns `{ grid, notes }` from its one existing query — the notes sit on the rows it already fetches, so a separate reader would re-scan the week for a column it had in hand. `notes` is keyed `rosterNoteKey(staffId, dateISO, shiftId)`; empty notes are left out, so "has a note" is a plain key check.
- **Write:** `setRosterShiftNote(staffId, dateISO, shiftId, note)` (`lib/actions/roster.ts`) updates the row by its **natural key** (the client never sees the row id), trims and caps at 200 chars, and writes `null` rather than `""` for an empty note. A note for an assignment that no longer exists updates nothing.
- **Saves on blur, not per keystroke** — the shift toggles are single discrete clicks, but a note is typed, and a write per character would hammer the action for one final value. The input only fires when the value actually changed.
- **Client state:** `notes` is seeded state in `RosterView` alongside `grid`, for the same reason (the view only remounts on a week change). Toggling a shift off or clearing a cell also drops the affected note keys locally, so a re-added shift doesn't show a note the DB no longer has.
- **Roster grid only.** The duty-roster export and the public `/today` board read the same table and deliberately ignore the column — the A4 sheet is fitted to one page per day, and notes would push it over.

Verified against the live DB by `scripts/db/verify-roster-shift-note.mts` (throwaway 2099 dates, cleans up): **9/9 PASS** — the column exists, the note lands on the annotated row, the other shift that day / the same shift another day / the same shift for another staffer all stay empty, two shifts on one day keep separate notes, blank text clears to `null`, and re-adding a removed shift starts blank.

## "Thường làm" shift suggestions (2026-07-27)

The cell picker leads with **Thường làm** — up to four of that staffer's most-assigned shifts, each with a `×N` tally — so the common case doesn't mean walking the Group → Role → shift tree. The full tree still follows underneath.

**Signal: total frequency per staffer, not per weekday.** Per-weekday ("she works mornings on Mondays") is the stronger signal in principle, and it was measured before choosing: as of 2026-07-27 the history held 186 assignments across 4 weeks for 37 staff, median 4 shifts each, and only **25 of 154** (staff, weekday, shift) combinations had ever repeated. A weekday-keyed suggestion would mostly be extrapolating from a single occurrence, so it was dropped. Plain per-staff frequency ranks usefully on the same data — 31 of 36 staff have at least one shift assigned twice or more.

**Window: the 8 weeks *before* the displayed week.** The displayed week is deliberately excluded — it is the week being edited, so counting it would let a shift just assigned by hand promote itself above a genuine habit.

`getShiftUsageByStaff(weekStartISO)` (`lib/data/roster.ts`) returns the **full** sorted list per staffer rather than a top-N. The picker filters it to shifts that staffer can actually be given (role-group filtered, same set the tree offers) and to shifts not already in the cell, *then* caps at four. Trimming in the reader instead would silently shrink the shortcut after a role change. Ties break on shift id so the order is stable between renders. A read error returns `{}` and the section simply doesn't render.

Verified by `scripts/db/verify-shift-usage-suggestions.mts` (read-only): window closes before the displayed week, no rows leak in from it, lists are ordered descending, and the result is rankable rather than everything tied at one.

No schema change.

## Copy last week (2026-07-27)

Pulls the previous week's assignments onto the week on screen — the whole grid from the toolbar button, or one person from the **⟲** button in their row (hidden until the row is hovered or the button is focused, so the name column doesn't carry 38 controls at once).

**Merge, never overwrite.** Shifts the target week already has are left exactly as they are; only the missing ones are added. `copyPreviousWeek(weekStartISO, staffId?)` (`lib/actions/roster.ts`) reads the previous week's rows, shifts each `shift_date` forward seven days (same weekday), and writes them with `upsert(..., { onConflict: "staff_id,shift_date,shift_id", ignoreDuplicates: true })`. That leans on the `unique (staff_id, shift_date, shift_id)` constraint `roster_shifts` has carried since `0006_roster_shifts.sql`, so the operation is idempotent — pressing the button twice adds nothing the second time.

`.select()` under `DO NOTHING` returns **only the rows actually inserted**, and that list is the action's return value (`RosterCopyResult.added`). The client merges it straight into `grid`. This matters: `grid` is `useState(initialGrid)` and `RosterView` only remounts when `weekStartISO` changes, so `router.refresh()` would re-run the RSC without the grid ever picking up the new props.

Verified against the live DB by `scripts/db/verify-roster-copy-week.mts` (uses throwaway dates in 2099 and cleans up): first copy lands on the same weekday +7d, second copy adds zero rows, copying over a hand-edited week adds zero rows, and the target cell ends up holding both the copied and the hand-added shift.

### On-call is copied too (2026-08-03)

The copy carries **both halves of the grid**: the shift cells *and* the **On call** row. `copyPreviousWeekOnCall` (private helper in the same action) reads last week's `roster_on_call` rows, moves each `on_call_date` forward seven days, and upserts with `onConflict: "building_id,on_call_date", ignoreDuplicates: true` — the same merge-never-overwrite contract, resting on the `unique (building_id, on_call_date)` constraint from `0017_roster_on_call.sql`.

- **A day that already names someone keeps that person.** This is the point of `ignoreDuplicates` here: one person per day means an overwriting upsert would silently reassign whoever the coordinator had already put down.
- **Per-row ⟲ copies only that staffer's own on-call days** (the read is scoped by `staff_id`), so a row copy stays about that one person.
- **Runs even when last week had no shifts at all** — the two live in different tables and a week can have on-call without shifts, so an empty shift source must not short-circuit it.
- **Half-failures are reported as half-failures.** The shifts are already written by the time the on-call copy runs; rather than roll them back, `copyMessage` names what did and didn't land ("Đã chép 12 ca, nhưng không chép được on-call — thử lại."). A clean run returns `message: undefined` and the view writes its own count line, counting the two halves separately ("Đã chép 12 ca + 5 ngày on-call từ tuần trước.").
- Days actually filled in come back as `RosterCopyResult.onCallAdded` and are merged into `onCallByDay` state, for the same reason `added` is merged into `grid` — no refetch would reach that state.

Verified against the live DB by `scripts/db/verify-roster-copy-week-on-call.mts` (throwaway 2099 dates, cleans up): **7/7 PASS** — both days land on the same weekday +7d, second copy adds zero, copying over a hand-edited day adds zero **and leaves that day's own person in place**, and scoping to a staffer with no on-call last week adds zero.

No schema change.

## Shift chip color history (2026-07-20)

A same-day round trip on how shift chip colors are sourced:

1. **Root cause reported:** shifts looked hard to tell apart on the grid.
2. **First fix (reverted):** `getRosterShiftTypes()` (`lib/data/roster.ts`) was changed to override each shift's chip color with its **role's** color (`staff_roles.color`/`tint`, the "Roles & groups" registry), so same-role shifts shared one color and different roles stood apart. This also surfaced a data bug: migration `0007_role_groups.sql` bulk-seeded the base role registry without setting `color`/`tint`, so every seeded role sat on the same column default (`#5B5347`/`#EFE7D7`) — the reason everything still rendered as one color right after deploying the role-color fix. `supabase/migrations/0020_backfill_role_colors.sql` backfills distinct colors for any role still on that default (from the same 8-color `PALETTE` `saveRole()` draws from for roles created via the UI) — this migration is still in place and still useful (role colors back roles' own badges/chips elsewhere), independent of the revert below.
3. **Reverted:** deriving from role turned out to be the wrong axis — shift templates were already seeded with distinct colors per shift (`scripts/db/seed-staff.mts`, sh1–sh6, six different hex triples), so role-derivation actually **collapsed** that distinction (e.g. a Carer's Morning/Afternoon/Night shifts, previously three different colors, all became the one Carer-role color). `getRosterShiftTypes()` now reads `t.color`/`t.tint`/`t.border` straight off the template again, matching what the "Shift templates" admin tab's swatch picker sets.

Because the roster grid, the cell picker popover, and the duty export sheet all read the same `ShiftType[]` from `getRosterShiftTypes()`, this is consistent across all three without touching those components.

### Widening the palette (2026-07-27)

Keeping colour per template (step 3 above) was right, but the seeded data did not actually supply enough distinct colours: 26 templates shared only 11 colour triples, and a single mustard `#87651A` sat on **eight** of them — so the grid still read as one colour.

`scripts/db/emit-shift-template-colors-sql.mts` regenerates the whole set from a palette of 14 hue families, each with a pale and a deep fill (a family only spends its deep variant once it has to cover a second shift). The families are hand-tuned rather than swept through HSL — an even HSL sweep gives wildly uneven *perceived* lightness, which is what makes chips hard to tell apart in the first place. The script **refuses to emit** if any ink/fill pair drops below WCAG AA 4.5:1, and warns if two shifts would land on the same colour. Result: 26 templates, 26 distinct colour pairs.

A second strategy that assigns hue by time of day (`--strategy=timeofday`, warm morning → cool night) is implemented but **not used**: with 26 shifts it collides in 8 places (only 18 distinct pairs), because there are far more morning shifts than a band has families to spend.

Data-only change — output is `supabase/seed/0005_shift_template_colors.sql`, one `update` per template id touching just the three colour columns, safe to re-run. Regenerate after adding or removing a template.

## Nurse/HCA group split (2026-07-20)

The roster band "Nurses & HCAs" (`role_groups` id `nurses_hcas`, seeded by `0007_role_groups.sql`) grouped `Registered Nurse`, `Carer`, and `Team Leader` into one band. Split into two distinct bands: **Nurse** (`Registered Nurse`) and **HCA** (`Carer`). `Team Leader` is deliberately left **unassigned** (not merged into either), an explicit call rather than a default — it now bands into the trailing "Unassigned" group like any other role with no `group_id`.

`supabase/migrations/0021_split_nurse_hca_groups.sql` adds the two new `role_groups` rows (`nurses`, `hcas`), reassigns `staff_roles.group_id` for the three affected roles, and deletes the old `nurses_hcas` group (safe: `staff_roles.group_id` is `on delete set null`, so any straggler drops to Unassigned rather than orphaning). No app code change — `groupStaffForRoster()` (`lib/roster-grouping.ts`) already bands purely off `role_groups`/`staff_roles` data.

## Removed
- The mock **Leave & requests** section (staff Leave lives on the Staff screen).
- The mock roster staff (18 fabricated people), pre-filled default grid, and the Pos column.

Note: the **Duty roster export** was reinstated (rebuilt on real staff + real templates + role bands); see the Duty roster export row above.

## Persistence
- **Table:** `roster_shifts(id, building_id, staff_id, shift_date, shift_id, created_at)` - one row per assigned (staff, day, shift), `unique(staff_id, shift_date, shift_id)`, `staff_id` FK `on delete cascade`, RLS read/write for authenticated. Migration `supabase/migrations/0006_roster_shifts.sql` (apply via `scripts/db/apply-migration.mts`).
- Grid keys use `staffId::date` (not a positional row/col index) so assignments stay attached to the right person when the staff list reorders.
- **Table:** `roster_on_call(id, building_id, on_call_date, staff_id, created_at)` - one row per date, `unique(building_id, on_call_date)` (a later pick replaces via upsert), `staff_id` FK `on delete cascade`, RLS read/write for authenticated. Migration `supabase/migrations/0017_roster_on_call.sql`. `getOnCallByDay(weekStartISO, weekEndISO)` (`lib/data/roster.ts`) loads the visible week's assignments; option `value` in the picker is the staff **id** (not name), matching how it's now stored.

## Preferred name (2026-07-22)
- `staff.preferred_name` (nullable, migration `0023_staff_preferred_name.sql`) — the name a staffer likes to be called. When set, it shows **in place of** the legal name on the roster grid (staff-row chip), the on-call picker/row, and the **duty-export sheet** — all via the shared helper `staffDisplayName(s) = s.preferredName || s.name` (`src/lib/staff-display.ts`). Falls back to `name` when empty.
- Entered on the **Staff form** ("Preferred name" field, optional); persisted by `saveStaff` (`preferred_name`). Avatar **initials/colour stay derived from `name`** (unchanged). The Staff Team table keeps showing the legal `name`.
- `/today` applies the same fallback server-side in the `today_on_duty`/`today_on_call` RPCs — see [today-roster.md](../marketing/today-roster.md).

## Out of scope (this phase)
Copy-last-week, publishing a locked/`published_at` week. Assignment persistence + week navigation are now implemented.

## Fixed (2026-07-20): duty print showed duplicate pages

Reported: "bấm print duty mặc định lại export ra 2 trang" (default print gave 2 identical pages) and, for whole-week export, "print still show duplicate monday page" (Monday repeated instead of the other days). Two distinct causes, both fixed:

1. **Wrong default scope.** `DUTY_DEFAULTS` was `{ scope: "week", day: 0 }` - opening "Export duty roster" and printing without touching the toggle exported the whole week (up to 7 pages), not the single current day the design defaults to. Fixed to `{ scope: "day", day: 0 }` (matches `.design-src`'s `dutyForm: { scope: pick('dutyScope', 'day'), ... }`).
2. **`position: fixed` print duplication.** `DutyRosterPreview`'s full-screen overlay wrapper was `fixed inset-0`. Per CSS2.1 §9.3.1, `position: fixed` boxes are repeated on every printed page (this is how print CSS makes running headers/footers) - so the overlay, and the `.duty-sheets` it positions, redrew the first sheet on top of every page instead of letting each day flow to its own page. Fixed by adding a `duty-preview-overlay` class and a `@media print` override that drops it to `position: static` (see `globals.css`), so `.duty-sheets`' own `position: absolute` + `.duty-sheet:not(:last-child) { page-break-after: always }` drive pagination normally.

Also removed the `overflow: hidden` on `.duty-sheet` added by the earlier "fix in single-day tràn 2 trang" pass (2026-07-20, same day) - that hypothesis (overflow-hidden + absolutely-positioned header bars causing duplication) didn't reproduce in an isolated headless-Chrome repro and is superseded by the `position: fixed` finding above; content is sized to fit one page by design, so the clip was unnecessary defense.

**Not independently verified with an automated print-page-count check** - a headless `--print-to-pdf` repro was built to test hypotheses but gave inconsistent/unreliable pagination results unrelated to the actual fix (didn't even paginate a trivial 3-page test correctly), so it couldn't confirm the final state. `tsc`/eslint/`next build` are clean and the change is structurally minimal, but please verify visually: `/portal/roster` → Export → Single day → Print, and → Whole week → Print, before treating this as closed.

## Weekly hours column (2026-07-27)
The grid ends in an **Hours · This week** column (`roster-hours-cells.tsx`): paid hours + shift count per staff row, a subtotal on each band footer, and the week's grand total in the "Staff on duty" row.

**Computed client-side from the grid, not fetched.** The roster is interactive, so a server-read figure would show the last saved arithmetic while the user is mid-edit - read as the saved truth, and wrong. `staffWeekHours()` (`lib/mock-data/roster-schedule.ts`) walks the same `grid` the cells render from, so the total moves with every assignment. This required adding `paidHours` to `ShiftType`, which previously carried everything about a shift template *except* its hours.

A shift whose template has no `paid_hours` contributes **0 hours but still counts as a shift**, so an unconfigured template shows as a gap between the two numbers rather than disappearing. All 26 templates currently in use have hours set.

Same arithmetic as the Payroll tab's `getPayrollHours()`, which reads the persisted rows server-side. Two paths to one number is where drift lives, so `scripts/db/verify-roster-week-hours.mts` asserts they agree - **4/4 PASS** on the real week (34 staff, 140 shifts, 1049 hours), per staffer and in total.
