-- Легкий запит для «підтримки активності» проєкту (безкоштовний тариф призупиняє неактивні проєкти).
create or replace function public.ping() returns timestamptz
language sql stable security invoker
set search_path = ''
as $$ select now() $$;

revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
