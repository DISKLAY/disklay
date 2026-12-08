-- Планка в общем рейтинге: участнику можно задать минимальный показываемый
-- счёт (score_floor). В рейтинге выводится greatest(заработанное, планка):
-- пока заработанные очки ниже, виден счёт-планка, дальше — настоящий.
-- Учебные данные (medzo_study_sync) не трогаются, поэтому планку не сотрёт
-- синхронизация с устройства. Задаётся только вручную через SQL (service_role):
--   update public.medzo_leaderboard_members set score_floor = 3021 where …;
-- Снять: set score_floor = 0. Выход из рейтинга удаляет строку вместе с планкой.
-- Список для режима разработчика (medzo_dev_all_ratings) по-прежнему
-- показывает только заработанные очки.
alter table public.medzo_leaderboard_members
  add column if not exists score_floor bigint not null default 0
  check (score_floor between 0 and 99999999);

comment on column public.medzo_leaderboard_members.score_floor is
  'Минимальный счёт, показываемый в общем рейтинге (планка). 0 — без планки.';

create or replace function public.medzo_leaderboard_top()
returns table(display_name text, score bigint, photo text)
language sql security definer set search_path = '' stable as $$
  select m.display_name,
    greatest(coalesce(public.medzo_snapshot_score(s.snapshot),0), m.score_floor)::bigint as score,
    case when m.show_photo then p.jpeg_base64 else null end as photo
  from public.medzo_leaderboard_members m
  left join public.medzo_study_sync s on s.user_id=m.user_id
  left join public.medzo_profile_photos p on p.user_id=m.user_id
  order by score desc,m.joined_at asc,m.public_id asc limit 100;
$$;
revoke all on function public.medzo_leaderboard_top() from public, anon, authenticated;
grant execute on function public.medzo_leaderboard_top() to service_role;
