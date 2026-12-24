// pawaPay deposit callbacks. The payload is never trusted: the deposit is read back from pawaPay before Premium is granted.
import { handler, json } from '../_shared/runtime.ts';
import { isDepositId, pawapayEnabled, pawapaySettle } from '../_shared/pawapay.ts';

Deno.serve(handler(async (req) => {
  const payload = await req.json().catch(() => ({})) as { depositId?: string };
  if (!pawapayEnabled() || !payload?.depositId || !isDepositId(payload.depositId)) return json({ ignored: true });
  return json({ received: true, status: (await pawapaySettle(payload.depositId.toLowerCase())).status });
}));
