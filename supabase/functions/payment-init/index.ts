// POST /payment-init — web checkout by Mobile Money (pawaPay).
//   {action: 'config'}                             → {mobileMoney, test, countries}: what the Premium page may offer.
//   {plan: 'monthly'|'yearly', currency, country}  → creates the pawaPay payment page, returns {paymentUrl}.
//   {action: 'verify', paymentId}                  → after the redirect back: re-checks the payment and grants Premium.
//   {action: 'sweep'}                              → pg_cron only: settles pending pawaPay payments.
// Secrets: PAWAPAY_API_TOKEN, and PAWAPAY_MODE=production for real payments. Sandbox payments are reserved for admins.
import { admin, currentUser, handler, json, requireService } from '../_shared/runtime.ts';
import { PRICING } from '../_shared/core/index.ts';
import { isDepositId, pawapayCountries, pawapayEnabled, pawapayInit, pawapayLive, pawapaySettle, pawapaySweep } from '../_shared/pawapay.ts';

const isAdmin = async (id?: string) => !!id && !!(await admin().from('admins').select('user_id').eq('user_id', id).maybeSingle()).data;

Deno.serve(handler(async (req) => {
  const body = await req.json().catch(() => ({}));
  if (body.action === 'sweep') { requireService(req); return json(pawapayEnabled() ? await pawapaySweep() : {}); }
  // Public: is Mobile Money available? Without a token, or with a sandbox token for a non-admin, it is hidden.
  if (body.action === 'config') {
    if (!pawapayEnabled()) return json({ mobileMoney: false });
    const test = !pawapayLive();
    if (test && !(await isAdmin((await currentUser(req))?.id))) return json({ mobileMoney: false });
    const countries = await pawapayCountries().catch(() => []);
    return json({ mobileMoney: countries.length > 0, test, countries: countries.map((c) => ({ ...c, operators: c.operators.map(({ code, name, logo }) => ({ code, name, logo })) })) });
  }
  const user = await currentUser(req);
  if (!user) return json({ error: 'auth requise' }, 401);
  if (body.action === 'verify') {
    if (!body.paymentId || !isDepositId(body.paymentId)) return json({ error: 'paymentId invalide' }, 400);
    return json(pawapayEnabled() ? await pawapaySettle(body.paymentId.toLowerCase(), user.id) : { ok: false, status: 'pending' });
  }
  const { plan, currency = 'XOF' } = body as { plan?: string; currency?: string };
  const price = (PRICING as Record<string, { monthly: number; yearly: number }>)[currency]?.[plan as 'monthly'];
  if (!price) return json({ error: 'offre invalide' }, 400);
  if (!pawapayEnabled()) return json({ error: 'MOBILE_MONEY_UNAVAILABLE' }, 503);
  if (!pawapayLive() && !(await isAdmin(user.id))) return json({ error: 'PAYMENT_INIT_FAILED' }, 403);
  const appUrl = Deno.env.get('WEB_APP_URL') ?? 'https://chart-boursafrikia.com';
  const r = await pawapayInit({ userId: user.id, plan: plan as 'monthly' | 'yearly', currency, country: body.country ? String(body.country) : undefined, lang: body.lang, appUrl });
  if (!r.url) return json({ error: r.error, detail: r.detail }, r.error === 'PAYMENT_INIT_FAILED' ? 502 : 400);
  return json({ paymentUrl: r.url, transactionId: r.id, provider: 'pawapay' });
}));
