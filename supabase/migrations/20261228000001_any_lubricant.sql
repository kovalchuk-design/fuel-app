-- Мастило чи рідину можна вписати в шляховий лист будь-якої машини. Для пального пара «машина × вид» і далі
-- має бути в довіднику vehicle_fuels. Пари для мастил не створюються: у документах вони є лише там, де є дані.
alter table public.waybills
  drop constraint waybills_vehicle_id_fuel_type_id_fkey;
alter table public.period_balances
  drop constraint period_balances_vehicle_id_fuel_type_id_fkey,
  add foreign key (vehicle_id) references public.vehicles(id) on delete restrict,
  add foreign key (fuel_type_id) references public.fuel_types(id) on delete restrict;

create function public.check_vehicle_fuel() returns trigger language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from fuel_types where id = new.fuel_type_id and kind = 'lubricant')
     and not exists (select 1 from vehicle_fuels where vehicle_id = new.vehicle_id and fuel_type_id = new.fuel_type_id) then
    raise exception 'Цей вид пального не дозволений для цієї машини' using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;

create trigger check_vehicle_fuel before insert or update of vehicle_id, fuel_type_id on public.waybills
  for each row execute function public.check_vehicle_fuel();
create trigger check_vehicle_fuel before insert or update of vehicle_id, fuel_type_id on public.period_balances
  for each row execute function public.check_vehicle_fuel();
