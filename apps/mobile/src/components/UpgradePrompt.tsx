// One consistent "go Premium" invitation wherever a feature or limit is reserved to Premium.
// Hidden for Premium users. `reason` says what Premium unlocks at that spot.
import { router } from 'expo-router';
import { View } from 'react-native';
import { useT } from '../i18n';
import { useSettings } from '../settings';
import { monthlyPriceLabel } from '../lib/region';
import { space, useTheme } from '../theme';
import { Button, Txt } from './ui';

export function UpgradePrompt({ reason, compact, force }: { reason: string; compact?: boolean; force?: boolean }) {
  const th = useTheme();
  const { lang } = useT();
  const { plan } = useSettings();
  if (plan === 'premium' && !force) return null;
  const fr = lang === 'fr';
  const label = fr ? `✦ Passer à Premium · ${monthlyPriceLabel('fr')} / mois` : `✦ Go Premium · ${monthlyPriceLabel('en')} / month`;
  return (
    <View style={{ borderWidth: 1, borderColor: th.accent, backgroundColor: th.cardAlt, borderRadius: 12, padding: compact ? space.sm : space.md, gap: space.sm }}>
      <Txt size="sm">🔒 {reason}</Txt>
      <Button label={label} onPress={() => router.push('/premium')} />
    </View>
  );
}

/** Small "✦ Premium" marker for menu items and buttons leading to a Premium feature (free plan only). */
export function usePremiumBadge(): string | undefined {
  const { plan } = useSettings();
  return plan === 'premium' ? undefined : '✦ Premium';
}
