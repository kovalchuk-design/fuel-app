-- Надходження мастил і рідин записуються в supplier_receipts, як пальне. У period_materials лишається витрата.
insert into public.supplier_receipts (period_id, fuel_type_id, liters, kg)
select period_id, fuel_type_id, received_l, received_kg from public.period_materials
where received_l > 0 or coalesce(received_kg, 0) > 0;
update public.period_materials set received_l = 0, received_kg = null where received_l <> 0 or received_kg is not null;

-- Надходження мастил впливає на залишки наступних місяців: заборонене, якщо закрито цей або пізніший звіт.
create or replace function public.guard_material_receipts() returns trigger
language plpgsql set search_path = public as $$
declare r public.supplier_receipts;
begin
  foreach r in array case tg_op when 'INSERT' then array[new] when 'DELETE' then array[old] else array[old, new] end loop
    if exists (select 1 from public.fuel_types f where f.id = r.fuel_type_id and f.kind = 'lubricant')
       and exists (select 1 from public.periods cur join public.periods p
         on p.report_year * 12 + p.report_month >= cur.report_year * 12 + cur.report_month
         where cur.id = r.period_id and p.status = 'closed') then
      raise exception 'Цей або пізніший звіт закрито: рух мастил і рідин змінювати не можна.' using errcode = 'P0001';
    end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger guard_material_receipts before insert or update or delete on public.supplier_receipts
  for each row execute function public.guard_material_receipts();

create or replace function public.guard_period_materials_delete() returns trigger
language plpgsql set search_path = public as $$
begin
  if (exists (select 1 from public.period_materials m where m.period_id = old.id)
      or exists (select 1 from public.supplier_receipts r join public.fuel_types f on f.id = r.fuel_type_id
        where r.period_id = old.id and f.kind = 'lubricant'))
     and exists (select 1 from public.periods p where p.status = 'closed'
       and p.report_year * 12 + p.report_month > old.report_year * 12 + old.report_month) then
    raise exception 'У звіті є рух мастил і рідин, а пізніший звіт закрито: видалити не можна.' using errcode = 'P0001';
  end if;
  return old;
end $$;

drop function public.add_material(text, uuid, numeric, numeric);
create function public.add_material(p_name text, p_period_id uuid, p_liters numeric, p_kg numeric default null, p_doc_ref text default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_period public.periods;
  v_id uuid;
begin
  if v_name = '' then raise exception 'Вкажіть назву.' using errcode = 'P0001'; end if;
  if p_liters is null or p_liters <= 0 then raise exception 'Вкажіть об''єм у літрах, більший за нуль.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.fuel_types where lower(name) = lower(v_name)) then
    raise exception 'Така назва вже є в довіднику.' using errcode = 'P0001';
  end if;
  select * into v_period from public.periods where id = p_period_id;
  if not found then raise exception 'Звіт не знайдено.' using errcode = 'P0001'; end if;

  insert into public.fuel_types (name, kind, category, sort, since_year, since_month)
  values (v_name, 'lubricant', 'lubricant', (select coalesce(max(sort), 0) + 1 from public.fuel_types), v_period.report_year, v_period.report_month)
  returning id into v_id;
  insert into public.supplier_receipts (period_id, fuel_type_id, liters, kg, doc_ref)
  values (p_period_id, v_id, p_liters, p_kg, nullif(btrim(p_doc_ref), ''));
  return v_id;
end $$;
revoke all on function public.add_material(text, uuid, numeric, numeric, text) from public, anon;
grant execute on function public.add_material(text, uuid, numeric, numeric, text) to authenticated;
