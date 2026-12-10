"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { createHook, deleteHook, updateHook, type HookFields } from "@/lib/actions/brands";
import { KindBadge } from "@/components/shared/BrandLibraryPicker";
import { HOOK_KINDS, HOOK_KIND_LABELS, type BrandHook, type CreatorBrand, type HookKind } from "@/lib/types";

const inputClass =
  "w-full rounded-md border border-border bg-surface-raised px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-70";

const PLACEHOLDERS: Record<HookKind, string> = {
  text: 'Text on screen, e.g. "POV: you finally booked the solo camping trip"',
  visual: "e.g. Slow push-in from behind, she turns and looks straight down the lens",
  spoken: 'First thing she says, e.g. "Nobody talks about this part of camping alone…"',
};

const EMPTY: HookFields = { kind: "text", content: "", notes: null, example_link: null, tags: [] };

type Sort = "newest" | "most_used" | "least_used";

export default function HookLibrary({ brand, hooks }: { brand: CreatorBrand; hooks: BrandHook[] }) {
  const [kind, setKind] = useState<HookKind | "">("");
  const [tag, setTag] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("newest");

  const allTags = useMemo(() => Array.from(new Set(hooks.flatMap((h) => h.tags))).sort(), [hooks]);
  const counts = useMemo(() => {
    const c: Record<HookKind, number> = { text: 0, visual: 0, spoken: 0 };
    for (const h of hooks) c[h.kind]++;
    return c;
  }, [hooks]);

  const q = search.trim().toLowerCase();
  const shown = hooks
    .filter((h) => !kind || h.kind === kind)
    .filter((h) => !tag || h.tags.includes(tag))
    .filter(
      (h) =>
        !q ||
        h.content.toLowerCase().includes(q) ||
        (h.notes ?? "").toLowerCase().includes(q) ||
        h.tags.some((t) => t.includes(q))
    )
    .sort((a, b) => {
      if (sort === "most_used") return b.times_used - a.times_used;
      if (sort === "least_used") return a.times_used - b.times_used;
      return b.created_at.localeCompare(a.created_at);
    });

  return (
    <div className="flex flex-col gap-6">
      <AddHook brand={brand} knownTags={allTags} />

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <FilterChip active={kind === ""} onClick={() => setKind("")}>
            All ({hooks.length})
          </FilterChip>
          {HOOK_KINDS.map((k) => (
            <FilterChip key={k} active={kind === k} onClick={() => setKind(k)}>
              {HOOK_KIND_LABELS[k]} ({counts[k]})
            </FilterChip>
          ))}
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search hooks, notes or tags"
            className="ml-auto w-full max-w-64 rounded-md border border-border bg-surface-raised px-3 py-1.5 text-sm outline-none focus:border-accent"
          />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="rounded-md border border-border bg-surface-raised px-2 py-1.5 text-sm outline-none"
          >
            <option value="newest">Newest first</option>
            <option value="most_used">Most used</option>
            <option value="least_used">Least used (fresh)</option>
          </select>
        </div>
        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted">Tags:</span>
            {allTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTag(tag === t ? "" : t)}
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  tag === t ? "bg-foreground text-background" : "bg-surface-raised text-muted hover:text-foreground"
                }`}
              >
                #{t}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {shown.map((hook) => (
            <HookRow key={hook.id} hook={hook} knownTags={allTags} onTagClick={setTag} />
          ))}
          {shown.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-muted">
              {hooks.length === 0 ? `No hooks saved for @${brand.name} yet.` : "No hooks match those filters."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-xs font-medium ${
        active ? "bg-accent text-white" : "border border-border text-muted hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function AddHook({ brand, knownTags }: { brand: CreatorBrand; knownTags: string[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [fields, setFields] = useState<HookFields>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  function save() {
    startTransition(async () => {
      const result = await createHook(brand.id, fields);
      if (result.error) {
        setError(result.error);
        return;
      }
      // Keep the type and tags, so several similar hooks can be added in a row.
      setFields({ ...EMPTY, kind: fields.kind, tags: fields.tags });
      setError(null);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold">Add a hook to @{brand.name}</h2>
      <HookForm fields={fields} onChange={setFields} disabled={isPending} knownTags={knownTags} onSubmit={save} />
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={isPending || !fields.content.trim()}
          onClick={save}
          className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
        >
          Save hook
        </button>
        <span className="text-xs text-muted">Tip: Ctrl/⌘ + Enter saves</span>
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
    </div>
  );
}

function HookForm({
  fields,
  onChange,
  disabled,
  knownTags,
  onSubmit,
}: {
  fields: HookFields;
  onChange: (fields: HookFields) => void;
  disabled: boolean;
  knownTags: string[];
  onSubmit: () => void;
}) {
  const [tagText, setTagText] = useState(fields.tags.join(", "));

  function setTags(text: string) {
    setTagText(text);
    onChange({ ...fields, tags: text.split(",").map((t) => t.trim()).filter(Boolean) });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {HOOK_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            disabled={disabled}
            onClick={() => onChange({ ...fields, kind: k })}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              fields.kind === k ? "bg-foreground text-background" : "border border-border text-muted hover:text-foreground"
            }`}
          >
            {HOOK_KIND_LABELS[k]}
          </button>
        ))}
      </div>
      <textarea
        value={fields.content}
        onChange={(e) => onChange({ ...fields, content: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSubmit();
        }}
        disabled={disabled}
        rows={2}
        placeholder={PLACEHOLDERS[fields.kind]}
        className={inputClass}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <input
          value={fields.notes ?? ""}
          onChange={(e) => onChange({ ...fields, notes: e.target.value })}
          disabled={disabled}
          placeholder="Notes (when to use it, delivery…)"
          className={inputClass}
        />
        <input
          value={fields.example_link ?? ""}
          onChange={(e) => onChange({ ...fields, example_link: e.target.value })}
          disabled={disabled}
          placeholder="Example link (optional)"
          className={inputClass}
        />
        <input
          value={tagText}
          onChange={(e) => setTags(e.target.value)}
          disabled={disabled}
          list="hook-tags"
          placeholder="Tags, comma separated (e.g. pov, camping)"
          className={inputClass}
        />
        <datalist id="hook-tags">
          {knownTags.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>
    </div>
  );
}

function HookRow({
  hook,
  knownTags,
  onTagClick,
}: {
  hook: BrandHook;
  knownTags: string[];
  onTagClick: (tag: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<HookFields>({
    kind: hook.kind,
    content: hook.content,
    notes: hook.notes,
    example_link: hook.example_link,
    tags: hook.tags,
  });

  function save() {
    startTransition(async () => {
      const result = await updateHook(hook.id, fields);
      if (result.error) return setError(result.error);
      setError(null);
      setEditing(false);
      router.refresh();
    });
  }

  function remove() {
    if (!window.confirm("Delete this hook from the library?")) return;
    startTransition(async () => {
      const result = await deleteHook(hook.id);
      if (result.error) return setError(result.error);
      router.refresh();
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(hook.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked; nothing else to do.
    }
  }

  if (editing) {
    return (
      <div className="flex flex-col gap-3 bg-background p-4">
        <HookForm fields={fields} onChange={setFields} disabled={isPending} knownTags={knownTags} onSubmit={save} />
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={isPending || !fields.content.trim()}
            onClick={save}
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
      <KindBadge kind={hook.kind} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="whitespace-pre-wrap text-sm">{hook.content}</p>
        {(hook.notes || hook.example_link || hook.tags.length > 0) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            {hook.notes && <span className="whitespace-pre-wrap">{hook.notes}</span>}
            {hook.example_link && (
              <a href={hook.example_link} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                Example
              </a>
            )}
            {hook.tags.map((t) => (
              <button key={t} type="button" onClick={() => onTagClick(t)} className="hover:text-foreground">
                #{t}
              </button>
            ))}
          </div>
        )}
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-3 text-xs">
        <span className="text-muted">{hook.times_used > 0 ? `Used ${hook.times_used}×` : "Not used yet"}</span>
        <button type="button" onClick={copy} className="text-muted hover:text-foreground">
          {copied ? "Copied" : "Copy"}
        </button>
        <button type="button" onClick={() => setEditing(true)} className="text-muted hover:text-foreground">
          Edit
        </button>
        <button type="button" disabled={isPending} onClick={remove} className="text-danger hover:underline disabled:opacity-50">
          Delete
        </button>
      </div>
    </div>
  );
}
