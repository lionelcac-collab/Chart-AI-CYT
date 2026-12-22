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
