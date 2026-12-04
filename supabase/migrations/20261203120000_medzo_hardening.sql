-- Усиление после ревью (декабрь 2026). Применять ДО развёртывания новых
-- функций medzo-study-sync и medzo-credentials (см. docs/DEPLOY.md).
-- Старые функции продолжают работать: прежние сигнатуры не удаляются.

-- 1. Лимиты парольного входа v2 ------------------------------------------
-- Раньше общий счётчик '*' (500 входов / 15 мин на всех) позволял одному
-- источнику отключить вход всем, а 10 неудачных попыток блокировали чужой
-- логин. Теперь блокируют только счётчики, привязанные к клиенту
-- (обезличенный хэш IP из Edge Function); счётчик по логину — высокий
-- потолок против распределённого перебора. '*' только считается для
-- мониторинга и ничего не блокирует.
create or replace function public.medzo_password_allow(p_action text,p_username text,p_client text)
returns boolean language plpgsql security definer set search_path='' as $$
declare start_at timestamptz; n_client integer; n_pair integer; n_user integer;
begin
  if p_action not in ('login','register') or p_username !~ '^[a-z0-9_]{4,32}$' or p_client !~ '^[0-9a-f]{32}$' then return false; end if;
  delete from public.medzo_password_attempts where window_start < pg_catalog.now()-interval '2 hours';
  start_at:=pg_catalog.to_timestamp(pg_catalog.floor(extract(epoch from pg_catalog.now())/900)*900);
  insert into public.medzo_password_attempts(action,bucket,window_start,attempts) values(p_action,'*',start_at,1)
    on conflict(action,bucket,window_start) do update set attempts=public.medzo_password_attempts.attempts+1;
  insert into public.medzo_password_attempts(action,bucket,window_start,attempts) values(p_action,'c:'||p_client,start_at,1)
    on conflict(action,bucket,window_start) do update set attempts=public.medzo_password_attempts.attempts+1 returning attempts into n_client;
  if n_client>(case when p_action='login' then 60 else 10 end) then return false; end if;
  insert into public.medzo_password_attempts(action,bucket,window_start,attempts) values(p_action,'cu:'||left(p_client,16)||':'||p_username,start_at,1)
    on conflict(action,bucket,window_start) do update set attempts=public.medzo_password_attempts.attempts+1 returning attempts into n_pair;
  if n_pair>(case when p_action='login' then 10 else 3 end) then return false; end if;
  insert into public.medzo_password_attempts(action,bucket,window_start,attempts) values(p_action,'u:'||p_username,start_at,1)
    on conflict(action,bucket,window_start) do update set attempts=public.medzo_password_attempts.attempts+1 returning attempts into n_user;
  return n_user<=(case when p_action='login' then 100 else 20 end);
end $$;

-- Успешный вход не расходует лимит: сбрасываем счётчик пары и возвращаем
-- одну попытку в счётчик логина.
create or replace function public.medzo_password_succeeded(p_action text,p_username text,p_client text)
returns boolean language plpgsql security definer set search_path='' as $$
declare start_at timestamptz;
begin
  if p_action<>'login' or p_username !~ '^[a-z0-9_]{4,32}$' or p_client !~ '^[0-9a-f]{32}$' then return false; end if;
  start_at:=pg_catalog.to_timestamp(pg_catalog.floor(extract(epoch from pg_catalog.now())/900)*900);
  delete from public.medzo_password_attempts where action=p_action and bucket='cu:'||left(p_client,16)||':'||p_username;
  update public.medzo_password_attempts set attempts=attempts-1 where action=p_action and bucket='u:'||p_username and window_start=start_at and attempts>1;
  return true;
end $$;
revoke all on function public.medzo_password_allow(text,text,text),public.medzo_password_succeeded(text,text,text) from public,anon,authenticated;
grant execute on function public.medzo_password_allow(text,text,text),public.medzo_password_succeeded(text,text,text) to service_role;

-- 2. Удаление облачных данных пользователем ------------------------------
-- Вызывается Edge Function после проверки сессии. Удаляет снимки (история
-- удаляется каскадно), фото, участие в рейтинге, все сессии; для аккаунта
-- с паролем — и сам аккаунт (пользователя Supabase Auth функция удаляет до
-- вызова). Привязка Telegram к парольному аккаунту снимается.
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
  if p_user_id like 'p\_%' then
    delete from public.medzo_password_accounts where account_id=substr(p_user_id,3)::uuid;
  else
    update public.medzo_password_accounts set telegram_id=null where telegram_id=p_user_id;
  end if;
  return true;
end $$;
revoke all on function public.medzo_delete_account_data(text) from public,anon,authenticated;
grant execute on function public.medzo_delete_account_data(text) to service_role;

-- 3. Правдоподобные очки рейтинга ----------------------------------------
-- Рейтинг приходит из клиентского снимка. Сейчас максимум за верный ответ —
-- 15 (пробный экзамен), раньше прежнее усиление ×2 давало до 30. Каждый ответ
-- по ключу учитывается в progress[*].correct, поэтому рейтинг базы в таблице
-- ограничен 30 × числом верных ответов: честные результаты не урезаются, а
-- произвольное число в localStorage без реальных ответов не проходит.
-- Данные пользователя не меняются — ограничение только при подсчёте.
create or replace function public.medzo_bank_score(p_record jsonb)
returns bigint language sql immutable set search_path='' as $$
  select least(
    case when jsonb_typeof(p_record->'game'->'rating')='number' and p_record->'game'->>'rating' ~ '^[0-9]{1,8}$'
      then (p_record->'game'->>'rating')::bigint else 0 end,
    30*coalesce((select sum(case when jsonb_typeof(p.value->'correct')='number' and p.value->>'correct' ~ '^[0-9]{1,8}$'
      then (p.value->>'correct')::bigint else 0 end)
      from jsonb_each(case when jsonb_typeof(p_record->'progress')='object' then p_record->'progress' else '{}'::jsonb end) p),0)
  )::bigint
$$;
revoke all on function public.medzo_bank_score(jsonb) from public,anon,authenticated;
grant execute on function public.medzo_bank_score(jsonb) to service_role;

create or replace function public.medzo_snapshot_score(p_snapshot jsonb)
returns bigint language sql immutable set search_path='' as $$
  select coalesce((select sum(public.medzo_bank_score(e.value))
    from jsonb_each(case when jsonb_typeof(p_snapshot->'records')='object' then p_snapshot->'records' else '{}'::jsonb end) e
    where jsonb_typeof(e.value)='object'
      and e.key = any(array['anatomy-colloquium-v1','anatomy-colloquium-v1-2','anatomy-colloquium-v1-3','anatomy-colloquium-v1-4','anatomy-colloquium-v1-5','anatomy-colloquium-v1-6','anatomy-colloquium-v1-7','anatomy-colloquium-v1-credit-1','anatomy-colloquium-v1-credit-2','anatomy-colloquium-v1-stom-2','anatomy-colloquium-v1-stom-3'])),0)::bigint
$$;
revoke all on function public.medzo_snapshot_score(jsonb) from public,anon,authenticated;
grant execute on function public.medzo_snapshot_score(jsonb) to service_role;

create or replace function public.medzo_leaderboard_top()
returns table(display_name text, score bigint, photo text)
language sql security definer set search_path = '' stable as $$
  select m.display_name,
    coalesce(public.medzo_snapshot_score(s.snapshot),0)::bigint as score,
    case when m.show_photo then p.jpeg_base64 else null end as photo
  from public.medzo_leaderboard_members m
  left join public.medzo_study_sync s on s.user_id=m.user_id
  left join public.medzo_profile_photos p on p.user_id=m.user_id
  order by score desc,m.joined_at asc,m.public_id asc limit 100;
$$;
revoke all on function public.medzo_leaderboard_top() from public, anon, authenticated;
grant execute on function public.medzo_leaderboard_top() to service_role;

-- 4. Приватность режима разработчика -------------------------------------
-- Telegram ID не покидают сервер: вместо user_id — необратимая короткая
-- ссылка; имя и фото — только у тех, кто сам вступил в рейтинг.
drop function if exists public.medzo_dev_all_ratings();
create function public.medzo_dev_all_ratings()
returns table(account_ref text, display_name text, score bigint, photo text, updated_at timestamptz, in_leaderboard boolean)
language sql security definer set search_path = '' stable as $$
  select
    'u_'||left(encode(pg_catalog.sha256(convert_to('medzo-dev-ref/v1:'||s.user_id,'UTF8')),'hex'),10) as account_ref,
    m.display_name,
    coalesce(public.medzo_snapshot_score(s.snapshot),0)::bigint as score,
    case when m.show_photo then p.jpeg_base64 else null end as photo,
    s.updated_at,
    (m.user_id is not null) as in_leaderboard
  from public.medzo_study_sync s
  left join public.medzo_leaderboard_members m on m.user_id = s.user_id
  left join public.medzo_profile_photos p on p.user_id = s.user_id
  order by score desc, s.updated_at asc, account_ref asc
  limit 500;
$$;
revoke all on function public.medzo_dev_all_ratings() from public, anon, authenticated;
grant execute on function public.medzo_dev_all_ratings() to service_role;
