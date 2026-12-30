import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Executes the actual QA migration, not a reimplementation of its maths.
const schema = `
create role anon; create role authenticated; create role service_role;
create table public.profiles(id uuid primary key,role text not null);
create table public.shops(id uuid primary key);
create table public.program_affiliates(user_id uuid primary key, status text not null default 'active');
create table public.program_affiliate_attributions(shop_id uuid primary key references public.shops(id),affiliate_user_id uuid not null references public.program_affiliates(user_id));
create table public.subscription_purchases(id uuid primary key,shop_id uuid not null references public.shops(id),status text not null,amount_paise integer not null);
`;
const admin='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const user='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const shop='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const purchase='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const renewal='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const request='11111111-1111-4111-8111-111111111111';
let db:PGlite;
const query = (sql:string, params:unknown[]=[]) => db.query<Record<string,unknown>>(sql,params);
const payout = (actor=admin, amount=3000, key=request, ref='BANK-12345') => query('select public.program_record_affiliate_payout($1,$2,$3,$4,$5,$6,$7) as result',[actor,user,amount,'bank',ref,'',key]);

beforeEach(async () => {
  db=new PGlite(); await db.exec(schema);
  await db.exec(readFileSync('supabase/migrations/0039_affiliate_commission_qa.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/0040_affiliate_guard_scope_qa.sql','utf8'));
  await query('insert into public.profiles values ($1,$2),($3,$4)',[admin,'admin',user,'customer']);
  await query('insert into public.shops values ($1)',[shop]);
  await query('insert into public.program_affiliates(user_id) values ($1)',[user]);
  await query('insert into public.program_affiliate_attributions values ($1,$2)',[shop,user]);
});
afterEach(async () => { await db.close(); });
describe('affiliate commission and payout database foundation', () => {
  it('records exactly 30% of each approved payment including renewals and zero-cost approvals', async () => {
    await query('insert into public.subscription_purchases values($1,$2,$3,$4)',[purchase,shop,'submitted',10001]);
    expect((await query('select * from public.program_affiliate_commissions')).rows).toHaveLength(0);
    await query("update public.subscription_purchases set status='approved' where id=$1",[purchase]);
    await query("update public.subscription_purchases set status='approved' where id=$1",[purchase]);
    await query('insert into public.subscription_purchases values($1,$2,$3,$4)',[renewal,shop,'approved',0]);
    const rows=(await query('select payment_paise,commission_paise from public.program_affiliate_commissions order by payment_paise')).rows;
    expect(rows.map(r=>[Number(r.payment_paise),Number(r.commission_paise)])).toEqual([[0,0],[10001,3000]]);
    await expect(query('update public.subscription_purchases set amount_paise=500 where id=$1',[purchase])).rejects.toThrow(/APPROVED_PURCHASE_IMMUTABLE/);
    await expect(query("update public.subscription_purchases set status='rejected' where id=$1",[purchase])).rejects.toThrow(/APPROVED_PURCHASE_IMMUTABLE/);
  });
  it('records manual payouts idempotently and rejects excess or unauthorized payments', async () => {
    await query('insert into public.subscription_purchases values($1,$2,$3,$4)',[purchase,shop,'approved',10000]);
    await expect(payout(user)).rejects.toThrow(/ADMIN_REQUIRED/);
    await expect(payout(admin,3001)).rejects.toThrow(/INSUFFICIENT_COMMISSION_BALANCE/);
    const first=(await payout()).rows[0].result; const retry=(await payout()).rows[0].result;
    expect(first).toEqual(retry);
    await expect(payout(admin,1,request)).rejects.toThrow(/PAYOUT_REQUEST_CONFLICT/);
    await expect(payout(admin,1,'22222222-2222-4222-8222-222222222222','BANK-67890')).rejects.toThrow(/INSUFFICIENT_COMMISSION_BALANCE/);
    expect((await query('select * from public.program_affiliate_payouts')).rows).toHaveLength(1);
  });
  it('does not apply the ledger guard to an unrelated approved purchase', async () => {
    const otherShop='ffffffff-ffff-4fff-8fff-ffffffffffff';
    await query('insert into public.shops values ($1)',[otherShop]);
    await query('insert into public.subscription_purchases values($1,$2,$3,$4)',[purchase,otherShop,'approved',10000]);
    await query('update public.subscription_purchases set amount_paise=9999 where id=$1',[purchase]);
    expect((await query('select * from public.program_affiliate_commissions')).rows).toHaveLength(0);
  });
  it('denies client access and prevents service-role direct ledger writes', async () => {
    const r=(await query("select has_table_privilege('authenticated','public.program_affiliate_commissions','SELECT') as client_read, has_table_privilege('service_role','public.program_affiliate_payouts','INSERT') as direct_write, has_function_privilege('authenticated','public.program_record_affiliate_payout(uuid,uuid,bigint,text,text,text,uuid)','EXECUTE') as client_rpc")).rows[0];
    expect(r).toEqual({client_read:false,direct_write:false,client_rpc:false});
  });
});
