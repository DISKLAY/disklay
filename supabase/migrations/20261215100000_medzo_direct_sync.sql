-- Частая синхронизация (учёба, устные билеты, миология) напрямую через REST API
-- (PostgREST RPC) с публичным ключом — без вызова Edge Function. Это экономит
-- вызовы функций, их логи и трафик: при неизменной ревизии ответ — несколько байт
-- вместо всего снимка.
--
-- Проверка доступа целиком в базе: клиент передаёт тот же токен сессии, что и
-- функциям. Из токена берётся только sid (43 случайных символа) и id; доступ
-- даёт строка medzo_study_sessions с sha256(sid), этим id и неистёкшим сроком —
-- ровно то, что проверяет requireLiveSession в функциях. Выход и удаление
-- аккаунта удаляют строку, и токен перестаёт работать и здесь. Подпись токена
-- база не проверяет (секрет есть только у функций): без строки сессии подпись
-- ничего не даёт, а sid не подобрать. Старые токены без sid сюда не допускаются —
-- такие клиенты продолжают ходить через функции.
--
-- Таблицы остаются закрытыми: anon получает только две функции ниже, и они
-- читают и пишут исключительно строку владельца сессии. Редкие и чувствительные
-- действия (вход, фото, рейтинг, админка, промокоды, удаление) — по-прежнему в
-- Edge Functions; старые функции get/put тоже продолжают работать.

-- Владелец живой сессии или null.
create or replace function public.medzo_session_user(p_token text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  payload text;
  data jsonb;
  sid text;
  uid text;
begin
  if p_token is null or length(p_token) > 4096 or p_token !~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' then
    return null;
  end if;
  payload := translate(split_part(p_token, '.', 1), '-_', '+/');
  payload := payload || repeat('=', (4 - length(payload) % 4) % 4);
  begin
    data := convert_from(decode(payload, 'base64'), 'UTF8')::jsonb;
  exception when others then
    return null;
  end;
  if jsonb_typeof(data) is distinct from 'object' or data->>'kind' is distinct from 'session'
     or jsonb_typeof(data->'exp') is distinct from 'number' or jsonb_typeof(data->'id') is distinct from 'string' then
    return null;
  end if;
  sid := data->>'sid';
  uid := data->>'id';
  if sid is null or sid !~ '^[A-Za-z0-9_-]{43}$'
     or uid !~ '^([1-9][0-9]{0,19}|p_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'
     or (data->>'exp')::numeric <= extract(epoch from now()) then
    return null;
  end if;
  select s.user_id into uid
    from public.medzo_study_sessions s
   where s.session_hash = encode(pg_catalog.sha256(convert_to(sid, 'UTF8')), 'hex')
     and s.user_id = uid
     and s.expires_at > now();
  return uid;
end $$;

-- Оценки «known»/«again» с числовыми ключами 1…p_max.
create or replace function public.medzo_rating_map(p_map jsonb, p_max integer)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(p_map) = 'object' and not exists (
    select 1 from jsonb_each(p_map) e
     where case when e.key ~ '^[1-9][0-9]{0,3}$' then e.key::integer > p_max else true end
        or e.value not in ('"known"'::jsonb, '"again"'::jsonb)
  );
$$;

-- Те же правила формы снимка, что и в функциях. Для учёбы — верхний уровень
-- (schema 1/2, records из объектов); подробный список полей проверяет клиент,
-- а рейтинг и так считается сервером с ограничением medzo_snapshot_score.
create or replace function public.medzo_sync_valid(p_kind text, p_snapshot jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_snapshot) is distinct from 'object' then return false; end if;
  if p_kind = 'study' then
    return p_snapshot->'schema' in ('1'::jsonb, '2'::jsonb)
       and jsonb_typeof(p_snapshot->'records') = 'object'
       and not exists (select 1 from jsonb_object_keys(p_snapshot) k where k not in ('schema', 'records'))
       and not exists (select 1 from jsonb_each(p_snapshot->'records') e where jsonb_typeof(e.value) <> 'object');
  elsif p_kind = 'oral' then
    return p_snapshot->'schema' = '1'::jsonb
       and not exists (select 1 from jsonb_object_keys(p_snapshot) k where k not in ('schema', 'tickets', 'cards'))
       and public.medzo_rating_map(p_snapshot->'cards', 72)
       and jsonb_typeof(p_snapshot->'tickets') = 'object'
       and not exists (
         select 1 from jsonb_each(p_snapshot->'tickets') t
          where case when t.key ~ '^[1-9][0-9]{0,3}$' then t.key::integer > 35 else true end or jsonb_typeof(t.value) <> 'object'
             or exists (
               select 1 from jsonb_each(t.value) g
                where g.key not in ('practical', 'theory')
                   or not public.medzo_rating_map(g.value, case g.key when 'practical' then 10 else 3 end)));
  elsif p_kind = 'myology' then
    return p_snapshot->'schema' = '1'::jsonb
       and not exists (select 1 from jsonb_object_keys(p_snapshot) k where k not in ('schema', 'skills', 'questions'))
       and public.medzo_rating_map(p_snapshot->'skills', 222)
       and public.medzo_rating_map(p_snapshot->'questions', 66);
  end if;
  return false;
end $$;

-- Чтение снимка. p_known — ревизия, которая уже есть у клиента: если она не
-- изменилась, возвращается {revision, unchanged:true} без снимка.
create or replace function public.medzo_sync_get(p_token text, p_kind text, p_known bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid text := public.medzo_session_user(p_token);
  rev bigint;
  snap jsonb;
  updated timestamptz;
begin
  if uid is null then return jsonb_build_object('error', 'auth'); end if;
  if p_kind = 'study' then
    select revision, snapshot, updated_at into rev, snap, updated from public.medzo_study_sync where user_id = uid;
  elsif p_kind = 'oral' then
    select revision, snapshot, updated_at into rev, snap, updated from public.medzo_oral_sync where user_id = uid;
  elsif p_kind = 'myology' then
    select revision, snapshot, updated_at into rev, snap, updated from public.medzo_myology_sync where user_id = uid;
  else
    return jsonb_build_object('error', 'invalid');
  end if;
  if rev is null then
    rev := 0;
    snap := case p_kind
      when 'study' then '{"schema":1,"records":{}}'::jsonb
      when 'oral' then '{"schema":1,"tickets":{},"cards":{}}'::jsonb
      else '{"schema":1,"skills":{},"questions":{}}'::jsonb end;
  end if;
  if p_known is not null and p_known = rev then
    return jsonb_build_object('revision', rev, 'unchanged', true);
  end if;
  return jsonb_strip_nulls(jsonb_build_object('revision', rev, 'snapshot', snap, 'updatedAt', updated));
end $$;

-- Запись снимка с проверкой ревизии (те же *_put, что у функций: история,
-- лимиты размера, защита schema 2). Первая успешная запись учёбы за день
-- отмечает активность (medzo_activity_days), как и функция.
create or replace function public.medzo_sync_put(p_token text, p_kind text, p_expected bigint, p_snapshot jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid text := public.medzo_session_user(p_token);
  result jsonb;
begin
  if uid is null then return jsonb_build_object('error', 'auth'); end if;
  if p_expected is null or p_expected < 0 or public.medzo_sync_valid(p_kind, p_snapshot) is not true then
    return jsonb_build_object('error', 'invalid');
  end if;
  begin
    if p_kind = 'study' then
      result := public.medzo_study_sync_put(uid, p_expected, p_snapshot);
    elsif p_kind = 'oral' then
      result := public.medzo_oral_sync_put(uid, p_expected, p_snapshot);
    else
      result := public.medzo_myology_sync_put(uid, p_expected, p_snapshot);
    end if;
  exception when raise_exception then
    return jsonb_build_object('error', 'invalid');
  end;
  if p_kind = 'study' and (result->>'conflict') = 'false' then
    insert into public.medzo_activity_days(user_id, day)
    values (uid, (now() at time zone 'Europe/Moscow')::date)
    on conflict do nothing;
  end if;
  return result;
end $$;

revoke all on function public.medzo_session_user(text) from public, anon, authenticated;
revoke all on function public.medzo_rating_map(jsonb, integer) from public, anon, authenticated;
revoke all on function public.medzo_sync_valid(text, jsonb) from public, anon, authenticated;
revoke all on function public.medzo_sync_get(text, text, bigint) from public, anon, authenticated;
revoke all on function public.medzo_sync_put(text, text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.medzo_sync_get(text, text, bigint) to anon, service_role;
grant execute on function public.medzo_sync_put(text, text, bigint, jsonb) to anon, service_role;
