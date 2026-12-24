// Subscription state shared by the top bar, the account menu, the "More" page and the Premium page.
import { useQuery } from '@tanstack/react-query';
import { Linking } from 'react-native';
import { useT } from '../i18n';
import { useSettings } from '../settings';
import { STRIPE_PORTAL_URL, stripePortal, stripeStatus, supportsStripe } from './purchases';
import { currentUser, supabase } from './supabase';

export function useSubscription() {
  const { plan } = useSettings();
  const { lang } = useT();
  const user = useQuery({ queryKey: ['user'], queryFn: currentUser, staleTime: Infinity });
  const uid = user.data?.id;
  const isAdmin = useQuery({
    queryKey: ['is-admin', uid], enabled: !!uid,
    queryFn: async () => (supabase && uid ? ((await supabase.rpc('is_admin', { uid })).data === true) : false),
  });
  const profile = useQuery({
    queryKey: ['my-plan', uid], enabled: !!uid && !!supabase, staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase!.from('profiles').select('plan, premium_until').eq('id', uid!).maybeSingle();
      return { plan: (data?.plan ?? 'free') as string, until: (data?.premium_until ?? null) as string | null };
    },
  });
  const stripe = useQuery({ queryKey: ['stripe-sub', uid], queryFn: stripeStatus, enabled: supportsStripe && !!uid, staleTime: 5 * 60_000 });
  const premium = plan === 'premium';
  const sub = stripe.data ?? null;
  /** Date shown to the user: next charge (Stripe), end of a cancelled subscription, or end of a paid period (Mobile Money). null = lifetime / unknown. */
  const endDate = sub ? (sub.cancelAtPeriodEnd || !sub.nextDate ? sub.periodEnd : sub.nextDate) : profile.data?.until ?? null;
  const lifetime = premium && !sub && !!profile.data && !profile.data.until;
  const formula = !premium ? (lang === 'fr' ? 'Gratuit' : 'Free')
    : sub ? `Premium ${sub.interval === 'year' ? (lang === 'fr' ? 'annuel' : 'yearly') : (lang === 'fr' ? 'mensuel' : 'monthly')}`
    : lifetime ? (lang === 'fr' ? 'Premium à vie' : 'Lifetime Premium') : 'Premium';
  return { user: user.data ?? null, email: user.data?.email ?? null, isAdmin: !!isAdmin.data, premium, sub, endDate, lifetime, formula, until: profile.data?.until ?? null };
}

export const fmtLongDate = (iso: string | null | undefined, lang: string) =>
  iso ? new Date(iso).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
export const fmtShortDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '');

/**
 * « Gérer mon abonnement »: opens the Stripe customer portal in a new tab.
 * Stripe subscriber → a direct portal session (no e-mail login step); otherwise the portal login page with the e-mail prefilled.
 */
export async function openManageSubscription(email: string | null, hasStripeSub: boolean) {
  const loginUrl = `${STRIPE_PORTAL_URL}${email ? `?prefilled_email=${encodeURIComponent(email)}` : ''}`;
  if (typeof window === 'undefined' || !window.open) { await Linking.openURL(loginUrl); return; }
  // The tab is opened synchronously (inside the click) so browsers do not block it, then pointed at the portal.
  const tab = window.open('about:blank', '_blank');
  let url = loginUrl;
  if (hasStripeSub) { try { url = await stripePortal({ returnUrl: true }); } catch { url = loginUrl; } }
  if (tab) { try { tab.opener = null; } catch { /* ignore */ } tab.location.href = url; } else window.location.assign(url);
}
