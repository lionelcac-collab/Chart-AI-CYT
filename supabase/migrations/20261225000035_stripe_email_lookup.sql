-- Stripe payment links: find the account of a customer by e-mail when client_reference_id is missing.
-- Server only (webhook, service role): never callable by visitors or signed-in users.
create or replace function public.user_id_by_email(p_email text)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1
$$;
revoke all on function public.user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.user_id_by_email(text) to service_role;
