-- Per-assignment note on the roster grid: free text tied to ONE (staff, date,
-- shift) row, e.g. "đổi ca với Mai", "vào muộn 30'".
--
-- It lives on roster_shifts, not shift_templates, on purpose: a note on the
-- template would repeat itself on every cell that uses that shift, in every
-- week. Deleting the assignment takes the note with it (the note only means
-- anything alongside the shift it annotates), and re-adding the shift starts
-- from a blank note rather than resurrecting an old one.
--
-- Roster grid only - the duty-roster export and the public /today board read
-- the same table but deliberately ignore this column, so the printed A4 sheet
-- keeps fitting one page per day.
alter table public.roster_shifts
  add column if not exists note text;
