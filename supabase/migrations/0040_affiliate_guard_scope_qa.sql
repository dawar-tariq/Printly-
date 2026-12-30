-- QA correction: only lock the financial fields of purchases actually booked
-- in the affiliate ledger. Unattributed historical/regular purchases remain
-- under the existing subscription system's rules.
create or replace function public.program_record_affiliate_commission() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_affiliate uuid;
begin
  if tg_op = 'UPDATE' and old.status = 'approved' then
    if exists(select 1 from public.program_affiliate_commissions where purchase_id=old.id) and
       (new.status is distinct from old.status or new.amount_paise is distinct from old.amount_paise or new.shop_id is distinct from old.shop_id) then
      raise exception 'APPROVED_PURCHASE_IMMUTABLE' using errcode='P0001';
    end if;
    return new;
  end if;
  if new.status <> 'approved' then return new; end if;
  select a.affiliate_user_id into v_affiliate from public.program_affiliate_attributions a where a.shop_id=new.shop_id;
  if v_affiliate is null then return new; end if;
  perform 1 from public.program_affiliates where user_id=v_affiliate for update;
  insert into public.program_affiliate_commissions(purchase_id,affiliate_user_id,shop_id,payment_paise,rate_bps,commission_paise)
    values(new.id,v_affiliate,new.shop_id,new.amount_paise,3000,(new.amount_paise::bigint*3000)/10000);
  return new;
end $$;
