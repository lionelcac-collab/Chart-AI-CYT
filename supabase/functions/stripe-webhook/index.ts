// Stripe webhook, reachable at /api/stripe/webhook and /api/stripe-webhook (Vercel rewrites to this function).
// Signature checked against every configured signing secret (STRIPE_WEBHOOK_SECRET, STRIPE_WEBHOOK_SECRET_BOURSAFRIKIA),
// so the old and the new Stripe account can both send events during the switch. Each event.id is processed once.
// Events:
//  - checkout.session.completed → user by client_reference_id (else e-mail); stores customer + subscription; Premium on.
//  - invoice.paid → Premium extended to the period end of the subscription line.
//  - customer.subscription.updated / deleted → status and end of period (back to free when the period is over).
// Works without an API call to Stripe (the new account's secret key may not be configured): everything is read from the event.
import Stripe from 'npm:stripe@23.4.0';
import { admin, json } from '../_shared/runtime.ts';
import { applySubscription, cryptoProvider } from '../_shared/stripe.ts';
import { mirrorToRevenueCat, setPremium } from '../_shared/premium.ts';
import { PRICING } from '../_shared/core/index.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ZERO_DECIMAL = new Set(['xof', 'xaf']);

/** Monthly or yearly, from the amount paid (prices: 4,99 / 49,99 € or $, 2 500 / 25 000 FCFA, 4 500 / 45 000 NGN). */
function intervalFromAmount(amount: number | null | undefined, currency: string | null | undefined): 'month' | 'year' {
  const c = (currency ?? '').toUpperCase() as keyof typeof PRICING;
  if (amount == null || !PRICING[c]) return 'month';
  const major = ZERO_DECIMAL.has(c.toLowerCase()) ? amount : amount / 100;
  const p = PRICING[c];
  return Math.abs(major - p.yearly) < Math.abs(major - p.monthly) ? 'year' : 'month';
}
const addInterval = (from: Date, i: 'month' | 'year') => { const d = new Date(from); if (i === 'year') d.setFullYear(d.getFullYear() + 1); else d.setMonth(d.getMonth() + 1); return d; };
const productFor = (i: 'month' | 'year') => `chart_boursafrikia_premium_${i === 'year' ? 'yearly' : 'monthly'}`;

async function userByEmail(email: string | null | undefined): Promise<string | null> {
  if (!email) return null;
  const { data } = await admin().rpc('user_id_by_email', { p_email: email.toLowerCase() });
  return (data as string | null) ?? null;
}
async function userBySubscription(ref: string): Promise<{ userId: string; product: string | null } | null> {
  const { data } = await admin().from('subscriptions').select('user_id, product_id').eq('provider', 'stripe').eq('provider_ref', ref).maybeSingle();
  return data ? { userId: data.user_id, product: data.product_id } : null;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST uniquement' }, 405);
  const secrets = ['STRIPE_WEBHOOK_SECRET', 'STRIPE_WEBHOOK_SECRET_BOURSAFRIKIA'].map((k) => Deno.env.get(k)).filter(Boolean) as string[];
  if (!secrets.length) return json({ error: 'Stripe non configuré' }, 503);
  const raw = await req.text();
  const sig = req.headers.get('stripe-signature') ?? '';
  // Only the signature check is used here: no API key is needed for it.
  const st = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? 'sk_unused', { httpClient: Stripe.createFetchHttpClient() });
  let event: Stripe.Event | null = null;
  for (const s of secrets) {
    try { event = await st.webhooks.constructEventAsync(raw, sig, s, undefined, cryptoProvider); break; } catch { /* next secret */ }
  }
  if (!event) return json({ error: 'signature invalide' }, 400);

  const db = admin();
  const { error: dup } = await db.from('payment_events').insert({ provider: 'stripe', event_id: event.id, payload: { type: event.type, id: (event.data.object as { id?: string }).id, account: event.account ?? null } });
  if (dup) return json({ duplicate: true });

  try {
    if (event.type === 'checkout.session.completed') {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.mode !== 'subscription' || !s.subscription) return json({ ignored: true });
      const subId = typeof s.subscription === 'string' ? s.subscription : s.subscription.id;
      const customer = typeof s.customer === 'string' ? s.customer : s.customer?.id ?? null;
      const ref = s.client_reference_id && UUID.test(s.client_reference_id) ? s.client_reference_id : null;
      const userId = ref ?? (s.metadata?.user_id && UUID.test(s.metadata.user_id) ? s.metadata.user_id : null) ?? await userByEmail(s.customer_details?.email ?? s.customer_email);
      if (!userId) { console.warn('stripe: utilisateur introuvable pour', s.id); return json({ ok: false, reason: 'utilisateur inconnu' }); }
      const interval = intervalFromAmount(s.amount_subtotal ?? s.amount_total, s.currency);
      // Provisional end (one period from now): invoice.paid / subscription.updated then set the exact period end.
      const until = addInterval(new Date(), interval);
      await setPremium(userId, until, 'stripe', subId, productFor(interval), 'active',
        { id: subId, customer, currency: s.currency, interval, email: s.customer_details?.email ?? null, period_end: until.toISOString(), cancel_at_period_end: false, source: 'checkout' });
      await mirrorToRevenueCat(userId, until);
      return json({ ok: true, userId });
    }

    if (event.type === 'invoice.paid') {
      const inv = event.data.object as Stripe.Invoice & { subscription?: string | { id: string } | null };
      const line = inv.lines?.data?.find((l) => l.period?.end) ?? null;
      const subId = (inv.parent as { subscription_details?: { subscription?: string } } | null)?.subscription_details?.subscription
        ?? (typeof inv.subscription === 'string' ? inv.subscription : inv.subscription?.id) ?? null;
      if (!subId || !line) return json({ ignored: true });
      const known = await userBySubscription(subId);
      const userId = known?.userId ?? await userByEmail(inv.customer_email);
      if (!userId) return json({ ok: false, reason: 'utilisateur inconnu' });
      const until = new Date(line.period.end * 1000);
      const interval = (line as { pricing?: { price_details?: unknown } } & { price?: { recurring?: { interval?: string } } }).price?.recurring?.interval === 'year' ? 'year'
        : known?.product?.endsWith('yearly') ? 'year' : intervalFromAmount(inv.amount_paid, inv.currency);
      const customer = typeof inv.customer === 'string' ? inv.customer : inv.customer?.id ?? null;
      await setPremium(userId, until, 'stripe', subId, productFor(interval), 'active',
        { id: subId, customer, currency: inv.currency, interval, period_end: until.toISOString(), cancel_at_period_end: false, last_invoice: inv.id, amount_paid: inv.amount_paid });
      await mirrorToRevenueCat(userId, until);
      return json({ ok: true, userId, until: until.toISOString() });
    }

    if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      return json(await applySubscription(event.data.object as Stripe.Subscription));
    }
    return json({ ignored: true });
  } catch (e) {
    // Let Stripe retry: forget the event so the retry is not taken for a duplicate.
    await db.from('payment_events').delete().eq('provider', 'stripe').eq('event_id', event.id);
    console.error('stripe webhook', (e as Error).message);
    return json({ error: 'traitement impossible' }, 500);
  }
});
