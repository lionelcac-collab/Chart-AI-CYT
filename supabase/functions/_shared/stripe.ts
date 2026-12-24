// Stripe Checkout subscriptions (card, PayPal, Apple Pay). Secret key in STRIPE_SECRET_KEY (never in code).
// Premium status is written to the same profiles.plan / premium_until as the other providers (setPremium).
import Stripe from 'npm:stripe@23.4.0';
import { admin } from './runtime.ts';
import { mirrorToRevenueCat, setPremium } from './premium.ts';

export const STRIPE_PRICES = {
  monthly: 'price_1UpYeXAds79vHSJbNiCWjgXW',
  yearly: 'price_1UpYgDAds79vHSJbnYZQtQVd',
} as const;
export const STRIPE_CURRENCIES = ['EUR', 'USD', 'XOF', 'XAF', 'NGN'] as const;

// Prices are found by lookup key in whichever Stripe account the secret key belongs to, so switching
// accounts needs no code change (see ensureStripeCatalog). Falls back to the original account's price ids.
export const LOOKUP_KEYS = { monthly: 'cbia_premium_monthly', yearly: 'cbia_premium_yearly' } as const;
let priceCache: { at: number; ids: Record<string, string> } | null = null;
export async function resolvePrice(st: Stripe, plan: 'monthly' | 'yearly'): Promise<string> {
  if (!priceCache || Date.now() - priceCache.at > 10 * 60_000) {
    const ids: Record<string, string> = {};
    try {
      const list = await st.prices.list({ lookup_keys: Object.values(LOOKUP_KEYS), active: true, limit: 10 });
      for (const p of list.data) for (const [k, v] of Object.entries(LOOKUP_KEYS)) if (p.lookup_key === v) ids[k] = p.id;
    } catch (e) { console.warn('stripe: lookup prices', (e as Error).message); }
    priceCache = { at: Date.now(), ids };
  }
  return priceCache.ids[plan] ?? STRIPE_PRICES[plan];
}

/** Catalogue of the spec (amounts in minor units; XOF/XAF have none). */
const CATALOG = {
  monthly: { interval: 'month' as const, eur: 499, usd: 499, xof: 2500, xaf: 2500, ngn: 450000 },
  yearly: { interval: 'year' as const, eur: 4999, usd: 4999, xof: 25000, xaf: 25000, ngn: 4500000 },
};
export const WEBHOOK_URL = 'https://chart-boursafrikia.com/api/stripe/webhook';
export const WEBHOOK_EVENTS = ['checkout.session.completed', 'customer.subscription.updated', 'customer.subscription.deleted'];

/** Idempotent set-up of a Stripe account: product, 2 multi-currency prices (lookup keys), webhook. Returns the webhook secret only when it creates the endpoint. */
export async function ensureStripeCatalog(st: Stripe, opts: { createWebhook: boolean; inspect?: boolean }) {
  const report: Record<string, unknown> = {};
  const acct = await st.accounts.retrieve();
  report.account = { id: acct.id, name: acct.settings?.dashboard?.display_name ?? acct.business_profile?.name ?? null, livemode: !(Deno.env.get('STRIPE_SECRET_KEY') ?? '').includes('_test_') };
  const existing = await st.prices.list({ lookup_keys: Object.values(LOOKUP_KEYS), limit: 10, expand: ['data.currency_options'] });
  if (opts.inspect) {
    const hooks = await st.webhookEndpoints.list({ limit: 100 });
    return { ...report, prices: existing.data.map((p) => p.lookup_key), webhook: hooks.data.find((w) => w.url === WEBHOOK_URL)?.id ?? null };
  }
  let productId = existing.data[0] ? (typeof existing.data[0].product === 'string' ? existing.data[0].product : existing.data[0].product.id) : null;
  if (!productId) {
    const found = await st.products.search({ query: "metadata['app']:'chart-boursafrikia'" }).catch(() => ({ data: [] as Stripe.Product[] }));
    productId = found.data[0]?.id ?? (await st.products.create({
      name: 'Chart-BoursafrikIA Premium',
      description: 'Analyse IA complète des bourses africaines : cours, consensus, prévisions, alertes et rapports.',
      images: ['https://chart-boursafrikia.com/icon-512.png'],
      metadata: { app: 'chart-boursafrikia' },
    })).id;
  }
  report.product = productId;
  const prices: Record<string, string> = {};
  for (const plan of ['monthly', 'yearly'] as const) {
    const have = existing.data.find((p) => p.lookup_key === LOOKUP_KEYS[plan]);
    if (have) { prices[plan] = `${have.id} (existant)`; continue; }
    const c = CATALOG[plan];
    const p = await st.prices.create({
      product: productId, currency: 'eur', unit_amount: c.eur, recurring: { interval: c.interval },
      lookup_key: LOOKUP_KEYS[plan], tax_behavior: 'inclusive', nickname: plan === 'monthly' ? 'Mensuel' : 'Annuel',
      currency_options: {
        usd: { unit_amount: c.usd, tax_behavior: 'inclusive' }, xof: { unit_amount: c.xof, tax_behavior: 'inclusive' },
        xaf: { unit_amount: c.xaf, tax_behavior: 'inclusive' }, ngn: { unit_amount: c.ngn, tax_behavior: 'inclusive' },
      },
    });
    prices[plan] = `${p.id} (créé)`;
  }
  report.prices = prices;
  priceCache = null;
  const hooks = await st.webhookEndpoints.list({ limit: 100 });
  const hook = hooks.data.find((w) => w.url === WEBHOOK_URL);
  if (hook) report.webhook = { id: hook.id, status: hook.status, existant: true };
  else if (opts.createWebhook) {
    const w = await st.webhookEndpoints.create({ url: WEBHOOK_URL, enabled_events: WEBHOOK_EVENTS as never, description: 'Chart-BoursafrikIA — Premium' });
    report.webhook = { id: w.id, créé: true };
    report.webhookSecret = w.secret;
  } else report.webhook = null;
  return report;
}
const ZERO_DECIMAL = new Set(['xof', 'xaf', 'jpy', 'krw']);

export const stripeEnabled = () => Boolean(Deno.env.get('STRIPE_SECRET_KEY'));
export const stripe = () => new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { httpClient: Stripe.createFetchHttpClient() });
export const cryptoProvider = Stripe.createSubtleCryptoProvider();

/** Amount in major units (XOF/XAF have no decimals). */
export const major = (amount: number | null | undefined, currency: string) =>
  amount == null ? null : ZERO_DECIMAL.has(currency.toLowerCase()) ? amount : amount / 100;

/** End of the paid (or trial) period: on the subscription items since API 2025-03 (basil), top level before. */
export function periodEnd(sub: Stripe.Subscription): Date | null {
  const s = sub as unknown as { current_period_end?: number; trial_end?: number | null };
  const t = sub.items?.data?.[0]?.current_period_end ?? s.current_period_end ?? s.trial_end ?? null;
  return t ? new Date(t * 1000) : null;
}

const STATUS: Record<string, string> = { trialing: 'trialing', active: 'active', past_due: 'grace' };

/** Applies a Stripe subscription to the user's Premium status. */
export async function applySubscription(sub: Stripe.Subscription, userIdHint?: string | null) {
  const db = admin();
  let userId = userIdHint || sub.metadata?.user_id || null;
  if (!userId) {
    const { data } = await db.from('subscriptions').select('user_id').eq('provider', 'stripe').eq('provider_ref', sub.id).maybeSingle();
    userId = data?.user_id ?? null;
  }
  if (!userId) return { ok: false, reason: 'utilisateur inconnu' };
  const status = STATUS[sub.status] ?? 'expired';
  const end = periodEnd(sub);
  const until = status === 'expired' ? new Date() : end;
  const interval = sub.items?.data?.[0]?.price?.recurring?.interval;
  const productId = `chart_boursafrikia_premium_${interval === 'year' ? 'yearly' : 'monthly'}`;
  const raw = { id: sub.id, status: sub.status, customer: sub.customer, currency: sub.currency, cancel_at_period_end: sub.cancel_at_period_end, period_end: end?.toISOString() ?? null };
  await setPremium(userId, until, 'stripe', sub.id, productId, status, raw);
  if (status !== 'expired' && until) await mirrorToRevenueCat(userId, until);
  return { ok: true, userId, status };
}

/** Card, PayPal, Apple Pay, Google Pay, Link on the account's default payment method configuration; Stripe Tax status. */
export async function paymentMethodsStatus(st: Stripe, enable: boolean) {
  const WANTED = ['card', 'paypal', 'apple_pay', 'google_pay', 'link'] as const;
  const list = await st.paymentMethodConfigurations.list({ limit: 20 });
  const cfg = list.data.find((c) => c.is_default && !c.parent) ?? list.data.find((c) => c.is_default) ?? list.data[0];
  const read = (c: Stripe.PaymentMethodConfiguration) => Object.fromEntries(WANTED.map((k) => {
    const m = (c as unknown as Record<string, { available?: boolean; display_preference?: { value?: string; preference?: string } } | undefined>)[k];
    return [k, m ? { disponible: m.available, actif: m.display_preference?.value } : 'non proposé'];
  }));
  const out: Record<string, unknown> = { configuration: cfg?.id ?? null, avant: cfg ? read(cfg) : null };
  if (enable && cfg) {
    const upd: Record<string, unknown> = {};
    for (const k of WANTED) upd[k] = { display_preference: { preference: 'on' } };
    try { out.apres = read(await st.paymentMethodConfigurations.update(cfg.id, upd as never)); }
    catch (e) { out.erreur = (e as Error).message; }
  }
  try { const t = await st.tax.settings.retrieve(); out.stripeTax = { statut: t.status, origine: t.head_office?.address?.country ?? null, manque: t.status_details?.pending?.missing_fields ?? [] }; }
  catch (e) { out.stripeTax = (e as Error).message; }
  return out;
}