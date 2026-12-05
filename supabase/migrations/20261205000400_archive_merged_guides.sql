-- Merged guides: archive the absorbed ones and send their old addresses to the guide that absorbed them.
-- Flagship rewrites: their redirects are added now, but only take effect once you archive the old guide
-- in the admin (a published guide always wins over a redirect).
--
-- Like every content migration, a guide someone edited in the admin is left alone: an absorbed guide is
-- archived only if neither it nor the guide that absorbed it has been edited (updated_by is null).

with merges (product, from_slug, to_slug) as (values
    ('zeno', 'discounts-tips-and-other-charges', 'split-gst-service-charge'),
    ('zeno', 'scanning-long-faded-or-crumpled-receipts', 'fixing-a-misread-line'),
    ('zeno', 'when-someone-adds-you-to-a-bill', 'adding-people-to-a-bill'),
    ('zyra', 'inviting-people-and-roles', 'getting-started-with-zyra'),
    ('zora', 'choosing-your-aurora-colour', 'realistic-3d-illustrated-2d-or-aurora'),
    ('zora', 'clock-styles-and-world-clocks', 'realistic-3d-illustrated-2d-or-aurora'),
    ('zora', 'signing-in-a-car-screen', 'setting-up-zora-on-your-car-screen'),
    ('zora', 'keep-the-screen-on-and-full-screen', 'made-to-be-glanced-at'),
    ('zora', 'ambient-weather-sounds', 'reading-the-weather-pane'),
    ('morpho', 'connect-discord-and-slack', 'connect-telegram'),
    ('zotikos', 'open-a-place-in-your-maps-app', 'search-for-a-place-or-drop-a-pin')
)
update public.guides g
set status = 'archived'
from merges m
join public.products p on p.slug = m.product
join public.guides keeper on keeper.product_id = p.id and keeper.slug = m.to_slug
where g.product_id = p.id and g.slug = m.from_slug
  and g.updated_by is null and keeper.updated_by is null
  and g.status <> 'archived';

insert into public.guide_redirects (product_id, from_slug, to_slug)
select p.id, r.from_slug, r.to_slug
from (values
    ('zeno', 'discounts-tips-and-other-charges', 'split-gst-service-charge'),
    ('zeno', 'scanning-long-faded-or-crumpled-receipts', 'fixing-a-misread-line'),
    ('zeno', 'when-someone-adds-you-to-a-bill', 'adding-people-to-a-bill'),
    ('zyra', 'inviting-people-and-roles', 'getting-started-with-zyra'),
    ('zora', 'choosing-your-aurora-colour', 'realistic-3d-illustrated-2d-or-aurora'),
    ('zora', 'clock-styles-and-world-clocks', 'realistic-3d-illustrated-2d-or-aurora'),
    ('zora', 'signing-in-a-car-screen', 'setting-up-zora-on-your-car-screen'),
    ('zora', 'keep-the-screen-on-and-full-screen', 'made-to-be-glanced-at'),
    ('zora', 'ambient-weather-sounds', 'reading-the-weather-pane'),
    ('morpho', 'connect-discord-and-slack', 'connect-telegram'),
    ('zotikos', 'open-a-place-in-your-maps-app', 'search-for-a-place-or-drop-a-pin'),
    ('zeno', 'split-gst-service-charge', 'how-to-split-a-restaurant-bill-with-service-charge-and-tax'),
    ('zyra', 'building-a-fair-roster', 'how-to-build-a-fair-volunteer-roster'),
    ('zora', 'reading-the-weather-pane', 'what-chance-of-rain-feels-like-and-uv-index-mean'),
    ('zorion', 'how-zorion-finds-the-fair-middle', 'how-to-pick-a-fair-meeting-point-for-a-group'),
    ('morpho', 'monthly-nth-weekday-cron-and-rrule-schedules', 'cron-vs-rrule-for-monthly-and-nth-weekday-schedules'),
    ('zotikos', 'settle-up-with-fewer-transfers', 'how-to-settle-group-trip-debts-in-the-fewest-transfers'),
    ('zotikos', 'how-exchange-rates-work', 'how-exchange-rates-work-for-travel-expenses')
) as r(product, from_slug, to_slug)
join public.products p on p.slug = r.product
on conflict (product_id, from_slug) do nothing;
