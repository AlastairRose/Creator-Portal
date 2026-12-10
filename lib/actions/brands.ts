"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/roles";
import type { BrandHook, BrandTrack, HookKind } from "@/lib/types";

type Result = { error: string | null };

function fail(err: unknown, fallback: string): Result {
  return { error: err instanceof Error ? err.message : fallback };
}

function refresh() {
  revalidatePath("/creative-direction/rd");
  revalidatePath("/creative-direction");
}

function clean(value: string | null | undefined): string | null {
  const v = value?.trim();
  return v ? v : null;
}

// Handles like "@awildlola" are stored without the @ so they read the same
// everywhere ("@" is added back on display).
function cleanBrandName(name: string): string {
  return name.trim().replace(/^@+/, "");
}

// ---------------------------------------------------------------------------
// Brands

export type BrandFields = { name: string; direction: string | null };

export async function createBrand(creatorId: string, fields: BrandFields): Promise<Result & { id?: string }> {
  try {
    await requireStaff();
    const name = cleanBrandName(fields.name);
    if (!name) return { error: "Give the brand a name." };
    const supabase = await createClient();
    const { count } = await supabase
      .from("creator_brands")
      .select("id", { count: "exact", head: true })
      .eq("creator_id", creatorId);
    const { data, error } = await supabase
      .from("creator_brands")
      .insert({ creator_id: creatorId, name, direction: clean(fields.direction), sort_order: count ?? 0 })
      .select("id")
      .single();
    if (error) return { error: error.message };
    refresh();
    return { error: null, id: data.id as string };
  } catch (err) {
    return fail(err, "Couldn't add that brand.");
  }
}

export async function updateBrand(id: string, fields: BrandFields): Promise<Result> {
  try {
    await requireStaff();
    const name = cleanBrandName(fields.name);
    if (!name) return { error: "Give the brand a name." };
    const supabase = await createClient();
    const { error } = await supabase
      .from("creator_brands")
      .update({ name, direction: clean(fields.direction), updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return { error: error.message };
    refresh();
    return { error: null };
  } catch (err) {
    return fail(err, "Couldn't save that brand.");
  }
}

// Archiving hides a brand from pickers but keeps its libraries and the
// brand tag on old reels. There's deliberately no hard delete here.
export async function setBrandArchived(id: string, archived: boolean): Promise<Result> {
  try {
    await requireStaff();
    const supabase = await createClient();
    const { error } = await supabase
      .from("creator_brands")
      .update({ archived, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return { error: error.message };
    refresh();
    return { error: null };
  } catch (err) {
    return fail(err, "Couldn't update that brand.");
  }
}

// ---------------------------------------------------------------------------
// Hook library

export type HookFields = {
  kind: HookKind;
  content: string;
  notes: string | null;
  example_link: string | null;
  tags: string[];
};

function normalizeHook(fields: HookFields) {
  const content = fields.content.trim();
  if (!content) throw new Error("Write the hook first.");
  return {
    kind: fields.kind,
    content,
    notes: clean(fields.notes),
    example_link: clean(fields.example_link),
    tags: Array.from(new Set(fields.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))),
  };
}

export async function createHook(brandId: string, fields: HookFields): Promise<Result> {
  try {
    const profile = await requireStaff();
    const supabase = await createClient();
    const { error } = await supabase
      .from("brand_hooks")
      .insert({ brand_id: brandId, added_by: profile.id, ...normalizeHook(fields) });
    if (error) return { error: error.message };
    refresh();
    return { error: null };
  } catch (err) {
    return fail(err, "Couldn't save that hook.");
  }
}

export async function updateHook(id: string, fields: HookFields): Promise<Result> {
  try {
    await requireStaff();
    const supabase = await createClient();
    const { error } = await supabase
      .from("brand_hooks")
      .update({ ...normalizeHook(fields), updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return { error: error.message };
    refresh();
    return { error: null };
  } catch (err) {
    return fail(err, "Couldn't save that hook.");
  }
}

export async function deleteHook(id: string): Promise<Result> {
  try {
    await requireStaff();
    const supabase = await createClient();
    const { error } = await supabase.from("brand_hooks").delete().eq("id", id);
    if (error) return { error: error.message };
    refresh();
    return { error: null };
  } catch (err) {
    return fail(err, "Couldn't delete that hook.");
  }
}

// ---------------------------------------------------------------------------
// Music library

export type TrackFields = {
  title: string | null;
  artist: string | null;
  link: string | null;
  vibe: string | null;
  trending: boolean;
  notes: string | null;
};

function normalizeTrack(fields: TrackFields) {
  const title = clean(fields.title);
  const link = clean(fields.link);
  if (!title && !link) throw new Error("Add a track name or a link.");
  return {
    title,
    artist: clean(fields.artist),
    link,
    vibe: clean(fields.vibe),
    trending: fields.trending,
    notes: clean(fields.notes),
  };
}

export async function createTrack(brandId: string, fields: TrackFields): Promise<Result> {
  try {
    const profile = await requireStaff();
    const supabase = await createClient();
    const { error } = await supabase
      .from("brand_music")
      .insert({ brand_id: brandId, added_by: profile.id, ...normalizeTrack(fields) });
    if (error) return { error: error.message };
    refresh();
    return { error: null };
  } catch (err) {
    return fail(err, "Couldn't save that track.");
  }
}

export async function updateTrack(id: string, fields: TrackFields): Promise<Result> {
  try {
    await requireStaff();
    const supabase = await createClient();
    const { error } = await supabase
      .from("brand_music")
      .update({ ...normalizeTrack(fields), updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return { error: error.message };
    refresh();
    return { error: null };
  } catch (err) {
    return fail(err, "Couldn't save that track.");
  }
}

export async function deleteTrack(id: string): Promise<Result> {
  try {
    await requireStaff();
    const supabase = await createClient();
    const { error } = await supabase.from("brand_music").delete().eq("id", id);
    if (error) return { error: error.message };
    refresh();
    return { error: null };
  } catch (err) {
    return fail(err, "Couldn't delete that track.");
  }
}

// ---------------------------------------------------------------------------
// Used from the reel form: pick a hook or track from the reel's brand library.

export async function loadBrandLibrary(
  brandId: string
): Promise<{ error: string | null; hooks: BrandHook[]; tracks: BrandTrack[] }> {
  try {
    await requireStaff();
    const supabase = await createClient();
    const [hooks, tracks] = await Promise.all([
      supabase.from("brand_hooks").select("*").eq("brand_id", brandId).order("created_at", { ascending: false }),
      supabase.from("brand_music").select("*").eq("brand_id", brandId).order("created_at", { ascending: false }),
    ]);
    if (hooks.error) return { error: hooks.error.message, hooks: [], tracks: [] };
    if (tracks.error) return { error: tracks.error.message, hooks: [], tracks: [] };
    return { error: null, hooks: hooks.data as BrandHook[], tracks: tracks.data as BrandTrack[] };
  } catch (err) {
    return { ...fail(err, "Couldn't load that brand's library."), hooks: [], tracks: [] };
  }
}

// Counts how often a hook / track has been put into a reel, so the library
// can show what's been used a lot (and what's still fresh).
export async function markLibraryItemUsed(table: "brand_hooks" | "brand_music", id: string): Promise<Result> {
  try {
    await requireStaff();
    const supabase = await createClient();
    const { data, error: readError } = await supabase.from(table).select("times_used").eq("id", id).single();
    if (readError || !data) return { error: readError?.message ?? "Not found." };
    const { error } = await supabase
      .from(table)
      .update({ times_used: (data.times_used as number) + 1 })
      .eq("id", id);
    if (error) return { error: error.message };
    revalidatePath("/creative-direction/rd");
    return { error: null };
  } catch (err) {
    return fail(err, "Couldn't update that.");
  }
}
