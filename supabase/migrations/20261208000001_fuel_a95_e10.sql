-- Новий вид пального: А-95 Євро 5 Е10 (одразу після А-95 Євро 5 Е0), доступний усім бензиновим машинам.
update public.fuel_types set sort = sort + 1 where sort > (select sort from public.fuel_types where name = 'А-95 Євро 5 Е0');

insert into public.fuel_types (name, kind, category, sort)
select 'А-95 Євро 5 Е10', 'fuel', 'petrol', sort + 1 from public.fuel_types where name = 'А-95 Євро 5 Е0'
on conflict (name) do nothing;

insert into public.vehicle_fuels (vehicle_id, fuel_type_id, position)
select v.id, n.id, coalesce(
    (select vf.position from public.vehicle_fuels vf join public.fuel_types o on o.id = vf.fuel_type_id
      where vf.vehicle_id = v.id and o.name = 'А-95 Євро 5 Е0'), 100 + n.sort)
from public.vehicles v
join public.fuel_types n on n.name = 'А-95 Євро 5 Е10'
where v.fuel_class = 'petrol'
on conflict (vehicle_id, fuel_type_id) do nothing;
