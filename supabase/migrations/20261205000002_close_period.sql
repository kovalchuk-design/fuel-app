-- Закриття місяця: у закритому періоді дані (надходження, листи, залишки, спідометр, кг) не змінюються.
create or replace function public.guard_closed_period() returns trigger
language plpgsql set search_path = public as $$
declare pid uuid; st text;
begin
  pid := case when tg_op = 'DELETE' then old.period_id else new.period_id end;
  select status into st from public.periods where id = pid;
  if st = 'closed' then
    raise exception 'Період закрито: зміни заборонені. Спершу відкрийте звіт знову.' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

do $$
declare t text;
begin
  foreach t in array array['supplier_receipts', 'waybills', 'period_balances', 'period_vehicles', 'period_fuel_kg'] loop
    execute format('create trigger guard_closed before insert or update or delete on public.%I for each row execute function public.guard_closed_period()', t);
  end loop;
end $$;

-- Закритий звіт не можна видалити, а відкрити знову можна лише коли немає пізнішого звіту (інакше зламається перенос залишків).
create or replace function public.guard_period_status() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'closed' then raise exception 'Закритий звіт не можна видалити. Спершу відкрийте його знову.' using errcode = 'P0001'; end if;
    return old;
  end if;
  if old.status = 'closed' and new.status = 'draft'
     and exists (select 1 from public.periods p where p.report_year * 12 + p.report_month > old.report_year * 12 + old.report_month) then
    raise exception 'Є пізніший звіт: відкрити цей звіт знову не можна.' using errcode = 'P0001';
  end if;
  if old.status = 'closed' and new.status = 'closed'
     and (new.date_from, new.date_to, new.report_year, new.report_month) is distinct from (old.date_from, old.date_to, old.report_year, old.report_month) then
    raise exception 'Період закрито: зміни заборонені.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger guard_status before update or delete on public.periods for each row execute function public.guard_period_status();
