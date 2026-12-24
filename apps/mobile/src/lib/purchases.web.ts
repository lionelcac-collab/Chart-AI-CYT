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

// ---- Stripe Checkout (card, PayPal, Apple Pay) — main web payment ----
export const STRIPE_PORTAL_URL = 'https://billing.stripe.com/p/login/5kQ14m0tP6PG0F1bq704800';
export const supportsStripe = true;

export async function stripeCheckout(plan: 'monthly' | 'yearly', currency: string): Promise<void> {
  if (!supabase) throw new Error('NO_BACKEND');
  const { data, error } = await supabase.functions.invoke('stripe-checkout', { body: { plan, currency } });
  if (error || !data?.url) throw new Error('PAYMENT_INIT_FAILED');
  window.location.assign(data.url);
}

export type StripeSubscription = { status: string; currency: string; cancelAtPeriodEnd: boolean; periodEnd: string | null; nextAmount: number | null; nextDate: string | null; interval: string | null };
export async function stripeStatus(): Promise<StripeSubscription | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.functions.invoke('stripe-checkout', { body: { action: 'status' } });
  if (error) return null;
  return (data?.subscription as StripeSubscription | null) ?? null;
}

/** The 7-day trial is offered once per account. */
export async function trialAvailable(): Promise<boolean> {
  if (!supabase) return true;
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) return true;
  const { data } = await supabase.from('profiles').select('trial_used').eq('id', s.session.user.id).maybeSingle();
  return !data?.trial_used;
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
