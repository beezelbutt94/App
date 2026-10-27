-- More grocery chains from the KZP "Колко струва" open data: per-store shelf and promo prices for
-- Fantastico, T Market, CBA, Minimart, Patsoni and Kome. No scraping: the same official archive
-- that already feeds Lidl, METRO and BILLA.
insert into public.chains (code, name, kzp_file_prefix, website) values
  ('fantastico', 'Fantastico', 'ФАНТАСТИКО', 'https://www.fantastico.bg'),
  ('tmarket', 'T Market', 'T Market', 'https://www.tmarket.bg'),
  ('cba', 'CBA', 'Бурлекс (ЦБА', 'https://www.cba.bg'),
  ('minimart', 'Минимарт', 'МИНИМАРТ', null),
  ('patsoni', 'Пацони', 'ПАЦОНИ', null),
  ('kome', 'Коме', 'КОМЕ СВА', null)
on conflict (code) do update set name = excluded.name, kzp_file_prefix = excluded.kzp_file_prefix, website = excluded.website;
