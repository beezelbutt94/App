-- Use inside an explicit, repeatable-read transaction on a private offline clone.
-- Output only two aggregate digests. Never put live data or its digests in CI.
set local row_security = off;
set local search_path = pg_catalog;
set local timezone = 'UTC';
set local datestyle = 'ISO, YMD';
set local extra_float_digits = 3;
set local bytea_output = 'hex';
set local lock_timeout = '5s';

do $check$
declare
  r record;
  schema_hash bytea;
  data_hash bytea := ''::bytea;
  table_hash bytea;
begin
  if current_setting('transaction_isolation') <> 'repeatable read' then
    raise exception 'Expected a repeatable-read snapshot';
  end if;
  if to_regclass('public.menus') is null or to_regclass('public.prices') is null then
    raise exception 'Missing KoShiYam core tables';
  end if;
  -- Sort logical names, never OIDs. Ignore extension internals and physical layout.
  with relations as (
    select c.* from pg_class c
    where (relnamespace = 'public'::regnamespace
           or c.oid = to_regclass('supabase_migrations.schema_migrations'))
      and relkind in ('r','p','v','m','S')
      and not exists (select from pg_depend d where d.classid = 'pg_class'::regclass
                      and d.objid = c.oid and d.deptype = 'e')
  ), routines as (
    select p.* from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind in ('f','p')
      and not exists (select from pg_depend d where d.classid = 'pg_proc'::regclass
                      and d.objid = p.oid and d.deptype = 'e')
  ), raw_objects(body) as (
    select jsonb_build_array('relation', c.oid::regclass::text, c.relkind, c.relowner::regrole::text,
      c.relrowsecurity, c.relforcerowsecurity, c.reloptions,
      case when c.relkind in ('v','m') then pg_get_viewdef(c.oid) end)
    from relations c
    union all
    select jsonb_build_array('column', c.oid::regclass::text, a.attname,
      format_type(a.atttypid,a.atttypmod), a.attnotnull, a.attgenerated, a.attidentity,
      pg_get_expr(d.adbin,d.adrelid))
    from relations c join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
    left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
    union all
    select jsonb_build_array('constraint', c.oid::regclass::text, k.conname, pg_get_constraintdef(k.oid))
    from relations c join pg_constraint k on k.conrelid=c.oid
    union all
    select jsonb_build_array('index', pg_get_indexdef(i.indexrelid), i.indisvalid)
    from relations c join pg_index i on i.indrelid=c.oid
    union all
    select jsonb_build_array('trigger', pg_get_triggerdef(t.oid), t.tgenabled)
    from relations c join pg_trigger t on t.tgrelid=c.oid and not t.tgisinternal
    union all
    select jsonb_build_array('policy', to_jsonb(p)) from pg_policies p where schemaname='public'
    union all
    select jsonb_build_array('routine', p.proowner::regrole::text, pg_get_functiondef(p.oid)) from routines p
    union all
    select jsonb_build_array('enum', t.oid::regtype::text, jsonb_agg(e.enumlabel order by e.enumsortorder))
    from pg_type t join pg_enum e on e.enumtypid=t.oid
    where t.typnamespace='public'::regnamespace group by t.oid
    union all
    select jsonb_build_array('sequence', s.seqrelid::regclass::text, s.seqtypid::regtype::text,
      s.seqstart, s.seqincrement, s.seqmax, s.seqmin, s.seqcache, s.seqcycle)
    from relations c join pg_sequence s on s.seqrelid=c.oid
    union all
    select jsonb_build_array('grant', o.name, x.grantor::regrole::text, x.grantee::regrole::text,
      x.privilege_type, x.is_grantable)
    from (
      select c.oid::regclass::text as name,
        coalesce(c.relacl, acldefault(case when c.relkind='S' then 's' else 'r' end::"char",c.relowner)) as acl
      from relations c
      union all
      select format('%s.%I', c.oid::regclass, a.attname), a.attacl
      from relations c join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
      union all
      select p.oid::regprocedure::text, coalesce(p.proacl,acldefault('f',p.proowner)) from routines p
      union all
      select format('defaults %s %s %s', d.defaclrole::regrole,
                    d.defaclnamespace::regnamespace, d.defaclobjtype), d.defaclacl
      from pg_default_acl d where d.defaclnamespace in (0, 'public'::regnamespace)
      union all
      select nspname, coalesce(nspacl,acldefault('n',nspowner)) from pg_namespace where nspname='public'
    ) o cross join lateral aclexplode(o.acl) x
  ), objects(body) as (
    -- PG17 re-parses nested AND chains on restore. Normalize only the three
    -- exact deparsed expressions observed on the source, with all bounds intact.
    -- Any other expression, clause, or object remains subject to exact comparison.
    select case
      when body->>0='constraint' and body->>1='public.recipe_versions' and body->>2='recipe_versions_meal_types_check'
        and body ->> (-1)=$before$CHECK ((((cardinality(meal_types) >= 1) AND (cardinality(meal_types) <= 4)) AND (meal_types <@ ARRAY['breakfast'::text, 'lunch'::text, 'dinner'::text, 'snack'::text])))$before$
      then jsonb_set(body,'{-1}',to_jsonb($after$CHECK (((cardinality(meal_types) >= 1) AND (cardinality(meal_types) <= 4) AND (meal_types <@ ARRAY['breakfast'::text, 'lunch'::text, 'dinner'::text, 'snack'::text])))$after$::text))
      when body->>0='constraint' and body->>1='public.loyalty_cards' and body->>2='loyalty_cards_barcode_value_check'
        and body ->> (-1)=$before$CHECK ((((length(barcode_value) >= 1) AND (length(barcode_value) <= 512)) AND (barcode_value !~ '[[:cntrl:]]'::text)))$before$
      then jsonb_set(body,'{-1}',to_jsonb($after$CHECK (((length(barcode_value) >= 1) AND (length(barcode_value) <= 512) AND (barcode_value !~ '[[:cntrl:]]'::text)))$after$::text))
      when body->>0='column' and body->>1='public.stores' and body->>2='location'
        and body ->> (-1)=$before$
CASE
    WHEN (((lat >= ('-90'::integer)::double precision) AND (lat <= (90)::double precision)) AND ((lng >= ('-180'::integer)::double precision) AND (lng <= (180)::double precision))) THEN (extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326))::extensions.geography
    ELSE NULL::extensions.geography
END$before$
      then jsonb_set(body,'{-1}',to_jsonb($after$
CASE
    WHEN ((lat >= ('-90'::integer)::double precision) AND (lat <= (90)::double precision) AND ((lng >= ('-180'::integer)::double precision) AND (lng <= (180)::double precision))) THEN (extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326))::extensions.geography
    ELSE NULL::extensions.geography
END$after$::text))
      else body end from raw_objects
  )
  select sha256(string_agg(h,''::bytea order by h)) into schema_hash
  from (select sha256(convert_to(body::text,'UTF8')) h from objects) s;

  for r in
    select c.oid::regclass::text as qualified from pg_class c
    where (relnamespace='public'::regnamespace or c.oid=to_regclass('supabase_migrations.schema_migrations'))
      and relkind='r'
      and not exists (select from pg_depend d where d.classid='pg_class'::regclass
                      and d.objid=c.oid and d.deptype='e')
    order by c.oid::regclass::text collate "C"
  loop
    -- Each input is 32 bytes. Keep duplicates. Bucket by first byte to bound string_agg.
    execute format($query$
      select sha256(coalesce(string_agg(b,''::bytea order by bucket),''::bytea))
      from (
        select get_byte(h,0) bucket, sha256(string_agg(h,''::bytea order by h)) b from (
          select sha256(convert_to(row_to_json(x.*)::text,'UTF8')) h from only %s x
        ) rows group by get_byte(h,0)
      ) buckets
    $query$, r.qualified) into table_hash;
    data_hash := sha256(data_hash || sha256(convert_to(r.qualified,'UTF8')) || table_hash);
  end loop;
  perform set_config('koshiyam.signature',encode(schema_hash,'hex')||':'||encode(data_hash,'hex'),true);
end $check$;
select current_setting('koshiyam.signature') as signature;
