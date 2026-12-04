alter table public.demo_transactions
  add column if not exists is_visible boolean not null default true,
  add column if not exists hidden_at timestamptz,
  add column if not exists hidden_by uuid references public.profiles(id) on delete set null;

create index if not exists demo_transactions_account_visibility_occurred_idx
  on public.demo_transactions (account_id, is_visible, occurred_at desc);

-- Existing customer accounts with no individual bank name inherit the configured bank identity.
update public.demo_accounts a
set bank_display_name = coalesce(nullif(trim(s.value->>'name'), ''), 'Your Bank')
from public.app_settings s
where s.key = 'brand_config'
  and (a.bank_display_name is null or trim(a.bank_display_name) = '');
