import Link from "next/link";
import { getBrandHooks, getBrandTracks, getBrands, getCreators, getRdIdeas } from "@/lib/queries";
import RdIdeaBoard from "@/components/creative-direction/RdIdeaBoard";
import BrandPickerBar from "@/components/creative-direction/brands/BrandPickerBar";
import HookLibrary from "@/components/creative-direction/brands/HookLibrary";
import MusicLibrary from "@/components/creative-direction/brands/MusicLibrary";
import BrandsManager from "@/components/creative-direction/brands/BrandsManager";

const VIEWS = [
  { key: "ideas", label: "Ideas" },
  { key: "hooks", label: "Hook Library" },
  { key: "music", label: "Music Library" },
  { key: "brands", label: "Brands" },
] as const;
type View = (typeof VIEWS)[number]["key"];

const INTRO: Record<View, string> = {
  ideas:
    "Save ideas found online — tag them by vertical, brand and which creators might suit them, then push one straight into a creator's week when you're ready to use it.",
  hooks:
    "Each brand's bank of hooks: on-screen text, visual openers (camera moves, angles, expressions) and spoken first lines. Pick from here when planning a reel.",
  music:
    "Tracks that fit each brand's niche or vibe, or are trending right now. Save a link, or just the track name and artist.",
  brands:
    "A creator can run several pages with completely different directions. Each brand gets its own Hook and Music library, and reels can be tagged with the page they're for.",
};

export default async function RdPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; brand?: string }>;
}) {
  const params = await searchParams;
  const view: View = (VIEWS.find((v) => v.key === params.view)?.key ?? "ideas") as View;
  const [creators, brands] = await Promise.all([getCreators(), getBrands()]);

  const activeBrands = brands.filter((b) => !b.archived);
  const selectedBrand =
    brands.find((b) => b.id === params.brand) ??
    // Default to the first active brand of the first creator that has one.
    creators.map((c) => activeBrands.find((b) => b.creator_id === c.id)).find(Boolean) ??
    null;

  const [ideas, hooks, tracks] = await Promise.all([
    view === "ideas" ? getRdIdeas() : Promise.resolve([]),
    view === "hooks" && selectedBrand ? getBrandHooks(selectedBrand.id) : Promise.resolve([]),
    view === "music" && selectedBrand ? getBrandTracks(selectedBrand.id) : Promise.resolve([]),
  ]);

  function viewHref(key: View) {
    const qs = new URLSearchParams();
    if (key !== "ideas") qs.set("view", key);
    if ((key === "hooks" || key === "music") && selectedBrand) qs.set("brand", selectedBrand.id);
    const s = qs.toString();
    return `/creative-direction/rd${s ? `?${s}` : ""}`;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {VIEWS.map((v) => (
            <Link
              key={v.key}
              href={viewHref(v.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                view === v.key
                  ? "bg-accent text-white"
                  : "border border-border text-muted hover:text-foreground"
              }`}
            >
              {v.label}
            </Link>
          ))}
        </div>
        <p className="text-sm text-muted">{INTRO[view]}</p>
      </div>

      {view === "ideas" && <RdIdeaBoard ideas={ideas} creators={creators} brands={brands} />}

      {(view === "hooks" || view === "music") && (
        <>
          <BrandPickerBar view={view} brands={activeBrands} creators={creators} selectedBrand={selectedBrand} />
          {selectedBrand &&
            (view === "hooks" ? (
              <HookLibrary key={selectedBrand.id} brand={selectedBrand} hooks={hooks} />
            ) : (
              <MusicLibrary key={selectedBrand.id} brand={selectedBrand} tracks={tracks} />
            ))}
        </>
      )}

      {view === "brands" && <BrandsManager creators={creators} brands={brands} />}
    </div>
  );
}
