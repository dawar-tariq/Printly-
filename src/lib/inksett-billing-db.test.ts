import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { it, expect, beforeEach, beforeAll, afterAll } from 'vitest';

// Run the actual role guards, review, grants, version checks and shop identity update on fictional data.
let db: PGlite;
const admin = randomUUID(),
  owner = randomUUID(),
  shop = randomUUID(),
  other = randomUUID(),
  delegate = randomUUID(),
  bill = randomUUID();
const sql = (name: string) =>
  readFileSync(
    `supabase/${['devices', 'mail', 'billing'].includes(name) ? 'printly_pay_opt_in' : 'migrations'}/${name}.sql`,
    'utf8',
  );
const setGrant = (actor = admin, user = delegate, email = 'billing@example.test', enabled = true) =>
  db.query('select inksett_set_billing($1,$2,$3,$4) as ok', [actor, user, enabled, email]);
const access = async () => (await db.query('select inksett_can_bill($1) as ok', [delegate])).rows[0];
const edit = (actor = delegate, version = 0) =>
  db.query('select update_subscription_plan($1,$2,$3) as plan', [
    version,
    JSON.stringify({ upi_id: 'platform@demo', payee_name: 'Printly', monthly_paise: 10950 }),
    actor,
  ]);
const review = (id = bill, actor = delegate, action = 'approve') =>
  db.query('select review_subscription_purchase($1,$2,$3,$4) as payment', [
    id,
    actor,
    action,
    'Checked manually',
  ]);
const receive = (actor = owner, upi_id = 'store@demo') =>
  db.query('select inksett_update_receiver($1,$2,$3,null) as shop', [
    shop,
    actor,
    JSON.stringify({ upi_id }),
  ]);
beforeAll(async () => {
  db = new PGlite();
  const base = readFileSync('src/lib/subscriptions-db.test.ts', 'utf8')
    .split('const schema = `')[1]
    .split('`;')[0];
  await db.exec(base);
  await db.exec(`create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,banned_until timestamptz,deleted_at timestamptz);
 create domain public.shop_kyc_status as text;
 create domain public.shop_status as text;
 alter table public.shops add column address text,add column gstin text,add column phone text,add column city text,add column kyc_status text,add column updated_at timestamptz;
 alter table public.orders add column created_at timestamptz not null default now()`);
  const identity = sql('0007_shop_identity_and_name_proof');
  const extract = (name: string) => {
    const pos = identity.indexOf(`create or replace function public.${name}(`);
    return identity.slice(pos, identity.indexOf('$$;', pos) + 3);
  };
  await db.exec(extract('normalized_shop_name') + extract('update_shop_identity'));
  for (const name of [
    '0010_order_draft_safeguards',
    '0011_subscriptions',
    '0017_subscription_offers',
    '0020_upi_duplicate_warning',
    'devices',
    'mail',
    'billing',
  ])
    await db.exec(sql(name));
}, 30000);
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await db.exec(`truncate table auth.users, profiles,shop_staff,inksett_billing_audit cascade;
 insert into public.subscription_plan(id) values(true);
 insert into profiles(id,role) values('${admin}','admin'),('${owner}','shop_staff'),('${delegate}','customer');
 insert into auth.users(id,email,email_confirmed_at) values('${delegate}','billing@example.test',now()),('${owner}','owner@example.test',now());
 insert into shops(id,owner_id,name,upi_id) values('${shop}','${owner}','Synthetic','old@demo'),('${other}','${owner}','Second','other@demo');
 insert into shop_staff(shop_id,user_id) values('${shop}','${owner}');
 insert into subscription_purchases(id,shop_id,requested_by,term,amount_paise,upi_id,payee_name,status,utr,submitted_at) values
 ('${bill}','${shop}','${owner}','monthly',5000,'old@demo','Test','submitted','322233334444',now());`);
});
it('blocks direct browser reads and RPCs, including a forged full-admin UUID', async () => {
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    try {
      for (const table of ['inksett_billing_access', 'inksett_billing_audit'])
        await expect(db.query(`select * from ${table}`)).rejects.toThrow(/permission denied/);
      for (const call of [
        () => setGrant(),
        access,
        () => review(bill, admin),
        () => edit(admin),
        () => receive(),
      ])
        await expect(call()).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec('reset role');
    }
  }
  await db.exec('set role service_role');
  try {
    await expect(db.exec('delete from inksett_billing_access')).rejects.toThrow(/permission denied/);
    await setGrant();
    expect(await access()).toEqual({ ok: true });
    expect((await db.query('select event from inksett_billing_audit')).rows).toEqual([{ event: 'granted' }]);
  } finally {
    await db.exec('reset role');
  }
});
it('does not confer administrator rights and rechecks identity and affiliations', async () => {
  await expect(setGrant(owner)).rejects.toThrow(/ADMIN_REQUIRED/);
  await expect(setGrant(admin, owner, 'owner@example.test')).rejects.toThrow(/BILLING_NOT_ELIGIBLE/);
  await expect(setGrant(admin, delegate, 'wrong@example.test')).rejects.toThrow(/BILLING_NOT_ELIGIBLE/);
  await expect(setGrant(admin, admin)).rejects.toThrow(/ADMIN_REQUIRED/);
  await db.exec(`update auth.users set email_confirmed_at=null where id='${delegate}'`);
  await expect(setGrant()).rejects.toThrow(/BILLING_NOT_ELIGIBLE/);
  await db.exec(`update auth.users set email_confirmed_at=now() where id='${delegate}'`);
  await setGrant();
  await expect(setGrant()).rejects.toThrow(/BILLING_CHANGED/);
  await db.exec(`select set_config('request.jwt.claim.sub','${delegate}',false)`);
  expect((await db.query('select is_admin() as full_admin')).rows[0]).toEqual({ full_admin: false });
  await expect(
    db.query('select set_shop_permanent_subscription($1,$2,true,$3)', [shop, delegate, 'not allowed']),
  ).rejects.toThrow(/ADMIN_REQUIRED/);
  for (const change of [
    "email='changed@example.test'",
    "banned_until=now()+interval '1 day'",
    'deleted_at=now()',
  ]) {
    await db.exec(`update auth.users set ${change} where id='${delegate}'`);
    expect(await access()).toEqual({ ok: false });
    await db.exec(
      `update auth.users set email='billing@example.test',banned_until=null,deleted_at=null where id='${delegate}'`,
    );
  }
  await db.exec(`insert into shop_staff(shop_id,user_id) values('${shop}','${delegate}')`);
  expect(await access()).toEqual({ ok: false });
  await expect(edit()).rejects.toThrow(/ADMIN_REQUIRED/);
  await db.exec(
    `delete from shop_staff where user_id='${delegate}'; update shops set owner_id='${delegate}' where id='${other}'`,
  );
  expect(await access()).toEqual({ ok: false });
});
it('preserves old requests, commits once, rejects normalised duplicate credits and revokes changes', async () => {
  await expect(edit()).rejects.toThrow(/ADMIN_REQUIRED/);
  await expect(review()).rejects.toThrow(/ADMIN_REQUIRED/);
  await setGrant();
  await edit();
  await expect(edit()).rejects.toThrow(/SETTINGS_CHANGED/);
  await review();
  await review(bill, admin);
  expect(
    (
      await db.query(
        `select status,amount_paise,upi_id,reviewed_by from subscription_purchases where id='${bill}'`,
      )
    ).rows[0],
  ).toEqual({ status: 'approved', amount_paise: 5000, upi_id: 'old@demo', reviewed_by: delegate });
  expect((await db.query('select term from shop_subscriptions')).rows).toEqual([{ term: 'monthly' }]);
  expect((await db.query('select event from subscription_events')).rows).toEqual([
    { event: 'payment_approved' },
  ]);
  const dupe = randomUUID();
  await db.exec(
    `insert into subscription_purchases(id,shop_id,requested_by,term,amount_paise,upi_id,payee_name,status,utr,submitted_at) values ('${dupe}','${other}','${owner}','monthly',5000,'old@demo','Test','submitted','3222-33334444',now())`,
  );
  await expect(review(dupe)).rejects.toThrow(/DUPLICATE_REFERENCE/);
  await review(dupe, delegate, 'reject');
  await setGrant(admin, delegate, '', false);
  expect(await access()).toEqual({ ok: false });
  await expect(edit(delegate, 1)).rejects.toThrow(/ADMIN_REQUIRED/);
  await expect(review()).rejects.toThrow(/ADMIN_REQUIRED/);
  expect((await db.query('select event from inksett_billing_audit order by created_at')).rows).toEqual([
    { event: 'granted' },
    { event: 'plan_changed' },
    { event: 'revoked' },
  ]);
  await edit(admin, 1);
});
it('rejects self-review and enforces the owner inside the shop receiver write', async () => {
  await setGrant();
  await db.exec(`update subscription_purchases set requested_by='${delegate}' where id='${bill}'`);
  await expect(review()).rejects.toThrow(/ADMIN_REQUIRED/);
  await expect(review(bill, delegate, 'reject')).rejects.toThrow(/ADMIN_REQUIRED/);
  for (const actor of [admin, delegate]) await expect(receive(actor)).rejects.toThrow(/OWNER_REQUIRED/);
  await expect(receive(owner, 'invalid')).rejects.toThrow(/INVALID_UPI/);
  await receive();
  expect((await db.query(`select upi_id from shops where id='${shop}'`)).rows).toEqual([
    { upi_id: 'store@demo' },
  ]);
  await db.exec(`delete from shop_staff where user_id='${owner}'`);
  await expect(receive()).rejects.toThrow(/OWNER_REQUIRED/);
});
