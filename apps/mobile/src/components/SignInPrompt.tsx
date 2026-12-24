// Visitors (not signed in) can browse the app to discover it, but every AI feature and several tools need a free account.
// One consistent invitation wherever that is the case. The server refuses AI calls without an account anyway (401).
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';
import { useT } from '../i18n';
import { currentUser, DEMO_MODE } from '../lib/supabase';
import { space, useTheme } from '../theme';
import { Button, Txt } from './ui';

/** true once we know nobody is signed in (false while loading, and in demo builds). */
export function useSignedOut(): boolean {
  const user = useQuery({ queryKey: ['user'], queryFn: currentUser, staleTime: Infinity });
  return !DEMO_MODE && user.isFetched && !user.data;
}

export function SignInPrompt({ reason, compact }: { reason: string; compact?: boolean }) {
  const th = useTheme();
  const { lang } = useT();
  const fr = lang === 'fr';
  return (
    <View style={{ borderWidth: 1, borderColor: th.accent, backgroundColor: th.tint, borderRadius: 12, padding: compact ? space.sm : space.md, gap: space.sm }}>
      <Txt size="sm">🔐 {reason}</Txt>
      <Txt size="xs" muted>{fr ? 'Compte gratuit, sans carte bancaire : 3 analyses IA par jour, liste de suivi, alertes, panier, portefeuille.' : 'Free account, no card needed: 3 AI analyses a day, watchlist, alerts, basket, portfolio.'}</Txt>
      <Button label={fr ? 'Créer un compte gratuit / se connecter' : 'Create a free account / sign in'} onPress={() => router.push('/auth')} />
    </View>
  );
}

/** Home page, visitors only: what a free account and Premium add, with the two buttons side by side. */
export function WelcomeVisitor() {
  const th = useTheme();
  const { lang } = useT();
  const signedOut = useSignedOut();
  if (!signedOut) return null;
  const fr = lang === 'fr';
  const blocks: [string, string, string][] = fr
    ? [['👀', 'Libre', 'Marchés, cours, graphiques 6 mois, screener, actualités'], ['✓', 'Compte gratuit', '3 analyses IA / jour, assistant, suivi, alertes, historique 3 ans'], ['✦', 'Premium', 'Cours en séance, IA illimitée, prévisions, consensus complet']]
    : [['👀', 'Open', 'Markets, prices, 6-month charts, screener, news'], ['✓', 'Free account', '3 AI analyses / day, assistant, watchlist, alerts, 3-year history'], ['✦', 'Premium', 'Intraday, unlimited AI, forecasts, full consensus']];
  return (
    <View style={{ borderWidth: 1, borderColor: th.accent, backgroundColor: th.tint, borderRadius: 16, padding: space.md, gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {blocks.map(([i, h, d]) => (
          <View key={h} style={{ flexGrow: 1, flexBasis: 180, backgroundColor: th.card, borderRadius: 12, padding: space.sm, gap: 2 }}>
            <Txt size="sm" weight="800">{i} {h}</Txt>
            <Txt size="xs" muted>{d}</Txt>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <View style={{ flexGrow: 1, flexBasis: 160 }}><Button label={fr ? 'Créer un compte gratuit' : 'Create a free account'} onPress={() => router.push('/auth')} /></View>
        <View style={{ flexGrow: 1, flexBasis: 160 }}><Button variant="ghost" label={fr ? 'Voir les offres Premium' : 'See Premium offers'} onPress={() => router.push('/premium')} /></View>
      </View>
    </View>
  );
}
