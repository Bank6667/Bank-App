create or replace function public.simulate_transfer(
  p_user_id uuid,
  p_amount numeric,
  p_description text,
  p_demo_pin text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_account_id uuid;
  v_balance numeric;
  v_hash text;
  v_tx_id uuid;
  v_transfer_config jsonb;
  v_account_status text;
  v_currency_code text;
  v_transfer_approved boolean;
  v_description text;
begin
  if p_user_id is null then raise exception 'User is required'; end if;
  select value into v_transfer_config from public.app_settings where key = 'transfer_config';
  if coalesce((v_transfer_config ->> 'enabled')::boolean, false) is not true then
    raise exception 'Transfers are currently paused by the administrator';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then raise exception 'Enter a valid amount'; end if;
  if p_description is null or length(trim(p_description)) < 2 or length(p_description) > 160 then raise exception 'Enter a valid recipient or transfer description'; end if;
  select id, simulated_balance, account_status, currency_code, transfer_approved
    into v_account_id, v_balance, v_account_status, v_currency_code, v_transfer_approved
    from public.demo_accounts where user_id = p_user_id for update;
  if v_account_id is null then raise exception 'No account is assigned to this customer'; end if;
  if coalesce(v_transfer_approved, false) is not true then raise exception 'Transfers are pending administrator approval for this account'; end if;
  if upper(coalesce(v_account_status, 'ACTIVE')) <> 'ACTIVE' then raise exception 'This account is not active. Contact the administrator'; end if;
  select demo_pin_hash into v_hash from public.profiles where id = p_user_id;
  if v_hash is null or p_demo_pin is null or extensions.crypt(p_demo_pin, v_hash) <> v_hash then raise exception 'The administrator-issued PIN is incorrect'; end if;
  if v_balance < p_amount then raise exception 'Insufficient balance'; end if;
  v_description := trim(p_description);
  update public.demo_accounts set simulated_balance = simulated_balance - p_amount where id = v_account_id;
  insert into public.demo_transactions(account_id, description, amount, direction, status, currency_code)
    values (v_account_id, 'Simulated transfer: ' || v_description, p_amount, 'out', 'Simulated', v_currency_code)
    returning id into v_tx_id;
  insert into public.notifications(user_id, title, body, kind)
    values (p_user_id, 'Payment activity updated',
      'A payment entry to ' || v_description || ' has been added to your account activity.', 'transaction');
  return jsonb_build_object('success', true, 'transaction_id', v_tx_id,
    'simulated_balance', v_balance - p_amount, 'status', 'Simulated', 'real_payment_sent', false);
end;
$function$;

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
  if p_sender_name is null or length(trim(p_sender_name)) < 2 or length(trim(p_sender_name)) > 100 then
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
  update public.demo_accounts set simulated_balance = v_new_balance where id = v_account_id;

  insert into public.demo_transactions(account_id, description, amount, direction, status, currency_code, sender_name, occurred_at)
    values (v_account_id, trim(p_description), p_amount, p_direction, 'Simulated', v_currency_code, v_sender, p_occurred_at)
    returning id into v_tx_id;

  insert into public.activity_logs(admin_id, action, target_user_id, details)
    values (p_admin_id, 'admin_transaction_recorded', p_customer_id,
      jsonb_build_object('amount', p_amount, 'direction', p_direction, 'sender_name', v_sender, 'transaction_id', v_tx_id, 'occurred_at', p_occurred_at, 'simulator_only', true));

  if p_direction = 'in' then
    v_notice_title := 'Money received';
    v_notice_body := 'You received a payment from ' || v_sender || '.';
  else
    v_notice_title := 'Account debit recorded';
    v_notice_body := 'A debit was recorded for ' || trim(p_description) || '.';
  end if;

  insert into public.notifications(user_id, title, body, kind)
    values (p_customer_id, v_notice_title, v_notice_body, 'account');

  return jsonb_build_object('success', true, 'transaction_id', v_tx_id, 'simulated_balance', v_new_balance, 'real_money_moved', false);
end;
$function$;

revoke all on function public.admin_record_transaction(uuid,uuid,numeric,text,text,text,timestamptz) from public;
grant execute on function public.admin_record_transaction(uuid,uuid,numeric,text,text,text,timestamptz) to service_role;
