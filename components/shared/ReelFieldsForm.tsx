"use client";

import { useState } from "react";
import type { ReelDraftFields } from "@/lib/actions/creative-direction";
import type { Creator, CreatorBrand } from "@/lib/types";
import BrandLibraryPicker from "@/components/shared/BrandLibraryPicker";

const textFieldClass =
  "w-full rounded-md border border-border bg-surface-raised px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-70";

// Shared between the Reel Planner's "Add reel"/edit form and R&D's idea
// form, so the two can never drift apart. Whether every field is actually
// required is enforced by the caller's server action, not here.
export default function ReelFieldsForm({
  fields,
  onChange,
  onBlurField,
  disabled,
  footer,
  brands,
  brandCreators,
}: {
  fields: ReelDraftFields;
  onChange: (fields: ReelDraftFields) => void;
  // Called when a field is left (save-on-blur). Library picks and brand
  // changes pass the updated fields, since state hasn't caught up yet.
  onBlurField?: (latest?: ReelDraftFields) => void;
  disabled: boolean;
  footer?: React.ReactNode;
  // Staff-only: the brands this reel could be for. When given (and not
  // empty) a Brand picker shows, and the Hook / Editing notes fields can pull
  // from that brand's Hook and Music libraries.
  brands?: CreatorBrand[];
  // When brands from several creators are offered (R&D), group them by name.
  brandCreators?: Creator[];
}) {
  const [picker, setPicker] = useState<"hooks" | "music" | null>(null);
  const blur = () => onBlurField?.();

  function set<K extends keyof ReelDraftFields>(key: K, value: ReelDraftFields[K]) {
    onChange({ ...fields, [key]: value });
  }

  const brandOptions = (brands ?? []).filter((b) => !b.archived || b.id === fields.brand_id);
  const brandId = fields.brand_id ?? null;
  const canPick = Boolean(brandId) && !disabled;

  function libraryButton(mode: "hooks" | "music", label: string) {
    if (!brands || brands.length === 0) return null;
    return (
      <button
        type="button"
        disabled={!canPick}
        title={brandId ? undefined : "Pick a brand first"}
        onClick={() => setPicker(picker === mode ? null : mode)}
        className="text-[11px] font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
      >
        {label}
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4">
      <div className="grid grid-cols-2 gap-4">
        {brands && brands.length > 0 && (
          <Field label="Brand / page" span={2}>
            <BrandSelect
              brands={brandOptions}
              creators={brandCreators}
              value={brandId}
              onChange={(v) => {
                setPicker(null);
                const next = { ...fields, brand_id: v };
                onChange(next);
                onBlurField?.(next);
              }}
              disabled={disabled}
            />
          </Field>
        )}
        <Field label="Name" span={2}>
          <input
            value={fields.name}
            onChange={(e) => set("name", e.target.value)}
            onBlur={blur}
            disabled={disabled}
            placeholder="Short label shown when sharing a summary"
            className={textFieldClass}
          />
        </Field>
        <Field label="Idea" span={2}>
          <input
            value={fields.idea}
            onChange={(e) => set("idea", e.target.value)}
            onBlur={blur}
            disabled={disabled}
            placeholder="Overall idea explained clearly"
            className={textFieldClass}
          />
        </Field>
        <Field label="Inspo link" span={2}>
          <input
            value={fields.inspo_link ?? ""}
            onChange={(e) => set("inspo_link", e.target.value)}
            onBlur={blur}
            disabled={disabled}
            placeholder="Link to a similar reel"
            className={textFieldClass}
          />
        </Field>
        <Field label="Required shots" span={2}>
          <textarea
            value={fields.required_shots ?? ""}
            onChange={(e) => set("required_shots", e.target.value)}
            onBlur={blur}
            disabled={disabled}
            rows={3}
            placeholder={"All required shots go here eg.\nShot 1 - ...\nShot 2 - ...\nShot 3 - ..."}
            className={textFieldClass}
          />
        </Field>
        <Field label="Hook (first 1-3 seconds)" action={libraryButton("hooks", "From hook library")}>
          <input
            value={fields.hook ?? ""}
            onChange={(e) => set("hook", e.target.value)}
            onBlur={blur}
            disabled={disabled}
            className={textFieldClass}
          />
        </Field>
        <Field label="Outfit">
          <input
            value={fields.outfit ?? ""}
            onChange={(e) => set("outfit", e.target.value)}
            onBlur={blur}
            disabled={disabled}
            className={textFieldClass}
          />
        </Field>
        <Field label="Location">
          <LocationField
            value={fields.location}
            onChange={(v) => set("location", v)}
            onBlur={blur}
            disabled={disabled}
          />
        </Field>
        <Field label="Filming style">
          <input
            value={fields.filming_style ?? ""}
            onChange={(e) => set("filming_style", e.target.value)}
            onBlur={blur}
            disabled={disabled}
            className={textFieldClass}
          />
        </Field>
        <Field label="Vertical">
          <input
            value={fields.vertical ?? ""}
            onChange={(e) => set("vertical", e.target.value)}
            onBlur={blur}
            disabled={disabled}
            placeholder="e.g. Skit, Snapchat, Fundamental, Talking Head etc."
            className={textFieldClass}
          />
        </Field>
        {picker === "hooks" && brandId && (
          <div className="col-span-2">
            <BrandLibraryPicker
              brandId={brandId}
              mode="hooks"
              onPick={(text) => {
                const next = { ...fields, hook: text };
                onChange(next);
                onBlurField?.(next);
              }}
              onClose={() => setPicker(null)}
            />
          </div>
        )}
        <Field label="Editing notes" span={2} action={libraryButton("music", "Add music from library")}>
          <textarea
            value={fields.editing_notes ?? ""}
            onChange={(e) => set("editing_notes", e.target.value)}
            onBlur={blur}
            disabled={disabled}
            rows={2}
            placeholder={
              "E.g. Music suggestion, Text on screen, Chop at X seconds, Transition between Shot 1 to shot 2"
            }
            className={textFieldClass}
          />
          {picker === "music" && brandId && (
            <BrandLibraryPicker
              brandId={brandId}
              mode="music"
              onPick={(text) => {
                const existing = fields.editing_notes?.trim();
                const next = { ...fields, editing_notes: existing ? `${existing}\n${text}` : text };
                onChange(next);
                onBlurField?.(next);
              }}
              onClose={() => setPicker(null)}
            />
          )}
        </Field>
        <Field label="Posting notes" span={2}>
          <textarea
            value={fields.posting_notes ?? ""}
            onChange={(e) => set("posting_notes", e.target.value)}
            onBlur={blur}
            disabled={disabled}
            rows={2}
            placeholder="E.g. Caption to be used or # to be used or tracker marker to be used"
            className={textFieldClass}
          />
        </Field>
      </div>
      {footer}
    </div>
  );
}

// Fixed list so locations stay consistent (and the Reels to Film location
// filter stays tidy). The chosen label is stored as-is in the location
// column; "Other" stores whatever is typed in its text box instead. Older
// free-text values that aren't in the list show up as "Other" + their text.
export const LOCATION_OPTIONS = [
  "At home",
  "Public",
  "Park",
  "Mall",
  "Restaurant",
  "Car",
  "Beach",
  "Pool",
] as const;

const OTHER = "__other__";

function LocationField({
  value,
  onChange,
  onBlur,
  disabled,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  onBlur?: () => void;
  disabled: boolean;
}) {
  const trimmed = value?.trim() ?? "";
  const isPreset = (LOCATION_OPTIONS as readonly string[]).includes(trimmed);
  // "Other" picked but nothing typed yet has no stored value to derive it
  // from, so remember that choice locally.
  const [otherPicked, setOtherPicked] = useState(false);
  const showOther = otherPicked || (trimmed !== "" && !isPreset);
  const selectValue = showOther ? OTHER : trimmed;

  return (
    <div className="flex flex-col gap-2">
      <select
        value={selectValue}
        onChange={(e) => {
          const next = e.target.value;
          if (next === OTHER) {
            setOtherPicked(true);
            onChange(null);
          } else {
            setOtherPicked(false);
            onChange(next || null);
          }
        }}
        onBlur={onBlur}
        disabled={disabled}
        className={textFieldClass}
      >
        <option value="">Select a location</option>
        {LOCATION_OPTIONS.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
        <option value={OTHER}>Other</option>
      </select>
      {showOther && (
        <input
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          disabled={disabled}
          placeholder="Describe the location"
          autoFocus={otherPicked && trimmed === ""}
          className={textFieldClass}
        />
      )}
    </div>
  );
}

function BrandSelect({
  brands,
  creators,
  value,
  onChange,
  onBlur,
  disabled,
}: {
  brands: CreatorBrand[];
  creators?: Creator[];
  value: string | null;
  onChange: (value: string | null) => void;
  onBlur?: () => void;
  disabled: boolean;
}) {
  const groups = creators
    ? creators
        .map((c) => ({ creator: c, brands: brands.filter((b) => b.creator_id === c.id) }))
        .filter((g) => g.brands.length > 0)
    : null;

  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
      onBlur={onBlur}
      disabled={disabled}
      className={textFieldClass}
    >
      <option value="">{groups ? "No specific brand" : "Not set"}</option>
      {groups
        ? groups.map((g) => (
            <optgroup key={g.creator.id} label={g.creator.name}>
              {g.brands.map((b) => (
                <option key={b.id} value={b.id}>
                  @{b.name}
                </option>
              ))}
            </optgroup>
          ))
        : brands.map((b) => (
            <option key={b.id} value={b.id}>
              @{b.name}
            </option>
          ))}
    </select>
  );
}

function Field({
  label,
  span = 1,
  action,
  children,
}: {
  label: string;
  span?: 1 | 2;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${span === 2 ? "col-span-2" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-muted">{label}</label>
        {action}
      </div>
      {children}
    </div>
  );
}
