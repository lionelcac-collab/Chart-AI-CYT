// Top-bar actions shown on every page (desktop top nav and phone header):
// Premium / « Mon abonnement », « Actualiser », and the account menu (👤).
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { MARKET_LABEL } from '@chart-boursafrikia/core';
import { api } from '../lib/api';
import { useT } from '../i18n';
import { fmtShortDate, openManageSubscription, useSubscription } from '../lib/subscription';
import { supabase } from '../lib/supabase';
import { useSettings } from '../settings';
import { CHECKOUT_FLAG } from '../lib/purchases';
import { radius, space, useTheme } from '../theme';

const H = 36;

/** Visitors: « Créer un compte » next to Premium (accent, filled). */
export function SignUpAction({ compact }: { compact?: boolean }) {
  const th = useTheme();
  const { lang } = useT();
  const s = useSubscription();
  if (s.user) return null;
  const fr = lang === 'fr';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Créer un compte' : 'Create an account'} onPress={() => router.push('/auth')}
      style={({ pressed }) => ({ height: H, justifyContent: 'center', paddingHorizontal: compact ? 10 : 14, borderRadius: radius.md, backgroundColor: th.accent, opacity: pressed ? 0.85 : 1 })}>
      <Text numberOfLines={1} style={{ color: th.accentText, fontWeight: '800', fontSize: 14 }}>{compact ? (fr ? 'S’inscrire' : 'Sign up') : (fr ? 'Créer un compte' : 'Create account')}</Text>
    </Pressable>
  );
}

/** 🔍 Quick search of a stock, from any page. */
export function SearchButton() {
  const th = useTheme();
  const { lang } = useT();
  const fr = lang === 'fr';
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const term = q.trim();
  const res = useQuery({ queryKey: ['quick-search', term], queryFn: () => api.search(term), enabled: open && term.length >= 2, staleTime: 5 * 60_000 });
  const go = (id: string) => { setOpen(false); setQ(''); router.push({ pathname: '/asset/[id]', params: { id } }); };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Rechercher une action' : 'Search a stock'} onPress={() => setOpen(true)} hitSlop={4}
        style={({ pressed }) => ({ width: H, height: H, borderRadius: H / 2, borderWidth: 1, borderColor: th.border, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
        <Text style={{ fontSize: 15 }}>🔍</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel={fr ? 'Fermer la recherche' : 'Close search'} onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', paddingTop: 60, paddingHorizontal: 12 }}>
          <Pressable onPress={() => {}} style={{ width: '100%', maxWidth: 560, maxHeight: '80%', backgroundColor: th.card, borderRadius: radius.lg, borderWidth: 1, borderColor: th.border, padding: space.md, gap: space.sm }}>
            <TextInput autoFocus value={q} onChangeText={setQ} placeholder={fr ? 'Nom ou code : Sonatel, SNTS, Dangote…' : 'Name or ticker: Sonatel, SNTS, Dangote…'} placeholderTextColor={th.textMuted}
              accessibilityLabel={fr ? 'Rechercher une action' : 'Search a stock'} onSubmitEditing={() => { const f = res.data?.[0]; if (f) go(f.id); }}
              style={{ backgroundColor: th.bg, color: th.text, borderRadius: radius.md, padding: space.md, borderWidth: 1, borderColor: th.border, fontSize: 16 }} />
            <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 420 }}>
              {term.length < 2 ? <Text style={{ color: th.textMuted, fontSize: 13, padding: 6 }}>{fr ? '11 bourses africaines, environ 1 100 actions.' : '11 African exchanges, about 1,100 stocks.'}</Text>
                : res.isLoading ? <Text style={{ color: th.textMuted, fontSize: 13, padding: 6 }}>{fr ? 'Recherche…' : 'Searching…'}</Text>
                : !(res.data ?? []).length ? <Text style={{ color: th.textMuted, fontSize: 13, padding: 6 }}>{fr ? 'Aucun résultat.' : 'No result.'}</Text>
                : (res.data ?? []).slice(0, 30).map((a) => (
                  <Pressable key={a.id} accessibilityRole="link" onPress={() => go(a.id)} style={(st) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 6, borderRadius: radius.sm, backgroundColor: (st as { hovered?: boolean }).hovered ? th.cardAlt : 'transparent' })}>
                    <Text style={{ color: th.text, fontWeight: '800', fontSize: 14, minWidth: 64 }}>{a.ticker}</Text>
                    <Text numberOfLines={1} style={{ color: th.text, fontSize: 14, flex: 1 }}>{a.name}</Text>
                    <Text style={{ color: th.textMuted, fontSize: 12 }}>{MARKET_LABEL[a.market]?.short ?? a.market}</Text>
                  </Pressable>
                ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

/** Gold « Passer Premium » (free) — or « Premium ✓ » + outline « Mon abonnement » (subscriber). */
export function PremiumAction({ compact, pill = true }: { compact?: boolean; pill?: boolean }) {
  const th = useTheme();
  const { lang } = useT();
  const s = useSubscription();
  const fr = lang === 'fr';
  if (!s.premium) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Passer Premium' : 'Go Premium'} onPress={() => router.push('/premium')}
        style={({ pressed }) => ({ height: H, justifyContent: 'center', paddingHorizontal: compact ? 12 : 16, borderRadius: radius.md, backgroundColor: th.gold, opacity: pressed ? 0.85 : 1 })}>
        <Text numberOfLines={1} style={{ color: th.goldText, fontWeight: '800', fontSize: 14 }}>{compact ? 'Premium' : (fr ? 'Passer Premium' : 'Go Premium')}</Text>
      </Pressable>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {!compact && pill ? (
        <View style={{ height: 28, justifyContent: 'center', paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: th.cardAlt, borderWidth: 1, borderColor: th.gold }}>
          <Text style={{ color: th.text, fontWeight: '800', fontSize: 12 }}>Premium ✓</Text>
        </View>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Mon abonnement' : 'My subscription'} onPress={() => router.push({ pathname: '/more', params: { section: 'abonnement' } })}
        style={({ pressed }) => ({ height: H, justifyContent: 'center', paddingHorizontal: compact ? 10 : 14, borderRadius: radius.md, borderWidth: 1, borderColor: th.gold, opacity: pressed ? 0.85 : 1 })}>
        <Text numberOfLines={1} style={{ color: th.text, fontWeight: '700', fontSize: 14 }}>{compact ? (fr ? '✓ Abonnement' : '✓ Subscription') : (fr ? 'Mon abonnement' : 'My subscription')}</Text>
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------- new version detection (web)
// The web build has no service worker: a new deployment is detected by comparing the entry script of the live index.html with the running one.
function runningEntry(): string | null {
  if (typeof document === 'undefined') return null;
  const s = Array.from(document.querySelectorAll('script[src]')).map((e) => e.getAttribute('src') ?? '').find((x) => /\/_expo\/static\/js\/web\/entry-/.test(x));
  return s ?? null;
}
async function liveEntry(): Promise<string | null> {
  try {
    const html = await (await fetch(`/?v=${Date.now()}`, { cache: 'no-store' })).text();
    return html.match(/\/_expo\/static\/js\/web\/entry-[^"']+\.js/)?.[0] ?? null;
  } catch { return null; }
}
// One shared checker for the whole app (several components read it).
let updateAvailable = false;
let started = false;
const listeners = new Set<(v: boolean) => void>();
function startChecker() {
  if (started || Platform.OS !== 'web') return;
  started = true;
  const mine = runningEntry();
  if (!mine) return;
  const check = async () => {
    if (updateAvailable) return;
    const live = await liveEntry();
    if (live && !mine.endsWith(live) && !live.endsWith(mine)) { updateAvailable = true; listeners.forEach((l) => l(true)); }
  };
  setInterval(check, 10 * 60_000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  setTimeout(check, 30_000);
}
export function useNewVersion() {
  const [available, setAvailable] = useState(updateAvailable);
  useEffect(() => { startChecker(); listeners.add(setAvailable); return () => { listeners.delete(setAvailable); }; }, []);
  return available;
}

/** Round « Actualiser » button: refetches the data of the page shown (page and filters are kept), or installs a new version. */
export function RefreshButton() {
  const th = useTheme();
  const { lang } = useT();
  const fr = lang === 'fr';
  const qc = useQueryClient();
  const fetching = useIsFetching() > 0;
  const update = useNewVersion();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const spin = useRef(new Animated.Value(0)).current;
  const spinning = busy || (fetching && busy);
  useEffect(() => {
    if (!spinning) { spin.stopAnimation(); spin.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [spinning]);
  const flash = (t: string) => { setNote(t); setTimeout(() => setNote(null), 3500); };
  const onPress = async () => {
    if (busy) return;
    if (update && typeof window !== 'undefined') { window.location.reload(); return; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { flash(fr ? 'Hors connexion, données gardées' : 'Offline, data kept'); return; }
    setBusy(true);
    try {
      // Only the queries of the screens on display are refetched; cached data stays visible meanwhile and on failure.
      await qc.refetchQueries({ type: 'active' });
      const hm = new Date().toLocaleTimeString(fr ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
      flash(fr ? `Mis à jour à ${hm}` : `Updated at ${hm}`);
    } catch { flash(fr ? 'Hors connexion, données gardées' : 'Offline, data kept'); }
    finally { setBusy(false); }
  };
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Actualiser la page' : 'Refresh the page'} onPress={onPress} hitSlop={4}
        style={({ pressed }) => ({ width: H, height: H, borderRadius: H / 2, borderWidth: 1, borderColor: update ? th.gold : th.border, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
        <Animated.Text style={{ color: update ? th.gold : th.text, fontSize: 18, lineHeight: 20, transform: [{ rotate }] }}>↻</Animated.Text>
        {update ? <View style={{ position: 'absolute', top: 2, right: 2, width: 8, height: 8, borderRadius: 4, backgroundColor: th.gold }} /> : null}
      </Pressable>
      {note ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: H + 6, right: 0, backgroundColor: th.card, borderWidth: 1, borderColor: th.border, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 6, zIndex: 50 }}>
          <Text numberOfLines={1} style={{ color: th.text, fontSize: 12, fontWeight: '600' }}>{note}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Thin notice under the top bar when a new version has been deployed. */
export function UpdateNotice() {
  const th = useTheme();
  const { lang } = useT();
  const update = useNewVersion();
  if (!update) return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => window.location.reload()}
      style={{ backgroundColor: th.cardAlt, borderBottomWidth: 1, borderBottomColor: th.gold, paddingVertical: 6, paddingHorizontal: space.md }}>
      <Text style={{ color: th.text, fontSize: 12, fontWeight: '700', textAlign: 'center' }}>{lang === 'fr' ? 'Nouvelle version disponible – Actualiser' : 'New version available – Refresh'}</Text>
    </Pressable>
  );
}

/** 👤 account menu: name, « Mon abonnement » second, then the usual account entries. */
export function AccountMenu() {
  const th = useTheme();
  const { lang } = useT();
  const fr = lang === 'fr';
  const s = useSubscription();
  const qc = useQueryClient();
  const { setPlan } = useSettings();
  const [open, setOpen] = useState(false);
  const go = (fn: () => void) => () => { setOpen(false); fn(); };
  const entries: [string, () => void][] = s.user ? [
    [`💳 ${fr ? 'Mon abonnement' : 'My subscription'}${s.premium ? ' · Premium ✓' : ''}`, () => router.push({ pathname: '/more', params: { section: 'abonnement' } })],
    ...(s.sub ? [[`↗ ${fr ? 'Gérer mon abonnement' : 'Manage my subscription'}`, () => { void openManageSubscription(s.email, true); }] as [string, () => void]] : []),
    [`🔔 ${fr ? 'Mes alertes' : 'My alerts'}`, () => router.push('/alertes')],
    [`🧭 ${fr ? 'Mon profil investisseur' : 'My investor profile'}`, () => router.push('/profil')],
    ...(s.isAdmin ? [[`⚙ ${fr ? 'Administration' : 'Administration'}`, () => router.push('/admin')] as [string, () => void]] : []),
    [`≡ ${fr ? 'Compte et réglages' : 'Account & settings'}`, () => router.push('/more')],
    [`? ${fr ? 'Aide et contact' : 'Help & contact'}`, () => router.push('/aide')],
    [fr ? 'Se déconnecter' : 'Sign out', async () => { await supabase?.auth.signOut(); setPlan('free'); qc.invalidateQueries(); }],
  ] : [
    [`✚ ${fr ? 'Créer un compte gratuit' : 'Create a free account'}`, () => router.push('/auth')],
    [`→ ${fr ? 'Se connecter' : 'Sign in'}`, () => router.push({ pathname: '/auth', params: { mode: 'signin' } })],
    [`✦ ${fr ? 'Offres Premium' : 'Premium offers'}`, () => router.push('/premium')],
    [`≡ ${fr ? 'Réglages' : 'Settings'}`, () => router.push('/more')],
    [`? ${fr ? 'Aide et contact' : 'Help & contact'}`, () => router.push('/aide')],
  ];
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Menu du compte' : 'Account menu'} onPress={() => setOpen(true)} hitSlop={4}
        style={({ pressed }) => ({ width: H, height: H, borderRadius: H / 2, borderWidth: 1, borderColor: th.border, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
        <Text style={{ fontSize: 16 }}>👤</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel={fr ? 'Fermer le menu' : 'Close menu'} onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' }}>
          <Pressable onPress={() => {}} style={{ position: 'absolute', top: 56, right: 12, width: 280, maxWidth: '92%', backgroundColor: th.card, borderWidth: 1, borderColor: th.border, borderRadius: radius.md, paddingVertical: 6 }}>
            <View style={{ paddingHorizontal: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: th.grid }}>
              <Text numberOfLines={1} style={{ color: th.text, fontWeight: '800', fontSize: 14 }}>{s.user ? s.email : (fr ? 'Non connecté' : 'Not signed in')}</Text>
              {s.user ? <Text style={{ color: th.textMuted, fontSize: 12 }}>{s.formula}{s.premium && s.endDate ? ` · ${fr ? 'jusqu’au' : 'until'} ${fmtShortDate(s.endDate)}` : ''}</Text> : null}
            </View>
            {entries.map(([label, fn]) => (
              <Pressable key={label} accessibilityRole="menuitem" onPress={go(fn)}
                style={(st) => ({ paddingHorizontal: space.md, paddingVertical: 10, backgroundColor: (st as { hovered?: boolean }).hovered ? th.cardAlt : 'transparent' })}>
                <Text style={{ color: th.text, fontSize: 14 }}>{label}</Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

/**
 * Back from a Stripe payment (the payment page is on stripe.com): the plan is refreshed when the user returns,
 * and « Bienvenue dans Premium » is shown once Premium is active (granted by the webhook, usually within seconds).
 */
export function PremiumWelcome() {
  const th = useTheme();
  const { lang } = useT();
  const qc = useQueryClient();
  const { plan, setPlan } = useSettings();
  const [show, setShow] = useState(false);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let tries = 0;
    const started = () => { try { return Number(window.localStorage.getItem(CHECKOUT_FLAG) ?? 0); } catch { return 0; } };
    const check = async () => {
      const t0 = started();
      if (!t0 || Date.now() - t0 > 6 * 3600_000) { setWaiting(false); return; }
      const p = await api.plan().catch(() => 'free' as const);
      if (p === 'premium') {
        try { window.localStorage.removeItem(CHECKOUT_FLAG); } catch { /* ignore */ }
        setPlan('premium'); setWaiting(false); setShow(true);
        qc.invalidateQueries();
        return;
      }
      // Payment page left without paying, or webhook not received yet: check a few more times.
      if (++tries < 24) { setWaiting(document.visibilityState === 'visible'); timer = setTimeout(check, 5000); } else setWaiting(false);
    };
    const onVis = () => { if (document.visibilityState === 'visible') { tries = 0; if (timer) clearTimeout(timer); void check(); } };
    void check();
    document.addEventListener('visibilitychange', onVis);
    return () => { if (timer) clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  const fr = lang === 'fr';
  if (show) {
    return (
      <View accessibilityRole="alert" style={{ backgroundColor: th.gold, paddingVertical: 10, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ color: th.goldText, fontWeight: '800', fontSize: 14, flex: 1, textAlign: 'center' }}>✦ {fr ? 'Bienvenue dans Premium ! Toutes les fonctionnalités sont débloquées.' : 'Welcome to Premium! Every feature is unlocked.'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Fermer' : 'Close'} onPress={() => setShow(false)} hitSlop={8}><Text style={{ color: th.goldText, fontSize: 16, fontWeight: '800' }}>✕</Text></Pressable>
      </View>
    );
  }
  if (waiting && plan !== 'premium') {
    return (
      <View style={{ backgroundColor: th.cardAlt, paddingVertical: 6, paddingHorizontal: space.md }}>
        <Text style={{ color: th.text, fontSize: 12, fontWeight: '700', textAlign: 'center' }}>{fr ? 'Vérification de votre paiement Stripe…' : 'Checking your Stripe payment…'}</Text>
      </View>
    );
  }
  return null;
}
