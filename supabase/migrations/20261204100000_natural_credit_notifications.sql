create or replace function public.admin_record_transaction(
  p_admin_id uuid,
  p_customer_id uuid,
  p_amount numeric,
  p_direction text,
  p_description text,
  p_sender_name text,
  p_occurred_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_account_id uuid;
  v_balance numeric;
  v_new_balance numeric;
  v_tx_id uuid;
  v_currency_code text;
  v_sender text;
  v_notice_title text;
  v_notice_body text;
  v_amount_text text;
begin
  if not exists (select 1 from public.profiles where id = p_admin_id and role = 'admin') then
    raise exception 'Administrator access required';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then
    raise exception 'Enter a valid simulated amount';
  end if;
  if p_direction not in ('in', 'out') then
    raise exception 'Direction must be in or out';
  end if;
  if p_description is null or length(trim(p_description)) < 2 or length(p_description) > 160 then
    raise exception 'Enter a valid transaction description';
  end if;
  if p_occurred_at is null then raise exception 'Choose a valid transaction date and time'; end if;
  if p_sender_name is null or length(trim(p_sender_name)) < 2 or length(p_sender_name) > 100 then
    raise exception 'Enter a valid sender or source name'; 
  end if;

  select id, simulated_balance, currency_code
    into v_account_id, v_balance, v_currency_code
    from public.demo_accounts
    where user_id = p_customer_id
    for update;
  if v_account_id is null then raise exception 'Customer simulator account not found'; end if;

  v_new_balance := case when p_direction = 'in' then v_balance + p_amount else v_balance - p_amount end;
  if v_new_balance < 0 then raise exception 'This debit would make the simulated balance negative'; end if;

  v_sender := trim(p_sender_name);
  v_amount_text := to_char(p_amount, 'FM999,999,999,999,990.00') || ' ' || coalesce(nullif(v_currency_code, ''), 'currency');

  update public.demo_accounts set simulated_balance = v_new_balance where id = v_account_id;

  insert into public.demo_transactions(account_id, description, amount, direction, status, currency_code, sender_name, occurred_at)
    values (v_account_id, trim(p_description), p_amount, p_direction, 'Simulated', v_currency_code, v_sender, p_occurred_at)
    returning id into v_tx_id;

  insert into public.activity_logs(admin_id, action, target_user_id, details)
    values (p_admin_id, 'admin_transaction_recorded', p_customer_id,
      jsonb_build_object('amount', p_amount, 'direction', p_direction, 'sender_name', v_sender, 'transaction_id', v_tx_id, 'occurred_at', p_occurred_at, 'simulator_only', true));

  if p_direction = 'in' then
    v_notice_title := 'Money received';
    v_notice_body := 'You received ' || v_amount_text || ' from ' || v_sender || '.';
  else
    v_notice_title := 'Account debit recorded';
    v_notice_body := v_amount_text || ' was deducted for ' || trim(p_description) || '.';
  end if;

  insert into public.notifications(user_id, title, body, kind)
    values (p_customer_id, v_notice_title, v_notice_body, 'account');

  return jsonb_build_object('success', true, 'transaction_id', v_tx_id, 'simulated_balance', v_new_balance, 'real_money_moved', false);
end;
$function$;

revoke all on function public.admin_record_transaction(uuid,uuid,numeric,text,text,text,timestamptz) from public;
grant execute on function public.admin_record_transaction(uuid,uuid,numeric,text,text,text,timestamptz) to service_role;
