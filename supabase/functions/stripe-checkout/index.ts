// POST /stripe-checkout — Stripe Checkout (card, PayPal, Apple Pay).
//   {plan: 'monthly'|'yearly'|'mensuel'|'annuel', currency|devise: 'EUR'|'USD'|'XOF'|'XAF'|'NGN'} → {url}
//   {action: 'status'} → current Stripe subscription of the caller (next charge date and amount) for the account screen.
import { admin, currentUser, handler, json } from '../_shared/runtime.ts';
import { STRIPE_CURRENCIES, major, resolvePrice, periodEnd, stripe, stripeEnabled } from '../_shared/stripe.ts';

const SITE = 'https://chart-boursafrikia.com';
const BRANDING = {
  display_name: 'Chart-BoursafrikIA by OTHEON',
  background_color: '#161B1E', // site background (dark theme)
  button_color: '#6EECF2',     // site accent
  border_style: 'rounded',
  icon: { type: 'url', url: `${SITE}/icon-512.png` },
};

Deno.serve(handler(async (req) => {
  const user = await currentUser(req);
  if (!user) return json({ error: 'auth requise' }, 401);
  if (!stripeEnabled()) return json({ error: 'PAYMENT_INIT_FAILED', detail: 'Stripe non configuré' }, 503);
  const body = await req.json().catch(() => ({}));
  const db = admin();
  const st = stripe();

  if (body.action === 'status') {
    const { data: row } = await db.from('subscriptions').select('provider_ref, product_id, status, current_period_end, raw').eq('user_id', user.id).eq('provider', 'stripe')
      .order('updated_at', { ascending: false }).limit(1).maybeSingle();
    if (!row) return json({ subscription: null });
    let sub: Awaited<ReturnType<typeof st.subscriptions.retrieve>>;
    try { sub = await st.subscriptions.retrieve(row.provider_ref); }
    catch {
      // Subscription held by another Stripe account (payment links of the new account): answer from what the webhook stored.
      const r = (row.raw ?? {}) as { currency?: string; cancel_at_period_end?: boolean };
      const end = row.current_period_end;
      const live = ['active', 'trialing', 'grace'].includes(row.status) && !!end && new Date(end) > new Date();
      return json({ subscription: { status: live ? 'active' : 'canceled', currency: (r.currency ?? 'eur').toUpperCase(), cancelAtPeriodEnd: !!r.cancel_at_period_end,
        periodEnd: end, nextAmount: null, nextDate: live && !r.cancel_at_period_end ? end : null,
        interval: String(row.product_id ?? '').endsWith('yearly') ? 'year' : 'month' } });
    }
    let nextAmount: number | null = null; let nextDate: string | null = null;
    if (!['canceled', 'incomplete_expired'].includes(sub.status) && !sub.cancel_at_period_end) {
      try {
        const inv = await st.invoices.createPreview({ subscription: sub.id });
        nextAmount = major(inv.amount_due, inv.currency);
        nextDate = inv.next_payment_attempt ? new Date(inv.next_payment_attempt * 1000).toISOString() : periodEnd(sub)?.toISOString() ?? null;
      } catch { nextDate = periodEnd(sub)?.toISOString() ?? null; }
    }
    return json({ subscription: { status: sub.status, currency: sub.currency.toUpperCase(), cancelAtPeriodEnd: sub.cancel_at_period_end,
      periodEnd: periodEnd(sub)?.toISOString() ?? null, nextAmount, nextDate,
      interval: sub.items.data[0]?.price?.recurring?.interval ?? null } });
  }

  // Customer portal: direct session for the signed-in user (no e-mail login link), with the app's own portal configuration.
  if (body.action === 'portal') {
    const { data: row } = await db.from('subscriptions').select('provider_ref').eq('user_id', user.id).eq('provider', 'stripe')
      .order('updated_at', { ascending: false }).limit(1).maybeSingle();
    if (!row) return json({ error: 'NO_SUBSCRIPTION' }, 404);
    const sub = await st.subscriptions.retrieve(row.provider_ref);
    const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
    const configuration = await portalConfiguration(st);
    const session = await st.billingPortal.sessions.create({ customer, return_url: 'https://chart-boursafrikia.com/more', configuration });
    return json({ url: session.url });
  }

  const plan = ({ mensuel: 'monthly', annuel: 'yearly' } as Record<string, string>)[body.plan] ?? body.plan;
  const currency = String(body.currency ?? body.devise ?? 'EUR').toUpperCase();
  const price = plan === 'monthly' || plan === 'yearly' ? await resolvePrice(st, plan) : null;
  if (!price || !(STRIPE_CURRENCIES as readonly string[]).includes(currency)) return json({ error: 'offre invalide' }, 400);
  const { data: prof } = await db.from('profiles').select('trial_used').eq('id', user.id).maybeSingle();

  // deno-lint-ignore no-explicit-any
  const params: Record<string, any> = {
    mode: 'subscription',
    line_items: [{ price, quantity: 1 }],
    currency: currency.toLowerCase(),
    subscription_data: { metadata: { user_id: user.id }, ...(prof?.trial_used ? {} : { trial_period_days: 7 }) },
    automatic_tax: { enabled: true },
    tax_id_collection: { enabled: true },
    allow_promotion_codes: true,
    customer_email: user.email ?? undefined,
    client_reference_id: user.id,
    metadata: { user_id: user.id },
    branding_settings: BRANDING,
    success_url: `${SITE}/premium?paiement=ok`,
    cancel_url: `${SITE}/premium`,
  };
  // Optional features the account may not have switched on (Stripe Tax, branding): retried without them, and logged.
  const dropped: string[] = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const s = await st.checkout.sessions.create(params);
      return json({ url: s.url, id: s.id, trial: !prof?.trial_used, dropped });
    } catch (e) {
      const err = e as { param?: string; message?: string };
      const p = String(err.param ?? '') + ' ' + String(err.message ?? '');
      if (/automatic_tax|tax/i.test(p) && params.automatic_tax) { console.warn('stripe: automatic_tax refusé, nouvel essai sans', err.message); dropped.push(`automatic_tax: ${err.message}`); delete params.automatic_tax; continue; }
      if (/branding_settings/i.test(p) && params.branding_settings) { console.warn('stripe: branding refusé, nouvel essai sans', err.message); dropped.push(`branding_settings: ${err.message}`); delete params.branding_settings; continue; }
      console.error('stripe checkout', err.message);
      return json({ error: 'PAYMENT_INIT_FAILED', detail: err.message }, 502);
    }
  }
  return json({ error: 'PAYMENT_INIT_FAILED' }, 502);
}));

// Portal configuration dedicated to this app (the Stripe account also serves another product).
async function portalConfiguration(st: ReturnType<typeof stripe>): Promise<string | undefined> {
  try {
    const list = await st.billingPortal.configurations.list({ active: true, limit: 100 });
    const mine = list.data.find((c) => c.metadata?.app === 'chart-boursafrikia');
    if (mine) return mine.id;
    const c = await st.billingPortal.configurations.create({
      metadata: { app: 'chart-boursafrikia' },
      business_profile: {
        headline: 'Chart-BoursafrikIA by OTHEON — gérez votre abonnement Premium et vos factures',
        privacy_policy_url: 'https://chart-boursafrikia.com/legal/privacy',
        terms_of_service_url: 'https://chart-boursafrikia.com/legal/terms',
      },
      features: {
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ['email', 'address', 'tax_id'] },
        subscription_cancel: { enabled: true, mode: 'at_period_end' },
      },
    });
    return c.id;
  } catch (e) { console.warn('stripe: portal configuration', (e as Error).message); return undefined; }
}
