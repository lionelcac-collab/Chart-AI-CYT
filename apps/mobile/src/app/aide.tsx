// Help & contact: frequent questions (account, Premium, payment, data) and how to reach us.
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { ENTITLEMENTS } from '@chart-boursafrikia/core';
import { Button, Card, Screen, Txt } from '../components/ui';
import { useT } from '../i18n';
import { space, useTheme } from '../theme';

const CONTACT = 'hello@otheon-tech.com';

export default function Aide() {
  const th = useTheme();
  const { lang } = useT();
  const fr = lang === 'fr';
  const [open, setOpen] = useState<number | null>(0);
  const f = ENTITLEMENTS.free;
  const faq: [string, string][] = fr ? [
    ['Faut-il un compte ?', `Non pour découvrir : marchés, cours, graphiques sur 6 mois, screener, fiches société et actualités sont libres. Le compte gratuit (sans carte) ajoute ${f.aiAnalysesPerDay} analyses IA par jour, l’assistant IA, la liste de suivi, ${f.alerts} alertes, le panier, le portefeuille, le consensus et l’historique sur 3 ans.`],
    ['Que donne Premium ?', 'Cours en séance (différés), analyses IA et alertes illimitées, analyse de graphiques par image, consensus complet avec scénarios, prévisions et classement, screener avancé, rapports PDF, accès anticipé aux analyses d’IPO, sans publicité.'],
    ['Combien ça coûte ?', `4,99 € par mois ou 49,99 € par an (2 mois offerts), soit 2 500 / 25 000 FCFA ou 4 500 / 45 000 NGN. Paiement par carte bancaire, PayPal, Apple Pay ou Google Pay ; résiliable à tout moment.`],
    ['Comment résilier ?', 'Menu Plus → « Mon abonnement » → « Gérer mon abonnement » : factures, changement de carte et résiliation en un clic. L’accès reste actif jusqu’à la fin de la période payée. Un paiement Mobile Money n’est jamais renouvelé automatiquement.'],
    ['Quels moyens de paiement ?', 'Carte bancaire (Visa, Mastercard, CB), PayPal, Apple Pay et Google Pay. Le Mobile Money (Orange Money, MTN, Wave, Moov…) s’affiche dans les pays où il est disponible.'],
    ['J’ai oublié mon mot de passe', 'Sur l’écran de connexion, touchez « Mot de passe oublié ? » : vous recevez un code par e-mail puis vous choisissez un nouveau mot de passe.'],
    ['D’où viennent les données ?', 'Des bulletins officiels des bourses et de fournisseurs licenciés (voir « Sources des données »). Les analyses IA et prévisions sont des estimations statistiques, pas des conseils en investissement.'],
    ['Comment supprimer mon compte ?', 'Menu Plus → Compte → « Supprimer mon compte ». Vos données sont effacées.'],
  ] : [
    ['Do I need an account?', `Not to explore: markets, prices, 6-month charts, screener, company sheets and news are open. The free account (no card) adds ${f.aiAnalysesPerDay} AI analyses a day, the AI assistant, watchlist, ${f.alerts} alerts, basket, portfolio, consensus and 3-year history.`],
    ['What does Premium include?', 'Intraday (delayed) prices, unlimited AI and alerts, chart image analysis, full consensus with scenarios, forecasts and ranking, advanced screener, PDF reports, early IPO analyses, no ads.'],
    ['How much is it?', `€4.99 a month or €49.99 a year (2 months free). Pay by card, PayPal, Apple Pay or Google Pay; cancel anytime.`],
    ['How do I cancel?', 'More → « My subscription » → « Manage my subscription »: invoices, card change and cancellation. Access stays active until the end of the paid period.'],
    ['Payment methods?', 'Card (Visa, Mastercard, CB), PayPal, Apple Pay, Google Pay. Mobile Money where available.'],
    ['I forgot my password', 'On the sign-in screen, tap « Forgot password? »: you get a code by e-mail, then choose a new password.'],
    ['Where does the data come from?', 'Official exchange bulletins and licensed providers. AI analyses and forecasts are statistical estimates, not investment advice.'],
    ['How do I delete my account?', 'More → Account → « Delete my account ».'],
  ];
  return (
    <Screen edges={['bottom']}>
      <Txt size="xl" weight="800">{fr ? 'Aide et contact' : 'Help & contact'}</Txt>
      <Card title={fr ? 'Questions fréquentes' : 'Frequent questions'}>
        {faq.map(([q, a], i) => (
          <View key={q} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: th.grid }}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === i }} onPress={() => setOpen(open === i ? null : i)} style={{ paddingVertical: 12, flexDirection: 'row', gap: 8 }}>
              <Txt weight="700" style={{ flex: 1 }}>{q}</Txt><Txt muted>{open === i ? '−' : '+'}</Txt>
            </Pressable>
            {open === i ? <Txt size="sm" muted style={{ paddingBottom: 12 }}>{a}</Txt> : null}
          </View>
        ))}
      </Card>
      <Card title={fr ? 'Nous écrire' : 'Contact us'}>
        <Txt size="sm" muted>{fr ? 'Une question, un problème de paiement, une donnée à corriger ? Réponse sous 48 h ouvrées.' : 'A question, a payment issue, data to fix? Reply within 2 business days.'}</Txt>
        <Button label={`✉ ${CONTACT}`} onPress={() => Linking.openURL(`mailto:${CONTACT}?subject=${encodeURIComponent('Chart-BoursafrikIA')}`)} />
      </Card>
      <Card>
        <Pressable onPress={() => router.push('/legal/sources')}><Txt color={th.accent}>{fr ? 'Sources des données →' : 'Data sources →'}</Txt></Pressable>
        <View style={{ height: space.sm }} />
        <Pressable onPress={() => router.push('/legal/terms')}><Txt color={th.accent}>{fr ? 'Conditions d’utilisation →' : 'Terms of use →'}</Txt></Pressable>
        <View style={{ height: space.sm }} />
        <Pressable onPress={() => router.push('/legal/privacy')}><Txt color={th.accent}>{fr ? 'Confidentialité →' : 'Privacy →'}</Txt></Pressable>
      </Card>
    </Screen>
  );
}
