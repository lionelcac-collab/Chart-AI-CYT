// pawaPay (pawapay.io) — Mobile Money, connected directly (no aggregator in between).
// Secrets: PAWAPAY_API_TOKEN, and PAWAPAY_MODE = 'production' for real payments (anything else = sandbox, admins only).
//
// Flow: hosted Payment Page (POST /v2/paymentpage) → customer approves on the phone → back to /premium?paymentId=<depositId>.
// Premium is only ever granted after GET /v2/deposits/{id} says COMPLETED for the recorded amount and currency.
// The pawaPay account has a single deposit callback URL, shared by several applications, so nothing here depends on it:
// the status is read on the customer's return and by a scheduled sweep (migration 34). A callback, if one arrives, only triggers the same check.
import { admin } from './runtime.ts';
import { PRICING } from './core/index.ts';
import { mirrorToRevenueCat, setPremium } from './premium.ts';

const token = () => Deno.env.get('PAWAPAY_API_TOKEN')?.trim() ?? '';
export const pawapayEnabled = () => token() !== '';
export const pawapayLive = () => pawapayEnabled() && (Deno.env.get('PAWAPAY_MODE') ?? '').trim().toLowerCase() === 'production';
const base = () => (pawapayLive() ? 'https://api.pawapay.io' : 'https://api.sandbox.pawapay.io');
const CURRENCIES = ['XOF', 'XAF', 'NGN'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isDepositId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
/** The payment page lives 15 minutes; a deposit pawaPay has never heard of after that was abandoned. */
const ABANDONED_MS = 20 * 60_000;

// deno-lint-ignore no-explicit-any
type Any = any;
async function call(path: string, body?: unknown): Promise<{ http: number; body: Any }> {
  const r = await fetch(`${base()}${path}`, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { http: r.status, body: await r.json().catch(() => null) };
}

export type MmOperator = { code: string; name: string; logo: string | null; min: number; max: number };
export type MmCountry = { code: string; fr: string; en: string; currency: string; operators: MmOperator[] };

/** Countries and operators open for deposits on this account, in the currencies we sell in. */
export function parseCountries(conf: Any): MmCountry[] {
  const out: MmCountry[] = [];
  for (const c of conf?.countries ?? []) {
    for (const currency of CURRENCIES) {
      const operators: MmOperator[] = [];
      for (const p of c.providers ?? []) {
        const cur = (p.currencies ?? []).find((x: Any) => x.currency === currency);
        // operationTypes is documented both as [{DEPOSIT: {…}}] and as [{operationType: 'DEPOSIT', …}].
        const ops = cur?.operationTypes;
        const dep = Array.isArray(ops)
          ? (ops.find((o: Any) => o?.operationType === 'DEPOSIT') ?? ops.find((o: Any) => o?.DEPOSIT)?.DEPOSIT)
          : ops?.DEPOSIT;
        if (!dep || dep.status === 'CLOSED') continue;
        operators.push({ code: p.provider, name: p.displayName ?? p.provider, logo: p.logo ?? null,
          min: Number(dep.minAmount ?? dep.minTransactionLimit ?? 0), max: Number(dep.maxAmount ?? dep.maxTransactionLimit ?? Infinity) });
      }
      if (operators.length) out.push({ code: c.country, fr: c.displayName?.fr ?? c.country, en: c.displayName?.en ?? c.country, currency, operators });
    }
  }
  return out;
}

let cache: { at: number; key: string; countries: MmCountry[] } | null = null;
export async function pawapayCountries(): Promise<MmCountry[]> {
  const key = base() + token().slice(-12);
  if (cache && cache.key === key && Date.now() - cache.at < 5 * 60_000) return cache.countries;
  const r = await call('/v2/active-conf?operationType=DEPOSIT');
  if (r.http !== 200) { console.error('pawapay active-conf', r.http, r.body?.failureReason?.failureCode); throw new Error('PAWAPAY_UNAVAILABLE'); }
  cache = { at: Date.now(), key, countries: parseCountries(r.body) };
  return cache.countries;
}

export async function pawapayInit(p: { userId: string; plan: 'monthly' | 'yearly'; currency: string; country?: string; lang?: string; appUrl: string }):
  Promise<{ url?: string; id?: string; error?: string; detail?: string }> {
  const amount = (PRICING as Record<string, Record<string, number>>)[p.currency]?.[p.plan];
  if (!amount || !Number.isInteger(amount) || !CURRENCIES.includes(p.currency)) return { error: 'CURRENCY_UNAVAILABLE' };
  const open = (await pawapayCountries()).filter((c) => c.currency === p.currency && c.operators.some((o) => amount >= o.min && amount <= o.max));
  const country = p.country ? open.find((c) => c.code === p.country) : open.length === 1 ? open[0] : undefined;
  if (!country) return { error: open.length && !p.country ? 'COUNTRY_REQUIRED' : 'COUNTRY_UNAVAILABLE' };

  const db = admin();
  const id = crypto.randomUUID();
  // Recorded before pawaPay is called: a payment can never exist without a trace on our side.
  const { error } = await db.from('subscriptions').insert({ user_id: p.userId, provider: 'pawapay', provider_ref: id,
    product_id: `chart_boursafrikia_premium_${p.plan}`, status: 'pending', raw: { amount, currency: p.currency, country: country.code, live: pawapayLive() } });
  if (error) { console.error('subscriptions insert', error); return { error: 'PAYMENT_INIT_FAILED', detail: 'enregistrement impossible' }; }

  const r = await call('/v2/paymentpage', {
    depositId: id, returnUrl: `${p.appUrl}/premium?paymentId=${id}`,
    customerMessage: 'BoursafrikIA Premium', // 4–22 letters, digits, spaces
    amountDetails: { amount: String(amount), currency: p.currency }, country: country.code,
    language: p.lang === 'en' ? 'EN' : 'FR',
    reason: `Chart-BoursafrikIA Premium ${p.plan === 'yearly' ? '12 mois' : '1 mois'}`,
    metadata: [{ app: 'chart-boursafrikia' }, { plan: p.plan }],
  }).catch((e) => ({ http: 0, body: { failureReason: { failureCode: String((e as Error).name) } } as Any }));
  if (!r.body?.redirectUrl) {
    const code = r.body?.failureReason?.failureCode ?? `HTTP_${r.http}`;
    console.error('pawapay paymentpage', code, r.body?.failureReason?.failureMessage);
    await db.from('subscriptions').update({ status: 'failed', raw: { amount, currency: p.currency, country: country.code, live: pawapayLive(), failure: code } })
      .eq('provider', 'pawapay').eq('provider_ref', id);
    return { error: 'PAYMENT_INIT_FAILED', detail: code };
  }
  return { url: r.body.redirectUrl, id };
}

/** Reads the deposit at pawaPay and grants Premium once, when it is paid. Safe to call any number of times, concurrently. */
export async function pawapaySettle(id: string, expectedUser?: string): Promise<{ ok: boolean; status: string }> {
  const db = admin();
  const { data: sub } = await db.from('subscriptions').select('user_id, product_id, status, current_period_end, raw, updated_at')
    .eq('provider', 'pawapay').eq('provider_ref', id).maybeSingle();
  if (!sub) return { ok: false, status: 'unknown' };
  if (expectedUser && sub.user_id !== expectedUser) return { ok: false, status: 'forbidden' };
  if (sub.status === 'active') {
    // Already paid. Re-applied so that an interruption right after the claim below can never leave a paying customer without access.
    await setPremium(sub.user_id, new Date(sub.current_period_end), 'pawapay', id, sub.product_id, 'active', sub.raw);
    return { ok: true, status: 'success' };
  }
  if (sub.status !== 'pending') return { ok: false, status: sub.status };
  if (!!sub.raw?.live !== pawapayLive()) {
    // Opened in the other mode. A test payment is worth nothing once live; a real one waits until production is back.
    return pawapayLive() ? fail(id, sub.raw, 'TEST_PAYMENT') : { ok: false, status: 'pending' };
  }

  const r = await call(`/v2/deposits/${id}`).catch(() => null);
  if (!r || r.http !== 200) return { ok: false, status: 'pending' };
  if (r.body?.status === 'NOT_FOUND') {
    // The customer has not pressed « Pay » (yet).
    if (Date.now() - Date.parse(sub.updated_at) > ABANDONED_MS) return fail(id, sub.raw, 'ABANDONED');
    return { ok: false, status: 'not_started' };
  }
  const d = r.body?.data;
  if (r.body?.status !== 'FOUND' || d?.depositId !== id) return { ok: false, status: 'pending' };
  if (d.status === 'FAILED') return fail(id, sub.raw, d.failureReason?.failureCode ?? 'FAILED');
  if (d.status !== 'COMPLETED') return { ok: false, status: 'pending' };
  // No phone number is kept: the operator and its receipt number are enough to trace a payment.
  const raw = { ...sub.raw, operator: d.payer?.accountDetails?.provider ?? null, receipt: d.providerTransactionId ?? null, paidAt: d.created ?? null };
  if (d.currency !== sub.raw?.currency || !(Number(d.amount) >= Number(sub.raw?.amount))) {
    console.error('pawapay amount mismatch', id, d.amount, d.currency);
    return fail(id, { ...raw, paidAmount: d.amount, paidCurrency: d.currency }, 'AMOUNT_MISMATCH');
  }

  // Mobile Money does not renew by itself: paying before the end adds to the time left instead of losing it.
  const { data: prof } = await db.from('profiles').select('premium_until').eq('id', sub.user_id).maybeSingle();
  const until = new Date(Math.max(Date.now(), prof?.premium_until ? Date.parse(prof.premium_until) : 0));
  if (sub.product_id.endsWith('yearly')) until.setUTCFullYear(until.getUTCFullYear() + 1); else until.setUTCMonth(until.getUTCMonth() + 1);
  // One caller wins the switch pending → active, so the time is added only once.
  const { data: won, error } = await db.from('subscriptions').update({ status: 'active', current_period_end: until.toISOString(), raw, updated_at: new Date().toISOString() })
    .eq('provider', 'pawapay').eq('provider_ref', id).eq('status', 'pending').select('id');
  if (error) throw error;
  if (!won?.length) return { ok: true, status: 'success' };
  await setPremium(sub.user_id, until, 'pawapay', id, sub.product_id, 'active', raw);
  await mirrorToRevenueCat(sub.user_id, until);
  return { ok: true, status: 'success' };
}

async function fail(id: string, raw: unknown, failure: string) {
  await admin().from('subscriptions').update({ status: 'failed', raw: { ...(raw as object ?? {}), failure }, updated_at: new Date().toISOString() })
    .eq('provider', 'pawapay').eq('provider_ref', id).eq('status', 'pending');
  return { ok: false, status: 'failed' };
}

/** Scheduled: settles payments whose customer never came back to the site. */
export async function pawapaySweep() {
  const { data } = await admin().from('subscriptions').select('provider_ref').eq('provider', 'pawapay').eq('status', 'pending')
    .lt('updated_at', new Date(Date.now() - 60_000).toISOString()).order('updated_at').limit(40);
  const count: Record<string, number> = {};
  for (const s of data ?? []) {
    const r = await pawapaySettle(s.provider_ref).catch((e) => { console.error('pawapay sweep', s.provider_ref, e); return { status: 'error' }; });
    count[r.status] = (count[r.status] ?? 0) + 1;
  }
  return count;
}
