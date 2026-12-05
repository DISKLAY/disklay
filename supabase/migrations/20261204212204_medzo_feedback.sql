-- Обратная связь «Сообщить об ошибке» (идея 7). Пишет только Edge Function
-- medzo-feedback с ключом service_role; anon и authenticated таблицу не видят.
-- Применять ДО развёртывания функции medzo-feedback (см. docs/DEPLOY.md).

create table if not exists public.medzo_feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default pg_catalog.now(),
  -- question — ошибка в вопросе или ключе, bug — сайт работает не так, idea — предложение.
  kind text not null check (kind in ('question','bug','idea')),
  message text not null check (char_length(message) between 3 and 2000),
  -- Где отправлено: маршрут, база, вопрос, версия. Только плоский объект, ≤ 2 КБ.
  context jsonb not null default '{}'::jsonb check (jsonb_typeof(context)='object' and pg_column_size(context)<=2048),
  -- Аккаунт отправителя, если он вошёл; иначе null (анонимно).
  user_id text check (user_id is null or user_id ~ '^([1-9][0-9]{0,19}|p_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'),
  -- Обезличенный хэш IP (clientKey в функции) — только для лимитов.
  client text not null check (client ~ '^[0-9a-f]{32}$'),
  status text not null default 'new' check (status in ('new','done','rejected')),
  notified_at timestamptz,
  resolved_at timestamptz,
  resolved_by text
);
create index if not exists medzo_feedback_created_idx on public.medzo_feedback (created_at desc);
create index if not exists medzo_feedback_status_idx on public.medzo_feedback (status, created_at desc);
create index if not exists medzo_feedback_client_idx on public.medzo_feedback (client, created_at desc);
alter table public.medzo_feedback enable row level security;
revoke all on table public.medzo_feedback from public,anon,authenticated;
grant select,insert,update,delete on table public.medzo_feedback to service_role;

-- Приём сообщения с лимитами: с одного клиента не больше 5 за 10 минут и
-- 20 за сутки, всего не больше 300 в час (защита от залива). Возвращает id
-- или null, если лимит исчерпан. Блокировка по клиенту убирает гонку
-- «посчитали — вставили» при параллельных запросах.
create or replace function public.medzo_feedback_submit(p_kind text,p_message text,p_context jsonb,p_user_id text,p_client text)
returns bigint language plpgsql security definer set search_path='' as $$
declare new_id bigint;
begin
  if p_client is null or p_client !~ '^[0-9a-f]{32}$' then raise exception 'Invalid client'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('medzo_feedback:'||p_client));
  if (select count(*) from public.medzo_feedback where client=p_client and created_at>pg_catalog.now()-interval '10 minutes')>=5 then return null; end if;
  if (select count(*) from public.medzo_feedback where client=p_client and created_at>pg_catalog.now()-interval '1 day')>=20 then return null; end if;
  if (select count(*) from public.medzo_feedback where created_at>pg_catalog.now()-interval '1 hour')>=300 then return null; end if;
  insert into public.medzo_feedback(kind,message,context,user_id,client)
    values(p_kind,p_message,coalesce(p_context,'{}'::jsonb),p_user_id,p_client)
    returning id into new_id;
  return new_id;
end $$;
revoke all on function public.medzo_feedback_submit(text,text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.medzo_feedback_submit(text,text,jsonb,text,text) to service_role;

-- Удаление аккаунта теперь ещё и обезличивает его сообщения обратной связи:
-- текст остаётся (он нужен для исправления ошибок), связь с аккаунтом — нет.
create or replace function public.medzo_delete_account_data(p_user_id text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_user_id is null or p_user_id !~ '^([1-9][0-9]{0,19}|p_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$' then raise exception 'Invalid user'; end if;
  delete from public.medzo_study_sync where user_id=p_user_id;
  delete from public.medzo_oral_sync where user_id=p_user_id;
  delete from public.medzo_myology_sync where user_id=p_user_id;
  delete from public.medzo_profile_photos where user_id=p_user_id;
  delete from public.medzo_leaderboard_members where user_id=p_user_id;
  delete from public.medzo_study_sessions where user_id=p_user_id;
  update public.medzo_feedback set user_id=null where user_id=p_user_id;
  if p_user_id like 'p\_%' then
    delete from public.medzo_password_accounts where account_id=substr(p_user_id,3)::uuid;
  else
    update public.medzo_password_accounts set telegram_id=null where telegram_id=p_user_id;
  end if;
  return true;
end $$;
revoke all on function public.medzo_delete_account_data(text) from public,anon,authenticated;
grant execute on function public.medzo_delete_account_data(text) to service_role;
