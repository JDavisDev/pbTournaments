-- my_registrations also returns the tournament's image, so the app's My
-- matches cards can show a small thumbnail (at /api/images/<image_id>).
-- Otherwise unchanged. A new column changes the return type, so the function
-- is dropped and made again.

drop function public.my_registrations();

create function public.my_registrations()
returns table (registration_id uuid, tournament_id uuid, tournament_name text, starts_on date, status text,
               amount_cents int, paid_at timestamptz, events text[], balance_cents int, refunded_cents int,
               disputed boolean, image_id uuid)
language sql stable security definer set search_path = '' as $$
  select r.id, t.id, t.name, t.starts_on, r.status::text, r.amount_cents, r.paid_at,
         coalesce((select array_agg(e.name order by e.sort_order) from public.registration_entries re
                   join public.events e on e.id = re.event_id where re.registration_id = r.id), '{}'),
         coalesce(b.balance_cents, 0), coalesce(b.refunded_cents, 0),
         exists (select 1 from public.stripe_notices n where n.registration_id = r.id and n.kind = 'dispute' and n.status = 'open'),
         t.image_id
  from public.registrations r
  join public.tournaments t on t.id = r.tournament_id
  join public.players p on p.id = r.player_id
  left join public.player_balances b on b.tournament_id = r.tournament_id and b.player_id = r.player_id
  where auth.uid() is not null
    and (p.user_id = auth.uid() or lower(p.email) = (select lower(u.email) from auth.users u where u.id = auth.uid()))
    and r.status <> 'cancelled'
  order by t.starts_on desc, r.created_at desc
  limit 100
$$;

revoke execute on function public.my_registrations() from public, anon;
grant execute on function public.my_registrations() to authenticated;
