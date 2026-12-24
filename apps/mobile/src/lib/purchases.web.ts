// Web: no store billing. Checkout via mobile money / card (pawaPay, or Moneroo / CinetPay) through the `payment-init` edge function.
import * as WebBrowser from 'expo-web-browser';
import { supabase } from './supabase';

export const ENTITLEMENT = 'premium';
export type PurchasesPackage = { identifier: string };
export async function initPurchases() { return false; }
export async function identify(_userId: string) {}
export async function getPackages(): Promise<PurchasesPackage[]> { return []; }
export async function buy(_pkg: PurchasesPackage) { return false; }
export async function restore() { return false; }
export const supportsInAppPurchases = false;

export async function webCheckout(plan: 'monthly' | 'yearly', currency: string, country?: string, lang?: string): Promise<void> {
  if (!supabase) throw new Error('NO_BACKEND');
  const { data, error } = await supabase.functions.invoke('payment-init', { body: { plan, currency, country, lang } });
  if (error || !data?.paymentUrl) throw new Error('PAYMENT_INIT_FAILED');
  // Same tab: the payment page sends the user back to /premium?paymentId=…
  if (typeof window !== 'undefined') window.location.assign(data.paymentUrl); else await WebBrowser.openBrowserAsync(data.paymentUrl);
}

/** After the redirect back from the payment page (?paymentId=…): server-side check, grants Premium if paid. */
export async function verifyWebPayment(paymentId: string): Promise<{ ok: boolean; status: string }> {
  if (!supabase) return { ok: false, status: 'unknown' };
  const { data } = await supabase.functions.invoke('payment-init', { body: { action: 'verify', paymentId } });
  return { ok: !!data?.ok, status: data?.status ?? 'unknown' };
}

// ---- Stripe (card, PayPal, Apple Pay, Google Pay) — main web payment, account « Chart-BoursafrikIA » ----
// Payment links of the Chart-BoursafrikIA Stripe account. The user id travels as client_reference_id so the webhook
// (/api/stripe/webhook) grants Premium to the right account; the e-mail is prefilled.
export const STRIPE_PAYMENT_LINKS = {
  monthly: 'https://buy.stripe.com/9B63cxc7p54AbvJ3z9b7y00', // 4,99 € or 2 500 FCFA
  yearly: 'https://buy.stripe.com/8x28wRc7p54A2Zd4Ddb7y01', // 49,99 € or 25 000 FCFA
} as const;
export const STRIPE_PORTAL_URL = 'https://billing.stripe.com/p/login/9B63cxc7p54AbvJ3z9b7y00';
export const supportsStripe = true;
/** Free trial: not offered on the Stripe prices for now, so never shown in the app. */
export const TRIAL_ENABLED = false;
export const CHECKOUT_FLAG = 'cbia_checkout_started';

export async function stripeCheckout(plan: 'monthly' | 'yearly', _currency?: string): Promise<void> {
  if (!supabase) throw new Error('NO_BACKEND');
  const { data } = await supabase.auth.getSession();
  const u = data.session?.user;
  if (!u) throw new Error('AUTH_REQUIRED');
  const q = new URLSearchParams({ client_reference_id: u.id, ...(u.email ? { prefilled_email: u.email } : {}) });
  try { window.localStorage.setItem(CHECKOUT_FLAG, String(Date.now())); } catch { /* private mode */ }
  window.location.assign(`${STRIPE_PAYMENT_LINKS[plan]}?${q.toString()}`);
}

export type StripeSubscription = { status: string; currency: string; cancelAtPeriodEnd: boolean; periodEnd: string | null; nextAmount: number | null; nextDate: string | null; interval: string | null };
export async function stripeStatus(): Promise<StripeSubscription | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.functions.invoke('stripe-checkout', { body: { action: 'status' } });
  if (error) return null;
  return (data?.subscription as StripeSubscription | null) ?? null;
}

/** The free trial is not offered for now (see TRIAL_ENABLED). */
export async function trialAvailable(): Promise<boolean> {
  return TRIAL_ENABLED;
}

export type MobileMoney = { mobileMoney: boolean; test?: boolean; countries?: { code: string; fr: string; en: string; currency: string; operators: { code: string; name: string; logo: string | null }[] }[] };
/** What Mobile Money can offer right now (countries and operators). Nothing while only a test key is configured, except for admins. */
export async function mobileMoneyAvailable(): Promise<MobileMoney> {
  if (!supabase) return { mobileMoney: false };
  const { data } = await supabase.functions.invoke('payment-init', { body: { action: 'config' } });
  return (data as MobileMoney | null) ?? { mobileMoney: false };
}

/** Opens the Stripe customer portal directly for the signed-in subscriber (no e-mail login step). */
export async function stripePortal(opts?: { returnUrl?: boolean }): Promise<string> {
  if (!supabase) throw new Error('NO_BACKEND');
  const { data, error } = await supabase.functions.invoke('stripe-checkout', { body: { action: 'portal' } });
  if (error || !data?.url) throw new Error('PORTAL_FAILED');
  if (!opts?.returnUrl) window.location.assign(data.url);
  return data.url as string;
}
