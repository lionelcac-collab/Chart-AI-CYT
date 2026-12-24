import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Platform, Pressable, View } from 'react-native';
import { PRICING } from '@chart-boursafrikia/core';
import { Button, Card, Pill, Row, Screen, Txt } from '../components/ui';
import { useT } from '../i18n';
import { api } from '../lib/api';
import { buy, getPackages, mobileMoneyAvailable, restore, stripeCheckout, supportsInAppPurchases, supportsStripe, trialAvailable, verifyWebPayment, webCheckout, type PurchasesPackage } from '../lib/purchases';
import { DEMO_MODE, supabase } from '../lib/supabase';
import { useSettings } from '../settings';
import { fmtShortDate, openManageSubscription, useSubscription } from '../lib/subscription';
import { space, useTheme } from '../theme';

const PAYMENT_LOGOS = [
  { name: 'Visa', src: require('../../assets/payments/visa.png') },
  { name: 'Mastercard', src: require('../../assets/payments/mastercard.png') },
  { name: 'Carte Bancaire CB', src: require('../../assets/payments/cb.png') },
  { name: 'PayPal', src: require('../../assets/payments/paypal.png') },
  { name: 'Apple Pay', src: require('../../assets/payments/apple-pay.png') },
];

const OPERATOR_COLORS: [RegExp, string, string][] = [
  [/orange/i, '#FF7900', '#FFFFFF'], [/mtn/i, '#FFCC00', '#1A1A1A'], [/wave/i, '#1DC8FF', '#0B2545'],
  [/moov/i, '#0066B3', '#FFFFFF'], [/airtel/i, '#E40000', '#FFFFFF'], [/free|yas/i, '#CD1E25', '#FFFFFF'],
];
function OperatorBadge({ name }: { name: string }) {
  const th = useTheme();
  const c = OPERATOR_COLORS.find(([re]) => re.test(name));
  return (
    <View style={{ height: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 6, backgroundColor: c?.[1] ?? th.cardAlt }}>
      <Txt size="sm" weight="800" color={c?.[2] ?? th.text}>{name}</Txt>
    </View>
  );
}

export default function Premium() {
  const th = useTheme();
  const { t, lang } = useT();
  const { setPlan } = useSettings();
  const sub = useSubscription();
  const [period, setPeriod] = useState<'monthly' | 'yearly'>('yearly');
  const [currency, setCurrency] = useState<keyof typeof PRICING>('XOF');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const { paymentId: paymentParam, paiement, plan: planParam, currency: currencyParam, connecte } = useLocalSearchParams<{ paymentId?: string; paiement?: string; plan?: string; currency?: string; connecte?: string }>();
  // The payment page may append its own parameters to the return address: keep the payment number only.
  const paymentId = paymentParam ? (String(paymentParam).match(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i)?.[0] ?? String(paymentParam)) : undefined;
  const trial = useQuery({ queryKey: ['trial-available'], queryFn: trialAvailable, enabled: supportsStripe });
  const trialOk = trial.data !== false;
  const mm = useQuery({ queryKey: ['mobile-money'], queryFn: mobileMoneyAvailable, enabled: supportsStripe, staleTime: 5 * 60_000 });
  const mmOn = !!mm.data?.mobileMoney;
  const [countryPick, setCountry] = useState<string | null>(null);
  const mmCountries = (mm.data?.countries ?? []).filter((c) => c.currency === currency);
  const mmCountry = mmCountries.find((c) => c.code === countryPick) ?? (mmCountries.length === 1 ? mmCountries[0] : undefined);
  const mmListed = !!mm.data?.countries; // pawaPay gives the countries; the older gateways do not
  // Back from the sign-in screen: the offer picked before signing in is restored.
  useEffect(() => {
    if (connecte !== '1') return;
    if (planParam === 'monthly' || planParam === 'yearly') setPeriod(planParam);
    if (currencyParam && Object.prototype.hasOwnProperty.call(PRICING, currencyParam)) setCurrency(currencyParam as keyof typeof PRICING);
    setMsg(lang === 'fr' ? 'Vous êtes connecté. Appuyez sur le bouton pour ouvrir la page de paiement sécurisée.' : 'You are signed in. Press the button to open the secure payment page.');
  }, [connecte, planParam, currencyParam]);
  // Back from Stripe Checkout (?paiement=ok): Premium is granted by the Stripe webhook, usually within seconds.
  useEffect(() => {
    if (paiement !== 'ok') return;
    let stop = false; let tries = 0;
    setMsg(lang === 'fr' ? 'Activation de votre accès Premium…' : 'Activating your Premium access…');
    const check = async () => {
      const plan = await api.plan().catch(() => 'free' as const);
      if (stop) return;
      if (plan === 'premium') { setPlan('premium'); setMsg(lang === 'fr' ? 'C’est fait : votre accès Premium est actif. Merci !' : 'Done: Premium is active. Thank you!'); return; }
      if (++tries < 15) setTimeout(check, 3000);
      else setMsg(lang === 'fr' ? 'Paiement reçu, activation en cours. Votre accès Premium s’affichera dans quelques minutes ; contactez hello@otheon-tech.com si besoin.' : 'Payment received, activation in progress.');
    };
    check();
    return () => { stop = true; };
  }, [paiement]);
  // Back from the web payment page: check the payment server-side (the webhook may not have arrived yet).
  useEffect(() => {
    if (!paymentId) return;
    let stop = false; let tries = 0;
    setMsg(lang === 'fr' ? 'Vérification de votre paiement…' : 'Checking your payment…');
    const check = async () => {
      const r = await verifyWebPayment(String(paymentId)).catch(() => ({ ok: false, status: 'unknown' }));
      if (stop) return;
      if (r.ok) { setPlan(await api.plan()); setMsg(lang === 'fr' ? 'Paiement confirmé : votre accès Premium est actif. Merci !' : 'Payment confirmed: Premium is active. Thank you!'); return; }
      if (r.status === 'failed' || r.status === 'cancelled') { setMsg(lang === 'fr' ? 'Le paiement n’a pas abouti. Aucun montant n’a été validé ; vous pouvez réessayer.' : 'The payment did not go through. You can try again.'); return; }
      if (r.status === 'not_started' && tries >= 3) { setMsg(lang === 'fr' ? 'Aucun paiement n’a été lancé. Vous pouvez réessayer quand vous voulez.' : 'No payment was started. You can try again whenever you like.'); return; }
      if (r.status === 'pending' && tries === 1) setMsg(lang === 'fr' ? 'Paiement en attente : validez-le sur votre téléphone avec votre code secret.' : 'Payment pending: approve it on your phone with your PIN.');
      if (++tries < 20) setTimeout(check, 4000);
      else setMsg(lang === 'fr' ? 'Paiement en cours de confirmation. Votre accès Premium s’activera automatiquement dès réception ; contactez hello@otheon-tech.com si besoin.' : 'Payment pending confirmation. Premium will activate automatically.');
    };
    check();
    return () => { stop = true; };
  }, [paymentId]);
  const pkgs = useQuery({ queryKey: ['rc-packages'], queryFn: getPackages, enabled: supportsInAppPurchases });

  const storePkg: PurchasesPackage | undefined = pkgs.data?.find((p) => (period === 'yearly' ? /annual|year/i : /month/i).test(p.identifier));
  const storePrice = (storePkg as { product?: { priceString?: string } } | undefined)?.product?.priceString;
  const p = PRICING[currency];
  const label = (v: number) => `${new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US').format(v)} ${currency === 'XOF' || currency === 'XAF' ? 'FCFA' : currency}`;

  async function subscribe() {
    setBusy(true); setMsg(null);
    try {
      if (DEMO_MODE) { setMsg(lang === 'fr' ? 'Abonnements désactivés en mode démo.' : 'Subscriptions disabled in demo mode.'); return; }
      if (Platform.OS === 'web') {
        // Premium is attached to an account: a signed-out visitor signs in (or creates an account) first, then comes back here.
        const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
        if (!data.session) { router.push({ pathname: '/auth', params: { next: 'premium', plan: period, currency } }); return; }
        await stripeCheckout(period, currency); return;
      }
      if (!storePkg) { setMsg(lang === 'fr' ? 'Offre indisponible pour le moment.' : 'Offer unavailable right now.'); return; }
      if (await buy(storePkg)) { setPlan(await api.plan()); router.back(); }
    } catch (e) {
      setMsg((e as Error).message === 'PAYMENT_INIT_FAILED' || (e as Error).message === 'CURRENCY_UNAVAILABLE'
        ? (lang === 'fr' ? 'Le paiement en ligne est momentanément indisponible. Réessayez plus tard ou contactez-nous : hello@otheon-tech.com.' : 'Online payment is temporarily unavailable. Please try again later.')
        : (lang === 'fr' ? 'Achat annulé ou échoué.' : 'Purchase cancelled or failed.'));
    } finally { setBusy(false); }
  }

  async function mobileMoney() {
    setBusy(true); setMsg(null);
    try {
      const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
      if (!data.session) { router.push({ pathname: '/auth', params: { next: 'premium', plan: period, currency } }); return; }
      if (mmListed && !mmCountry) { setMsg(lang === 'fr' ? 'Choisissez d’abord le pays de votre compte Mobile Money.' : 'First choose the country of your Mobile Money account.'); return; }
      await webCheckout(period, currency, mmCountry?.code, lang);
    }
    catch { setMsg(lang === 'fr' ? 'Le paiement Mobile Money est momentanément indisponible. Réessayez plus tard ou payez par carte / PayPal.' : 'Mobile Money is temporarily unavailable. Please pay by card or PayPal.'); }
    finally { setBusy(false); }
  }
  const mmCurrency = mmListed ? mmCountries.length > 0 : currency === 'XOF' || currency === 'XAF' || currency === 'NGN';
  const mmAmount = label(period === 'yearly' ? p.yearly : p.monthly);
  const mmDuration = period === 'yearly' ? (lang === 'fr' ? '12 mois' : '12 months') : (lang === 'fr' ? '1 mois' : '1 month');
  const mmCurrencies = [...new Set((mm.data?.countries ?? []).map((c) => c.currency))].join(', ');
  return (
    <Screen edges={['bottom']}>
      {sub.premium ? (
        <View accessibilityRole="summary" style={{ borderWidth: 1, borderColor: th.accent, backgroundColor: th.tint, borderRadius: 16, padding: space.lg, gap: space.sm }}>
          <Txt weight="800">{sub.endDate
            ? (lang === 'fr' ? `Vous êtes Premium jusqu’au ${fmtShortDate(sub.endDate)}` : `You are Premium until ${fmtShortDate(sub.endDate)}`)
            : (lang === 'fr' ? 'Vous êtes Premium, sans date de fin' : 'You are Premium, no end date')}</Txt>
          <Txt size="sm" muted>{sub.formula}{sub.sub && !sub.sub.cancelAtPeriodEnd && sub.sub.nextDate ? (lang === 'fr' ? ' · renouvellement automatique' : ' · auto-renewal') : ''}</Txt>
          {sub.sub ? (
            <Pressable accessibilityRole="button" onPress={() => { void openManageSubscription(sub.email, true); }}
              style={({ pressed }) => ({ height: 44, borderRadius: 12, backgroundColor: th.gold, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
              <Txt weight="800" color={th.goldText}>{lang === 'fr' ? 'Gérer mon abonnement' : 'Manage my subscription'}</Txt>
            </Pressable>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/more', params: { section: 'abonnement' } })}
              style={({ pressed }) => ({ height: 44, borderRadius: 12, borderWidth: 1, borderColor: th.gold, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
              <Txt weight="800">{lang === 'fr' ? 'Mon abonnement' : 'My subscription'}</Txt>
            </Pressable>
          )}
        </View>
      ) : null}
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Txt size="xxl" weight="800" color={th.accent}>✦ {t.premium.title}</Txt>
        <Txt muted>{t.premium.subtitle}</Txt>
      </View>
      <Card>
        {t.premium.features.map((f) => <Row key={f}><Txt color={th.up}>✓</Txt><Txt size="sm">{f}</Txt></Row>)}
      </Card>
      <Row style={{ justifyContent: 'center' }}>
        <Pill label={t.premium.monthly} active={period === 'monthly'} onPress={() => setPeriod('monthly')} />
        <Pill label={`${t.premium.yearly} · ${t.premium.save}`} active={period === 'yearly'} onPress={() => setPeriod('yearly')} />
      </Row>
      {Platform.OS === 'web' ? (
        <Row style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          {(Object.keys(PRICING) as (keyof typeof PRICING)[]).map((c) => <Pill key={c} label={c} active={currency === c} onPress={() => setCurrency(c)} />)}
        </Row>
      ) : null}
      <Card style={{ alignItems: 'center' }}>
        <Txt size="xl" weight="800">{storePrice ?? label(period === 'yearly' ? p.yearly : p.monthly)}</Txt>
        <Txt size="sm" muted>{period === 'yearly' ? (lang === 'fr' ? 'par an' : 'per year') : (lang === 'fr' ? 'par mois' : 'per month')}{Platform.OS !== 'web' || trialOk ? ` · ${t.premium.trial}` : ''}</Txt>
      </Card>
      {Platform.OS === 'web' ? (
        <>
          <Button label={trialOk ? (lang === 'fr' ? 'Essayer 7 jours puis s’abonner' : 'Try 7 days, then subscribe') : (lang === 'fr' ? 'S’abonner' : 'Subscribe')} loading={busy} onPress={subscribe} />
          <Row style={{ justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>
            {PAYMENT_LOGOS.map((l) => <Image key={l.name} source={l.src} accessibilityLabel={l.name} style={{ width: 57, height: 36 }} resizeMode="contain" />)}
          </Row>
          <Txt size="xs" muted style={{ textAlign: 'center' }}>🔒 {lang === 'fr' ? 'Paiement sécurisé – carte bancaire ou PayPal' : 'Secure payment – card or PayPal'}</Txt>
          {mmOn ? <Txt size="xs" muted style={{ textAlign: 'center', marginTop: space.sm }}>{lang === 'fr' ? '— ou —' : '— or —'}</Txt> : null}
          {!mmOn ? null : mmCurrency ? (
            <Card style={{ gap: space.md }}>
              <Txt weight="800" style={{ textAlign: 'center' }}>{lang === 'fr' ? 'Payer par Mobile Money' : 'Pay with Mobile Money'}{mm.data?.test ? ' · TEST' : ''}</Txt>
              {mmCountries.length > 1 ? (
                <Row style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
                  {mmCountries.map((c) => <Pill key={c.code} label={lang === 'fr' ? c.fr : c.en} active={mmCountry?.code === c.code} onPress={() => setCountry(c.code)} />)}
                </Row>
              ) : null}
              {mmCountry ? <Row style={{ justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>{mmCountry.operators.map((o) => <OperatorBadge key={o.code} name={o.name} />)}</Row> : null}
              <Button label={lang === 'fr' ? `Payer ${mmAmount} pour ${mmDuration}` : `Pay ${mmAmount} for ${mmDuration}`} disabled={busy} onPress={mobileMoney} />
              <Txt size="xs" muted style={{ textAlign: 'center' }}>{lang === 'fr' ? 'Paiement unique, sans essai gratuit ni renouvellement. Vous validez sur votre téléphone avec votre code secret.' : 'One-off payment, no free trial and no renewal. You approve it on your phone with your PIN.'}</Txt>
            </Card>
          ) : <Txt size="xs" muted style={{ textAlign: 'center' }}>{mmListed ? (lang === 'fr' ? `Mobile Money disponible en ${mmCurrencies}.` : `Mobile Money is available in ${mmCurrencies}.`) : (lang === 'fr' ? 'Mobile Money disponible en FCFA (XOF, XAF) et en naira (NGN).' : 'Mobile Money is available in FCFA (XOF, XAF) and naira (NGN).')}</Txt>}
        </>
      ) : <Button label={t.premium.cta} loading={busy} onPress={subscribe} />}
      {supportsInAppPurchases ? <Button label={t.premium.restore} variant="ghost" onPress={async () => { if (await restore()) { setPlan('premium'); router.back(); } }} /> : null}
      {msg ? <Txt size="sm" color={th.warn} style={{ textAlign: 'center' }}>{msg}</Txt> : null}
      <Txt size="xs" muted style={{ marginTop: space.md }}>{Platform.OS === 'web' ? (lang === 'fr' ? 'Carte bancaire / PayPal : abonnement renouvelé automatiquement à la fin de chaque période, résiliable à tout moment depuis « Gérer mon abonnement et mes factures » (menu Plus). ' + (mmOn ? 'Mobile Money : accès Premium pour la durée payée, sans renouvellement automatique.' : '') : 'Card / PayPal: auto-renewing subscription, cancel anytime from “Manage my subscription and invoices” (More menu).' + (mmOn ? ' Mobile Money: Premium for the period paid, no auto-renewal.' : '')) : t.premium.legal}</Txt>
      <Row style={{ justifyContent: 'center' }}>
        <Txt size="xs" color={th.info} onPress={() => router.push('/legal/terms')}>{t.more.terms}</Txt>
        <Txt size="xs" muted>·</Txt>
        <Txt size="xs" color={th.info} onPress={() => router.push('/legal/privacy')}>{t.more.privacy}</Txt>
      </Row>
    </Screen>
  );
}
