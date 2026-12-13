-- Активность по дням для админ-панели (раздел «Пользователи»).
-- Одна строка на аккаунт и день: аккаунт хоть раз синхронизировал прогресс
-- в этот день (по московскому времени). Строку добавляет Edge Function при
-- первой синхронизации за день; повторные синхронизации в тот же день
-- ничего не пишут (insert … on conflict do nothing). Число активных за день —
-- это количество строк с этим днём (счётчик считается при чтении).
-- История начинается с момента выкладки: более ранних посуточных данных нет.
-- Удаление аккаунта (medzo_delete_account_data удаляет medzo_study_sync)
-- каскадом удаляет и его дни.
create table if not exists public.medzo_activity_days (
  user_id text not null references public.medzo_study_sync(user_id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
create index if not exists medzo_activity_days_day_idx on public.medzo_activity_days(day);
comment on table public.medzo_activity_days is
  'Дни, в которые аккаунт синхронизировал прогресс (московское время). Пишется не чаще раза в день на аккаунт.';

-- Только service_role (Edge Functions): для anon и authenticated таблица закрыта.
alter table public.medzo_activity_days enable row level security;
revoke all on table public.medzo_activity_days from public, anon, authenticated;
grant select, insert, delete on table public.medzo_activity_days to service_role;

-- Ряд для режима разработчика: число активных аккаунтов за каждый из
-- последних p_days дней (1–90, по умолчанию 30), включая сегодня; дни без
-- активности — с нулём.
create or replace function public.medzo_dev_activity_days(p_days integer default 30)
returns table(day date, active bigint)
language sql security definer set search_path = '' stable as $$
  with bounds as (
    select (now() at time zone 'Europe/Moscow')::date as today,
           least(greatest(coalesce(p_days, 30), 1), 90) as n
  ), days as (
    select (b.today - g.i) as d from bounds b cross join generate_series(0, (select n from bounds) - 1) as g(i)
  )
  select days.d as day, count(a.user_id)::bigint as active
  from days
  left join public.medzo_activity_days a on a.day = days.d
  group by days.d
  order by days.d;
$$;
revoke all on function public.medzo_dev_activity_days(integer) from public, anon, authenticated;
grant execute on function public.medzo_dev_activity_days(integer) to service_role;
