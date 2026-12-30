-- ISOLATED QA ONLY. Admin-only, read-only inspection of a recipient's monthly
-- commission entries. No payment instructions are collected or returned.
create function public.program_recipient_monthly_detail(p_actor uuid,p_kind text,p_recipient uuid,p_referring_shop uuid,p_month date,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare v_start timestamptz; v_end timestamptz; v_entries jsonb; v_profile jsonb;
begin
  if not exists(select 1 from public.profiles where id=p_actor and role='admin') then raise exception 'ADMIN_REQUIRED' using errcode='P0001'; end if;
  if p_kind is null or p_kind not in ('affiliate','owner') or p_recipient is null or p_month is null or p_month<>date_trunc('month',p_month)::date or p_month<date '2020-01-01' or p_month>=date '2100-01-01' or p_offset is null or p_offset<0 or p_offset>100000 then raise exception 'INVALID_ARGUMENT' using errcode='P0001'; end if;
  if p_kind='affiliate' then
    if p_referring_shop is not null then raise exception 'INVALID_ARGUMENT' using errcode='P0001'; end if;
    select jsonb_build_object('email',p.email,'status',a.status,'code',a.referral_code,'referred_shops',(select count(*) from public.program_affiliate_attributions x where x.affiliate_user_id=a.user_id)) into v_profile from public.program_affiliates a join public.profiles p on p.id=a.user_id where a.user_id=p_recipient;
  else
    if p_referring_shop is null then raise exception 'INVALID_ARGUMENT' using errcode='P0001'; end if;
    select jsonb_build_object('email',p.email,'shop_name',s.name,'code',c.referral_code,'referred_shops',(select count(*) from public.program_owner_attributions x where x.referring_shop_id=s.id)) into v_profile from public.shops s join public.program_owner_codes c on c.shop_id=s.id join public.profiles p on p.id=s.owner_id where s.id=p_referring_shop and s.owner_id=p_recipient;
  end if;
  if v_profile is null then raise exception 'RECIPIENT_NOT_FOUND' using errcode='P0001'; end if;
  v_start:=p_month::timestamp at time zone 'Asia/Kolkata'; v_end:=(p_month+interval '1 month') at time zone 'Asia/Kolkata';
  if p_kind='affiliate' then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.recorded_at desc,x.purchase_id),'[]'::jsonb) into v_entries from (
      select c.purchase_id,s.name as shop_name,p.term,c.payment_paise,c.commission_paise,30 as rate_percent,c.recorded_at
      from public.program_affiliate_commissions c join public.shops s on s.id=c.shop_id join public.subscription_purchases p on p.id=c.purchase_id
      where c.affiliate_user_id=p_recipient and c.recorded_at>=v_start and c.recorded_at<v_end order by c.recorded_at desc,c.purchase_id limit 51 offset p_offset
    ) x;
  else
    select coalesce(jsonb_agg(to_jsonb(x) order by x.recorded_at desc,x.purchase_id),'[]'::jsonb) into v_entries from (
      select c.purchase_id,s.name as shop_name,p.term,c.payment_paise,c.commission_paise,10 as rate_percent,c.recorded_at
      from public.program_owner_commissions c join public.shops s on s.id=c.referred_shop_id join public.subscription_purchases p on p.id=c.purchase_id
      where c.referring_shop_id=p_referring_shop and c.recorded_at>=v_start and c.recorded_at<v_end order by c.recorded_at desc,c.purchase_id limit 51 offset p_offset
    ) x;
  end if;
  return jsonb_build_object('profile',v_profile,'entries',v_entries,'offset',p_offset);
end $$;
revoke all on function public.program_recipient_monthly_detail(uuid,text,uuid,uuid,date,integer) from public,anon,authenticated;
grant execute on function public.program_recipient_monthly_detail(uuid,text,uuid,uuid,date,integer) to service_role;
