-- Brands: a creator can run several pages with completely different
-- directions (e.g. Lola: itslola_gxo and awildlola). Each brand gets its own
-- Hook Library and Music Library in Creative Direction -> R&D, and R&D ideas
-- and planned reels can be tagged with the brand they're for.
--
-- Libraries are staff-only. Creators can read their own brand names, so a
-- reel in their plan can show which page it's for.

create table creator_brands (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references creators(id) on delete cascade,
  name text not null,
  direction text,
  archived boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index creator_brands_creator_id_idx on creator_brands(creator_id);

alter table creator_brands enable row level security;
create policy "staff full access" on creator_brands
  for all using (public.is_staff()) with check (public.is_staff());
create policy "creator reads own brands" on creator_brands
  for select using (creator_id = public.current_creator_id());

create table brand_hooks (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references creator_brands(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'visual', 'spoken')),
  content text not null,
  notes text,
  example_link text,
  tags text[] not null default '{}',
  times_used int not null default 0,
  added_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index brand_hooks_brand_id_idx on brand_hooks(brand_id);

alter table brand_hooks enable row level security;
create policy "staff full access" on brand_hooks
  for all using (public.is_staff()) with check (public.is_staff());

create table brand_music (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references creator_brands(id) on delete cascade,
  title text,
  artist text,
  link text,
  vibe text,
  trending boolean not null default false,
  notes text,
  times_used int not null default 0,
  added_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint brand_music_has_track check (coalesce(title, '') <> '' or coalesce(link, '') <> '')
);
create index brand_music_brand_id_idx on brand_music(brand_id);

alter table brand_music enable row level security;
create policy "staff full access" on brand_music
  for all using (public.is_staff()) with check (public.is_staff());

-- Which brand an R&D idea / planned reel is for (optional).
alter table rd_ideas add column brand_id uuid references creator_brands(id) on delete set null;
alter table reels add column brand_id uuid references creator_brands(id) on delete set null;
create index reels_brand_id_idx on reels(brand_id);
