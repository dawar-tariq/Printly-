import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterEach,beforeEach,describe,expect,it } from 'vitest';
const ref='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const schema=`
create role anon; create role authenticated; create role service_role; create schema auth;
create table auth.users(id uuid primary key,last_sign_in_at timestamptz);
create table public.profiles(id uuid primary key,role text,email text);
create table public.program_affiliate_commissions(affiliate_user_id uuid,commission_paise bigint,recorded_at timestamptz);
create table public.shops(id uuid primary key,owner_id uuid not null,kyc_status text not null);
create table public.program_owner_codes(shop_id uuid primary key references public.shops(id));
create table public.program_owner_attributions(shop_id uuid primary key references public.shops(id),referring_shop_id uuid not null references public.program_owner_codes(shop_id));
create table public.shop_subscriptions(shop_id uuid primary key references public.shops(id),term text,started_at timestamptz,expires_at timestamptz,is_permanent boolean not null default false,updated_at timestamptz);
create table public.subscription_purchases(id uuid primary key,shop_id uuid not null references public.shops(id),status text not null,amount_paise int not null);
`;
let db:PGlite;
const q=(sql:string,params:unknown[]=[])=>db.query<Record<string,unknown>>(sql,params);
async function addReferral(loggedIn=true,approved=true) {
  const r=(await q('select gen_random_uuid() as shop,gen_random_uuid() as owner')).rows[0];
  await q('insert into auth.users values($1,case when $2 then now() else null end)',[r.owner,loggedIn]);
  await q('insert into public.shops values($1,$2,$3)',[r.shop,r.owner,approved?'approved':'pending']);
  await q('insert into public.program_owner_attributions values($1,$2)',[r.shop,ref]);
  return r;
}
const reconcile=()=>q('select public.program_reconcile_owner_referrer($1) as result',[ref]);
beforeEach(async()=>{db=new PGlite();await db.exec(schema);await q("insert into public.shops values($1,gen_random_uuid(),'approved')",[ref]);await q('insert into public.program_owner_codes values($1)',[ref]);await db.exec(readFileSync('supabase/migrations/0042_owner_rewards_qa.sql','utf8'));await db.exec(readFileSync('supabase/migrations/0043_program_monthly_report_qa.sql','utf8'));await db.exec(readFileSync('supabase/migrations/0045_owner_reconciliation_queue_qa.sql','utf8'));});
afterEach(async()=>db.close());
describe('owner referral reward database prototype',()=>{
  it('qualifies only approved shops whose owner signed in, irrespective of event order',async()=>{
    const a=await addReferral(false,true); const b=await addReferral(true,false);
    expect(((await reconcile()).rows[0].result as {qualified_shops:number}).qualified_shops).toBe(0);
    await q('update auth.users set last_sign_in_at=now() where id=$1',[a.owner]);
    await q("update public.shops set kyc_status='approved' where id=$1",[b.shop]);
    expect(((await reconcile()).rows[0].result as {qualified_shops:number}).qualified_shops).toBe(2);
    await q("update public.shops set kyc_status='rejected' where id=$1",[b.shop]);
    expect(((await reconcile()).rows[0].result as {qualified_shops:number}).qualified_shops).toBe(2);
  });
  it('grants milestones once, retroactively books 10%, and retains zero-cost first approval',async()=>{
    const shops=[]; for(let i=0;i<20;i++) shops.push(await addReferral());
    const first='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', renewal='cccccccc-cccc-4ccc-8ccc-cccccccccccc', paid='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    await q("insert into public.subscription_purchases values($1,$2,'approved',0)",[first,shops[0].shop]);
    await q("insert into public.subscription_purchases values($1,$2,'approved',10000)",[renewal,shops[0].shop]);
    await q("insert into public.subscription_purchases values($1,$2,'submitted',10001)",[paid,shops[1].shop]);
    await q("update public.subscription_purchases set status='approved' where id=$1",[paid]);
    await reconcile(); await reconcile();
    const grants=(await q('select milestone,months from public.program_owner_milestone_grants order by milestone')).rows;
    expect(grants).toEqual([{milestone:10,months:6},{milestone:20,months:6}]);
    const commissions=(await q('select payment_paise,commission_paise from public.program_owner_commissions order by payment_paise')).rows;
    expect(commissions.map(r=>[Number(r.payment_paise),Number(r.commission_paise)])).toEqual([[0,0],[10001,1000]]);
    expect((await q('select purchase_id from public.program_owner_first_approvals where shop_id=$1',[shops[0].shop])).rows[0].purchase_id).toBe(first);
    await expect(q('update public.subscription_purchases set amount_paise=10 where id=$1',[first])).rejects.toThrow(/OWNER_FIRST_APPROVAL_IMMUTABLE/);
  });
  it('reaches 10, 15 and 20 separately and books later first payments on reconciliation',async()=>{
    const referrals=[]; for(let i=0;i<9;i++) referrals.push(await addReferral());
    const paid='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    await q("insert into public.subscription_purchases values($1,$2,'approved',20000)",[paid,referrals[0].shop]);
    await reconcile(); expect((await q('select * from public.program_owner_milestone_grants')).rows).toHaveLength(0);
    referrals.push(await addReferral()); await reconcile();
    expect((await q('select milestone from public.program_owner_milestone_grants')).rows).toEqual([{milestone:10}]);
    expect((await q('select * from public.program_owner_commissions')).rows).toHaveLength(0);
    for(let i=0;i<5;i++) referrals.push(await addReferral()); await reconcile();
    expect(Number((await q('select commission_paise from public.program_owner_commissions where purchase_id=$1',[paid])).rows[0].commission_paise)).toBe(2000);
    const later='ffffffff-ffff-4fff-8fff-ffffffffffff';
    await q("insert into public.subscription_purchases values($1,$2,'approved',5000)",[later,referrals[14].shop]);
    await reconcile(); expect((await q('select * from public.program_owner_commissions')).rows).toHaveLength(2);
    for(let i=0;i<5;i++) await addReferral(); await reconcile();
    expect((await q('select milestone from public.program_owner_milestone_grants order by milestone')).rows).toEqual([{milestone:10},{milestone:20}]);
  });
  it('never grants a milestone twice and preserves permanent status',async()=>{
    await q("insert into public.shop_subscriptions(shop_id,term,started_at,expires_at,is_permanent,updated_at) values($1,'yearly',now(),now()+interval '1 year',true,now())",[ref]);
    for(let i=0;i<10;i++) await addReferral();
    await reconcile(); const before=(await q('select expires_at,is_permanent from public.shop_subscriptions where shop_id=$1',[ref])).rows[0];
    await reconcile(); expect((await q('select expires_at,is_permanent from public.shop_subscriptions where shop_id=$1',[ref])).rows[0]).toEqual(before); expect(before.is_permanent).toBe(true);
  });
  it('reports manual-payment earnings using Indian month boundaries and enforces admin access',async()=>{
    const admin='11111111-1111-4111-8111-111111111111', affiliate='22222222-2222-4222-8222-222222222222';
    await q('insert into public.profiles values($1,$2,$3),($4,$5,$6)',[admin,'admin','admin@example.test',affiliate,'customer','affiliate@example.test']);
    await q("insert into public.program_affiliate_commissions values($1,1234,'2026-01-31 18:29:59+00'),($1,2000,'2026-01-31 18:30:00+00')",[affiliate]);
    await expect(q("select public.program_monthly_earnings($1,'2026-02-01',0)",[affiliate])).rejects.toThrow(/ADMIN_REQUIRED/);
    await expect(q("select public.program_monthly_earnings($1,'2026-02-02',0)",[admin])).rejects.toThrow(/INVALID_REPORT_PERIOD/);
    const result=(await q("select public.program_monthly_earnings($1,'2026-02-01',0) as result",[admin])).rows[0].result as {records:Array<{earned_paise:number,recipient_id:string}>};
    expect(result.records).toHaveLength(1); expect(Number(result.records[0].earned_paise)).toBe(2000); expect(result.records[0].recipient_id).toBe(affiliate);
  });
  it('processes owner rewards in bounded, rotating batches without duplicate grants',async()=>{
    const other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    await q("insert into public.shops values($1,gen_random_uuid(),'approved')",[other]);
    await q('insert into public.program_owner_codes values($1)',[other]);
    for(let i=0;i<10;i++) await addReferral();
    const first=(await q('select public.program_reconcile_owner_batch(1) as result')).rows[0].result as {succeeded:number,failed:number};
    expect(first).toEqual({succeeded:1,failed:0});
    expect((await q('select milestone from public.program_owner_milestone_grants')).rows).toEqual([{milestone:10}]);
    const next=(await q('select public.program_reconcile_owner_batch(1) as result')).rows[0].result as {succeeded:number}; expect(next.succeeded).toBe(1);
    expect(Number((await q('select count(*) as count from public.program_owner_reconcile_queue where last_succeeded_at is not null')).rows[0].count)).toBe(2);
    await q('select public.program_reconcile_owner_batch(2)');
    expect((await q('select milestone from public.program_owner_milestone_grants')).rows).toHaveLength(1);
    await expect(q('select public.program_reconcile_owner_batch(51)')).rejects.toThrow(/INVALID_BATCH_SIZE/);
    const privileges=(await q("select has_function_privilege('authenticated','public.program_reconcile_owner_batch(integer)','execute') as can_run,has_table_privilege('authenticated','public.program_owner_reconcile_queue','select') as can_read")).rows[0]; expect(privileges).toEqual({can_run:false,can_read:false});
  });
  it('isolates a failed referrer and retries after the cause is repaired',async()=>{
    const other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    await q("insert into public.shops values($1,gen_random_uuid(),'approved')",[other]); await q('insert into public.program_owner_codes values($1)',[other]);
    await db.exec(`create function public.fail_one() returns trigger language plpgsql as $$ begin if new.referring_shop_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' then raise exception 'simulated' using errcode='P0001'; end if; return new; end $$; create trigger fail_one before insert on public.program_owner_qualifications for each row execute function public.fail_one();`);
    await addReferral();
    expect((await q('select public.program_reconcile_owner_batch(2) as result')).rows[0].result).toEqual({succeeded:1,failed:1});
    expect((await q('select last_error_code from public.program_owner_reconcile_queue where referring_shop_id=$1',[ref])).rows[0].last_error_code).toBe('P0001');
    await db.exec('drop trigger fail_one on public.program_owner_qualifications');
    expect((await q('select public.program_reconcile_owner_batch(2) as result')).rows[0].result).toEqual({succeeded:2,failed:0});
    expect((await q('select last_error_code from public.program_owner_reconcile_queue where referring_shop_id=$1',[ref])).rows[0].last_error_code).toBeNull();
    expect((await q('select * from public.program_owner_qualifications')).rows).toHaveLength(1);
  });
  it('does not expose reconciliation or ledger data to ordinary clients',async()=>{
    const r=(await q("select has_function_privilege('authenticated','public.program_reconcile_owner_referrer(uuid)','execute') as rpc,has_table_privilege('authenticated','public.program_owner_commissions','select') as ledger")).rows[0];expect(r).toEqual({rpc:false,ledger:false});
  });
});
