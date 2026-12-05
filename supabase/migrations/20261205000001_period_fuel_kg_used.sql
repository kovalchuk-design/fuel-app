-- Кг витрати по пальному за період (вводиться вручну): по шляхових листах і по робочих листах агрегатів.
alter table public.period_fuel_kg
  add column kg_used_waybills numeric(12,2) check (kg_used_waybills >= 0),
  add column kg_used_aggregates numeric(12,2) check (kg_used_aggregates >= 0);
