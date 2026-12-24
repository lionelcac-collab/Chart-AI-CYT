/**
 * App chrome: desktop top navigation, brand strip, home hero, responsive columns and footer.
 * Desktop = web viewport ≥ 900 px: top nav replaces the bottom tab bar and content gets a wide grid.
 */
import { useQuery } from '@tanstack/react-query';
import { router, usePathname } from 'expo-router';
import { BasketIcon } from './Basket';
import { AccountMenu, PremiumAction, RefreshButton, SearchButton, SignUpAction } from './HeaderActions';
import type { ReactNode } from 'react';
import { Image, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { APP_NAME, ACTIVE_MARKETS, MARKET_LABEL } from '@chart-boursafrikia/core';
import { useT } from '../i18n';
import { useSettings } from '../settings';
import { api } from '../lib/api';
import { supabase, currentUser } from '../lib/supabase';
import { font, radius, space, useTheme } from '../theme';

export const DESKTOP_MIN = 900;
export const CONTENT_MAX = 1240;

export function useIsDesktop() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= DESKTOP_MIN;
}

const copy = {
  fr: {
    tagline: 'Analyse IA des bourses africaines',
    badge: '✦ Analyse IA avancée',
    heroTitle: 'L’intelligence artificielle au service des bourses africaines',
    heroSub: 'Cours officiels, plus bas / plus hauts, supports et résistances, scénarios et consensus calculés par IA sur les actions de 11 bourses africaines : BRVM, BVMAC, NGX, JSE, EGX, Casablanca, Nairobi, Ghana, Dar es Salaam, Ouganda et Rwanda.',
    askAi: 'Demander à l’assistant IA', explore: 'Explorer les actions', premium: 'Premium', signIn: 'Connexion',
    strip: 'Analyse IA · Bourses africaines',
    markets: [['BRVM', '8 pays UEMOA'], ['BVMAC', '6 pays CEMAC'], ['NGX', 'Nigeria']],
    footer: 'Analyse IA des marchés boursiers africains — données issues des bulletins officiels et de fournisseurs licenciés.',
    disclaimer: 'Estimations statistiques, pas une garantie ni un conseil en investissement.',
  },
  en: {
    tagline: 'AI analysis of African stock markets',
    badge: '✦ Advanced AI analysis',
    heroTitle: 'Artificial intelligence for African stock markets',
    heroSub: 'Official prices, lows / highs, supports and resistances, AI-computed scenarios and consensus on stocks of 11 African exchanges: BRVM, BVMAC, NGX, JSE, EGX, Casablanca, Nairobi, Ghana, Dar es Salaam, Uganda and Rwanda.',
    askAi: 'Ask the AI assistant', explore: 'Explore stocks', premium: 'Premium', signIn: 'Sign in',
    strip: 'AI analysis · African markets',
    markets: [['BRVM', '8 WAEMU countries'], ['BVMAC', '6 CEMAC countries'], ['NGX', 'Nigeria']],
    footer: 'AI analysis of African stock markets — data from official bulletins and licensed providers.',
    disclaimer: 'Statistical estimates, not a guarantee nor investment advice.',
  },
} as const;

export function useChromeCopy() { const { lang } = useT(); return copy[lang]; }

function Logo({ size = 22 }: { size?: number }) {
  const th = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Image source={require('../../assets/logo-mark.png')} accessibilityLabel="logo" style={{ width: size + 18, height: size + 18, borderRadius: (size + 18) * 0.22 }} />
      <Text style={{ color: th.text, fontSize: size, fontWeight: '800', letterSpacing: -0.3 }}>{APP_NAME}</Text>
    </View>
  );
}

/** Desktop header: logo + tagline, main navigation, Premium / sign-in. */
export function TopNav() {
  const th = useTheme();
  const { t, lang } = useT();
  const c = useChromeCopy();
  const { plan } = useSettings();
  const path = usePathname();
  const { width } = useWindowDimensions();
  const items: [string, string, string][] = [
    ['/', t.tabs.dashboard, '◎'], ['/screener', t.tabs.screener, '⌕'], ['/watchlist', t.tabs.watchlist, '☆'],
    ['/assistant', t.tabs.assistant, '✦'], ['/previsions', lang === 'en' ? 'Forecasts' : 'Prévisions', '🔮'], ['/more', t.tabs.more, '≡'],
  ];
  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));
  return (
    <View accessibilityRole="header" style={{ backgroundColor: th.card, borderBottomWidth: 1, borderBottomColor: th.border }}>
      <View style={{ maxWidth: CONTENT_MAX, width: '100%', alignSelf: 'center', paddingHorizontal: space.xl, paddingVertical: space.md, flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
        <Pressable accessibilityRole="link" accessibilityLabel={lang === 'fr' ? 'Retour à l’accueil' : 'Back to home'} onPress={() => router.navigate('/')} style={{ gap: 2, cursor: 'pointer' } as never}>
          <Logo size={width >= 1400 ? 22 : 18} />
          {width >= 1400 ? <Text style={{ color: th.textMuted, fontSize: font.xs, fontWeight: '600', marginLeft: 48 }}>{c.tagline}</Text> : null}
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 2, flex: 1, justifyContent: 'center', flexWrap: 'wrap' }}>
          {items.map(([href, label, icon]) => {
            const active = isActive(href);
            const ai = href === '/assistant';
            return (
              <Pressable key={href} accessibilityRole="link" accessibilityState={{ selected: active }} onPress={() => router.navigate(href as never)}
                style={(state) => ({
                  flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: width >= 1400 ? 14 : 9, paddingVertical: 9, borderRadius: radius.pill,
                  backgroundColor: active ? th.accent : (state as { hovered?: boolean }).hovered ? th.cardAlt : 'transparent',
                  borderWidth: ai && !active ? 1 : 0, borderColor: th.accent,
                })}>
                <Text style={{ color: active ? th.accentText : ai ? th.accent : th.textMuted, fontSize: 14 }}>{icon}</Text>
                <Text style={{ color: active ? th.accentText : th.text, fontSize: 14, fontWeight: active ? '700' : '600' }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          <SearchButton />
          <SignUpAction compact={width < 1400} />
          <PremiumAction pill={width >= 1400} compact={width < 1100} />
          <BasketIcon size={18} />
          <AlertBell size={18} />
          <RefreshButton />
          <AccountMenu />
        </View>
      </View>
    </View>
  );
}

/** Bell with the number of unread alert notifications (signed-in users). */
export function AlertBell({ size = 16 }: { size?: number }) {
  const th = useTheme();
  const user = useQuery({ queryKey: ['user'], queryFn: currentUser, staleTime: Infinity });
  const ev = useQuery({ queryKey: ['alert-events'], queryFn: () => api.alertEvents(100), enabled: !!user.data, refetchInterval: 10 * 60_000 });
  if (!user.data) return null;
  const n = (ev.data ?? []).filter((e) => !e.read_at).length;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={n ? `${n} alertes non lues` : 'Alertes'} onPress={() => router.push('/alertes')} hitSlop={8} style={{ paddingHorizontal: 4 }}>
      <Text style={{ fontSize: size }}>🔔</Text>
      {n ? (
        <View style={{ position: 'absolute', top: -4, right: -6, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: th.down, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}>
          <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{n > 99 ? '99+' : n}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Phone header on every screen: logo (back to home), basket, alerts, Premium / « Mon abonnement », « Actualiser », account menu. */
export function BrandStrip() {
  const th = useTheme();
  const { lang } = useT();
  const { width } = useWindowDimensions();
  const showName = width >= 520;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 }}>
      <Pressable accessibilityRole="link" accessibilityLabel={lang === 'fr' ? 'Retour à l’accueil' : 'Back to home'} onPress={() => router.navigate('/')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, minWidth: 0, cursor: 'pointer' } as never}>
        <Image source={require('../../assets/logo-mark.png')} accessibilityIgnoresInvertColors style={{ width: 30, height: 30, borderRadius: 7 }} />
        {showName ? <Text style={{ color: th.text, fontSize: 14, fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>{APP_NAME}</Text> : null}
      </Pressable>
      <View style={{ flex: 1 }} />
      <BasketIcon size={16} />
      <AlertBell size={16} />
      <SignUpAction compact />
      <PremiumAction compact />
      <SearchButton />
      <RefreshButton />
      <AccountMenu />
    </View>
  );
}

/** Home hero: tells immediately that this is advanced AI analysis of African markets. */
export function Hero() {
  const th = useTheme();
  const c = useChromeCopy();
  const { lang } = useT();
  const desktop = useIsDesktop();
  // Compact on phones: title, one short line, two actions (the exchange buttons are right below).
  return (
    <View style={{ backgroundColor: '#161B1E', borderWidth: th.mode === 'dark' ? 1 : 0, borderColor: '#2A3438', borderRadius: radius.lg, padding: desktop ? 40 : space.lg, gap: desktop ? space.md : space.sm, overflow: 'hidden' }}>
      <Image source={require('../../assets/splash-icon.png')} accessibilityIgnoresInvertColors style={{ position: 'absolute', right: desktop ? 30 : -50, top: desktop ? 10 : -10, width: desktop ? 380 : 170, height: desktop ? 380 : 170, opacity: desktop ? 0.9 : 0.18 }} />
      <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(110,236,242,0.16)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
        <Text style={{ color: '#6EECF2', fontWeight: '800', fontSize: 11, letterSpacing: 0.4 }}>{c.badge.toUpperCase()} · {lang === 'fr' ? '11 BOURSES AFRICAINES' : '11 AFRICAN EXCHANGES'}</Text>
      </View>
      <Text accessibilityRole="header" style={{ color: '#FFFFFF', fontSize: desktop ? 40 : 21, lineHeight: desktop ? 46 : 27, fontWeight: '800', maxWidth: desktop ? 680 : undefined, letterSpacing: -0.4 }}>{c.heroTitle}</Text>
      {desktop ? <Text style={{ color: '#B5C6C9', fontSize: 17, lineHeight: 25, maxWidth: 660 }}>{c.heroSub}</Text>
        : <Text style={{ color: '#B5C6C9', fontSize: 13, lineHeight: 18 }}>{lang === 'fr' ? 'Cours officiels, analyses IA, prévisions et consensus.' : 'Official prices, AI analysis, forecasts and consensus.'}</Text>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: desktop ? space.sm : 2 }}>
        <Pressable accessibilityRole="button" onPress={() => router.navigate('/assistant')} style={{ backgroundColor: '#6EECF2', paddingHorizontal: desktop ? 20 : 14, paddingVertical: desktop ? 12 : 9, borderRadius: radius.md }}>
          <Text style={{ color: '#04191B', fontWeight: '800', fontSize: desktop ? 15 : 14 }}>✦ {c.askAi}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.navigate('/screener')} style={{ borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)', paddingHorizontal: desktop ? 20 : 14, paddingVertical: desktop ? 12 : 9, borderRadius: radius.md }}>
          <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: desktop ? 15 : 14 }}>{c.explore} →</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Side-by-side columns on desktop, stacked on phones. `flex` sets each column's relative width. */
export function Columns({ children, flex }: { children: ReactNode[]; flex?: number[] }) {
  const desktop = useIsDesktop();
  if (!desktop) return <>{children}</>;
  return (
    <View style={{ flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' }}>
      {children.map((col, i) => <View key={i} style={{ flex: flex?.[i] ?? 1, minWidth: 0, gap: space.lg }}>{col}</View>)}
    </View>
  );
}

export function Footer() {
  const th = useTheme();
  const c = useChromeCopy();
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: th.border, paddingTop: space.lg, marginTop: space.xl, gap: 4 }}>
      <Pressable accessibilityRole="link" accessibilityLabel={c === copy.fr ? 'Retour à l’accueil' : 'Back to home'} onPress={() => router.navigate('/')} style={{ alignSelf: 'flex-start', cursor: 'pointer' } as never}>
        <Logo size={16} />
      </Pressable>
      <Text style={{ color: th.textMuted, fontSize: font.sm }}>{c.footer}</Text>
      <Text style={{ color: th.textMuted, fontSize: font.xs }}>{c.disclaimer}</Text>
    </View>
  );
}

/** Exchanges as always-visible buttons in a grid (optionally with an "All" button first). */
export function MarketButtons<T extends string>({ value, onChange, allLabel }: { value: T | undefined; onChange: (m: T | undefined) => void; allLabel?: string }) {
  const th = useTheme();
  const { lang } = useT();
  const desktop = useIsDesktop();
  const items: [T | undefined, string, string][] = [
    ...(allLabel ? [[undefined, allLabel, lang === 'fr' ? `${ACTIVE_MARKETS.length} bourses` : `${ACTIVE_MARKETS.length} exchanges`] as [T | undefined, string, string]] : []),
    ...ACTIVE_MARKETS.map((code) => [code as T, MARKET_LABEL[code]?.short ?? code, MARKET_LABEL[code]?.[lang] ?? ''] as [T | undefined, string, string]),
  ];
  const basis = desktop ? '15%' : '22%';
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {items.map(([v, label, sub]) => {
        const active = value === v;
        return (
          <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(v)}
            style={{ flexGrow: 1, flexBasis: basis, minWidth: 70, alignItems: 'center', paddingVertical: 8, paddingHorizontal: 4, borderRadius: radius.md, borderWidth: 1,
              backgroundColor: active ? th.accent : th.card, borderColor: active ? th.accent : th.border }}>
            <Text style={{ color: active ? th.accentText : th.text, fontWeight: '800', fontSize: 14 }}>{label}</Text>
            <Text numberOfLines={1} style={{ color: active ? th.accentText : th.textMuted, fontSize: 10, marginTop: 1 }}>{sub}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
