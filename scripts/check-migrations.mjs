#!/usr/bin/env node
/* Прогон всех миграций supabase/migrations на временном PostgreSQL и проверки
 * функций базы: права, лимиты входа, удаление данных, подсчёт рейтинга.
 *   npm run test:sql
 * Нужен devDependency embedded-postgres (npm ci). Сеть не нужна, кроме
 * первой установки пакета. Не трогает реальный проект Supabase. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { default: EmbeddedPostgres } = await import('embedded-postgres').catch(() => {
  console.error('Нет пакета embedded-postgres. Выполните: npm ci');
  process.exit(2);
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medzo-pg-'));
const port = 55000 + Math.floor(Math.random() * 1000);
const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: false, onLog: () => {}, onError: () => {} });

const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); }
  catch (error) { results.push(['FAIL', name, error]); }
}

try {
  await pg.initialise();
  await pg.start();
  const db = pg.getPgClient();
  await db.connect();
  const q = (sql, params) => db.query(sql, params);
  // Роли, которые создаёт Supabase.
  await q(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;`);

  const files = fs.readdirSync(path.join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(root, 'supabase/migrations', file), 'utf8');
    try { await q('begin'); await q(sql); await q('commit'); }
    catch (error) { await q('rollback'); throw new Error(`${file}: ${error.message}`); }
  }
  results.push(['ok', `применены ${files.length} миграций`]);

  const asRole = async (role, sql, params) => { await q('set role ' + role); try { return await q(sql, params); } finally { await q('reset role'); } };

  await check('anon и authenticated не видят таблицы и не вызывают функции', async () => {
    for (const role of ['anon', 'authenticated']) {
      await assert.rejects(() => asRole(role, 'select * from public.medzo_study_sync'), /permission denied/);
      await assert.rejects(() => asRole(role, `select public.medzo_delete_account_data('1')`), /permission denied/);
      await assert.rejects(() => asRole(role, 'select * from public.medzo_feedback'), /permission denied/);
      await assert.rejects(() => asRole(role, `select public.medzo_feedback_submit('bug','текст','{}',null,'${'a'.repeat(32)}')`), /permission denied/);
      await assert.rejects(() => asRole(role, `select public.medzo_password_allow('login','student','${'a'.repeat(32)}')`), /permission denied/);
      await assert.rejects(() => asRole(role, 'select * from public.medzo_activity_days'), /permission denied/);
      await assert.rejects(() => asRole(role, `insert into public.medzo_activity_days values('1',current_date)`), /permission denied/);
      await assert.rejects(() => asRole(role, 'select * from public.medzo_dev_activity_days(30)'), /permission denied/);
      await assert.rejects(() => asRole(role, 'select * from public.medzo_dev_activity_users(30)'), /permission denied/);
    }
  });

  const allow = async (user, client, action = 'login') => (await asRole('service_role', 'select public.medzo_password_allow($1,$2,$3) as ok', [action, user, client])).rows[0].ok;
  const A = 'a'.repeat(32), B = 'b'.repeat(32), C = 'c'.repeat(32);

  await check('лимит по паре клиент+логин: 10 попыток, другой клиент не заблокирован', async () => {
    for (let i = 0; i < 10; i++) assert.equal(await allow('victim', A), true, 'попытка ' + (i + 1));
    assert.equal(await allow('victim', A), false);
    assert.equal(await allow('victim', B), true, 'владелец с другого адреса входит');
  });

  await check('успешный вход сбрасывает счётчик пары', async () => {
    await asRole('service_role', `select public.medzo_password_succeeded('login','victim',$1)`, [A]);
    assert.equal(await allow('victim', A), true);
  });

  await check('лимит по клиенту на все логины: 60 входов', async () => {
    let allowed = 0;
    for (let i = 0; i < 70; i++) if (await allow('user' + String(i).padStart(3, '0'), C)) allowed++;
    assert.equal(allowed, 60);
  });

  await check('общий счётчик * больше не блокирует', async () => {
    await q(`update public.medzo_password_attempts set attempts=100000 where bucket='*'`);
    assert.equal(await allow('fresh_user', 'd'.repeat(32)), true);
  });

  await check('регистрация: 3 на пару, некорректный клиент отклоняется', async () => {
    const E = 'e'.repeat(32);
    for (let i = 0; i < 3; i++) assert.equal(await allow('newbie', E, 'register'), true);
    assert.equal(await allow('newbie', E, 'register'), false);
    assert.equal(await allow('newbie2', 'not-a-hash', 'register'), false);
  });

  await check('старая сигнатура medzo_password_allow(text,text) сохранена для старых функций', async () => {
    await q(`delete from public.medzo_password_attempts where bucket='*'`);
    assert.equal((await asRole('service_role', `select public.medzo_password_allow('login','legacy_user') as ok`)).rows[0].ok, true);
  });

  const snapshot = (rating, correct) => ({ schema: 2, records: { 'anatomy-colloquium-v1': { progress: { q1: { attempts: correct, correct } }, game: { rating } } } });
  const put = (id, snap) => asRole('service_role', 'select public.medzo_study_sync_put($1,0,$2)', [id, JSON.stringify(snap)]);

  await check('рейтинг в таблице ограничен 30 × верных ответов', async () => {
    await put('111', snapshot(99999999, 1));
    await put('222', snapshot(40, 10));
    await asRole('service_role', `insert into public.medzo_leaderboard_members(user_id,display_name) values('111','Читер'),('222','Честный')`);
    const rows = (await asRole('service_role', 'select display_name, score from public.medzo_leaderboard_top()')).rows;
    assert.deepEqual(rows.map((r) => [r.display_name, Number(r.score)]), [['Честный', 40], ['Читер', 30]]);
  });

  await check('планка score_floor: показывается, пока заработанное ниже; не даётся клиенту', async () => {
    await asRole('service_role', `update public.medzo_leaderboard_members set score_floor=3021 where user_id='222'`);
    let rows = (await asRole('service_role', 'select display_name, score from public.medzo_leaderboard_top()')).rows;
    assert.deepEqual(rows.map((r) => [r.display_name, Number(r.score)]), [['Честный', 3021], ['Читер', 30]]);
    await q(`update public.medzo_study_sync set snapshot=$1 where user_id='222'`, [JSON.stringify(snapshot(4000, 200))]);
    rows = (await asRole('service_role', 'select display_name, score from public.medzo_leaderboard_top()')).rows;
    assert.equal(Number(rows[0].score), 4000, 'заработанное выше планки — показывается оно');
    await asRole('service_role', `update public.medzo_leaderboard_members set score_floor=0 where user_id='222'`);
    await q(`update public.medzo_study_sync set snapshot=$1 where user_id='222'`, [JSON.stringify(snapshot(40, 10))]);
    await assert.rejects(asRole('service_role', `update public.medzo_leaderboard_members set score_floor=-1 where user_id='222'`));
    await assert.rejects(asRole('anon', `update public.medzo_leaderboard_members set score_floor=5000`));
  });

  await check('режим разработчика не получает Telegram ID', async () => {
    await put('333', snapshot(5, 1));
    const rows = (await asRole('service_role', 'select * from public.medzo_dev_all_ratings()')).rows;
    assert.equal(rows.length, 3);
    for (const row of rows) {
      assert.equal('user_id' in row, false);
      assert.match(row.account_ref, /^u_[0-9a-f]{10}$/);
      assert.ok(!['111', '222', '333'].some((id) => row.account_ref.includes(id)));
    }
    assert.equal(rows.find((r) => Number(r.score) === 5).display_name, null, 'имя только у участников рейтинга');
  });

  await check('активность по дням: строка на аккаунт и день, ряд за 30 дней с нулями', async () => {
    const touch = (user, shift = 0) => asRole('service_role', `insert into public.medzo_activity_days(user_id,day) values($1,(now() at time zone 'Europe/Moscow')::date - $2::int) on conflict (user_id,day) do nothing`, [user, shift]);
    await touch('222'); await touch('222'); await touch('333'); await touch('222', 3); await touch('333', 45);
    assert.equal(Number((await q(`select count(*) n from public.medzo_activity_days`)).rows[0].n), 4, 'повтор за день не добавляет строку');
    const rows = (await asRole('service_role', `select day::text as day, active from public.medzo_dev_activity_days(30)`)).rows;
    const today = (await q(`select ((now() at time zone 'Europe/Moscow')::date)::text as d`)).rows[0].d;
    assert.equal(rows.length, 30);
    assert.equal(rows.at(-1).day, today, 'последний день — сегодня по Москве');
    assert.deepEqual(rows.map((r) => Number(r.active)).filter(Boolean), [1, 2], 'день 45 назад не входит в 30 дней');
    assert.equal(Number(rows[26].active), 1);
    assert.equal((await asRole('service_role', 'select count(*) n from public.medzo_dev_activity_days(1000)')).rows[0].n, '90', 'не больше 90 дней');
    const users = (await asRole('service_role', `select account_ref, days::text[] as days from public.medzo_dev_activity_users(30)`)).rows;
    const refs = Object.fromEntries((await asRole('service_role', 'select account_ref, score from public.medzo_dev_all_ratings()')).rows.map((r) => [r.account_ref, true]));
    assert.equal(users.length, 2, 'по строке на аккаунт с активностью');
    assert.ok(users.every((u) => refs[u.account_ref]), 'тот же account_ref, что в списке аккаунтов');
    assert.ok(users.every((u) => !/222|333/.test(u.account_ref)), 'user_id наружу не выходит');
    const days = users.map((u) => u.days.length).sort();
    assert.deepEqual(days, [1, 2], 'у 222 — сегодня и 3 дня назад, у 333 — только сегодня (45 дней назад вне окна)');
    const two = users.find((u) => u.days.length === 2).days;
    assert.equal(two[1], today, 'дни по возрастанию, последний — сегодня');
    await assert.rejects(() => touch('999'), /foreign key/, 'только для существующих аккаунтов');
  });

  await check('удаление данных стирает всё по пользователю и не трогает других', async () => {
    const pid = 'p_12345678-1234-4234-8234-123456789abc';
    await q(`insert into public.medzo_password_accounts(username,account_id,internal_email,display_name,provider_id,state,telegram_id)
             values('student','12345678-1234-4234-8234-123456789abc','x@accounts.medzo.invalid','S',gen_random_uuid(),'active','111')`);
    await put(pid, snapshot(1, 1));
    await asRole('service_role', `select public.medzo_study_sync_put('111',1,$1)`, [JSON.stringify(snapshot(1, 1))]);
    await asRole('service_role', `insert into public.medzo_study_sessions(session_hash,user_id,expires_at) values(repeat('a',64),'111',now()+interval '1 day'),(repeat('b',64),'222',now()+interval '1 day'),(repeat('c',64),$1,now()+interval '1 day')`, [pid]);
    await asRole('service_role', `insert into public.medzo_profile_photos(user_id,jpeg_base64) values('111','AAAA')`);
    await asRole('service_role', `insert into public.medzo_activity_days(user_id,day) values('111',current_date)`);
    await asRole('service_role', `select public.medzo_oral_sync_put('111',0,'{"schema":1,"tickets":{},"cards":{}}')`);
    await asRole('service_role', `select public.medzo_myology_sync_put('111',0,'{"schema":1,"skills":{},"questions":{}}')`);
    await asRole('service_role', `select public.medzo_delete_account_data('111')`);
    const count = async (sql) => Number((await q(sql)).rows[0].n);
    assert.equal(await count(`select count(*) n from public.medzo_study_sync where user_id='111'`), 0);
    assert.equal(await count(`select count(*) n from public.medzo_study_sync_history where user_id='111'`), 0);
    assert.equal(await count(`select count(*) n from public.medzo_oral_sync where user_id='111'`), 0);
    assert.equal(await count(`select count(*) n from public.medzo_myology_sync where user_id='111'`), 0);
    assert.equal(await count(`select count(*) n from public.medzo_profile_photos where user_id='111'`), 0);
    assert.equal(await count(`select count(*) n from public.medzo_activity_days where user_id='111'`), 0);
    assert.ok(await count(`select count(*) n from public.medzo_activity_days where user_id='222'`) > 0, 'дни других аккаунтов на месте');
    assert.equal(await count(`select count(*) n from public.medzo_leaderboard_members where user_id='111'`), 0);
    assert.equal(await count(`select count(*) n from public.medzo_study_sessions where user_id='111'`), 0);
    assert.equal(await count(`select count(*) n from public.medzo_password_accounts where telegram_id='111'`), 0, 'привязка Telegram снята');
    assert.equal(await count(`select count(*) n from public.medzo_study_sessions where user_id='222'`), 1);
    await asRole('service_role', 'select public.medzo_delete_account_data($1)', [pid]);
    assert.equal(await count(`select count(*) n from public.medzo_password_accounts`), 0);
    assert.equal(await count(`select count(*) n from public.medzo_study_sync where user_id='${pid}'`), 0);
    await assert.rejects(() => asRole('service_role', `select public.medzo_delete_account_data('drop table')`), /Invalid user/);
  });

  const submit = async (client, { kind = 'question', message = 'Неверный ключ', context = '{}', user = null } = {}) =>
    (await asRole('service_role', 'select public.medzo_feedback_submit($1,$2,$3,$4,$5) as id', [kind, message, context, user, client])).rows[0].id;

  await check('обратная связь: приём, лимит 5 за 10 минут на клиента, другой клиент не задет', async () => {
    const F = 'f'.repeat(32), E = 'e'.repeat(32);
    for (let i = 0; i < 5; i++) assert.ok(await submit(F), 'сообщение ' + (i + 1));
    assert.equal(await submit(F), null, 'шестое за 10 минут отклонено');
    assert.ok(await submit(E, { kind: 'idea', message: 'Добавьте тёмную тему', user: '111', context: '{"route":"#/run","base":"1"}' }));
    const row = (await q(`select kind,message,context,user_id,status from public.medzo_feedback where client=$1`, [E])).rows[0];
    assert.equal(row.kind, 'idea');
    assert.equal(row.status, 'new');
    assert.equal(row.user_id, '111');
    assert.equal(row.context.base, '1');
    // Суточный лимит: 20 сообщений, считая старые.
    await q(`update public.medzo_feedback set created_at=now()-interval '2 hours' where client=$1`, [F]);
    for (let i = 0; i < 5; i++) assert.ok(await submit(F));
    await q(`update public.medzo_feedback set created_at=now()-interval '3 hours' where client=$1`, [F]);
    for (let i = 0; i < 5; i++) assert.ok(await submit(F));
    await q(`update public.medzo_feedback set created_at=now()-interval '4 hours' where client=$1`, [F]);
    for (let i = 0; i < 5; i++) assert.ok(await submit(F));
    await q(`update public.medzo_feedback set created_at=now()-interval '5 hours' where client=$1`, [F]);
    assert.equal(await submit(F), null, '21-е за сутки отклонено');
  });

  await check('обратная связь: проверки таблицы отклоняют мусор', async () => {
    const D = 'd'.repeat(32);
    await assert.rejects(() => submit(D, { kind: 'spam' }), /check constraint/);
    await assert.rejects(() => submit(D, { message: 'a' }), /check constraint/);
    await assert.rejects(() => submit(D, { message: 'я'.repeat(2001) }), /check constraint/);
    await assert.rejects(() => submit(D, { context: '[]' }), /check constraint/);
    await assert.rejects(() => submit(D, { user: 'admin' }), /check constraint/);
    await assert.rejects(() => submit('not-a-hash'), /Invalid client/);
  });

  await check('обратная связь: общий лимит 300 в час', async () => {
    await q(`delete from public.medzo_feedback`);
    await q(`insert into public.medzo_feedback(kind,message,client) select 'bug','Массовая рассылка',lpad(to_hex(g),32,'0') from generate_series(1,300) g`);
    assert.equal(await submit('9'.repeat(32)), null);
    await q(`update public.medzo_feedback set created_at=now()-interval '2 hours'`);
    assert.ok(await submit('9'.repeat(32)));
  });

  await check('удаление аккаунта обезличивает его обратную связь', async () => {
    await q(`delete from public.medzo_feedback`);
    await submit('7'.repeat(32), { user: '444' });
    await submit('8'.repeat(32), { user: '555' });
    await asRole('service_role', `select public.medzo_delete_account_data('444')`);
    const rows = (await q(`select user_id,message from public.medzo_feedback order by client`)).rows;
    assert.deepEqual(rows.map((r) => r.user_id), [null, '555']);
    assert.equal(rows[0].message, 'Неверный ключ', 'текст сохранён');
  });

  await db.end();
} catch (error) {
  results.push(['FAIL', 'подготовка базы', error]);
} finally {
  try { await pg.stop(); } catch (_) {}
  fs.rmSync(dir, { recursive: true, force: true });
}

let failed = 0;
for (const [status, name, error] of results) {
  console.log(`${status === 'ok' ? 'ok  ' : 'FAIL'} ${name}${error ? '\n     ' + (error.message || error) : ''}`);
  if (status !== 'ok') failed++;
}
console.log(failed ? `\n${failed} проверок не прошли` : `\nВсе ${results.length} проверок прошли`);
process.exitCode = failed ? 1 : 0;
