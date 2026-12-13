-- Активность по дням — список людей для админ-панели (раздел «Пользователи»,
-- режим «Дата: Активность по дням»). Для каждого аккаунта с активностью за
-- последние p_days дней (1–90, по умолчанию 30, считая сегодня по Москве) —
-- его дни, по возрастанию. Аккаунт обозначен тем же обезличенным account_ref,
-- что и в medzo_dev_all_ratings, поэтому клиент сопоставляет дни со списком,
-- а user_id наружу не выходит.
create or replace function public.medzo_dev_activity_users(p_days integer default 30)
returns table(account_ref text, days date[])
language sql security definer set search_path = '' stable as $$
  with bounds as (
    select (now() at time zone 'Europe/Moscow')::date as today,
           least(greatest(coalesce(p_days, 30), 1), 90) as n
  )
  select 'u_'||left(encode(pg_catalog.sha256(convert_to('medzo-dev-ref/v1:'||a.user_id,'UTF8')),'hex'),10) as account_ref,
         array_agg(a.day order by a.day) as days
  from public.medzo_activity_days a cross join bounds b
  where a.day > b.today - b.n and a.day <= b.today
  group by a.user_id
  order by account_ref
  limit 1000;
$$;
revoke all on function public.medzo_dev_activity_users(integer) from public, anon, authenticated;
grant execute on function public.medzo_dev_activity_users(integer) to service_role;
