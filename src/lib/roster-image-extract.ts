// Reads a photo/screenshot of the printed weekly roster ("STAFF ROSTER
// 07/09-13/09") into assignments, via Claude vision.
//
// The model is handed a **catalog of the live staff and shift templates with
// short refs** (`S01`, `T05`) and asked to answer in those refs rather than in
// the sheet's own wording. Two reasons: matching "The Lodge / Sen 6:45-15:15"
// to the `TL: Sen 6:45 - 15:15` template is exactly the fuzzy judgement a model
// is good at and a normalizer is bad at, and a two-character ref is far harder
// to mistranscribe than a uuid. The raw cell text comes back alongside the ref
// so an unmatched cell can still be reported (and name-matched) downstream.
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import {
  ROSTER_IMPORT_DAYS,
  type RosterImportEntry,
  type RosterImportInput,
  type RosterImportOnCall,
} from "@/lib/roster-import";

/** Vision reads dense colored tables well but is not free - hold the line at a
 *  few sheet photos per run (the API caps a request at 8 images / 5MB each). */
export const ROSTER_IMAGE_LIMIT = 6;
export const ROSTER_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const SUPPORTED_MEDIA = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export type RosterImageMedia = (typeof SUPPORTED_MEDIA)[number];

export function isRosterImageMedia(t: string): t is RosterImageMedia {
  return (SUPPORTED_MEDIA as readonly string[]).includes(t);
}

export interface RosterImage {
  mediaType: RosterImageMedia;
  /** base64, no newlines. */
  data: string;
}

/** What the model is asked to hand back. Every field is required: an optional
 *  field invites the model to omit the raw text on exactly the cells where the
 *  ref is wrong and the raw text is all we have left. */
const ExtractionSchema = z.object({
  weekLabel: z.string(),
  entries: z.array(
    z.object({
      day: z.enum(ROSTER_IMPORT_DAYS),
      staffRef: z.string(),
      staffText: z.string(),
      shiftRef: z.string(),
      shiftText: z.string(),
      note: z.string(),
    }),
  ),
  onCall: z.array(
    z.object({
      day: z.enum(ROSTER_IMPORT_DAYS),
      staffRef: z.string(),
      staffText: z.string(),
    }),
  ),
});

export interface RosterCatalogStaff {
  id: string;
  name: string;
  preferredName?: string;
  role?: string;
}
export interface RosterCatalogShift {
  id: string;
  name: string;
  time?: string;
  role?: string;
  building?: string;
}

const staffRef = (i: number) => `S${String(i + 1).padStart(2, "0")}`;
const shiftRef = (i: number) => `T${String(i + 1).padStart(2, "0")}`;

function catalogText(staff: RosterCatalogStaff[], shifts: RosterCatalogShift[]): string {
  const staffLines = staff.map((s, i) =>
    [staffRef(i), s.name, s.preferredName || "-", s.role || "-"].join(" | "),
  );
  const shiftLines = shifts.map((t, i) =>
    [shiftRef(i), t.name, t.time || "-", t.role || "-", t.building || "-"].join(" | "),
  );
  return [
    "STAFF (ref | name | preferred name | role):",
    ...staffLines,
    "",
    "SHIFTS (ref | template name | time | role | building):",
    ...shiftLines,
  ].join("\n");
}

const SYSTEM = `You read photographs of a printed weekly staff roster for an aged-care home and return every filled cell as data.

The sheet is a grid: one row per staff member (a No. / Name / Position column, then seven weekday columns Mon–Sun), split into section bands (NURSE & MAIN STAFF, HCA, 2nd STAFF, KITCHEN). Above the first band sits a single "On call" header row naming one person per day - that row is NOT a shift, report it in \`onCall\`.

Rules:
- Report one entry per shift, not per cell. A cell holding two shifts (e.g. "8:00-15:30 TL" above "16:15 -22:45 TL") yields TWO entries for that staff member and day.
- Empty and greyed-out cells are not entries. Skip them.
- "TL:" written in a cell means **The Lodge** (the second building), not Team Leader. Match those cells to a shift template whose building is "lodge". A genuine team-leader shift is spelled out in words ("Team Leader 16:00-20:00").
- Words written above or beside a shift that are not part of the shift name or its times - "Orientation", "ACTIVITY CORDINATOR", a swap remark - go in \`note\`, not into \`shiftText\`. Use "" when there is no note.
- \`staffRef\` / \`shiftRef\`: pick the ref of the best match from the catalog you are given. Match on the times first, then on the words: the sheet abbreviates ("N= 22:45 - 7:15" is the "N: 22:45 - 7:15" template, "The Lodge / Sen 6:45-15:15" is "TL: Sen 6:45 - 15:15", "M/Stock = 6:45-17:15" is "M + Stock", "CHEF = 8:30-17:00" is "Chef"). A staff row is matched by name OR preferred name - the sheet often writes both ("Minh Ngoc Tran - Minn", "Tuan Dam - William").
- If nothing in the catalog is a defensible match, return "" for that ref. Never invent a ref that is not in the catalog, and never force a wrong one - an empty ref is reported to the user for a decision, a wrong one silently rosters the wrong person.
- \`staffText\` / \`shiftText\`: always the text as printed in the sheet, even when the ref is confident.
- \`weekLabel\`: the date range printed in the sheet title, verbatim (e.g. "07/09-13/09").
- Read every band and every row to the bottom of every image. Missing a row is worse than reading it slowly.`;

/** Model + effort are fixed rather than configurable: this is a one-shot dense
 *  table read where a miss costs someone a wrong shift, and the whole job is a
 *  couple of images once a week. */
const MODEL = "claude-opus-5";

export interface RosterExtraction {
  /** the sheet's own printed date range, for the operator to sanity-check
   *  against the week they are writing to. */
  weekLabel: string;
  input: RosterImportInput;
}

// Ask Claude to read the images, then translate the short refs back into real
// ids. An unresolved ref falls back to the printed text so the shared matcher
// gets a second chance by name before the cell is reported as a problem.
export async function extractRosterFromImages(
  images: RosterImage[],
  weekStart: string,
  staff: RosterCatalogStaff[],
  shifts: RosterCatalogShift[],
): Promise<RosterExtraction> {
  if (images.length === 0) throw new Error("Chưa có ảnh nào để đọc.");

  const client = new Anthropic();
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 24000,
    thinking: { type: "adaptive" },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          ...images.map((img) => ({
            type: "image" as const,
            source: { type: "base64" as const, media_type: img.mediaType, data: img.data },
          })),
          {
            type: "text" as const,
            text: `${catalogText(staff, shifts)}\n\nRead the roster sheet in the image(s) above and return every filled cell.`,
          },
        ],
      },
    ],
    output_config: { format: zodOutputFormat(ExtractionSchema) },
  });

  if (response.stop_reason === "refusal") {
    throw new Error("Claude từ chối đọc ảnh này. Thử ảnh khác hoặc cắt bớt phần không liên quan.");
  }
  const parsed = response.parsed_output;
  if (!parsed) throw new Error("Không đọc được kết quả từ Claude (output không đúng schema).");

  const staffById = new Map(staff.map((s, i) => [staffRef(i), s.id]));
  const shiftById = new Map(shifts.map((t, i) => [shiftRef(i), t.id]));

  const entries: RosterImportEntry[] = parsed.entries.map((e) => ({
    day: e.day,
    staff: staffById.get(e.staffRef.trim().toUpperCase()) ?? e.staffText,
    shift: shiftById.get(e.shiftRef.trim().toUpperCase()) ?? e.shiftText,
    note: e.note,
  }));
  const onCall: RosterImportOnCall[] = parsed.onCall.map((o) => ({
    day: o.day,
    staff: staffById.get(o.staffRef.trim().toUpperCase()) ?? o.staffText,
  }));

  return { weekLabel: parsed.weekLabel, input: { weekStart, entries, onCall } };
}
