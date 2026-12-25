-- Облік мастил і рідин: загалом по частині, окремо від пального (не бере участі у звірці пального).
alter table public.fuel_types
  add column initial_l numeric(12,2) not null default 0 check (initial_l >= 0),
  add column initial_kg numeric(12,2) not null default 0 check (initial_kg >= 0);

-- Стартові залишки = сталі цифри, які досі друкувались у Донесенні.
update public.fuel_types set initial_l = 5, initial_kg = 4.5 where name = 'Олива РЖ';
update public.fuel_types set initial_l = 7.5, initial_kg = 7.5 where name = 'ГТЖ-22М';

-- Зберігається лише рух за місяць; залишок на початок = стартовий + рух попередніх звітів.
create table public.period_materials (
  period_id uuid not null references public.periods(id) on delete cascade,
  fuel_type_id uuid not null references public.fuel_types(id) on delete restrict,
  received_l numeric(12,2) not null default 0 check (received_l >= 0),
  received_kg numeric(12,2) check (received_kg >= 0),
  used_l numeric(12,2) not null default 0 check (used_l >= 0),
  used_kg numeric(12,2) check (used_kg >= 0),
  primary key (period_id, fuel_type_id)
);

alter table public.period_materials enable row level security;
revoke all on public.period_materials from anon, public;
grant select, insert, update, delete on public.period_materials to authenticated;
create policy "authenticated full access" on public.period_materials for all to authenticated using (true) with check (true);

-- Рух місяця впливає на залишки всіх наступних, тому зміни заборонені, якщо закрито цей або пізніший звіт.
create or replace function public.guard_materials() returns trigger
language plpgsql set search_path = public as $$
declare pid uuid;
begin
  pid := case when tg_op = 'DELETE' then old.period_id else new.period_id end;
  if exists (select 1 from public.periods cur join public.periods p
      on p.report_year * 12 + p.report_month >= cur.report_year * 12 + cur.report_month
      where cur.id = pid and p.status = 'closed') then
    raise exception 'Цей або пізніший звіт закрито: рух мастил і рідин змінювати не можна.' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger guard_closed before insert or update or delete on public.period_materials for each row execute function public.guard_materials();

-- Видалення чернетки з рухом мастил змінило б залишки пізнішого закритого звіту.
create or replace function public.guard_period_materials_delete() returns trigger
language plpgsql set search_path = public as $$
begin
  if exists (select 1 from public.period_materials m where m.period_id = old.id)
     and exists (select 1 from public.periods p where p.status = 'closed'
       and p.report_year * 12 + p.report_month > old.report_year * 12 + old.report_month) then
    raise exception 'У звіті є рух мастил і рідин, а пізніший звіт закрито: видалити не можна.' using errcode = 'P0001';
  end if;
  return old;
end $$;
create trigger guard_materials_delete before delete on public.periods for each row execute function public.guard_period_materials_delete();

-- Нова позиція разом із першим надходженням (одна транзакція).
create or replace function public.add_material(p_name text, p_period_id uuid, p_liters numeric, p_kg numeric default null)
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
  insert into public.period_materials (period_id, fuel_type_id, received_l, received_kg)
  values (p_period_id, v_id, p_liters, p_kg);
  return v_id;
end $$;

revoke all on function public.add_material(text, uuid, numeric, numeric) from public, anon;
grant execute on function public.add_material(text, uuid, numeric, numeric) to authenticated;
