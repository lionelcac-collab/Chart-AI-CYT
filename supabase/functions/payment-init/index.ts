// POST /payment-init — web checkout by Mobile Money.
//   {action: 'config'}                             → {mobileMoney, test, countries}: what the Premium page may offer.
//   {plan: 'monthly'|'yearly', currency, country}  → creates the payment, returns {paymentUrl}. pawaPay when PAWAPAY_API_TOKEN is set, else Moneroo, else CinetPay.
//   {action: 'verify', paymentId}                  → after the redirect back: re-checks the payment and grants Premium.
//   {action: 'sweep'}                              → pg_cron only: settles pending pawaPay payments.
// Test keys (pawaPay sandbox, Moneroo sandbox) are reserved for admins, here as well as in the interface: a test payment costs nothing.
import { admin, currentUser, env, handler, json, requireService } from '../_shared/runtime.ts';
import { PRICING } from '../_shared/core/index.ts';
import { monerooEnabled, monerooInit, monerooSettle } from '../_shared/moneroo.ts';
import { isDepositId, pawapayCountries, pawapayEnabled, pawapayInit, pawapayLive, pawapaySettle, pawapaySweep } from '../_shared/pawapay.ts';

const isAdmin = async (id?: string) => !!id && !!(await admin().from('admins').select('user_id').eq('user_id', id).maybeSingle()).data;

Deno.serve(handler(async (req) => {
  const body = await req.json().catch(() => ({}));
  // Public: is real Mobile Money available? (Moneroo live key, or CinetPay configured.) Sandbox keys stay hidden from customers.
  if (body.action === 'sweep') { requireService(req); return json(pawapayEnabled() ? await pawapaySweep() : {}); }
  if (body.action === 'config') {
    if (pawapayEnabled()) {
      const test = !pawapayLive();
      if (test && !(await isAdmin((await currentUser(req))?.id))) return json({ mobileMoney: false });
      const countries = await pawapayCountries().catch(() => []);
      return json({ mobileMoney: countries.length > 0, test, countries: countries.map((c) => ({ ...c, operators: c.operators.map(({ code, name, logo }) => ({ code, name, logo })) })) });
    }
    const mk = Deno.env.get('MONEROO_SECRET_KEY') ?? '';
    return json({ mobileMoney: mk ? !mk.includes('sandbox') && !mk.includes('test') : Boolean(Deno.env.get('CINETPAY_API_KEY')) });
  }
  const user = await currentUser(req);
  if (!user) return json({ error: 'auth requise' }, 401);
  if (body.action === 'verify') {
    if (!body.paymentId) return json({ error: 'paymentId requis' }, 400);
    if (isDepositId(body.paymentId)) return json(pawapayEnabled() ? await pawapaySettle(body.paymentId.toLowerCase(), user.id) : { ok: false, status: 'pending' });
    return json(await monerooSettle(String(body.paymentId), user.id));
  }
  const { plan, currency = 'XOF' } = body as { plan?: string; currency?: string };
  const price = (PRICING as Record<string, { monthly: number; yearly: number }>)[currency]?.[plan as 'monthly'];
  if (!price) return json({ error: 'offre invalide' }, 400);
  const db = admin();
  const appUrl = Deno.env.get('WEB_APP_URL') ?? 'https://chart-boursafrikia.com';
  const productId = `chart_boursafrikia_premium_${plan}`;

  if (pawapayEnabled()) {
    if (!pawapayLive() && !(await isAdmin(user.id))) return json({ error: 'PAYMENT_INIT_FAILED' }, 403);
    const r = await pawapayInit({ userId: user.id, plan: plan as 'monthly' | 'yearly', currency, country: body.country ? String(body.country) : undefined, lang: body.lang, appUrl });
    if (!r.url) return json({ error: r.error, detail: r.detail }, r.error === 'PAYMENT_INIT_FAILED' ? 502 : 400);
    return json({ paymentUrl: r.url, transactionId: r.id, provider: 'pawapay' });
  }

  if (monerooEnabled()) {
    // Moneroo takes whole amounts. EUR/USD prices (4.99…) are only accepted with sandbox keys (test gateway = USD), rounded up.
    const sandbox = (Deno.env.get('MONEROO_SECRET_KEY') ?? '').includes('sandbox');
    if (sandbox && !(await isAdmin(user.id))) return json({ error: 'PAYMENT_INIT_FAILED' }, 403);
    if (!Number.isInteger(price) && !sandbox) return json({ error: 'CURRENCY_UNAVAILABLE' }, 400);
    const { data: prof } = await db.from('profiles').select('display_name').eq('id', user.id).maybeSingle();
    const parts = String(prof?.display_name || user.email?.split('@')[0] || 'Client').trim().split(/\s+/);
    const r = await monerooInit({
      amount: Math.ceil(price), currency, description: `Chart-BoursafrikIA Premium ${plan === 'yearly' ? 'annuel' : 'mensuel'}`,
      returnUrl: `${appUrl}/premium`,
      customer: { email: user.email ?? '', first_name: parts[0]!, last_name: parts.slice(1).join(' ') || parts[0]! },
      metadata: { user_id: user.id, plan: String(plan) },
    });
    if (!r.id || !r.url) return json({ error: 'PAYMENT_INIT_FAILED', detail: r.message }, 502);
    const { error: insErr } = await db.from('subscriptions').insert({ user_id: user.id, provider: 'moneroo', provider_ref: r.id, product_id: productId, status: 'pending' });
    if (insErr) { console.error('subscriptions insert', insErr); return json({ error: 'PAYMENT_INIT_FAILED', detail: 'enregistrement impossible' }, 500); }
    return json({ paymentUrl: r.url, transactionId: r.id, provider: 'moneroo' });
  }

  const transactionId = `cbia_${plan}_${crypto.randomUUID()}`;
  const { error: insErr } = await db.from('subscriptions').insert({ user_id: user.id, provider: 'cinetpay', provider_ref: transactionId, product_id: productId, status: 'pending' });
  if (insErr) { console.error('subscriptions insert', insErr); return json({ error: 'PAYMENT_INIT_FAILED', detail: 'enregistrement impossible' }, 500); }
  const res = await fetch('https://api-checkout.cinetpay.com/v2/payment', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apikey: env('CINETPAY_API_KEY'), site_id: env('CINETPAY_SITE_ID'), transaction_id: transactionId,
      amount: price, currency, description: `Chart-BoursafrikIA Premium ${plan}`, channels: 'ALL',
      notify_url: `${env('SUPABASE_URL')}/functions/v1/payment-webhook`, return_url: `${appUrl}/premium`,
      customer_id: user.id, customer_email: user.email ?? undefined, metadata: user.id,
    }),
  });
  const out = await res.json();
  if (!out?.data?.payment_url) return json({ error: 'PAYMENT_INIT_FAILED', detail: out?.message }, 502);
  return json({ paymentUrl: out.data.payment_url, transactionId, provider: 'cinetpay' });
}));
