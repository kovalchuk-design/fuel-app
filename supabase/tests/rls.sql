-- Перевірка прав: anon не бачить даних, authenticated має повний доступ.
do $$
begin
  assert not has_table_privilege('anon', 'public.waybills', 'select'), 'anon must not read waybills';
  assert has_table_privilege('authenticated', 'public.waybills', 'insert'), 'authenticated must write waybills';
  assert (select bool_and(relrowsecurity) from pg_class
          where relnamespace = 'public'::regnamespace and relkind = 'r'), 'RLS must be on for every table';
end $$;

-- Мастило можна вписати будь-якій машині, пальне лише з її довідника.
do $$
declare p uuid; v uuid; bad_fuel uuid; oil uuid;
begin
  insert into public.periods (date_from, date_to, report_year, report_month) values ('2030-01-01', '2030-01-31', 2030, 1) returning id into p;
  select id into oil from public.fuel_types where kind = 'lubricant' limit 1;
  select vh.id, f.id into v, bad_fuel from public.vehicles vh, public.fuel_types f
    where f.kind = 'fuel' and not exists (select 1 from public.vehicle_fuels x where x.vehicle_id = vh.id and x.fuel_type_id = f.id) limit 1;
  insert into public.waybills (period_id, vehicle_id, fuel_type_id, liters_received) values (p, v, oil, 1);
  insert into public.period_balances (period_id, vehicle_id, fuel_type_id, opening) values (p, v, oil, 1);
  begin
    insert into public.waybills (period_id, vehicle_id, fuel_type_id) values (p, v, bad_fuel);
    raise exception 'чуже пальне не мало пройти';
  exception when foreign_key_violation then null;
  end;
  delete from public.periods where id = p;
end $$;
