import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { it, expect, beforeAll, afterAll } from 'vitest';
// Load Printly’s established fixture and the actual decision functions. No remote service or user data.
let db: PGlite;
const admin = randomUUID(),
  owner = randomUUID(),
  shop = randomUUID(),
  order = randomUUID(),
  purchase = randomUUID();
const shopKey = randomUUID(),
  adminKey = randomUUID(),
  inactiveKey = randomUUID(),
  other = randomUUID();
const stmt = (
  key = shopKey,
  id = order,
  amount = 4800,
  vpa = 'test@dummy',
  ref = '122233334444',
  attest = true,
) =>
  db.query('select public.inksett_approve($1,$2,$3,$4,$5,$6) as result', [key, id, amount, vpa, ref, attest]);
beforeAll(async () => {
  db = new PGlite();
  const text = readFileSync('src/lib/subscriptions-db.test.ts', 'utf8');
  const fixture = text.split('const schema = `')[1].split('`;')[0];
  await db.exec(fixture);
  await db.exec('alter table public.orders add column created_at timestamptz not null default now()');
  for (const m of [
    '0010_order_draft_safeguards',
    '0011_subscriptions',
    '0017_subscription_offers',
    '0020_upi_duplicate_warning',
    'devices',
    'mail',
  ])
    await db.exec(
      readFileSync(
        `supabase/${['devices', 'mail', 'billing'].includes(m) ? 'printly_pay_opt_in' : 'migrations'}/${m}.sql`,
        'utf8',
      ),
    );
  await db.exec(`insert into profiles(id,role) values ('${admin}','admin'),('${owner}','shop_staff');
    insert into shops(id,owner_id,name,upi_id) values ('${shop}','${owner}','Synthetic','test@dummy'),('${other}','${owner}','B','b@dummy');
    insert into shop_staff(shop_id,user_id) values ('${shop}','${owner}');
    insert into inksett_devices(id,account,actor_id,shop_id,phone_key,expires,can_confirm) values
      ('${shopKey}','shop:${shop}','${owner}','${shop}','key',now()+interval '1 hour',true),
      ('${adminKey}','admin:${admin}','${admin}',null,'key',now()+interval '1 hour',true),
      ('${inactiveKey}','shop:${other}','${owner}','${other}','key',now()-interval '1 hour',true);
    insert into orders(id,shop_id,total_paise,payment_method,payment_status,utr) values ('${order}','${shop}',4800,'upi','submitted','122233334444');
    insert into payments(order_id,amount_paise,status,provider,utr,raw) values ('${order}',4800,'submitted','upi','122233334444','{"checkout_upi_id":"test@dummy"}');
    insert into subscription_purchases(id,shop_id,requested_by,term,amount_paise,upi_id,payee_name,status,utr,submitted_at) values
      ('${purchase}','${shop}','${owner}','monthly',5000,'sub@dummy','Test','submitted','322233334444',now());`);
}, 30000);
afterAll(async () => {
  await db.close();
});
it('prevents direct browser access to pairing tables and approval RPC', async () => {
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    try {
      await expect(stmt()).rejects.toThrow(/permission denied/i);
      await expect(db.query('select * from inksett_devices')).rejects.toThrow(/permission denied/i);
      await expect(db.query('select * from inksett_mail')).rejects.toThrow(/permission denied/i);
      await expect(db.query(`select inksett_mail_conflicts(null,'[]'::jsonb)`)).rejects.toThrow(
        /permission denied/i,
      );
    } finally {
      await db.exec('reset role');
    }
  }
});
it('limits inboxes to one receiving account per mailbox and erases bindings on VPA, owner or membership changes', async () => {
  const put = async (id: string, tag: string) =>
    db.query(
      `insert into inksett_mail(account,actor_id,shop_id,version,sealed,mailbox_tag) values ($1,$2,$3,$4,$5,$6)`,
      [
        id ? 'shop:' + id : 'admin:' + admin,
        id ? owner : admin,
        id || null,
        randomUUID(),
        's'.repeat(78),
        tag.repeat(64),
      ],
    );
  const count = async () => (await db.query('select * from inksett_mail')).rows.length;
  await db.exec('set role service_role');
  try {
    await put(shop, 'a');
    expect(await count()).toBe(1);
  } finally {
    await db.exec('reset role');
  }
  await expect(put('', 'a')).rejects.toThrow(/duplicate key/i);
  await put('', 'b');
  await db.exec(`update shops set name='Updated' where id='${shop}'`);
  expect(await count()).toBe(2);
  await db.exec(`update shops set upi_id='new@dummy' where id='${shop}'`);
  expect(await count()).toBe(1);
  await db.exec(`update subscription_plan set upi_id='sub@dummy' where id=true`);
  expect(await count()).toBe(0);
  await db.exec(`update shops set upi_id='test@dummy' where id='${shop}'`);
  await put(shop, 'a');
  await db.exec(`delete from shop_staff where shop_id='${shop}' and user_id='${owner}'`);
  expect(await count()).toBe(0);
  await db.exec(`insert into shop_staff(shop_id,user_id) values ('${shop}','${owner}')`);
  await put(other, 'a');
  await db.exec(`update shops set owner_id='${admin}' where id='${other}'`);
  expect(await count()).toBe(0);
  await db.exec(`update shops set owner_id='${owner}' where id='${other}'`);
});
const conflicts = async (id: string, ref: string, account: string | null = shop) =>
  (
    await db.query('select inksett_mail_conflicts($1,$2::jsonb) as ids', [
      account,
      JSON.stringify([{ id, ref }]),
    ])
  ).rows[0];
it('suppresses duplicate or changed Gmail matches while leaving the report untouched', async () => {
  expect(await conflicts(order, '122233334444')).toEqual({ ids: [] });
  expect(await conflicts(order, '122233334445')).toEqual({ ids: [order] });
  expect(await conflicts(order, '122233334444', other)).toEqual({ ids: [order] });
  expect(await conflicts(purchase, '322233334444', null)).toEqual({ ids: [] });
  const duplicate = randomUUID();
  await db.exec(
    `insert into orders(id,shop_id,total_paise,payment_method,payment_status,utr) values ('${duplicate}','${shop}',4800,'upi','submitted','1222-3333 4444')`,
  );
  expect(await conflicts(order, '122233334444')).toEqual({ ids: [order] });
  await db.exec(
    `update orders set shop_id='${other}',payment_status='confirmed',utr='322233334444' where id='${duplicate}'`,
  );
  expect(await conflicts(purchase, '322233334444', null)).toEqual({ ids: [purchase] });
  await db.exec(`delete from orders where id='${duplicate}'`);
});
it('blocks expired, wrong role, amount, reference, missing attestation and wrong recipient', async () => {
  for (const args of [
    [inactiveKey],
    [adminKey],
    [shopKey, purchase, 5000, 'sub@dummy', '322233334444'],
    [shopKey, order, 4900],
    [shopKey, order, 4800, 'other@dummy'],
    [shopKey, order, 4800, 'test@dummy', '222233334444'],
    [shopKey, order, 4800, 'test@dummy', '122233334444', false],
  ] as Parameters<typeof stmt>[])
    await expect(stmt(...args)).rejects.toThrow(/INKSETT/);
});
it('refuses read-only keys, mismatched ledger rows and duplicate bank references', async () => {
  await db.exec(`update inksett_devices set can_confirm=false where id='${shopKey}'`);
  await expect(stmt()).rejects.toThrow(/INKSETT/);
  await db.exec(`update inksett_devices set can_confirm=true where id='${shopKey}';
    update payments set amount_paise=5000 where order_id='${order}'`);
  await expect(stmt()).rejects.toThrow(/INKSETT/);
  const duplicate = randomUUID();
  await db.exec(`update payments set amount_paise=4800 where order_id='${order}';
    insert into orders(id,shop_id,total_paise,payment_method,payment_status,utr) values
      ('${duplicate}','${shop}',4800,'upi','submitted','1222-3333-4444')`);
  await expect(stmt()).rejects.toThrow(/INKSETT_REVIEW_REQUIRED/);
  await db.exec(`delete from orders where id='${duplicate}'`);
});
it('queues the exact matched shop order once and grants only the matching subscription via admin', async () => {
  expect((await stmt()).rows[0]).toEqual({ result: true });
  await expect(stmt()).rejects.toThrow(/INKSETT/);
  expect((await db.query(`select status,payment_status from orders where id='${order}'`)).rows[0]).toEqual({
    status: 'queued',
    payment_status: 'confirmed',
  });
  const args = [adminKey, purchase, 5000, 'sub@dummy', '322233334444'] as const;
  expect((await stmt(...args)).rows[0]).toEqual({ result: true });
  await expect(stmt(...args)).rejects.toThrow(/INKSETT/);
  expect(
    (await db.query(`select status from subscription_purchases where id='${purchase}'`)).rows[0],
  ).toEqual({
    status: 'approved',
  });
  expect((await db.query(`select term from shop_subscriptions where shop_id='${shop}'`)).rows[0]).toEqual({
    term: 'monthly',
  });
});
