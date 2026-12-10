"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/roles";
import { getMissingReelFields } from "@/lib/reels";
import { ensureWeekDriveFolder, extractFolderId } from "@/lib/google-drive";
import { notifyCreator } from "@/lib/push";
import { formatDateUK } from "@/lib/format";

// Finds this creator's draft content_week for the given week, creating one
// if it doesn't exist yet. Small race window if two staff hit this at the
// exact same instant for the same creator/week — acceptable for an internal
// tool with a handful of staff.
export async function ensureDraftWeek(creatorId: string, weekStartDate: string): Promise<string> {
  await requireStaff();
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("content_weeks")
    .select("id")
    .eq("creator_id", creatorId)
    .eq("week_start_date", weekStartDate)
    .maybeSingle();
  if (existing) return existing.id;

  const { data, error } = await supabase
    .from("content_weeks")
    .insert({ creator_id: creatorId, week_start_date: weekStartDate, status: "draft" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  revalidatePath("/creative-direction");
  return data.id;
}

// Mirrors the founder's existing per-reel planning template (Notion).
export type ReelDraftFields = {
  name: string;
  idea: string;
  inspo_link: string | null;
  required_shots: string | null;
  hook: string | null;
  outfit: string | null;
  location: string | null;
  filming_style: string | null;
  editing_notes: string | null;
  posting_notes: string | null;
  vertical: string | null;
  // Which of the creator's brands (pages) this reel is for. Optional so the
  // Ideas library, which has no brands, can share this shape.
  brand_id?: string | null;
};

// `requireAll` gates the "every field required" rule — that only applies to
// reels typed from scratch via the manual "Add reel" form. Reels duplicated
// from an existing one, or pushed in from an R&D idea (which only ever has
// a handful of fields filled in), need to land — and be editable afterwards
// — without being forced to have every field at once.
function normalizeReelFields(fields: ReelDraftFields, requireAll: boolean) {
  if (requireAll) {
    const missing = getMissingReelFields(fields);
    if (missing.length > 0) {
      throw new Error(`Fill in every field before saving — missing: ${missing.join(", ")}.`);
    }
  } else if (!fields.name.trim()) {
    throw new Error("Name can't be empty.");
  }
  return {
    name: fields.name.trim(),
    idea: fields.idea.trim(),
    inspo_link: fields.inspo_link?.trim() || null,
    required_shots: fields.required_shots?.trim() || null,
    hook: fields.hook?.trim() || null,
    outfit: fields.outfit?.trim() || null,
    location: fields.location?.trim() || null,
    filming_style: fields.filming_style?.trim() || null,
    editing_notes: fields.editing_notes?.trim() || null,
    posting_notes: fields.posting_notes?.trim() || null,
    vertical: fields.vertical?.trim() || null,
    ...(fields.brand_id !== undefined ? { brand_id: fields.brand_id || null } : {}),
  };
}

async function insertReel(
  contentWeekId: string,
  creatorId: string,
  fields: ReelDraftFields,
  sortOrder: number,
  requireAll: boolean
) {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.from("reels").insert({
    content_week_id: contentWeekId,
    creator_id: creatorId,
    sort_order: sortOrder,
    ...normalizeReelFields(fields, requireAll),
  });
  if (error) throw new Error(error.message);
  revalidatePath("/creative-direction");
  // The week may already be published, in which case the creator sees it now.
  revalidatePath("/planner");
  revalidatePath("/reels-to-film");
  revalidatePath("/");
}

// The manual "Add reel" form — forces every field to be filled in.
export async function createDraftReel(
  contentWeekId: string,
  creatorId: string,
  fields: ReelDraftFields,
  sortOrder: number
) {
  return insertReel(contentWeekId, creatorId, fields, sortOrder, true);
}

// Duplicating an existing reel, or pushing one in from an R&D idea — both
// are meant to land quickly with whatever's already known, to be finished
// off afterwards, so they skip the "every field required" gate.
export async function createDraftReelLenient(
  contentWeekId: string,
  creatorId: string,
  fields: ReelDraftFields,
  sortOrder: number
) {
  return insertReel(contentWeekId, creatorId, fields, sortOrder, false);
}

export async function updateDraftReel(reelId: string, fields: ReelDraftFields) {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase
    .from("reels")
    .update(normalizeReelFields(fields, false))
    .eq("id", reelId);
  if (error) throw new Error(error.message);
  revalidatePath("/creative-direction");
}

export async function deleteDraftReel(reelId: string) {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.from("reels").delete().eq("id", reelId);
  if (error) throw new Error(error.message);
  revalidatePath("/creative-direction");
}

// Deletes a whole week's plan — draft or published — including every reel
// in it (cascades via the reels FK). Meant for clearing out test/mistaken
// weeks, not a routine action; the caller should confirm before calling
// this since there's no undo.
export async function deleteContentWeek(contentWeekId: string) {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.from("content_weeks").delete().eq("id", contentWeekId);
  if (error) throw new Error(error.message);
  revalidatePath("/creative-direction");
  revalidatePath("/planner");
  revalidatePath("/");
}

// For a week planned under the wrong creator: moves every reel in this week
// to the same week for another creator, then removes the now-empty week.
// Reels keep their ids, so nothing linked to them is lost.
//
// - No week yet for the target: one is created with the same status, so a
//   published week stays published (and gets its own Drive folder).
// - Target already has a week: the reels are added to the end of it and it
//   keeps its own status — a published week is never quietly unpublished,
//   and a draft is never quietly published along with whatever else is in it.
//
// Not a single transaction (supabase-js has none). The source week is only
// deleted once every reel has moved, so a failure part-way never loses a
// reel — at worst some are already under the new creator and the rest are
// still in the original week, and running the move again finishes it.
//
// Returns errors rather than throwing — Next.js masks thrown server-action
// errors in production, which would hide the reason from staff.
export async function moveWeekToCreator(
  contentWeekId: string,
  targetCreatorId: string
): Promise<{ error: string | null; notice: string | null }> {
  await requireStaff();
  let notice: string | null = null;
  try {
    notice = await moveWeek(contentWeekId, targetCreatorId);
  } catch (err) {
    console.error("Couldn't move week to another creator:", err);
    return { error: err instanceof Error ? err.message : "Couldn't move this week.", notice: null };
  }
  revalidatePath("/creative-direction");
  revalidatePath("/planner");
  revalidatePath("/reels-to-film");
  revalidatePath("/");
  return { error: null, notice };
}

async function moveWeek(contentWeekId: string, targetCreatorId: string): Promise<string | null> {
  const supabase = await createClient();

  const { data: source, error: sourceError } = await supabase
    .from("content_weeks")
    .select("id, creator_id, week_start_date, status, published_at")
    .eq("id", contentWeekId)
    .single();
  if (sourceError || !source) throw new Error("Couldn't find that week.");
  if (source.creator_id === targetCreatorId) return null;

  const { data: existingTarget } = await supabase
    .from("content_weeks")
    .select("id, status")
    .eq("creator_id", targetCreatorId)
    .eq("week_start_date", source.week_start_date)
    .maybeSingle();

  let targetWeekId: string;
  let notice: string | null = null;
  if (existingTarget) {
    targetWeekId = existingTarget.id;
    if (source.status === "published" && existingTarget.status === "draft") {
      notice =
        "That creator already had a draft for this week, so the reels were added to it and it's still a draft. Publish it when you're ready.";
    }
  } else {
    targetWeekId = await ensureDraftWeek(targetCreatorId, source.week_start_date);
    if (source.status === "published") {
      const { error } = await supabase
        .from("content_weeks")
        .update({ status: "published", published_at: source.published_at ?? new Date().toISOString() })
        .eq("id", targetWeekId);
      if (error) throw new Error(error.message);
    }
  }

  // Moved reels go after any the target week already has. Their brand tag is
  // cleared, since brands belong to the creator they came from.
  const { data: lastTargetReel } = await supabase
    .from("reels")
    .select("sort_order")
    .eq("content_week_id", targetWeekId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const offset = lastTargetReel ? lastTargetReel.sort_order + 1 : 0;

  if (offset === 0) {
    const { error } = await supabase
      .from("reels")
      .update({ content_week_id: targetWeekId, creator_id: targetCreatorId, brand_id: null })
      .eq("content_week_id", contentWeekId);
    if (error) throw new Error(error.message);
  } else {
    const { data: reels, error: reelsError } = await supabase
      .from("reels")
      .select("id, sort_order")
      .eq("content_week_id", contentWeekId);
    if (reelsError) throw new Error(reelsError.message);
    for (const reel of reels ?? []) {
      const { error } = await supabase
        .from("reels")
        .update({ content_week_id: targetWeekId, creator_id: targetCreatorId, brand_id: null, sort_order: reel.sort_order + offset })
        .eq("id", reel.id);
      if (error) throw new Error(error.message);
    }
  }

  // Deleting the week cascades to any reels still in it, so be certain none are.
  const { count, error: countError } = await supabase
    .from("reels")
    .select("id", { count: "exact", head: true })
    .eq("content_week_id", contentWeekId);
  if (countError) throw new Error(countError.message);
  if (count !== 0) throw new Error("Some reels didn't move. Nothing was deleted. Please try again.");

  const { error: deleteError } = await supabase.from("content_weeks").delete().eq("id", contentWeekId);
  if (deleteError) throw new Error(deleteError.message);

  // A published week the target creator can now see needs its own upload
  // folder. Best-effort, same as publishing: the move itself already worked.
  if (!existingTarget && source.status === "published") {
    await notifyWeekPublished(targetWeekId);
    try {
      await createWeekDriveFolderIfMissing(targetWeekId);
    } catch (err) {
      console.error("Couldn't create Drive folder for moved week:", err);
      notice = `The reels moved, but the new week's Google Drive folder couldn't be created: ${
        err instanceof Error ? err.message : "unknown error"
      }. Use "Create Drive folder" on the Content Planner to retry.`;
    }
  }

  return notice;
}

// Returns driveFolderError when publishing succeeded but the Drive folder
// couldn't be created, so the UI can say so instead of failing silently.
export async function publishContentWeek(contentWeekId: string): Promise<{ driveFolderError: string | null }> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase
    .from("content_weeks")
    .update({ status: "published", published_at: new Date().toISOString() })
    .eq("id", contentWeekId);
  if (error) throw new Error(error.message);

  let driveFolderError: string | null = null;
  try {
    await createWeekDriveFolderIfMissing(contentWeekId);
  } catch (err) {
    // Never lets a Drive hiccup block publishing — that's the
    // everyday-critical action; the folder can be created afterwards.
    console.error("Couldn't auto-create Drive folder for week:", err);
    driveFolderError = err instanceof Error ? err.message : "Couldn't create the Drive folder.";
  }

  await notifyWeekPublished(contentWeekId);

  revalidatePath("/creative-direction");
  revalidatePath("/planner");
  revalidatePath("/");
  return { driveFolderError };
}

// Phone notification to the creator that a week of reels is ready to film.
// Best-effort: notifyCreator never throws.
async function notifyWeekPublished(contentWeekId: string) {
  try {
    const supabase = await createClient();
    const { data: week } = await supabase
      .from("content_weeks")
      .select("creator_id, week_start_date")
      .eq("id", contentWeekId)
      .single();
    if (!week) return;
    const { count } = await supabase
      .from("reels")
      .select("id", { count: "exact", head: true })
      .eq("content_week_id", contentWeekId);
    const reels = count ?? 0;
    await notifyCreator(week.creator_id, {
      title: "New reels to film",
      body: `Your plan for the week of ${formatDateUK(week.week_start_date)} is ready${
        reels > 0 ? ` with ${reels} reel${reels === 1 ? "" : "s"}` : ""
      }.`,
      url: `/planner/${week.creator_id}?week=${week.week_start_date}`,
      tag: `week-${week.week_start_date}`,
    });
  } catch (err) {
    console.error("Couldn't send week-published notification:", err);
  }
}

// For weeks that were published without a folder (e.g. before Drive was
// connected, or when creation failed): staff can create it with one click.
// Returns the error rather than throwing — Next.js masks thrown server-action
// errors in production, which would hide the real reason from staff.
export async function createWeekDriveFolder(contentWeekId: string): Promise<{ error: string | null }> {
  await requireStaff();
  try {
    await createWeekDriveFolderIfMissing(contentWeekId);
  } catch (err) {
    console.error("Couldn't create Drive folder for week:", err);
    return { error: err instanceof Error ? err.message : "Couldn't create the Drive folder." };
  }
  revalidatePath("/planner");
  revalidatePath("/reels-to-film");
  revalidatePath("/");
  return { error: null };
}

// Creates a dated Drive folder for the week unless it already has a link
// (never overwrites one someone pasted in by hand). Throws on failure.
async function createWeekDriveFolderIfMissing(contentWeekId: string) {
  const supabase = await createClient();
  const { data: week, error: weekError } = await supabase
    .from("content_weeks")
    .select("creator_id, week_start_date, drive_link")
    .eq("id", contentWeekId)
    .single();
  if (weekError || !week) throw new Error("Couldn't find that week.");
  if (week.drive_link) return;

  const [{ data: creator }, { data: driveLinks }] = await Promise.all([
    supabase.from("creators").select("name").eq("id", week.creator_id).single(),
    supabase
      .from("creator_drive_links")
      .select("weekly_root_drive_link")
      .eq("creator_id", week.creator_id)
      .maybeSingle(),
  ]);
  if (!creator) throw new Error("Couldn't find that week's creator.");

  const weeklyRootFolderId = driveLinks?.weekly_root_drive_link
    ? extractFolderId(driveLinks.weekly_root_drive_link)
    : null;

  const driveLink = await ensureWeekDriveFolder(creator.name, week.week_start_date, weeklyRootFolderId);

  const { error } = await supabase.from("content_weeks").update({ drive_link: driveLink }).eq("id", contentWeekId);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------------------
// Carrying over reels a creator didn't film from earlier weeks.

export type UnfinishedReel = {
  id: string;
  name: string;
  status: "planned" | "unable_to_record";
  status_reason: string | null;
  week_start_date: string;
};

const REEL_CONTENT_COLUMNS =
  "name, idea, inspo_link, required_shots, hook, outfit, location, filming_style, editing_notes, posting_notes, vertical, brand_id";

// Reels from her earlier published weeks that were never filmed (still
// "planned", or marked "unable to record") and haven't been carried over yet.
export async function loadUnfinishedReels(
  creatorId: string,
  weekStartDate: string
): Promise<{ error: string | null; reels: UnfinishedReel[] }> {
  try {
    await requireStaff();
    const supabase = await createClient();
    const { data: weeks, error: weeksError } = await supabase
      .from("content_weeks")
      .select("id, week_start_date")
      .eq("creator_id", creatorId)
      .eq("status", "published")
      .lt("week_start_date", weekStartDate);
    if (weeksError) return { error: weeksError.message, reels: [] };
    if (!weeks?.length) return { error: null, reels: [] };
    const weekDate = new Map(weeks.map((w) => [w.id as string, w.week_start_date as string]));

    const { data, error } = await supabase
      .from("reels")
      .select("id, name, status, status_reason, content_week_id, sort_order")
      .in("content_week_id", [...weekDate.keys()])
      .in("status", ["planned", "unable_to_record"])
      .is("reused_in_week_id", null);
    if (error) return { error: error.message, reels: [] };

    const reels = (data ?? [])
      .map((r) => ({
        id: r.id as string,
        name: r.name as string,
        status: r.status as UnfinishedReel["status"],
        status_reason: (r.status_reason as string | null) ?? null,
        week_start_date: weekDate.get(r.content_week_id as string) ?? "",
        sort_order: r.sort_order as number,
      }))
      .sort((a, b) => b.week_start_date.localeCompare(a.week_start_date) || a.sort_order - b.sort_order)
      .map((r) => ({ id: r.id, name: r.name, status: r.status, status_reason: r.status_reason, week_start_date: r.week_start_date }));
    return { error: null, reels };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Couldn't load unfinished reels.", reels: [] };
  }
}

// Copies the chosen reels into this week as new, planned reels, and marks the
// originals as carried over so they aren't offered again.
export async function carryOverReels(
  reelIds: string[],
  creatorId: string,
  weekStartDate: string
): Promise<{ error: string | null; added: number }> {
  try {
    await requireStaff();
    if (reelIds.length === 0) return { error: "Pick at least one reel.", added: 0 };
    const supabase = await createClient();
    const weekId = await ensureDraftWeek(creatorId, weekStartDate);

    const { data: originals, error: readError } = await supabase
      .from("reels")
      .select(`id, creator_id, reused_in_week_id, ${REEL_CONTENT_COLUMNS}`)
      .in("id", reelIds);
    if (readError) return { error: readError.message, added: 0 };
    const toCopy = (originals ?? []).filter((r) => r.creator_id === creatorId && !r.reused_in_week_id);
    if (toCopy.length === 0) return { error: "Those reels have already been carried over.", added: 0 };

    const { data: last } = await supabase
      .from("reels")
      .select("sort_order")
      .eq("content_week_id", weekId)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    let order = ((last?.sort_order as number | undefined) ?? -1) + 1;
    // Keep them in the order they were picked.
    toCopy.sort((a, b) => reelIds.indexOf(a.id as string) - reelIds.indexOf(b.id as string));

    const { error: insertError } = await supabase.from("reels").insert(
      toCopy.map((r) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id, creator_id, reused_in_week_id, ...content } = r;
        return { ...content, content_week_id: weekId, creator_id: creatorId, sort_order: order++ };
      })
    );
    if (insertError) return { error: insertError.message, added: 0 };

    const { error: markError } = await supabase
      .from("reels")
      .update({ reused_in_week_id: weekId })
      .in("id", toCopy.map((r) => r.id as string));
    if (markError) console.error("Couldn't mark carried-over reels:", markError.message);

    revalidatePath("/creative-direction");
    revalidatePath("/planner");
    revalidatePath("/reels-to-film");
    revalidatePath("/");
    return { error: null, added: toCopy.length };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Couldn't carry those reels over.", added: 0 };
  }
}
