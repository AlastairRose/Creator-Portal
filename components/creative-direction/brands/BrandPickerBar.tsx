"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Creator, CreatorBrand } from "@/lib/types";

// Creator → brand picker shown above the Hook and Music libraries.
export default function BrandPickerBar({
  view,
  brands,
  creators,
  selectedBrand,
}: {
  view: "hooks" | "music";
  brands: CreatorBrand[];
  creators: Creator[];
  selectedBrand: CreatorBrand | null;
}) {
  const router = useRouter();

  if (brands.length === 0 && !selectedBrand) {
    return (
      <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted">
        No brands yet. Add a creator&apos;s pages under{" "}
        <Link href="/creative-direction/rd?view=brands" className="text-accent hover:underline">
          Brands
        </Link>{" "}
        first — each one gets its own {view === "hooks" ? "Hook" : "Music"} Library.
      </div>
    );
  }

  const groups = creators
    .map((c) => ({ creator: c, brands: brands.filter((b) => b.creator_id === c.id) }))
    .filter((g) => g.brands.length > 0);
  const creatorName = creators.find((c) => c.id === selectedBrand?.creator_id)?.name;

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted">Brand</label>
          <select
            value={selectedBrand?.id ?? ""}
            onChange={(e) => router.push(`/creative-direction/rd?view=${view}&brand=${e.target.value}`)}
            className="min-w-56 rounded-md border border-border bg-surface-raised px-3 py-2 text-sm outline-none focus:border-accent"
          >
            {selectedBrand?.archived && (
              <option value={selectedBrand.id}>@{selectedBrand.name} (archived)</option>
            )}
            {groups.map((g) => (
              <optgroup key={g.creator.id} label={g.creator.name}>
                {g.brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    @{b.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <Link href="/creative-direction/rd?view=brands" className="pb-2 text-xs text-muted hover:text-foreground">
          Manage brands
        </Link>
      </div>
      {selectedBrand && (
        <p className="text-sm">
          <span className="text-muted">{creatorName ? `${creatorName} · ` : ""}Direction: </span>
          {selectedBrand.direction ? (
            <span className="whitespace-pre-wrap">{selectedBrand.direction}</span>
          ) : (
            <span className="text-muted">not written yet</span>
          )}
        </p>
      )}
    </div>
  );
}
