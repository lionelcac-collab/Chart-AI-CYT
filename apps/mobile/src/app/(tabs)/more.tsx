import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Alert, Platform, TextInput, View } from 'react-native';
import { useState } from 'react';
import { Pressable } from 'react-native';
import { APP_NAME } from '@chart-boursafrikia/core';
import { Card, Pill, Row, Screen, Txt } from '../../components/ui';
import { useT } from '../../i18n';
import { SNAPSHOT } from '../../lib/snapshot';
import { DEMO_MODE, supabase, currentUser } from '../../lib/supabase';
import { usePremiumBadge } from '../../components/UpgradePrompt';
import { openManageSubscription, useSubscription } from '../../lib/subscription';
import { monthlyPriceLabel } from '../../lib/region';
import { useSettings } from '../../settings';
import { space, useTheme } from '../../theme';

function Item({ label, onPress, badge }: { label: string; onPress: () => void; badge?: string }) {
  const th = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ paddingVertical: space.md, flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: th.grid }}>
      <Txt>{label}</Txt>
      <Txt muted>{badge ?? '›'}</Txt>
    </Pressable>
  );
}

export default function More() {
  const th = useTheme();
  const { t, lang } = useT();
  const s = useSettings();
  const premiumBadge = usePremiumBadge();
  const sub = useSubscription();
  const qc = useQueryClient();
  const user = useQuery({ queryKey: ['user'], queryFn: currentUser, staleTime: Infinity });
  const isAdmin = useQuery({
    queryKey: ['is-admin', user.data?.id], enabled: !!user.data,
    queryFn: async () => (supabase && user.data ? ((await supabase.rpc('is_admin', { uid: user.data.id })).data === true) : false),
  });
  const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
  const fmtAmount = (v: number, c: string) => `${new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US', { maximumFractionDigits: c === 'XOF' || c === 'XAF' ? 0 : 2 }).format(v)} ${c === 'XOF' || c === 'XAF' ? 'FCFA' : c}`;
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const changePassword = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.updateUser({ password: newPw });
    setPwMsg(error ? (lang === 'fr' ? `Échec : ${error.message}` : `Failed: ${error.message}`) : (lang === 'fr' ? 'Mot de passe modifié.' : 'Password changed.'));
    if (!error) setNewPw('');
  };
  const signOut = async () => { await supabase?.auth.signOut(); s.setPlan('free'); qc.invalidateQueries(); };
  const deleteAccount = async () => {
    const go = async () => { await supabase?.functions.invoke('delete-account', { body: {} }); await signOut(); };
    const msg = lang === 'fr' ? 'Supprimer définitivement votre compte et vos données ? Les abonnements en cours doivent être résiliés dans votre compte Apple/Google.' : 'Permanently delete your account and data? Active subscriptions must be cancelled in your Apple/Google account.';
    if (Platform.OS === 'web') { if (globalThis.confirm?.(msg)) await go(); }
    else Alert.alert('', msg, [{ text: t.common.cancel, style: 'cancel' }, { text: 'OK', style: 'destructive', onPress: go }]);
  };
  return (
    <Screen>
      <Txt size="xl" weight="800">{t.tabs.more}</Txt>
      {/* My subscription — first thing on the page, for everyone (admin included) */}
      <View accessibilityRole="summary" style={{ borderWidth: 1, borderColor: th.accent, backgroundColor: th.tint, borderRadius: 16, padding: space.lg, gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Txt size="lg" weight="800">{lang === 'fr' ? 'Mon abonnement' : 'My subscription'}</Txt>
          {sub.premium ? <View style={{ borderWidth: 1, borderColor: th.gold, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}><Txt size="xs" weight="800">Premium ✓</Txt></View> : null}
        </Row>
        <Txt weight="700">{sub.formula}{sub.sub?.status === 'trialing' ? (lang === 'fr' ? ' · essai gratuit en cours' : ' · free trial') : ''}{sub.isAdmin && sub.lifetime ? (lang === 'fr' ? ' · accès administrateur' : ' · admin access') : ''}</Txt>
        {sub.sub ? (
          <Txt size="sm" muted>{sub.sub.cancelAtPeriodEnd || !sub.sub.nextDate
            ? (lang === 'fr' ? `Résilié : accès Premium jusqu’au ${fmtDate(sub.sub.periodEnd)}.` : `Cancelled: Premium until ${fmtDate(sub.sub.periodEnd)}.`)
            : (lang === 'fr'
              ? `Prochain prélèvement : ${sub.sub.nextAmount != null ? fmtAmount(sub.sub.nextAmount, sub.sub.currency) + ' le ' : 'le '}${fmtDate(sub.sub.nextDate)}.`
              : `Next charge: ${sub.sub.nextAmount != null ? fmtAmount(sub.sub.nextAmount, sub.sub.currency) + ' on ' : ''}${fmtDate(sub.sub.nextDate)}.`)}</Txt>
        ) : sub.premium ? (
          <Txt size="sm" muted>{sub.until
            ? (lang === 'fr' ? `Accès Premium jusqu’au ${fmtDate(sub.until)} · sans renouvellement automatique.` : `Premium until ${fmtDate(sub.until)} · no auto-renewal.`)
            : (lang === 'fr' ? 'Sans date de fin · aucun prélèvement.' : 'No end date · no charge.')}</Txt>
        ) : (
          <Txt size="sm" muted>{lang === 'fr' ? `Cours en séance, analyses IA illimitées, prévisions, consensus complet, alertes illimitées. Dès ${monthlyPriceLabel('fr')} par mois, sans engagement.` : `Intraday prices, unlimited AI, forecasts, full consensus, unlimited alerts. From ${monthlyPriceLabel('en')} a month, no commitment.`}</Txt>
        )}
        {!sub.premium ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/premium')} style={({ pressed }) => ({ height: 44, borderRadius: 12, backgroundColor: th.gold, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
            <Txt weight="800" color={th.goldText}>{lang === 'fr' ? 'Passer Premium' : 'Go Premium'}</Txt>
          </Pressable>
        ) : sub.sub ? (
          <Pressable accessibilityRole="button" onPress={() => { void openManageSubscription(sub.email, true); }} style={({ pressed }) => ({ height: 44, borderRadius: 12, backgroundColor: th.gold, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
            <Txt weight="800" color={th.goldText}>{lang === 'fr' ? 'Gérer mon abonnement' : 'Manage my subscription'}</Txt>
          </Pressable>
        ) : sub.until ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/premium')} style={({ pressed }) => ({ height: 44, borderRadius: 12, borderWidth: 1, borderColor: th.gold, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
            <Txt weight="800">{lang === 'fr' ? 'Prolonger mon accès' : 'Extend my access'}</Txt>
          </Pressable>
        ) : null}
        <Txt size="xs" muted>{sub.sub || !sub.premium
          ? (lang === 'fr' ? 'Factures, changement de carte, résiliation' : 'Invoices, card change, cancellation')
          : sub.until ? (lang === 'fr' ? 'Payé par Mobile Money : rien à résilier, l’accès s’arrête à la date indiquée.' : 'Paid by Mobile Money: nothing to cancel.')
          : (lang === 'fr' ? 'Aucun abonnement payant à gérer.' : 'No paid subscription to manage.')}</Txt>
        {sub.isAdmin ? <Item label={lang === 'fr' ? '📊 Gestion des abonnements et souscriptions (admin)' : '📊 Subscriptions management (admin)'} onPress={() => router.push({ pathname: '/admin', params: { tab: 'subscriptions' } })} /> : null}
        {DEMO_MODE ? (
          <>
            <Txt size="xs" muted>{SNAPSHOT
              ? (lang === 'fr' ? 'Instantané de données réelles : connexion, IA et abonnements désactivés tant que le serveur n’est pas déployé.' : 'Real-data snapshot: sign-in, AI and subscriptions disabled until the server is deployed.')
              : (lang === 'fr' ? 'Mode démo : connexion et abonnements désactivés.' : 'Demo mode: sign-in and subscriptions disabled.')}</Txt>
            {SNAPSHOT && SNAPSHOT.kind !== 'db' ? null : <Pill label={lang === 'fr' ? 'Aperçu Premium (démo)' : 'Premium preview (demo)'} active={s.plan === 'premium'} onPress={() => s.setPlan(s.plan === 'premium' ? 'free' : 'premium')} />}
          </>
        ) : null}
      </View>
      {!DEMO_MODE ? (
        <Card title={t.more.account}>
          {user.data ? (
            <>
              <Txt size="sm" muted>{user.data.email}{isAdmin.data ? (lang === 'fr' ? ' · Super administrateur' : ' · Super admin') : ''}</Txt>
              <TextInput value={newPw} onChangeText={setNewPw} secureTextEntry autoComplete="new-password" placeholder={lang === 'fr' ? 'Nouveau mot de passe (10 caractères min.)' : 'New password (min. 10 characters)'} placeholderTextColor={th.textMuted}
                accessibilityLabel={lang === 'fr' ? 'Nouveau mot de passe' : 'New password'}
                style={{ backgroundColor: th.cardAlt, color: th.text, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: th.border }} />
              <Item label={lang === 'fr' ? 'Changer mon mot de passe' : 'Change my password'} onPress={() => (newPw.length >= 10 ? changePassword() : setPwMsg(lang === 'fr' ? '10 caractères minimum.' : 'At least 10 characters.'))} />
              {pwMsg ? <Txt size="xs" muted>{pwMsg}</Txt> : null}
              <Item label={lang === 'fr' ? '🔔 Mes alertes' : '🔔 My alerts'} onPress={() => router.push('/alertes')} />
              <Item label={lang === 'fr' ? '🧭 Mon profil investisseur' : '🧭 My investor profile'} onPress={() => router.push('/profil')} />
              {isAdmin.data ? <Item label={lang === 'fr' ? '⚙ Administration' : '⚙ Administration'} onPress={() => router.push('/admin')} /> : null}
              <Item label={t.more.signOut} onPress={signOut} />
              <Item label={lang === 'fr' ? 'Supprimer mon compte' : 'Delete my account'} onPress={deleteAccount} />
            </>
          ) : <>
            <Txt size="sm" muted>{lang === 'fr' ? 'Compte gratuit, sans carte bancaire : analyses IA, assistant, suivi, alertes, panier et portefeuille.' : 'Free account, no card: AI analyses, assistant, watchlist, alerts, basket and portfolio.'}</Txt>
            <Pressable accessibilityRole="button" onPress={() => router.push('/auth')} style={({ pressed }) => ({ height: 44, borderRadius: 12, backgroundColor: th.accent, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
              <Txt weight="800" color={th.accentText}>{lang === 'fr' ? 'Créer un compte gratuit' : 'Create a free account'}</Txt>
            </Pressable>
            <Item label={lang === 'fr' ? 'J’ai déjà un compte : se connecter' : 'I already have an account: sign in'} onPress={() => router.push({ pathname: '/auth', params: { mode: 'signin' } })} />
          </>}
        </Card>
      ) : null}
      <Card title={t.more.settings}>
        <Txt size="sm" muted>{t.more.language}</Txt>
        <Row><Pill label="Français" active={s.lang === 'fr'} onPress={() => s.setLang('fr')} /><Pill label="English" active={s.lang === 'en'} onPress={() => s.setLang('en')} /></Row>
        <Txt size="sm" muted>{t.more.theme}</Txt>
        <Row>{(['system', 'dark', 'light'] as const).map((m) => <Pill key={m} label={t.more.themes[m]} active={s.themePref === m} onPress={() => s.setThemePref(m)} />)}</Row>
        <Txt size="sm" muted>{t.more.currency}</Txt>
        <Row style={{ flexWrap: 'wrap' }}>{(['local', 'EUR', 'XOF', 'USD'] as const).map((c) => <Pill key={c} label={c === 'local' ? t.more.local : c} active={s.displayCurrency === c} onPress={() => s.setDisplayCurrency(c)} />)}</Row>
        <Txt size="xs" muted>{lang === 'fr' ? 'XOF/XAF ↔ EUR : parité fixe 1 EUR = 655,957 FCFA. Autres devises : taux du jour (source indiquée).' : 'XOF/XAF ↔ EUR: fixed parity 1 EUR = 655.957 FCFA. Other currencies: daily rates (source shown).'}</Txt>
      </Card>
      <Card>
        <Item label={lang === 'fr' ? '🛒 Mon panier (achats / ventes)' : '🛒 My basket'} onPress={() => router.push('/panier')} />
        <Item label={t.more.forecasts} badge={premiumBadge} onPress={() => router.push('/previsions')} />
        <Item label={t.more.portfolio} onPress={() => router.push('/portefeuille-virtuel')} />
        <Item label={t.more.calendar} onPress={() => router.push('/calendrier')} />
        <Item label={t.more.ipo} onPress={() => router.push('/operations')} />
        <Item label={t.more.trackRecord} onPress={() => router.push('/track-record')} />
        <Item label={lang === 'fr' ? '❓ Aide et contact' : '❓ Help & contact'} onPress={() => router.push('/aide')} />
        <Item label={t.more.sources} onPress={() => router.push('/legal/sources')} />
        <Item label={t.more.legal} onPress={() => router.push('/legal/disclaimer')} />
        <Item label={t.more.privacy} onPress={() => router.push('/legal/privacy')} />
        <Item label={t.more.terms} onPress={() => router.push('/legal/terms')} />
      </Card>
      <Txt size="xs" muted style={{ textAlign: 'center' }}>{APP_NAME} 0.1.0</Txt>
    </Screen>
  );
}
