-- QA ONLY. Read-only report for payouts made manually outside Printly; this
-- does not record or initiate payments. Earnings are grouped by recording time
-- in India time, so retroactive owner bonuses appear when unlocked/booked.
create function public.program_monthly_earnings(p_actor uuid,p_month date,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare v_start timestamptz; v_end timestamptz; v_rows jsonb;
begin
  if not exists(select 1 from public.profiles where id=p_actor and role='admin') then raise exception 'ADMIN_REQUIRED' using errcode='P0001'; end if;
  if p_month is null or p_month<>date_trunc('month',p_month)::date or p_month < date '2020-01-01' or p_month >= date '2100-01-01' or p_offset is null or p_offset<0 or p_offset>100000 then raise exception 'INVALID_REPORT_PERIOD' using errcode='P0001'; end if;
  v_start:=(p_month::timestamp at time zone 'Asia/Kolkata');
  v_end:=((p_month+interval '1 month') at time zone 'Asia/Kolkata');
  select coalesce(jsonb_agg(to_jsonb(x) order by x.kind,x.recipient_id),'[]'::jsonb) into v_rows from (
    select 'affiliate'::text as kind,a.affiliate_user_id as recipient_id,p.email as recipient_email,null::uuid as referring_shop_id,
      count(*) as earnings_count,sum(a.commission_paise) as earned_paise
    from public.program_affiliate_commissions a join public.profiles p on p.id=a.affiliate_user_id
    where a.recorded_at>=v_start and a.recorded_at<v_end
    group by a.affiliate_user_id,p.email
    union all
    select 'owner'::text,s.owner_id as recipient_id,p.email as recipient_email,c.referring_shop_id,
      count(*) as earnings_count,sum(c.commission_paise) as earned_paise
    from public.program_owner_commissions c join public.shops s on s.id=c.referring_shop_id join public.profiles p on p.id=s.owner_id
    where c.recorded_at>=v_start and c.recorded_at<v_end
    group by c.referring_shop_id,s.owner_id,p.email
    order by kind,recipient_id,referring_shop_id nulls first limit 101 offset p_offset
  ) x;
  return jsonb_build_object('month',p_month,'records',v_rows,'offset',p_offset);
end $$;
revoke all on function public.program_monthly_earnings(uuid,date,integer) from public,anon,authenticated;
grant execute on function public.program_monthly_earnings(uuid,date,integer) to service_role;
