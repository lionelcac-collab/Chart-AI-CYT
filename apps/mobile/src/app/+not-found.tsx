import { router } from 'expo-router';
import { View } from 'react-native';
import { Button, Screen, Txt } from '../components/ui';
import { useT } from '../i18n';
import { space } from '../theme';

export default function NotFound() {
  const { lang } = useT();
  const fr = lang === 'fr';
  return (
    <Screen edges={['bottom']}>
      <View style={{ alignItems: 'center', gap: space.md, paddingVertical: 40 }}>
        <Txt size="xxl" weight="800">404</Txt>
        <Txt muted>{fr ? 'Cette page n’existe pas ou a été déplacée.' : 'This page does not exist or has moved.'}</Txt>
        <Button label={fr ? 'Retour à l’accueil' : 'Back to home'} onPress={() => router.replace('/')} />
        <Button variant="ghost" label={fr ? 'Rechercher une action' : 'Search a stock'} onPress={() => router.replace('/screener')} />
      </View>
    </Screen>
  );
}
