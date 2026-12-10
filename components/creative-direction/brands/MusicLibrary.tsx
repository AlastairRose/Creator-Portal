"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createTrack, deleteTrack, updateTrack, type TrackFields } from "@/lib/actions/brands";
import { trackLabel } from "@/components/shared/BrandLibraryPicker";
import type { BrandTrack, CreatorBrand } from "@/lib/types";

const inputClass =
  "w-full rounded-md border border-border bg-surface-raised px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-70";

const EMPTY: TrackFields = { title: null, artist: null, link: null, vibe: null, trending: false, notes: null };

function hasTrack(fields: TrackFields) {
  return Boolean(fields.title?.trim() || fields.link?.trim());
}

function linkSource(link: string): string {
  try {
    const host = new URL(link).hostname.replace(/^www\./, "");
    if (host.includes("spotify")) return "Spotify";
    if (host.includes("tiktok")) return "TikTok";
    if (host.includes("instagram")) return "Instagram";
    if (host.includes("youtu")) return "YouTube";
    if (host.includes("apple")) return "Apple Music";
    if (host.includes("soundcloud")) return "SoundCloud";
    return host;
  } catch {
    return "Link";
  }
}

export default function MusicLibrary({ brand, tracks }: { brand: CreatorBrand; tracks: BrandTrack[] }) {
  const [search, setSearch] = useState("");
  const [trendingOnly, setTrendingOnly] = useState(false);

  const q = search.trim().toLowerCase();
  const shown = tracks
    .filter((t) => !trendingOnly || t.trending)
    .filter((t) => !q || [t.title, t.artist, t.vibe, t.notes].some((v) => v?.toLowerCase().includes(q)))
    .sort((a, b) => Number(b.trending) - Number(a.trending) || b.created_at.localeCompare(a.created_at));
  const trendingCount = tracks.filter((t) => t.trending).length;

  return (
    <div className="flex flex-col gap-6">
      <AddTrack brand={brand} />

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTrendingOnly(false)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              !trendingOnly ? "bg-accent text-white" : "border border-border text-muted hover:text-foreground"
            }`}
          >
            All ({tracks.length})
          </button>
          <button
            type="button"
            onClick={() => setTrendingOnly(true)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              trendingOnly ? "bg-accent text-white" : "border border-border text-muted hover:text-foreground"
            }`}
          >
            Trending ({trendingCount})
          </button>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search track, artist or vibe"
            className="ml-auto w-full max-w-64 rounded-md border border-border bg-surface-raised px-3 py-1.5 text-sm outline-none focus:border-accent"
          />
        </div>

        <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {shown.map((track) => (
            <TrackRow key={track.id} track={track} />
          ))}
          {shown.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-muted">
              {tracks.length === 0 ? `No music saved for @${brand.name} yet.` : "No tracks match."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function AddTrack({ brand }: { brand: CreatorBrand }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fields, setFields] = useState<TrackFields>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (!hasTrack(fields)) return;
    startTransition(async () => {
      const result = await createTrack(brand.id, fields);
      if (result.error) return setError(result.error);
      setFields(EMPTY);
      setError(null);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold">Add music to @{brand.name}</h2>
      <TrackForm fields={fields} onChange={setFields} disabled={isPending} onSubmit={save} />
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={isPending || !hasTrack(fields)}
          onClick={save}
          className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
        >
          Save track
        </button>
        <span className="text-xs text-muted">A link, or the track name (plus artist), is enough.</span>
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
    </div>
  );
}

function TrackForm({
  fields,
  onChange,
  disabled,
  onSubmit,
}: {
  fields: TrackFields;
  onChange: (fields: TrackFields) => void;
  disabled: boolean;
  onSubmit: () => void;
}) {
  const enter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") onSubmit();
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <input
          value={fields.title ?? ""}
          onChange={(e) => onChange({ ...fields, title: e.target.value })}
          onKeyDown={enter}
          disabled={disabled}
          placeholder="Track name"
          className={inputClass}
        />
        <input
          value={fields.artist ?? ""}
          onChange={(e) => onChange({ ...fields, artist: e.target.value })}
          onKeyDown={enter}
          disabled={disabled}
          placeholder="Artist"
          className={inputClass}
        />
        <input
          value={fields.link ?? ""}
          onChange={(e) => onChange({ ...fields, link: e.target.value })}
          onKeyDown={enter}
          disabled={disabled}
          placeholder="Link (TikTok / IG audio, Spotify…)"
          className={inputClass}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-center">
        <input
          value={fields.vibe ?? ""}
          onChange={(e) => onChange({ ...fields, vibe: e.target.value })}
          onKeyDown={enter}
          disabled={disabled}
          placeholder="Vibe (e.g. chill, outdoorsy, funny)"
          className={inputClass}
        />
        <input
          value={fields.notes ?? ""}
          onChange={(e) => onChange({ ...fields, notes: e.target.value })}
          onKeyDown={enter}
          disabled={disabled}
          placeholder="Notes (which part to use, what it suits…)"
          className={inputClass}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={fields.trending}
            disabled={disabled}
            onChange={(e) => onChange({ ...fields, trending: e.target.checked })}
          />
          Trending now
        </label>
      </div>
    </div>
  );
}

function TrackRow({ track }: { track: BrandTrack }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<TrackFields>({
    title: track.title,
    artist: track.artist,
    link: track.link,
    vibe: track.vibe,
    trending: track.trending,
    notes: track.notes,
  });

  function run(action: () => Promise<{ error: string | null }>, after?: () => void) {
    startTransition(async () => {
      const result = await action();
      if (result.error) return setError(result.error);
      setError(null);
      after?.();
      router.refresh();
    });
  }

  if (editing) {
    return (
      <div className="flex flex-col gap-3 bg-background p-4">
        <TrackForm
          fields={fields}
          onChange={setFields}
          disabled={isPending}
          onSubmit={() => run(() => updateTrack(track.id, fields), () => setEditing(false))}
        />
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={isPending || !hasTrack(fields)}
            onClick={() => run(() => updateTrack(track.id, fields), () => setEditing(false))}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            Save
          </button>
          <button type="button" onClick={() => setEditing(false)} className="text-sm text-muted hover:text-foreground">
            Cancel
          </button>
          {error && <p className="text-xs text-danger">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{trackLabel(track)}</span>
          {track.trending && (
            <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">Trending</span>
          )}
          {track.vibe && <span className="text-xs text-muted">{track.vibe}</span>}
        </div>
        {(track.notes || track.link) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            {track.link && (
              <a href={track.link} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                Open on {linkSource(track.link)}
              </a>
            )}
            {track.notes && <span className="whitespace-pre-wrap">{track.notes}</span>}
          </div>
        )}
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-3 text-xs">
        <span className="text-muted">{track.times_used > 0 ? `Used ${track.times_used}×` : "Not used yet"}</span>
        <button
          type="button"
          disabled={isPending}
          onClick={() => {
            const next = { ...fields, trending: !track.trending };
            run(() => updateTrack(track.id, next), () => setFields(next));
          }}
          className="text-muted hover:text-foreground disabled:opacity-50"
        >
          {track.trending ? "No longer trending" : "Mark trending"}
        </button>
        <button type="button" onClick={() => setEditing(true)} className="text-muted hover:text-foreground">
          Edit
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => {
            if (window.confirm("Delete this track from the library?")) run(() => deleteTrack(track.id));
          }}
          className="text-danger hover:underline disabled:opacity-50"
        >
          Delete
        </button>
      </div>
    </div>
  );
}
