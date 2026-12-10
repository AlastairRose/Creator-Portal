"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useState, useTransition } from "react";
import {
  carryOverReels,
  createDraftReel,
  createDraftReelLenient,
  deleteContentWeek,
  deleteDraftReel,
  ensureDraftWeek,
  moveWeekToCreator,
  publishContentWeek,
  loadUnfinishedReels,
  updateDraftReel,
  type ReelDraftFields,
  type UnfinishedReel,
} from "@/lib/actions/creative-direction";
import { pushRdIdeaToWeek } from "@/lib/actions/rd-ideas";
import { pushIdeaToWeek } from "@/lib/actions/ideas";
import { saveReelToIdeas, saveReelToRdIdeas } from "@/lib/actions/reel-library";
import { getMissingReelFields } from "@/lib/reels";
import WeekPicker from "@/components/shared/WeekPicker";
import ReelFieldsForm from "@/components/shared/ReelFieldsForm";
import Modal from "@/components/shared/Modal";
import type { ContentWeek, Creator, CreatorBrand, Idea, RdIdea, Reel } from "@/lib/types";
import BrandTag from "@/components/shared/BrandTag";

// Persists an in-progress "New Reel" draft to localStorage, scoped per
// creator+week, so accidentally closing the modal or navigating away and
// back doesn't lose what was already typed — only a successful submit
// clears it. Guarded for SSR (no window) and private-browsing (localStorage
// can throw), same pattern as ThemeToggle.
function draftStorageKey(creatorId: string, weekStartDate: string) {
  return `creator-portal:add-reel-draft:${creatorId}:${weekStartDate}`;
}

function loadReelDraft(creatorId: string, weekStartDate: string): ReelDraftFields | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(draftStorageKey(creatorId, weekStartDate));
    return raw ? (JSON.parse(raw) as ReelDraftFields) : null;
  } catch {
    return null;
  }
}

function saveReelDraft(creatorId: string, weekStartDate: string, fields: ReelDraftFields) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(draftStorageKey(creatorId, weekStartDate), JSON.stringify(fields));
  } catch {
    // Private-browsing contexts can throw on write — fine to skip.
  }
}

function clearReelDraft(creatorId: string, weekStartDate: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(draftStorageKey(creatorId, weekStartDate));
  } catch {
    // ignore
  }
}

const EMPTY_FIELDS: ReelDraftFields = {
  name: "",
  idea: "",
  inspo_link: null,
  required_shots: null,
  hook: null,
  outfit: null,
  location: null,
  filming_style: null,
  editing_notes: null,
  posting_notes: null,
  vertical: null,
};

// Common shape both RdIdea and Idea satisfy — enough for the picker list.
type LibraryItem = {
  id: string;
  name: string;
  idea: string | null;
  inspo_link: string | null;
  required_shots: string | null;
  hook: string | null;
  outfit: string | null;
  location: string | null;
  filming_style: string | null;
  editing_notes: string | null;
  posting_notes: string | null;
  vertical: string | null;
  suitable_creator_ids: string[];
  brand_id?: string | null;
};

// Keeps an R&D idea's brand only when it's one of this creator's pages.
function toReelDraftFields(item: LibraryItem, creatorBrands: CreatorBrand[] = []): ReelDraftFields {
  return {
    name: item.name,
    idea: item.idea ?? "",
    inspo_link: item.inspo_link,
    required_shots: item.required_shots,
    hook: item.hook,
    outfit: item.outfit,
    location: item.location,
    filming_style: item.filming_style,
    editing_notes: item.editing_notes,
    posting_notes: item.posting_notes,
    vertical: item.vertical,
    brand_id: item.brand_id && creatorBrands.some((b) => b.id === item.brand_id) ? item.brand_id : null,
  };
}

export default function WeeklyDraftPlanner({
  selectedCreatorId,
  weekStartDate,
  contentWeek,
  reels,
  agreedReelsPerWeek,
  rdIdeas,
  ideas,
  creators,
  brands,
}: {
  selectedCreatorId: string | null;
  weekStartDate: string;
  contentWeek: ContentWeek | null;
  reels: Reel[];
  agreedReelsPerWeek: number | null;
  rdIdeas: RdIdea[];
  ideas: Idea[];
  creators: Creator[];
  brands: CreatorBrand[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const creatorBrands = brands.filter((b) => b.creator_id === selectedCreatorId);

  function navigate(params: { week?: string }) {
    const url = new URL(window.location.href);
    if (params.week !== undefined) url.searchParams.set("week", params.week);
    router.push(`${url.pathname}${url.search}`);
  }

  const isPublished = contentWeek?.status === "published";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-4 rounded-lg border border-border bg-surface p-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted">Week</label>
          <WeekPicker weekStartDate={weekStartDate} onChange={(week) => navigate({ week })} />
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span className="text-sm text-muted">
            {agreedReelsPerWeek != null ? (
              <>
                <span className="font-medium text-foreground">{reels.length}</span>
                {" / "}
                {agreedReelsPerWeek} reels planned
              </>
            ) : (
              <>{reels.length} reels planned</>
            )}
          </span>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-medium ${
              isPublished ? "bg-success/15 text-success" : "bg-warning/15 text-warning"
            }`}
          >
            {isPublished ? "Published" : "Draft"}
          </span>
          {contentWeek && !isPublished && reels.length > 0 && (
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                startTransition(async () => {
                  const { driveFolderError } = await publishContentWeek(contentWeek.id);
                  if (driveFolderError) {
                    window.alert(
                      `The week was published, but its Google Drive folder couldn't be created:\n\n${driveFolderError}\n\nYou can retry with the "Create Drive folder" button on the Content Planner, or paste a link there by hand.`
                    );
                  }
                  router.refresh();
                })
              }
              className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              Publish week
            </button>
          )}
          {contentWeek && reels.length > 0 && selectedCreatorId && (
            <MoveWeekButton
              contentWeekId={contentWeek.id}
              isPublished={isPublished}
              currentCreatorId={selectedCreatorId}
              creators={creators}
              reelCount={reels.length}
            />
          )}
          {contentWeek && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                if (
                  !window.confirm(
                    `Delete this entire week's plan${reels.length > 0 ? ` and all ${reels.length} reel${reels.length === 1 ? "" : "s"} in it` : ""}? This can't be undone.`
                  )
                ) {
                  return;
                }
                startTransition(async () => {
                  await deleteContentWeek(contentWeek.id);
                  router.refresh();
                });
              }}
              className="rounded-md border border-danger/40 px-3 py-2 text-sm font-medium text-danger transition-colors hover:bg-danger/10 disabled:opacity-50"
            >
              Delete week
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        {reels.length > 0 && (
          <ReelsTable
            reels={reels}
            disabled={isPublished || isPending}
            reelCount={reels.length}
            brands={creatorBrands}
          />
        )}

        {reels.length === 0 && isPublished && (
          <div className="rounded-lg border border-border p-6 text-center text-sm text-muted">
            No reels were planned for this week.
          </div>
        )}

        {/* Reels can be added to a published week too — they show on the
            creator's planner straight away. */}
        {selectedCreatorId && (
          <AddReelFlow
            selectedCreatorId={selectedCreatorId}
            weekStartDate={weekStartDate}
            contentWeekId={contentWeek?.id ?? null}
            reelCount={reels.length}
            rdIdeas={rdIdeas}
            ideas={ideas}
            creators={creators}
            brands={creatorBrands}
          />
        )}
      </div>
    </div>
  );
}

function AddReelFlow({
  selectedCreatorId,
  weekStartDate,
  contentWeekId,
  reelCount,
  rdIdeas,
  ideas,
  creators,
  brands,
}: {
  selectedCreatorId: string;
  weekStartDate: string;
  contentWeekId: string | null;
  reelCount: number;
  rdIdeas: RdIdea[];
  ideas: Idea[];
  creators: Creator[];
  brands: CreatorBrand[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [stage, setStage] = useState<null | "menu" | "pick-rd" | "pick-ideas" | "confirm" | "carry-over">(null);
  const [source, setSource] = useState<"new" | "rd" | "ideas">("new");
  const [fields, setFields] = useState<ReelDraftFields>(EMPTY_FIELDS);
  const [error, setError] = useState<string | null>(null);

  function openMenu() {
    setStage("menu");
    setError(null);
  }

  function pickNew() {
    setFields(loadReelDraft(selectedCreatorId, weekStartDate) ?? EMPTY_FIELDS);
    setSource("new");
    setStage("confirm");
  }

  // Autosaves the in-progress "New Reel" draft as they type, so closing the
  // modal (by accident or by navigating away) and coming back restores it —
  // pickNew() above reloads whatever was last saved here.
  useEffect(() => {
    if (stage === "confirm" && source === "new") {
      saveReelDraft(selectedCreatorId, weekStartDate, fields);
    }
  }, [stage, source, fields, selectedCreatorId, weekStartDate]);

  function pickFromLibrary(item: LibraryItem, itemSource: "rd" | "ideas") {
    setFields(toReelDraftFields(item, brands));
    setSource(itemSource);
    setStage("confirm");
  }

  const missingFields = source === "new" ? getMissingReelFields(fields) : [];
  const canSubmit = source === "new" ? missingFields.length === 0 : fields.name.trim().length > 0;

  function submit() {
    if (!canSubmit) return;
    startTransition(async () => {
      try {
        if (source === "new") {
          const weekId = contentWeekId ?? (await ensureDraftWeek(selectedCreatorId, weekStartDate));
          await createDraftReel(weekId, selectedCreatorId, fields, reelCount);
        } else if (source === "rd") {
          await pushRdIdeaToWeek(fields, selectedCreatorId, weekStartDate);
        } else {
          await pushIdeaToWeek(fields, selectedCreatorId, weekStartDate);
        }
        clearReelDraft(selectedCreatorId, weekStartDate);
        setError(null);
        setStage(null);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't add that reel.");
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={openMenu}
        className="self-start rounded-md bg-accent px-3 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
      >
        + Add Reel
      </button>

      {stage === "menu" && (
        <Modal title="Add Reel" onClose={() => setStage(null)}>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={pickNew}
              className="rounded-md border border-border px-4 py-3 text-left text-sm hover:bg-surface-raised"
            >
              <span className="font-medium">New Reel</span>
              <p className="mt-0.5 text-xs text-muted">Fill in a brand new reel from scratch</p>
            </button>
            <button
              type="button"
              onClick={() => setStage("pick-rd")}
              className="rounded-md border border-border px-4 py-3 text-left text-sm hover:bg-surface-raised"
            >
              <span className="font-medium">Add from R&D</span>
              <p className="mt-0.5 text-xs text-muted">Pick a saved R&D idea and add it to this week</p>
            </button>
            <button
              type="button"
              onClick={() => setStage("pick-ideas")}
              className="rounded-md border border-border px-4 py-3 text-left text-sm hover:bg-surface-raised"
            >
              <span className="font-medium">Add from Ideas</span>
              <p className="mt-0.5 text-xs text-muted">Pick a saved idea and add it to this week</p>
            </button>
            <button
              type="button"
              onClick={() => setStage("carry-over")}
              className="rounded-md border border-border px-4 py-3 text-left text-sm hover:bg-surface-raised"
            >
              <span className="font-medium">Carry over unfinished reels</span>
              <p className="mt-0.5 text-xs text-muted">Add reels she didn&apos;t film in earlier weeks to this week</p>
            </button>
          </div>
        </Modal>
      )}

      {stage === "carry-over" && (
        <CarryOverModal
          creatorId={selectedCreatorId}
          weekStartDate={weekStartDate}
          onClose={() => setStage(null)}
          onDone={() => {
            setStage(null);
            router.refresh();
          }}
        />
      )}

      {(stage === "pick-rd" || stage === "pick-ideas") && (
        <LibraryPickerModal
          title={stage === "pick-rd" ? "Add from R&D" : "Add from Ideas"}
          items={stage === "pick-rd" ? rdIdeas : ideas}
          creators={creators}
          brands={brands}
          defaultCreatorId={selectedCreatorId}
          onBack={() => setStage("menu")}
          onClose={() => setStage(null)}
          onPick={(item) => pickFromLibrary(item, stage === "pick-rd" ? "rd" : "ideas")}
        />
      )}

      {stage === "confirm" && (
        <Modal title="Add Reel" onClose={() => setStage(null)}>
          <ReelFieldsForm
            fields={fields}
            onChange={setFields}
            disabled={isPending}
            brands={brands}
            footer={
              <div className="flex flex-col gap-2">
                <div className="flex gap-3">
                  <button
                    type="button"
                    disabled={isPending || !canSubmit}
                    onClick={submit}
                    className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    Add to plan
                  </button>
                  <button
                    type="button"
                    onClick={() => setStage(null)}
                    className="text-sm text-muted hover:text-foreground"
                  >
                    Cancel
                  </button>
                </div>
                {source === "new" && missingFields.length > 0 && (
                  <p className="text-xs text-muted">Every field is required. Still missing: {missingFields.join(", ")}.</p>
                )}
                {error && <p className="text-xs text-danger">{error}</p>}
              </div>
            }
          />
        </Modal>
      )}
    </>
  );
}

function LibraryPickerModal({
  title,
  items,
  creators,
  defaultCreatorId,
  onBack,
  onClose,
  onPick,
  brands,
}: {
  title: string;
  items: LibraryItem[];
  creators: Creator[];
  brands: CreatorBrand[];
  defaultCreatorId: string;
  onBack: () => void;
  onClose: () => void;
  onPick: (item: LibraryItem) => void;
}) {
  const [filterVertical, setFilterVertical] = useState("");
  const [filterCreatorId, setFilterCreatorId] = useState(defaultCreatorId);

  const verticals = useMemo(
    () => Array.from(new Set(items.map((i) => i.vertical).filter((v): v is string => Boolean(v)))).sort(),
    [items]
  );

  const filtered = items.filter((item) => {
    if (filterVertical && item.vertical !== filterVertical) return false;
    if (filterCreatorId && !item.suitable_creator_ids.includes(filterCreatorId)) return false;
    return true;
  });

  const creatorNameById = new Map(creators.map((c) => [c.id, c.name]));
  const brandNameById = new Map(brands.map((b) => [b.id, b.name]));

  return (
    <Modal title={title} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted">Vertical</label>
            <select
              value={filterVertical}
              onChange={(e) => setFilterVertical(e.target.value)}
              className="rounded-md border border-border bg-surface-raised px-3 py-2 text-sm outline-none focus:border-accent"
            >
              <option value="">All verticals</option>
              {verticals.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted">Suitable for</label>
            <select
              value={filterCreatorId}
              onChange={(e) => setFilterCreatorId(e.target.value)}
              className="rounded-md border border-border bg-surface-raised px-3 py-2 text-sm outline-none focus:border-accent"
            >
              <option value="">All creators</option>
              {creators.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="max-h-[50vh] overflow-y-auto overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-surface text-left text-[11px] uppercase tracking-wide text-muted">
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">Vertical</th>
                <th className="px-3 py-2 font-medium">Suitable creators</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr
                  key={item.id}
                  onClick={() => onPick(item)}
                  className="cursor-pointer border-t border-border hover:bg-surface-raised"
                >
                  <td className="px-3 py-2 font-medium">
                    {item.name}
                    {item.brand_id && brandNameById.has(item.brand_id) && (
                      <BrandTag name={brandNameById.get(item.brand_id)!} className="ml-2" />
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted">{item.vertical || "—"}</td>
                  <td className="px-3 py-2 text-muted">
                    {item.suitable_creator_ids.length > 0
                      ? item.suitable_creator_ids.map((id) => creatorNameById.get(id) ?? "Unknown").join(", ")
                      : "—"}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-muted">
                    Nothing matches those filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <button type="button" onClick={onBack} className="self-start text-xs text-muted hover:text-foreground">
          ← Back
        </button>
      </div>
    </Modal>
  );
}

function ReelsTable({
  reels,
  disabled,
  reelCount,
  brands,
}: {
  reels: Reel[];
  disabled: boolean;
  reelCount: number;
  brands: CreatorBrand[];
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-surface text-left text-[11px] uppercase tracking-wide text-muted">
            <th className="px-4 py-3 font-medium">Name</th>
            <th className="px-4 py-3 font-medium">Vertical</th>
            <th className="px-4 py-3 font-medium">Outfit</th>
            <th className="px-4 py-3 font-medium">Location</th>
            <th className="px-4 py-3 font-medium">Inspo link</th>
          </tr>
        </thead>
        <tbody>
          {reels.map((reel) => {
            const isExpanded = expandedId === reel.id;
            return (
              <Fragment key={reel.id}>
                <tr
                  onClick={() => setExpandedId(isExpanded ? null : reel.id)}
                  className="cursor-pointer border-t border-border hover:bg-surface-raised"
                >
                  <td className="px-4 py-3 font-medium">
                    {reel.name}
                    {reel.brand?.name && <BrandTag name={reel.brand.name} className="ml-2" />}
                  </td>
                  <td className="px-4 py-3 text-muted">{reel.vertical}</td>
                  <td className="px-4 py-3 text-muted">{reel.outfit}</td>
                  <td className="px-4 py-3 text-muted">{reel.location}</td>
                  <td className="px-4 py-3 text-muted">
                    {reel.inspo_link ? (
                      <a
                        href={reel.inspo_link}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-accent hover:underline"
                      >
                        Link
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
                {isExpanded && (
                  <tr className="border-t border-border">
                    <td colSpan={5} className="bg-background p-4">
                      <ReelCard reel={reel} disabled={disabled} reelCount={reelCount} brands={brands} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ReelCard({
  reel,
  disabled,
  reelCount,
  brands,
}: {
  reel: Reel;
  disabled: boolean;
  reelCount: number;
  brands: CreatorBrand[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [savedTo, setSavedTo] = useState<"rd" | "ideas" | null>(null);
  const [fields, setFields] = useState<ReelDraftFields>({
    name: reel.name,
    idea: reel.idea,
    inspo_link: reel.inspo_link,
    required_shots: reel.required_shots,
    hook: reel.hook,
    outfit: reel.outfit,
    location: reel.location,
    filming_style: reel.filming_style,
    editing_notes: reel.editing_notes,
    posting_notes: reel.posting_notes,
    vertical: reel.vertical,
    brand_id: reel.brand_id,
  });

  function save(latest?: ReelDraftFields) {
    startTransition(async () => {
      try {
        await updateDraftReel(reel.id, latest ?? fields);
        setError(null);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't save that change.");
      }
    });
  }

  function duplicate() {
    startTransition(async () => {
      try {
        await createDraftReelLenient(reel.content_week_id, reel.creator_id, fields, reelCount);
        setError(null);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't duplicate that reel.");
      }
    });
  }

  function saveToLibrary(target: "rd" | "ideas") {
    startTransition(async () => {
      try {
        if (target === "rd") await saveReelToRdIdeas(fields, reel.creator_id);
        else await saveReelToIdeas(fields, reel.creator_id);
        setError(null);
        setSavedTo(target);
        setTimeout(() => setSavedTo(null), 2500);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't save that.");
      }
    });
  }

  return (
    <ReelFieldsForm
      fields={fields}
      onChange={setFields}
      onBlurField={save}
      disabled={disabled || isPending}
      brands={brands}
      footer={
        <div className="flex flex-col gap-2">
          {!disabled && (
            <div className="flex flex-wrap gap-4">
              <button
                type="button"
                disabled={isPending}
                onClick={duplicate}
                className="self-start text-xs text-accent hover:underline disabled:opacity-50"
              >
                Duplicate reel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => saveToLibrary("rd")}
                className="self-start text-xs text-muted hover:text-foreground disabled:opacity-50"
              >
                Save to R&D
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => saveToLibrary("ideas")}
                className="self-start text-xs text-muted hover:text-foreground disabled:opacity-50"
              >
                Save to Ideas
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    await deleteDraftReel(reel.id);
                    router.refresh();
                  })
                }
                className="self-start text-xs text-danger hover:underline disabled:opacity-50"
              >
                Remove reel
              </button>
            </div>
          )}
          {savedTo && <p className="text-xs text-success">Saved to {savedTo === "rd" ? "R&D" : "Ideas"}.</p>}
          {error && <p className="text-xs text-danger">{error}</p>}
        </div>
      }
    />
  );
}

// For a week planned under the wrong creator — moves all its reels to the
// same week for the creator picked here, then switches the view to them.
function MoveWeekButton({
  contentWeekId,
  isPublished,
  currentCreatorId,
  creators,
  reelCount,
}: {
  contentWeekId: string;
  isPublished: boolean;
  currentCreatorId: string;
  creators: Creator[];
  reelCount: number;
}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [targetCreatorId, setTargetCreatorId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const currentName = creators.find((c) => c.id === currentCreatorId)?.name ?? "this creator";
  const options = creators.filter((c) => c.id !== currentCreatorId && !c.archived);
  const targetName = options.find((c) => c.id === targetCreatorId)?.name;

  function close() {
    setIsOpen(false);
    setTargetCreatorId("");
    setError(null);
  }

  function move() {
    if (!targetCreatorId) return;
    startTransition(async () => {
      const { error, notice } = await moveWeekToCreator(contentWeekId, targetCreatorId);
      if (error) {
        setError(error);
        return;
      }
      close();
      if (notice) window.alert(notice);
      const url = new URL(window.location.href);
      url.searchParams.set("creatorId", targetCreatorId);
      router.push(`${url.pathname}${url.search}`);
      router.refresh();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-surface-raised"
      >
        Move to another creator
      </button>

      {isOpen && (
        <Modal title="Move this week to another creator" onClose={close}>
          <div className="flex flex-col gap-4 text-sm">
            <p className="text-muted">
              All {reelCount} reel{reelCount === 1 ? "" : "s"} in {currentName}&apos;s plan for this week will move
              to the same week for the creator you pick. If they already have a plan for this week, the reels are
              added to the end of it.
            </p>
            {isPublished && (
              <p className="text-muted">
                This week is published, so the reels will disappear from {currentName}&apos;s planner and show on the
                new creator&apos;s straight away, with a new Drive upload folder for them.
              </p>
            )}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted">Move to</label>
              <select
                value={targetCreatorId}
                onChange={(e) => setTargetCreatorId(e.target.value)}
                disabled={isPending}
                className="w-full rounded-md border border-border bg-surface-raised px-3 py-2 text-sm outline-none focus:border-accent"
              >
                <option value="">Select a creator</option>
                {options.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            {error && <p className="text-xs text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={close}
                disabled={isPending}
                className="rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-surface-raised"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={move}
                disabled={isPending || !targetCreatorId}
                className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {isPending ? "Moving…" : targetName ? `Move to ${targetName}` : "Move"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

// Reels from her earlier weeks she didn't film (still planned, or "unable to
// record"), to copy into this week. All ticked to start with.
function CarryOverModal({
  creatorId,
  weekStartDate,
  onClose,
  onDone,
}: {
  creatorId: string;
  weekStartDate: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reels, setReels] = useState<UnfinishedReel[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    loadUnfinishedReels(creatorId, weekStartDate).then((result) => {
      if (!active) return;
      setError(result.error);
      setReels(result.reels);
      setPicked(new Set(result.reels.map((r) => r.id)));
    });
    return () => {
      active = false;
    };
  }, [creatorId, weekStartDate]);

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function add() {
    const ids = (reels ?? []).filter((r) => picked.has(r.id)).map((r) => r.id);
    startTransition(async () => {
      const result = await carryOverReels(ids, creatorId, weekStartDate);
      if (result.error) setError(result.error);
      else onDone();
    });
  }

  const weekLabel = (d: string) =>
    new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  return (
    <Modal title="Carry over unfinished reels" onClose={onClose}>
      <div className="flex flex-col gap-3">
        {reels === null ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : reels.length === 0 ? (
          <p className="text-sm text-muted">No unfinished reels in her earlier weeks. Everything was filmed or already carried over.</p>
        ) : (
          <>
            <p className="text-xs text-muted">
              Reels from her earlier weeks that were never filmed. Ticked reels are copied into this week as new reels,
              and won&apos;t be offered again.
            </p>
            <ul className="flex max-h-[50vh] flex-col gap-1.5 overflow-y-auto">
              {reels.map((r) => (
                <li key={r.id}>
                  <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border px-3 py-2 text-sm hover:bg-surface-raised">
                    <input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{r.name}</span>
                      <span className="block text-xs text-muted">
                        Week of {weekLabel(r.week_start_date)} ·{" "}
                        {r.status === "unable_to_record" ? `Unable to record${r.status_reason ? `: ${r.status_reason}` : ""}` : "Not filmed"}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md px-3 py-2 text-sm text-muted hover:text-foreground">
            Cancel
          </button>
          {reels && reels.length > 0 && (
            <button
              type="button"
              disabled={isPending || picked.size === 0}
              onClick={add}
              className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {isPending ? "Adding…" : `Add ${picked.size} to this week`}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
