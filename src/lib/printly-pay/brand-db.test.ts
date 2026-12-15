import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, afterAll, expect, it } from 'vitest';
// The optional label migration must work without the optional billing, device and Gmail tables.
let db: PGlite;
const admin = randomUUID(),
  other = randomUUID();
const update = (actor = admin, version = 0, name = 'Studio Pay') =>
  db.query('select public.printly_pay_set_brand($1,$2,$3) as version', [actor, version, name]);
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create role service_role;
 create table public.profiles(id uuid primary key,role text not null);
 insert into public.profiles values ('${admin}','admin'),('${other}','customer');`);
  await db.exec(readFileSync('supabase/printly_pay_opt_in/brand.sql', 'utf8'));
}, 30000);
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await db.exec(
    `reset role;truncate printly_pay_brand_audit;update printly_pay_brand set display_name='Printly Pay',version=0;update profiles set role='admin' where id='${admin}';`,
  );
});
it('denies both browser roles access to the tables and admin routine, even with a known ID', async () => {
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    await expect(update()).rejects.toThrow(/permission denied/i);
    await expect(db.query('select * from public.printly_pay_brand')).rejects.toThrow(/permission denied/i);
    await expect(db.query('select * from public.printly_pay_brand_audit')).rejects.toThrow(
      /permission denied/i,
    );
    await db.exec('reset role');
  }
});
it('prevents unaudited server writes and checks roles again at write time', async () => {
  await db.exec('set role service_role');
  await expect(db.exec("update printly_pay_brand set display_name='No'")).rejects.toThrow(
    /permission denied/i,
  );
  await expect(update(other)).rejects.toThrow('PG_ADMIN_REQUIRED');
  await db.exec(`reset role;update profiles set role='customer' where id='${admin}';set role service_role`);
  await expect(update()).rejects.toThrow('PG_ADMIN_REQUIRED');
  expect((await db.query('select display_name,version from printly_pay_brand')).rows).toEqual([
    { display_name: 'Printly Pay', version: 0 },
  ]);
});
it('keeps one label and one audit event on a stale edit', async () => {
  await db.exec('set role service_role');
  expect((await update()).rows).toEqual([{ version: 1 }]);
  await expect(update(admin, 0, 'Conflict')).rejects.toThrow('PG_BRAND_STALE');
  await db.exec('reset role');
  expect((await db.query('select display_name,version from printly_pay_brand')).rows).toEqual([
    { display_name: 'Studio Pay', version: 1 },
  ]);
  expect(
    (await db.query('select actor_id,old_name,new_name,version from printly_pay_brand_audit')).rows,
  ).toEqual([{ actor_id: admin, old_name: 'Printly Pay', new_name: 'Studio Pay', version: 1 }]);
  await expect(
    db.exec("insert into printly_pay_brand(singleton,display_name) values(false,'Bad')"),
  ).rejects.toThrow(/check constraint/i);
});
it('rejects misleading payment addresses and markup atomically', async () => {
  for (const name of ['label@bank', '<invalid>', '\u202eText', 'upi://pay', 'A'.repeat(37)])
    await expect(update(admin, 0, name)).rejects.toThrow(/check constraint/i);
  expect((await db.query('select * from printly_pay_brand_audit')).rows).toHaveLength(0);
  expect((await update(admin, 0, 'कागज़ Pay')).rows).toEqual([{ version: 1 }]);
});
