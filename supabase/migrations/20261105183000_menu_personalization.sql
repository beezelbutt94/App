-- User-adjustable soft menu preferences. No change to existing recipes, menus or billing.
-- Existing preference owner RLS policy applies unchanged; backend defaults cover old rows.
alter table public.preferences
  add column if not exists menu_style text not null default 'balanced';
alter table public.preferences
  add column if not exists portion_choice text not null default 'regular';
alter table public.preferences
  add constraint preferences_menu_style_allowed
    check (menu_style in ('balanced','varied','simple','grill'));
alter table public.preferences
  add constraint preferences_portion_choice_allowed
    check (portion_choice in ('regular','generous'));
comment on column public.preferences.menu_style is
  'Soft recipe scoring preference; allergy, safety, nutrition and grocery budget checks remain mandatory.';
comment on column public.preferences.portion_choice is
  'Regular or 10% generous per-portion target, constrained by existing nutrition and basket checks.';
