"use client";

import { useEffect, useMemo, useState } from "react";
import { loadBrandLibrary, markLibraryItemUsed } from "@/lib/actions/brands";
import { HOOK_KIND_LABELS, type BrandHook, type BrandTrack, type HookKind } from "@/lib/types";

// How a picked hook reads in a reel's Hook field. On-screen text goes in as
// written; the other kinds are labelled so the creator knows what to do.
export function hookToReelText(hook: Pick<BrandHook, "kind" | "content">): string {
  if (hook.kind === "visual") return `Visual: ${hook.content}`;
  if (hook.kind === "spoken") return `Say: "${hook.content.replace(/^"|"$/g, "")}"`;
  return hook.content;
}

export function trackLabel(track: Pick<BrandTrack, "title" | "artist" | "link">): string {
  const name = [track.title, track.artist].filter(Boolean).join(" – ");
  return name || track.link || "Untitled track";
}

export function trackToReelText(track: Pick<BrandTrack, "title" | "artist" | "link">): string {
  const name = [track.title, track.artist].filter(Boolean).join(" – ");
  if (name && track.link) return `Music: ${name} (${track.link})`;
  return `Music: ${name || track.link}`;
}

// Inline panel (not a modal, since the reel form is often already in one)
// listing a brand's hooks or tracks to drop into the reel being planned.
export default function BrandLibraryPicker({
  brandId,
  mode,
  onPick,
  onClose,
}: {
  brandId: string;
  mode: "hooks" | "music";
  onPick: (text: string) => void;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hooks, setHooks] = useState<BrandHook[]>([]);
  const [tracks, setTracks] = useState<BrandTrack[]>([]);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<HookKind | "">("");

  useEffect(() => {
    let cancelled = false;
    loadBrandLibrary(brandId).then((result) => {
      if (cancelled) return;
      setError(result.error);
      setHooks(result.hooks);
      setTracks(result.tracks);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [brandId]);

  const q = search.trim().toLowerCase();
  const shownHooks = useMemo(
    () =>
      hooks.filter(
        (h) =>
          (!kind || h.kind === kind) &&
          (!q || h.content.toLowerCase().includes(q) || h.tags.some((t) => t.includes(q)))
      ),
    [hooks, kind, q]
  );
  const shownTracks = useMemo(
    () =>
      tracks
        .filter((t) => !q || [t.title, t.artist, t.vibe].some((v) => v?.toLowerCase().includes(q)))
        .sort((a, b) => Number(b.trending) - Number(a.trending)),
    [tracks, q]
  );

  function pickHook(hook: BrandHook) {
    onPick(hookToReelText(hook));
    void markLibraryItemUsed("brand_hooks", hook.id);
    onClose();
  }

  function pickTrack(track: BrandTrack) {
    onPick(trackToReelText(track));
    void markLibraryItemUsed("brand_music", track.id);
    onClose();
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-accent/40 bg-background p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={mode === "hooks" ? "Search hooks or tags" : "Search tracks, artists or vibe"}
          className="min-w-0 flex-1 rounded-md border border-border bg-surface-raised px-2.5 py-1.5 text-xs outline-none focus:border-accent"
        />
        {mode === "hooks" && (
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as HookKind | "")}
            className="rounded-md border border-border bg-surface-raised px-2 py-1.5 text-xs outline-none"
          >
            <option value="">All types</option>
            {(Object.keys(HOOK_KIND_LABELS) as HookKind[]).map((k) => (
              <option key={k} value={k}>
                {HOOK_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        )}
        <button type="button" onClick={onClose} className="text-xs text-muted hover:text-foreground">
          Close
        </button>
      </div>

      <div className="flex max-h-60 flex-col gap-1 overflow-y-auto">
        {loading && <p className="px-1 py-2 text-xs text-muted">Loading…</p>}
        {error && <p className="px-1 py-2 text-xs text-danger">{error}</p>}
        {!loading && !error && mode === "hooks" && shownHooks.length === 0 && (
          <p className="px-1 py-2 text-xs text-muted">
            {hooks.length === 0 ? "This brand's Hook Library is empty. Add hooks in R&D → Hook Library." : "No hooks match."}
          </p>
        )}
        {!loading && !error && mode === "music" && shownTracks.length === 0 && (
          <p className="px-1 py-2 text-xs text-muted">
            {tracks.length === 0 ? "This brand's Music Library is empty. Add tracks in R&D → Music Library." : "No tracks match."}
          </p>
        )}
        {mode === "hooks" &&
          shownHooks.map((hook) => (
            <button
              key={hook.id}
              type="button"
              onClick={() => pickHook(hook)}
              className="flex items-start gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-raised"
            >
              <KindBadge kind={hook.kind} />
              <span className="flex-1 whitespace-pre-wrap">{hook.content}</span>
              {hook.times_used > 0 && <span className="shrink-0 text-[11px] text-muted">used {hook.times_used}×</span>}
            </button>
          ))}
        {mode === "music" &&
          shownTracks.map((track) => (
            <button
              key={track.id}
              type="button"
              onClick={() => pickTrack(track)}
              className="flex items-start gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-raised"
            >
              <span className="flex-1">
                {trackLabel(track)}
                {track.vibe && <span className="ml-2 text-xs text-muted">{track.vibe}</span>}
              </span>
              {track.trending && (
                <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">
                  Trending
                </span>
              )}
            </button>
          ))}
      </div>
    </div>
  );
}

const KIND_CLASS: Record<HookKind, string> = {
  text: "bg-accent/15 text-accent",
  visual: "bg-warning/15 text-warning",
  spoken: "bg-success/15 text-success",
};

export function KindBadge({ kind }: { kind: HookKind }) {
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${KIND_CLASS[kind]}`}>
      {HOOK_KIND_LABELS[kind]}
    </span>
  );
}
