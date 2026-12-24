import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Platform, Pressable, View } from 'react-native';
import { PRICING } from '@chart-boursafrikia/core';
import { Button, Card, Pill, Row, Screen, Txt } from '../components/ui';
import { useIsDesktop } from '../components/Chrome';
import { detectCountry, detectCurrency } from '../lib/region';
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

// [icon, title fr, title en, line fr, line en]
const FEATURES: [string, string, string, string, string][] = [
  ['⏱', 'Cours en séance', 'Intraday prices', 'Cours différés pendant la séance, pas seulement à la clôture.', 'Delayed prices during the session, not only at close.'],
  ['✦', 'IA illimitée', 'Unlimited AI', 'Analyses de titres et assistant IA sans limite quotidienne.', 'Stock analyses and AI assistant with no daily cap.'],
  ['📷', 'Lecture de graphiques', 'Chart reading', 'Envoyez une capture : tendance, figures, niveaux, scénarios.', 'Send a screenshot: trend, patterns, levels, scenarios.'],
  ['🔮', 'Prévisions', 'Forecasts', 'Probabilités de hausse à 1, 3, 6 et 12 mois, classement.', 'Probability of rise at 1, 3, 6 and 12 months, ranking.'],
  ['🎯', 'Consensus complet', 'Full consensus', 'Analystes, objectifs de cours, scénarios et invalidation.', 'Analysts, price targets, scenarios and invalidation.'],
  ['⌕', 'Screener avancé', 'Advanced screener', 'Filtres techniques et fondamentaux sur 1 100 actions.', 'Technical and fundamental filters on 1,100 stocks.'],
  ['🔔', 'Alertes illimitées', 'Unlimited alerts', 'Prix, variations, supports et résistances, par e-mail.', 'Price, moves, supports and resistances, by e-mail.'],
  ['📄', 'Rapports PDF', 'PDF reports', 'Synthèses imprimables et accès anticipé aux IPO.', 'Printable summaries and early IPO analyses.'],
];
// [feature fr, feature en, free, premium]
const COMPARE: [string, string, string, string][] = [
  ['Cours', 'Prices', 'Clôture', 'Séance'],
  ['Analyses IA par jour', 'AI analyses a day', '3', '∞'],
  ['Messages assistant IA par jour', 'AI assistant messages a day', '5', '200'],
  ['Alertes', 'Alerts', '3', '∞'],
  ['Titres suivis', 'Watched stocks', '20', '200'],
  ['Lecture de graphiques', 'Chart reading', '—', '✓'],
  ['Prévisions et classement', 'Forecasts and ranking', '—', '✓'],
  ['Consensus et scénarios complets', 'Full consensus and scenarios', 'Résumé', '✓'],
  ['Screener avancé', 'Advanced screener', '—', '✓'],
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
  const desktop = useIsDesktop();
  const fr = lang === 'fr';
  const [period, setPeriod] = useState<'monthly' | 'yearly'>('yearly');
  // Currency from the visitor's country (time zone / device region); a discreet link allows changing it.
  const [currency, setCurrency] = useState<keyof typeof PRICING>(() => detectCurrency());
  const [pickCurrency, setPickCurrency] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const { paymentId: paymentParam, paiement, plan: planParam, currency: currencyParam, connecte } = useLocalSearchParams<{ paymentId?: string; paiement?: string; plan?: string; currency?: string; connecte?: string }>();
  // The payment page may append its own parameters to the return address: keep the payment number only.
  const paymentId = paymentParam ? (String(paymentParam).match(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i)?.[0] ?? String(paymentParam)) : undefined;
  const trial = useQuery({ queryKey: ['trial-available'], queryFn: trialAvailable, enabled: supportsStripe });
  const trialOk = trial.data === true;
  const mm = useQuery({ queryKey: ['mobile-money'], queryFn: mobileMoneyAvailable, enabled: supportsStripe, staleTime: 5 * 60_000 });
  const mmOn = !!mm.data?.mobileMoney;
  const [countryPick, setCountry] = useState<string | null>(() => detectCountry());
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
  const label = (v: number) => {
    const n = new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US', { minimumFractionDigits: currency === 'EUR' || currency === 'USD' ? 2 : 0, maximumFractionDigits: currency === 'EUR' || currency === 'USD' ? 2 : 0 }).format(v);
    return currency === 'EUR' ? (lang === 'fr' ? `${n} €` : `€${n}`) : currency === 'USD' ? `$${n}` : `${n} ${currency === 'NGN' ? 'NGN' : 'FCFA'}`;
  };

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
      {/* Hero */}
      <View style={{ alignItems: 'center', gap: 6, paddingTop: space.sm }}>
        <View style={{ borderWidth: 1, borderColor: th.gold, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }}>
          <Txt size="xs" weight="800" color={th.gold}>✦ CHART-BOURSAFRIKIA PREMIUM</Txt>
        </View>
        <Txt size={desktop ? 'xxl' : 'xl'} weight="800" style={{ textAlign: 'center' }}>{fr ? 'Investissez avec une longueur d’avance' : 'Invest one step ahead'}</Txt>
        <Txt muted style={{ textAlign: 'center', maxWidth: 560 }}>{fr ? 'Cours en séance, IA illimitée, prévisions et consensus complet sur 11 bourses africaines.' : 'Intraday prices, unlimited AI, forecasts and full consensus across 11 African exchanges.'}</Txt>
      </View>

      {/* Plans */}
      <View style={{ flexDirection: 'row', gap: space.md, flexWrap: 'wrap' }}>
        {(['monthly', 'yearly'] as const).map((k) => {
          const on = period === k;
          const amount = k === 'yearly' ? p.yearly : p.monthly;
          return (
            <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setPeriod(k)}
              style={({ pressed }) => ({ flexGrow: 1, flexBasis: 150, minWidth: 140, borderRadius: 16, borderWidth: on ? 2 : 1, borderColor: on ? th.accent : th.border, backgroundColor: on ? th.tint : th.card, padding: space.lg, gap: 4, opacity: pressed ? 0.9 : 1 })}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Txt weight="800">{k === 'yearly' ? (fr ? 'Annuel' : 'Yearly') : (fr ? 'Mensuel' : 'Monthly')}</Txt>
                <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: on ? th.accent : th.border, alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: th.accent }} /> : null}
                </View>
              </Row>
              <Txt size="xl" weight="800">{k === period && storePrice ? storePrice : label(amount)}</Txt>
              <Txt size="xs" muted>{k === 'yearly' ? (fr ? `par an · soit ${label(currency === 'EUR' || currency === 'USD' ? Math.round((p.yearly / 12) * 100) / 100 : Math.round(p.yearly / 12))} / mois` : `per year · ${label(currency === 'EUR' || currency === 'USD' ? Math.round((p.yearly / 12) * 100) / 100 : Math.round(p.yearly / 12))} / month`) : (fr ? 'par mois · sans engagement' : 'per month · no commitment')}</Txt>
              {k === 'yearly' ? (
                <View style={{ alignSelf: 'flex-start', marginTop: 4, backgroundColor: th.gold, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
                  <Txt size="xs" weight="800" color={th.goldText}>{fr ? '2 mois offerts' : '2 months free'}</Txt>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {Platform.OS === 'web' ? (
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Txt size="xs" muted>{fr ? `Prix affichés en ${currency === 'XOF' || currency === 'XAF' ? 'FCFA' : currency} selon votre pays · ` : `Prices in ${currency === 'XOF' || currency === 'XAF' ? 'FCFA' : currency} for your country · `}<Txt size="xs" color={th.accent} onPress={() => setPickCurrency(!pickCurrency)}>{fr ? 'changer' : 'change'}</Txt></Txt>
          {pickCurrency ? (
            <Row style={{ justifyContent: 'center', flexWrap: 'wrap', gap: 6 }}>
              {(Object.keys(PRICING) as (keyof typeof PRICING)[]).map((c) => <Pill key={c} label={c === 'XOF' || c === 'XAF' ? `${c} · FCFA` : c} active={currency === c} onPress={() => { setCurrency(c); setPickCurrency(false); }} />)}
            </Row>
          ) : null}
        </View>
      ) : null}
      {Platform.OS === 'web' ? (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel={trialOk ? (fr ? 'Essayer 7 jours puis s’abonner' : 'Try 7 days, then subscribe') : (fr ? 'S’abonner' : 'Subscribe')} disabled={busy} onPress={subscribe}
            style={({ pressed }) => ({ height: 54, borderRadius: 14, backgroundColor: th.gold, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : pressed ? 0.85 : 1 })}>
            <Txt size="lg" weight="800" color={th.goldText}>{busy ? '…' : trialOk ? (fr ? 'Essayer 7 jours gratuitement' : 'Try 7 days free') : (fr ? `S’abonner · ${label(period === 'yearly' ? p.yearly : p.monthly)}` : `Subscribe · ${label(period === 'yearly' ? p.yearly : p.monthly)}`)}</Txt>
            {!trialOk ? <Txt size="xs" color={th.goldText}>{fr ? 'Sans engagement · résiliable en 1 clic' : 'No commitment · cancel in 1 click'}</Txt> : null}
            {trialOk ? <Txt size="xs" color={th.goldText}>{fr ? `puis ${label(period === 'yearly' ? p.yearly : p.monthly)} ${period === 'yearly' ? 'par an' : 'par mois'} · résiliable en 1 clic` : `then ${label(period === 'yearly' ? p.yearly : p.monthly)} per ${period === 'yearly' ? 'year' : 'month'} · cancel in 1 click`}</Txt> : null}
          </Pressable>
          <Row style={{ justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>
            {PAYMENT_LOGOS.map((l) => <Image key={l.name} source={l.src} accessibilityLabel={l.name} style={{ width: 57, height: 36 }} resizeMode="contain" />)}
          </Row>
          <Txt size="xs" muted style={{ textAlign: 'center' }}>🔒 {lang === 'fr' ? 'Paiement sécurisé par Stripe – carte bancaire, PayPal, Apple Pay, Google Pay. Le montant est facturé dans la devise proposée par Stripe pour votre pays.' : 'Secure payment by Stripe – card, PayPal, Apple Pay, Google Pay. Charged in the currency Stripe offers for your country.'}</Txt>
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
      {msg ? <Txt size="sm" color={th.warn} style={{ textAlign: 'center' }}>{msg}</Txt> : null}

      {/* What Premium unlocks */}
      <Txt size="lg" weight="800" style={{ marginTop: space.md }}>{fr ? 'Ce que vous débloquez' : 'What you unlock'}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {FEATURES.map(([icon, frT, enT, frD, enD]) => (
          <View key={frT} style={{ flexGrow: 1, flexBasis: desktop ? '23%' : '46%', minWidth: 150, backgroundColor: th.card, borderRadius: 14, borderWidth: 1, borderColor: th.border, padding: space.md, gap: 4 }}>
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: th.tint, borderWidth: 1, borderColor: th.border, alignItems: 'center', justifyContent: 'center' }}><Txt size="lg">{icon}</Txt></View>
            <Txt size="sm" weight="800">{fr ? frT : enT}</Txt>
            <Txt size="xs" muted>{fr ? frD : enD}</Txt>
          </View>
        ))}
      </View>

      {/* Free vs Premium */}
      <Txt size="lg" weight="800" style={{ marginTop: space.md }}>{fr ? 'Gratuit ou Premium' : 'Free or Premium'}</Txt>
      <View style={{ backgroundColor: th.card, borderRadius: 14, borderWidth: 1, borderColor: th.border, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', backgroundColor: th.cardAlt, paddingVertical: 8, paddingHorizontal: space.md }}>
          <Txt size="xs" weight="800" muted style={{ flex: 2 }}>{fr ? 'FONCTIONNALITÉ' : 'FEATURE'}</Txt>
          <Txt size="xs" weight="800" muted style={{ flex: 1, textAlign: 'center' }}>{fr ? 'GRATUIT' : 'FREE'}</Txt>
          <Txt size="xs" weight="800" color={th.gold} style={{ flex: 1, textAlign: 'center' }}>PREMIUM</Txt>
        </View>
        {COMPARE.map(([frL, enL, free, prem], i) => (
          <View key={frL} style={{ flexDirection: 'row', paddingVertical: 9, paddingHorizontal: space.md, borderTopWidth: i ? 1 : 0, borderTopColor: th.grid, alignItems: 'center' }}>
            <Txt size="sm" style={{ flex: 2 }}>{fr ? frL : enL}</Txt>
            <Txt size="sm" muted style={{ flex: 1, textAlign: 'center' }}>{free}</Txt>
            <Txt size="sm" weight="800" color={th.up} style={{ flex: 1, textAlign: 'center' }}>{prem}</Txt>
          </View>
        ))}
      </View>

      {/* Reassurance */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
        {(fr ? [['💳', 'Prix clair', 'Le montant affiché est celui prélevé, taxes comprises'], ['🔓', 'Sans engagement', 'Résiliation en 1 clic depuis « Mon abonnement »'], ['🔒', 'Paiement sécurisé', 'Carte, PayPal, Apple Pay, Google Pay via Stripe']]
          : [['💳', 'Clear price', 'The amount shown is the amount charged, taxes included'], ['🔓', 'No commitment', 'Cancel in 1 click from « My subscription »'], ['🔒', 'Secure payment', 'Card, PayPal, Apple Pay, Google Pay via Stripe']]).map(([i, h, d]) => (
          <View key={h} style={{ flexGrow: 1, flexBasis: desktop ? '30%' : '100%', flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: th.tint, borderRadius: 12, padding: space.md }}>
            <Txt size="lg">{i}</Txt>
            <View style={{ flex: 1 }}><Txt size="sm" weight="800">{h}</Txt><Txt size="xs" muted>{d}</Txt></View>
          </View>
        ))}
      </View>
      <Pressable onPress={() => router.push('/aide')}><Txt size="sm" color={th.accent} style={{ textAlign: 'center', marginTop: space.sm }}>{fr ? 'Questions fréquentes sur l’abonnement →' : 'Subscription FAQ →'}</Txt></Pressable>
      {supportsInAppPurchases ? <Button label={t.premium.restore} variant="ghost" onPress={async () => { if (await restore()) { setPlan('premium'); router.back(); } }} /> : null}
      <Txt size="xs" muted style={{ marginTop: space.md }}>{Platform.OS === 'web' ? (lang === 'fr' ? 'Carte bancaire / PayPal : abonnement renouvelé automatiquement à la fin de chaque période, résiliable à tout moment depuis « Gérer mon abonnement et mes factures » (menu Plus). ' + (mmOn ? 'Mobile Money : accès Premium pour la durée payée, sans renouvellement automatique.' : '') : 'Card / PayPal: auto-renewing subscription, cancel anytime from “Manage my subscription and invoices” (More menu).' + (mmOn ? ' Mobile Money: Premium for the period paid, no auto-renewal.' : '')) : t.premium.legal}</Txt>
      <Row style={{ justifyContent: 'center' }}>
        <Txt size="xs" color={th.info} onPress={() => router.push('/legal/terms')}>{t.more.terms}</Txt>
        <Txt size="xs" muted>·</Txt>
        <Txt size="xs" color={th.info} onPress={() => router.push('/legal/privacy')}>{t.more.privacy}</Txt>
      </Row>
    </Screen>
  );
}
