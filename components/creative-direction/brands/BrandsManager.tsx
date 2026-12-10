"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createBrand, setBrandArchived, updateBrand } from "@/lib/actions/brands";
import type { Creator, CreatorBrand } from "@/lib/types";

const inputClass =
  "w-full rounded-md border border-border bg-surface-raised px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-70";

export default function BrandsManager({ creators, brands }: { creators: Creator[]; brands: CreatorBrand[] }) {
  const [showArchivedCreators, setShowArchivedCreators] = useState(false);
  const visibleCreators = creators.filter(
    (c) => showArchivedCreators || !c.archived || brands.some((b) => b.creator_id === c.id)
  );

  return (
    <div className="flex flex-col gap-4">
      {visibleCreators.map((creator) => (
        <CreatorBrands
          key={creator.id}
          creator={creator}
          brands={brands.filter((b) => b.creator_id === creator.id)}
        />
      ))}
      {creators.some((c) => c.archived) && (
        <button
          type="button"
          onClick={() => setShowArchivedCreators(!showArchivedCreators)}
          className="self-start text-xs text-muted hover:text-foreground"
        >
          {showArchivedCreators ? "Hide archived creators" : "Show archived creators"}
        </button>
      )}
    </div>
  );
}

function CreatorBrands({ creator, brands }: { creator: Creator; brands: CreatorBrand[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [direction, setDirection] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const active = brands.filter((b) => !b.archived);
  const archived = brands.filter((b) => b.archived);

  function add() {
    if (!name.trim()) return;
    startTransition(async () => {
      const result = await createBrand(creator.id, { name, direction });
      if (result.error) return setError(result.error);
      setName("");
      setDirection("");
      setAdding(false);
      setError(null);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">
          {creator.name}
          {creator.archived && <span className="ml-2 text-xs font-normal text-muted">(archived)</span>}
        </h2>
        {!adding && (
          <button type="button" onClick={() => setAdding(true)} className="text-xs font-medium text-accent hover:underline">
            + Add brand
          </button>
        )}
      </div>

      {active.length === 0 && !adding && (
        <p className="text-sm text-muted">No brands yet.</p>
      )}

      {active.map((brand) => (
        <BrandRow key={brand.id} brand={brand} />
      ))}

      {adding && (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-background p-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isPending}
            autoFocus
            placeholder="Page handle, e.g. awildlola"
            className={inputClass}
          />
          <textarea
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
            disabled={isPending}
            rows={2}
            placeholder="Direction: who it's for, tone, type of content…"
            className={inputClass}
          />
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={isPending || !name.trim()}
              onClick={add}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              Add brand
            </button>
            <button type="button" onClick={() => setAdding(false)} className="text-sm text-muted hover:text-foreground">
              Cancel
            </button>
            {error && <p className="text-xs text-danger">{error}</p>}
          </div>
        </div>
      )}

      {archived.length > 0 && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setShowArchived(!showArchived)}
            className="self-start text-xs text-muted hover:text-foreground"
          >
            {showArchived ? "Hide" : "Show"} archived ({archived.length})
          </button>
          {showArchived && archived.map((brand) => <BrandRow key={brand.id} brand={brand} />)}
        </div>
      )}
    </div>
  );
}

function BrandRow({ brand }: { brand: CreatorBrand }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(brand.name);
  const [direction, setDirection] = useState(brand.direction ?? "");
  const [error, setError] = useState<string | null>(null);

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
      <div className="flex flex-col gap-2 rounded-md border border-border bg-background p-3">
        <input value={name} onChange={(e) => setName(e.target.value)} disabled={isPending} className={inputClass} />
        <textarea
          value={direction}
          onChange={(e) => setDirection(e.target.value)}
          disabled={isPending}
          rows={3}
          placeholder="Direction: who it's for, tone, type of content…"
          className={inputClass}
        />
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={isPending || !name.trim()}
            onClick={() => run(() => updateBrand(brand.id, { name, direction }), () => setEditing(false))}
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
    <div className={`flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-start ${brand.archived ? "opacity-60" : ""}`}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm font-medium">@{brand.name}</span>
        <p className="whitespace-pre-wrap text-sm text-muted">{brand.direction || "No direction written yet."}</p>
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs">
        {!brand.archived && (
          <>
            <Link href={`/creative-direction/rd?view=hooks&brand=${brand.id}`} className="text-accent hover:underline">
              Hooks
            </Link>
            <Link href={`/creative-direction/rd?view=music&brand=${brand.id}`} className="text-accent hover:underline">
              Music
            </Link>
          </>
        )}
        <button type="button" onClick={() => setEditing(true)} className="text-muted hover:text-foreground">
          Edit
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={() => {
            if (
              brand.archived ||
              window.confirm(`Archive @${brand.name}? Its hooks and music are kept, and it can be restored any time.`)
            ) {
              run(() => setBrandArchived(brand.id, !brand.archived));
            }
          }}
          className="text-muted hover:text-foreground disabled:opacity-50"
        >
          {brand.archived ? "Restore" : "Archive"}
        </button>
      </div>
    </div>
  );
}
