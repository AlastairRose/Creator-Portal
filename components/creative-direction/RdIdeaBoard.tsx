"use client";

import { useRouter } from "next/navigation";
import { Fragment, useMemo, useState, useTransition } from "react";
import {
  createRdIdea,
  deleteRdIdea,
  pushRdIdeaToWeek,
  updateRdIdea,
  type RdIdeaFields,
  duplicateRdIdea,
} from "@/lib/actions/rd-ideas";
import { getNextWeekStart } from "@/lib/weeks";
import WeekPicker from "@/components/shared/WeekPicker";
import ReelFieldsForm from "@/components/shared/ReelFieldsForm";
import type { ReelDraftFields } from "@/lib/actions/creative-direction";
import type { Creator, CreatorBrand, RdIdea } from "@/lib/types";
import BrandTag from "@/components/shared/BrandTag";

function toReelDraftFields(fields: RdIdeaFields): ReelDraftFields {
  return {
    name: fields.name,
    idea: fields.idea,
    inspo_link: fields.inspo_link,
    required_shots: fields.required_shots,
    hook: fields.hook,
    outfit: fields.outfit,
    location: fields.location,
    filming_style: fields.filming_style,
    editing_notes: fields.editing_notes,
    posting_notes: fields.posting_notes,
    vertical: fields.vertical,
    brand_id: fields.brand_id ?? null,
  };
}

const EMPTY_FIELDS: RdIdeaFields = {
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
  suitable_creator_ids: [],
  brand_id: null,
};

export default function RdIdeaBoard({
  ideas,
  creators,
  brands,
}: {
  ideas: RdIdea[];
  creators: Creator[];
  brands: CreatorBrand[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [newFields, setNewFields] = useState<RdIdeaFields>(EMPTY_FIELDS);
  const [filterVertical, setFilterVertical] = useState("");
  const [filterCreatorId, setFilterCreatorId] = useState("");
  const [filterBrandId, setFilterBrandId] = useState("");

  function handleAdd() {
    if (!newFields.name.trim()) return;
    startTransition(async () => {
      await createRdIdea(newFields);
      setNewFields(EMPTY_FIELDS);
      router.refresh();
    });
  }

  const creatorNameById = new Map(creators.map((c) => [c.id, c.name]));
  const brandById = new Map(brands.map((b) => [b.id, b]));
  const brandGroups = creators
    .map((c) => ({ creator: c, brands: brands.filter((b) => b.creator_id === c.id && !b.archived) }))
    .filter((g) => g.brands.length > 0);

  const verticals = useMemo(
    () =>
      Array.from(new Set(ideas.map((i) => i.vertical).filter((v): v is string => Boolean(v)))).sort(),
    [ideas]
  );

  const filteredIdeas = ideas.filter((idea) => {
    if (filterVertical && idea.vertical !== filterVertical) return false;
    if (filterCreatorId && !idea.suitable_creator_ids.includes(filterCreatorId)) return false;
    if (filterBrandId === "none" && idea.brand_id) return false;
    if (filterBrandId && filterBrandId !== "none" && idea.brand_id !== filterBrandId) return false;
    return true;
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Save a new idea</h2>
        <SuitableCreatorsForm
          fields={newFields}
          onChange={setNewFields}
          creators={creators}
          brands={brands}
          disabled={isPending}
        >
          <button
            type="button"
            disabled={isPending || !newFields.name.trim()}
            onClick={handleAdd}
            className="self-start rounded-md bg-accent px-3 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            Save idea
          </button>
        </SuitableCreatorsForm>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted">Filter by vertical</label>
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
            <label className="text-xs font-medium text-muted">Filter by suitable creator</label>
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
          {brandGroups.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted">Filter by brand</label>
              <select
                value={filterBrandId}
                onChange={(e) => setFilterBrandId(e.target.value)}
                className="rounded-md border border-border bg-surface-raised px-3 py-2 text-sm outline-none focus:border-accent"
              >
                <option value="">All brands</option>
                <option value="none">No brand</option>
                {brandGroups.map((g) => (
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
          )}
          {(filterVertical || filterCreatorId || filterBrandId) && (
            <button
              type="button"
              onClick={() => {
                setFilterVertical("");
                setFilterCreatorId("");
                setFilterBrandId("");
              }}
              className="text-xs text-muted hover:text-foreground"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-surface text-left text-[11px] uppercase tracking-wide text-muted">
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Vertical</th>
                <th className="px-4 py-3 font-medium">Outfit</th>
                <th className="px-4 py-3 font-medium">Location</th>
                <th className="px-4 py-3 font-medium">Suitable creators</th>
                <th className="px-4 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {filteredIdeas.map((idea) => (
                <IdeaRow
                  key={idea.id}
                  idea={idea}
                  creators={creators}
                  brands={brands}
                  creatorNameById={creatorNameById}
                  brandName={idea.brand_id ? brandById.get(idea.brand_id)?.name ?? null : null}
                />
              ))}
              {filteredIdeas.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-muted">
                    {ideas.length === 0 ? "No ideas saved yet." : "No ideas match those filters."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function IdeaRow({
  idea,
  creators,
  brands,
  creatorNameById,
  brandName,
}: {
  idea: RdIdea;
  creators: Creator[];
  brands: CreatorBrand[];
  creatorNameById: Map<string, string>;
  brandName: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [fields, setFields] = useState<RdIdeaFields>({
    name: idea.name,
    idea: idea.idea ?? "",
    inspo_link: idea.inspo_link,
    required_shots: idea.required_shots,
    hook: idea.hook,
    outfit: idea.outfit,
    location: idea.location,
    filming_style: idea.filming_style,
    editing_notes: idea.editing_notes,
    posting_notes: idea.posting_notes,
    vertical: idea.vertical,
    suitable_creator_ids: idea.suitable_creator_ids,
    brand_id: idea.brand_id,
  });
  const brandCreatorId = brands.find((b) => b.id === idea.brand_id)?.creator_id;
  const [pushCreatorId, setPushCreatorId] = useState(
    brandCreatorId ?? idea.suitable_creator_ids[0] ?? creators[0]?.id ?? ""
  );
  const [pushWeek, setPushWeek] = useState(getNextWeekStart());
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushed, setPushed] = useState(false);

  function save() {
    startTransition(async () => {
      await updateRdIdea(idea.id, fields);
      setEditing(false);
      router.refresh();
    });
  }

  function duplicate() {
    startTransition(async () => {
      const { error } = await duplicateRdIdea(idea.id);
      if (error) window.alert(`Couldn't duplicate this idea: ${error}`);
      else router.refresh();
    });
  }

  function remove() {
    startTransition(async () => {
      await deleteRdIdea(idea.id);
      router.refresh();
    });
  }

  function confirmPush() {
    if (!pushCreatorId) return;
    startTransition(async () => {
      try {
        await pushRdIdeaToWeek(toReelDraftFields(fields), pushCreatorId, pushWeek);
        setPushError(null);
        setPushed(true);
        setTimeout(() => setPushed(false), 2500);
        setPushing(false);
      } catch (err) {
        setPushError(err instanceof Error ? err.message : "Couldn't add that to the plan.");
      }
    });
  }

  return (
    <Fragment>
      <tr
        onClick={() => setExpanded(!expanded)}
        className="cursor-pointer border-t border-border hover:bg-surface-raised"
      >
        <td className="px-4 py-3 font-medium">
          {idea.name}
          {brandName && <BrandTag name={brandName} className="ml-2" />}
        </td>
        <td className="px-4 py-3 text-muted">{idea.vertical || "—"}</td>
        <td className="px-4 py-3 text-muted">{idea.outfit || "—"}</td>
        <td className="px-4 py-3 text-muted">{idea.location || "—"}</td>
        <td className="px-4 py-3 text-muted">
          {idea.suitable_creator_ids.length > 0
            ? idea.suitable_creator_ids.map((id) => creatorNameById.get(id) ?? "Unknown").join(", ")
            : "—"}
        </td>
        <td className="px-4 py-3 text-right">
          <div className="flex justify-end gap-3 text-xs">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setEditing(!editing);
                setExpanded(true);
              }}
              className="text-muted hover:text-foreground"
            >
              Edit
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={(e) => {
                e.stopPropagation();
                duplicate();
              }}
              className="text-muted hover:text-foreground disabled:opacity-50"
              title="Make a copy to create another version"
            >
              Duplicate
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={(e) => {
                e.stopPropagation();
                remove();
              }}
              className="text-danger hover:underline disabled:opacity-50"
            >
              Delete
            </button>
          </div>
        </td>
      </tr>
      {expanded && (
        <tr className="border-t border-border">
          <td colSpan={6} className="bg-background p-4">
            {editing ? (
              <SuitableCreatorsForm
                fields={fields}
                onChange={setFields}
                creators={creators}
                brands={brands}
                disabled={isPending}
              >
                <div className="flex gap-3">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={save}
                    className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="text-sm text-muted hover:text-foreground"
                  >
                    Cancel
                  </button>
                </div>
              </SuitableCreatorsForm>
            ) : (
              <div className="flex flex-col gap-3">
                <ReelDetail idea={idea} />

                {!pushing && !pushed && (
                  <button
                    type="button"
                    onClick={() => setPushing(true)}
                    className="self-start rounded-md border border-border px-3 py-1.5 text-xs text-muted hover:text-foreground"
                  >
                    Add to a creator&apos;s plan
                  </button>
                )}
                {pushed && <p className="text-xs text-success">Added to the plan as a draft reel.</p>}

                {pushing && (
                  <div className="flex flex-wrap items-end gap-3 rounded-md border border-border bg-surface-raised p-3">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-muted">Creator</label>
                      <select
                        value={pushCreatorId}
                        onChange={(e) => setPushCreatorId(e.target.value)}
                        className="rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
                      >
                        {creators.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-muted">Week</label>
                      <WeekPicker weekStartDate={pushWeek} onChange={setPushWeek} />
                    </div>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={confirmPush}
                      className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setPushing(false)}
                      className="text-xs text-muted hover:text-foreground"
                    >
                      Cancel
                    </button>
                    {pushError && <p className="w-full text-xs text-danger">{pushError}</p>}
                  </div>
                )}
              </div>
            )}
          </td>
        </tr>
      )}
    </Fragment>
  );
}

function ReelDetail({ idea }: { idea: RdIdea }) {
  const rows: [string, string | null][] = [
    ["Idea", idea.idea],
    ["Inspo link", idea.inspo_link],
    ["Required shots", idea.required_shots],
    ["Hook", idea.hook],
    ["Filming style", idea.filming_style],
    ["Editing notes", idea.editing_notes],
    ["Posting notes", idea.posting_notes],
  ];

  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs font-medium text-muted">{label}</dt>
          <dd className="mt-0.5 whitespace-pre-wrap">
            {label === "Inspo link" && value ? (
              <a href={value} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                {value}
              </a>
            ) : (
              value || "—"
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// Wraps the shared reel-fields form with the R&D-only "suitable creators"
// checkbox list and whatever footer the caller needs (save/add button).
function SuitableCreatorsForm({
  fields,
  onChange,
  creators,
  brands,
  disabled,
  children,
}: {
  fields: RdIdeaFields;
  onChange: (fields: RdIdeaFields) => void;
  creators: Creator[];
  brands: CreatorBrand[];
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  function toggleCreator(id: string, checked: boolean) {
    onChange({
      ...fields,
      suitable_creator_ids: checked
        ? [...fields.suitable_creator_ids, id]
        : fields.suitable_creator_ids.filter((c) => c !== id),
    });
  }

  return (
    <ReelFieldsForm
      fields={fields}
      onChange={(next) => {
        // Picking a brand also ticks the creator it belongs to.
        const brandCreator = brands.find((b) => b.id === next.brand_id)?.creator_id;
        const suitable =
          brandCreator && !fields.suitable_creator_ids.includes(brandCreator)
            ? [...fields.suitable_creator_ids, brandCreator]
            : fields.suitable_creator_ids;
        onChange({ ...fields, ...next, suitable_creator_ids: suitable });
      }}
      disabled={disabled ?? false}
      brands={brands}
      brandCreators={creators}
      footer={
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted">Suitable creators (select any number)</label>
            <div className="flex flex-col gap-1 rounded-md border border-border bg-surface-raised p-2">
              {creators.map((c) => (
                <label key={c.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-surface">
                  <input
                    type="checkbox"
                    checked={fields.suitable_creator_ids.includes(c.id)}
                    disabled={disabled}
                    onChange={(e) => toggleCreator(c.id, e.target.checked)}
                  />
                  {c.name}
                </label>
              ))}
            </div>
          </div>
          {children}
        </div>
      }
    />
  );
}
