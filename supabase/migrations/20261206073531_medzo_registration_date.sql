-- Дата регистрации в админ-панели.
-- Строка medzo_study_sync появляется при первом сохранении прогресса после входа —
-- это и есть момент регистрации. Для новых аккаунтов дата точная (default now()).
-- Для уже существующих восстанавливается самая ранняя известная отметка:
-- создание аккаунта по логину и паролю (точная), вступление в рейтинг,
-- самая ранняя из сохранённых версий истории и последнее сохранение.
-- История хранит только последние версии, поэтому у старых Telegram-аккаунтов
-- без логина и рейтинга дата может оказаться позже настоящей — «не позже чем».
alter table public.medzo_study_sync add column if not exists created_at timestamptz;

update public.medzo_study_sync s set created_at = least(
  s.updated_at,
  (select min(h.saved_at) from public.medzo_study_sync_history h where h.user_id = s.user_id),
  (select m.joined_at from public.medzo_leaderboard_members m where m.user_id = s.user_id),
  (select min(a.created_at) from public.medzo_password_accounts a
     where 'p_' || a.account_id::text = s.user_id or a.telegram_id = s.user_id)
)
where s.created_at is null;

alter table public.medzo_study_sync alter column created_at set default now();
alter table public.medzo_study_sync alter column created_at set not null;
comment on column public.medzo_study_sync.created_at is
  'Первое сохранение прогресса аккаунтом (регистрация). Для аккаунтов до 2026-12-06 — самая ранняя известная отметка.';

-- Тот же список для режима разработчика, плюс дата регистрации.
drop function if exists public.medzo_dev_all_ratings();
create function public.medzo_dev_all_ratings()
returns table(account_ref text, display_name text, score bigint, photo text, updated_at timestamptz, created_at timestamptz, in_leaderboard boolean)
language sql security definer set search_path = '' stable as $$
  select
    'u_'||left(encode(pg_catalog.sha256(convert_to('medzo-dev-ref/v1:'||s.user_id,'UTF8')),'hex'),10) as account_ref,
    m.display_name,
    coalesce(public.medzo_snapshot_score(s.snapshot),0)::bigint as score,
    case when m.show_photo then p.jpeg_base64 else null end as photo,
    s.updated_at,
    s.created_at,
    (m.user_id is not null) as in_leaderboard
  from public.medzo_study_sync s
  left join public.medzo_leaderboard_members m on m.user_id = s.user_id
  left join public.medzo_profile_photos p on p.user_id = s.user_id
  order by score desc, s.updated_at asc, account_ref asc
  limit 500;
$$;
revoke all on function public.medzo_dev_all_ratings() from public, anon, authenticated;
grant execute on function public.medzo_dev_all_ratings() to service_role;
