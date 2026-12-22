// Stripe webhook (signature checked with STRIPE_WEBHOOK_SECRET). Events: checkout.session.completed,
// customer.subscription.updated, customer.subscription.deleted → Premium status with the end of the current period.
import { admin, json } from '../_shared/runtime.ts';
import { applySubscription, cryptoProvider, stripe } from '../_shared/stripe.ts';

Deno.serve(async (req) => {
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!secret || !Deno.env.get('STRIPE_SECRET_KEY')) return json({ error: 'Stripe non configuré' }, 503);
  const raw = await req.text();
  const st = stripe();
  let event;
  try { event = await st.webhooks.constructEventAsync(raw, req.headers.get('stripe-signature') ?? '', secret, undefined, cryptoProvider); }
  catch { return json({ error: 'signature invalide' }, 400); }

  const db = admin();
  const { error: dup } = await db.from('payment_events').insert({ provider: 'stripe', event_id: event.id, payload: { type: event.type, id: (event.data.object as { id?: string }).id } });
  if (dup) return json({ duplicate: true });

  try {
    if (event.type === 'checkout.session.completed') {
      const s = event.data.object as { mode: string; subscription: string | null; client_reference_id: string | null };
      if (s.mode !== 'subscription' || !s.subscription) return json({ ignored: true });
      return json(await applySubscription(await st.subscriptions.retrieve(s.subscription), s.client_reference_id));
    }
    if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      return json(await applySubscription(event.data.object as never));
    }
    return json({ ignored: true });
  } catch (e) {
    // Let Stripe retry: forget the event so the retry is not taken for a duplicate.
    await db.from('payment_events').delete().eq('provider', 'stripe').eq('event_id', event.id);
    console.error('stripe webhook', (e as Error).message);
    return json({ error: 'traitement impossible' }, 500);
  }
});
