-- Explicit aisle ordering per chain; no assumptions about a specific store's floorplan.
create table public.aisle_categories (
  code text primary key check (code ~ '^[a-z_]{2,40}$'),
  name_bg text not null,
  name_en text not null,
  default_order integer not null unique check (default_order between 1 and 100)
);
insert into public.aisle_categories(code,name_bg,name_en,default_order) values
('produce','Плодове и зеленчуци','Produce',10),
('bakery','Пекарна','Bakery',20),
('meat','Месо','Meat',30),
('fish','Риба','Fish',40),
('dairy','Млечни продукти','Dairy',50),
('eggs','Яйца','Eggs',60),
('frozen','Замразени','Frozen',70),
('grains','Зърнени и тестени','Grains',80),
('legumes','Бобови','Legumes',90),
('plant_protein','Растителни протеини','Plant protein',100);
-- Separate remainder categories from physical aisles: no exact plan is inferred.
alter table public.aisle_categories drop constraint aisle_categories_default_order_check;
alter table public.aisle_categories add constraint aisle_categories_default_order_check
 check(default_order between 1 and 200);
insert into public.aisle_categories(code,name_bg,name_en,default_order) values
('pantry','Бакалия','Pantry',110),('other','Други','Other',120);
alter table public.aisle_categories enable row level security;
grant select on public.aisle_categories to anon,authenticated;
create policy aisle_public_read on public.aisle_categories for select to anon,authenticated using (true);

-- An aisle layout must be observed/confirmed for an individual store, not guessed from chain name.
create table public.store_aisle_order (
 store_id uuid not null references public.stores(id) on delete cascade,
 category_code text not null references public.aisle_categories(code),
 aisle_label text,
 walk_order integer not null check(walk_order between 1 and 500),
 source text not null check(source in ('store_verified','admin_verified')),
 verified_at timestamptz not null,
 primary key(store_id,category_code),
 unique(store_id,walk_order)
);
alter table public.store_aisle_order enable row level security;
grant select on public.store_aisle_order to anon,authenticated;
create policy aisle_layout_read on public.store_aisle_order for select to anon,authenticated using (true);

-- A "кофичка" is not a fixed SI unit: require a product/ingredient-specific,
-- source-backed conversion before using it for recipe costing or macros.
create table public.measurement_conversions (
 id bigint generated always as identity primary key,
 ingredient_id text not null references public.ingredients(id) on delete cascade,
 local_unit text not null check(local_unit in ('връзка','кофичка','буца','пакет','брой','с.л.','ч.л.')),
 quantity numeric(12,4) not null check(quantity>0 and quantity<=10000),
 base_unit text not null check(base_unit in ('kg','l','pc')),
 valid_from date not null,
 valid_until date,
 packaging_label text,
 brand text,
 external_product_code text,
 source_url text not null check(source_url ~ '^https://[^[:space:]@/]+(/[^[:space:]]*)?$'),
 verified_at timestamptz not null,
 check(valid_until is null or valid_until>=valid_from),
 check(external_product_code is not null or local_unit = 'брой'),
 check(local_unit <> 'брой' or (base_unit = 'pc' and quantity = 1)),
 unique nulls not distinct (ingredient_id,local_unit,external_product_code,valid_from)
);
create index measurement_conversion_lookup on public.measurement_conversions(ingredient_id,local_unit,valid_from desc);
alter table public.measurement_conversions enable row level security;
grant select on public.measurement_conversions to authenticated;
create policy conversion_read on public.measurement_conversions for select to authenticated using (true);
comment on table public.measurement_conversions is 'Verified package-specific Bulgarian culinary measurements; never infer a tub or bunch mass without evidence.';
