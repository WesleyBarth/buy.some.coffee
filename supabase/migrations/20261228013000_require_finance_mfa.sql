-- Restrictive policies must pass in addition to the existing ownership checks.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'accounts', 'budgets', 'categories', 'imports', 'net_worth_snapshots',
    'plaid_accounts', 'plaid_item_secrets', 'plaid_items', 'recurring_cashflows',
    'tags', 'transaction_match_rules', 'transaction_tags', 'transactions'
  ] loop
    execute format(
      'create policy require_mfa on public.%I as restrictive for all to authenticated
       using ((select auth.jwt() ->> ''aal'') = ''aal2'')
       with check ((select auth.jwt() ->> ''aal'') = ''aal2'')',
      table_name
    );
  end loop;
end;
$$;

-- Some installations have an existing SECURITY DEFINER import RPC. Preserve its
-- implementation and ownership checks behind a single MFA-checked entry point.
do $migration$
begin
  if to_regprocedure('public.import_plaid_transactions(jsonb,jsonb,jsonb,jsonb)') is null then
    return;
  end if;

  create schema finance_private;
  revoke all on schema finance_private from public, anon, authenticated;
  alter function public.import_plaid_transactions(jsonb, jsonb, jsonb, jsonb)
    set schema finance_private;
  revoke all on function finance_private.import_plaid_transactions(jsonb, jsonb, jsonb, jsonb)
    from public, anon, authenticated;

  create function public.import_plaid_transactions(
    p_rows jsonb, p_removed jsonb, p_balances jsonb, p_cursors jsonb
  ) returns void
  language plpgsql
  security definer
  set search_path = ''
  as $function$
  begin
    if auth.uid() is null or (auth.jwt() ->> 'aal') is distinct from 'aal2' then
      raise exception 'Verify your authenticator before importing Plaid transactions' using errcode = '42501';
    end if;
    perform finance_private.import_plaid_transactions(p_rows, p_removed, p_balances, p_cursors);
  end;
  $function$;

  revoke all on function public.import_plaid_transactions(jsonb, jsonb, jsonb, jsonb) from public, anon;
  grant execute on function public.import_plaid_transactions(jsonb, jsonb, jsonb, jsonb) to authenticated;
end;
$migration$;
