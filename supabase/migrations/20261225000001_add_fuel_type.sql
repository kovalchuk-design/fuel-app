-- Новий вид пального з застосунку. since_* = звітний місяць, з якого вид з'являється (null = був завжди).
alter table public.fuel_types
  add column since_year int,
  add column since_month int check (since_month between 1 and 12),
  add constraint fuel_types_since_pair check ((since_year is null) = (since_month is null));

-- Однією транзакцією: вид у довіднику, пари з усіма машинами класу, перше надходження, кг на початок = 0.
create or replace function public.add_fuel_type(
  p_name text, p_category text, p_period_id uuid, p_liters numeric, p_kg numeric default null, p_doc_ref text default null
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_period public.periods;
  v_sort int;
  v_id uuid;
begin
  if v_name = '' then raise exception 'Вкажіть назву пального.' using errcode = 'P0001'; end if;
  if p_category is null or p_category not in ('petrol', 'diesel') then
    raise exception 'Оберіть тип: бензин або дизельне пальне.' using errcode = 'P0001';
  end if;
  if p_liters is null or p_liters <= 0 then raise exception 'Вкажіть об''єм у літрах, більший за нуль.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.fuel_types where lower(name) = lower(v_name)) then
    raise exception 'Такий вид пального вже є в довіднику.' using errcode = 'P0001';
  end if;

  select * into v_period from public.periods where id = p_period_id;
  if not found then raise exception 'Звіт не знайдено.' using errcode = 'P0001'; end if;
  -- Закриті звіти не повинні змінюватись: ні поточний, ні пізніші.
  if exists (select 1 from public.periods p where p.status = 'closed'
      and p.report_year * 12 + p.report_month >= v_period.report_year * 12 + v_period.report_month) then
    raise exception 'Цей або пізніший звіт уже закрито: додайте пальне у відкритому місяці після нього.' using errcode = 'P0001';
  end if;

  -- У довіднику новий вид стає одразу після своєї категорії.
  select coalesce(max(sort), 0) into v_sort from public.fuel_types where category = p_category;
  update public.fuel_types set sort = sort + 1 where sort > v_sort;

  insert into public.fuel_types (name, kind, category, sort, since_year, since_month)
  values (v_name, 'fuel', p_category, v_sort + 1, v_period.report_year, v_period.report_month)
  returning id into v_id;

  -- Усім машинам класу, останнім рядком у кожної.
  insert into public.vehicle_fuels (vehicle_id, fuel_type_id, position)
  select v.id, v_id, greatest(100, coalesce((select max(vf.position) from public.vehicle_fuels vf where vf.vehicle_id = v.id), 0)) + 1
  from public.vehicles v where v.fuel_class = p_category;

  insert into public.supplier_receipts (period_id, fuel_type_id, liters, kg, doc_ref)
  values (p_period_id, v_id, p_liters, p_kg, nullif(btrim(p_doc_ref), ''));
  insert into public.period_fuel_kg (period_id, fuel_type_id, kg_open) values (p_period_id, v_id, 0);
  return v_id;
end $$;

revoke all on function public.add_fuel_type(text, text, uuid, numeric, numeric, text) from public, anon;
grant execute on function public.add_fuel_type(text, text, uuid, numeric, numeric, text) to authenticated;
