insert into public.collections (id, slug, name, drop_label, description, image_url, status)
values (
  'fit-rat',
  'fit-rat',
  'FIT RAT',
  'DROP 001',
  'Story-driven collectible sneakers rooted in Indian heritage, everyday nostalgia, and global craftsmanship.',
  '/images/collection-fit-rat.webp',
  'published'
)
on conflict (id) do nothing;

insert into public.site_settings (id, announcement, tagline, hero, positioning, featured_product_ids, delivery_note)
values (
  'default',
  '["WHELL","FIT RAT","DROP 001"]'::jsonb,
  'leave a legacy',
  '{"title":"WHELL.","subtitle":"CULTURE IN MOTION.","label":"DROP 001 — FIT RAT","cta":"VIEW PRODUCT"}'::jsonb,
  'WHELL is a story-driven, collectible sneaker brand that turns Indian heritage, everyday nostalgia, and global craftsmanship into wearable artifacts.',
  '["fr-01","fr-02","fr-03","fr-04"]'::jsonb,
  'Delivery details will be shown at checkout.'
)
on conflict (id) do nothing;

insert into public.products (id, slug, name, description, collection_id, category, price, price_is_sample, colors, images, poster_url, release_date, theme, is_home_demo, status)
values
  ('fr-01', 'fit-rat-01', 'FIT RAT 01', 'An everyday artifact inspired by the long walk home and the city that raised you.', 'fit-rat', 'Runner', 7999, true, '[{"name":"Bone / Charcoal","hex":"#E6E7E5"}]'::jsonb, '["/images/products/fit-rat-01.webp"]'::jsonb, '/images/products/fit-rat-01.webp', '2026-01-15', '{"backgroundColor":"#F8F8F4","textColor":"#17191C","secondaryTextColor":"#5E6269","accentColor":"#E8FF65","galleryBackground":"#E6E7E5","galleryTextColor":"#17191C","buttonBackground":"#E8FF65","buttonTextColor":"#17191C","headingFont":"barlow","bodyFont":"inter","buttonRadius":6,"themeMode":"light"}'::jsonb, true, 'published'),
  ('fr-02', 'fit-rat-02', 'FIT RAT 02', 'Built for wet streets, late buses, and the resilience of the monsoon city.', 'fit-rat', 'Trail', 7999, true, '[{"name":"Moss / Bone","hex":"#8FD8A4"}]'::jsonb, '["/images/products/fit-rat-02.webp"]'::jsonb, '/images/products/fit-rat-02.webp', '2026-01-15', '{"backgroundColor":"#F8F8F4","textColor":"#17191C","secondaryTextColor":"#5E6269","accentColor":"#E8FF65","galleryBackground":"#E6E7E5","galleryTextColor":"#17191C","buttonBackground":"#E8FF65","buttonTextColor":"#17191C","headingFont":"barlow","bodyFont":"inter","buttonRadius":6,"themeMode":"light"}'::jsonb, false, 'published'),
  ('fr-03', 'fit-rat-03', 'FIT RAT 03', 'A record of neighbourhood corners, painted walls, and the stories they keep.', 'fit-rat', 'Runner', 7999, true, '[{"name":"Rust / Ash","hex":"#E9A47C"}]'::jsonb, '["/images/products/fit-rat-03.webp"]'::jsonb, '/images/products/fit-rat-03.webp', '2026-01-15', '{"backgroundColor":"#F8F8F4","textColor":"#17191C","secondaryTextColor":"#5E6269","accentColor":"#E8FF65","galleryBackground":"#E6E7E5","galleryTextColor":"#17191C","buttonBackground":"#E8FF65","buttonTextColor":"#17191C","headingFont":"barlow","bodyFont":"inter","buttonRadius":6,"themeMode":"light"}'::jsonb, false, 'published'),
  ('fr-04', 'fit-rat-04', 'FIT RAT 04', 'A low-profile silhouette carrying stories across continents and generations.', 'fit-rat', 'Low', 7999, true, '[{"name":"Midnight / Acid","hex":"#17191C"}]'::jsonb, '["/images/products/fit-rat-04.webp"]'::jsonb, '/images/products/fit-rat-04.webp', '2026-01-15', '{"backgroundColor":"#F8F8F4","textColor":"#17191C","secondaryTextColor":"#5E6269","accentColor":"#E8FF65","galleryBackground":"#E6E7E5","galleryTextColor":"#17191C","buttonBackground":"#E8FF65","buttonTextColor":"#17191C","headingFont":"barlow","bodyFont":"inter","buttonRadius":6,"themeMode":"light"}'::jsonb, false, 'published')
on conflict (id) do nothing;

insert into public.product_variants (product_id, size, color, sku, stock)
select p.id, s.size, coalesce(p.colors->0->>'name', ''), upper(p.id || '-' || replace(s.size, ' ', '')), 5
from public.products p
cross join (values ('UK 6'), ('UK 7'), ('UK 8'), ('UK 9'), ('UK 10'), ('UK 11')) as s(size)
on conflict (product_id, size) do nothing;
