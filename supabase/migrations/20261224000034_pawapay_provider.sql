-- pawaPay (Mobile Money, direct) as a subscription provider.
alter table subscriptions drop constraint if exists subscriptions_provider_check;
alter table subscriptions add constraint subscriptions_provider_check
  check (provider in ('revenuecat', 'cinetpay', 'notchpay', 'flutterwave', 'moneroo', 'stripe', 'pawapay'));
-- Payments whose customer did not come back to the site are settled within minutes. No call is made when nothing is pending.
select cron.schedule('pawapay-sweep', '*/3 * * * *', $$select call_edge('payment-init', '{"action":"sweep"}'::jsonb)
  where exists (select 1 from subscriptions where provider = 'pawapay' and status = 'pending')$$);
