import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Button, Card, Screen, Txt } from '../components/ui';
import { api } from '../lib/api';
import { useT } from '../i18n';
import { supabase } from '../lib/supabase';
import { radius, space, useTheme } from '../theme';

type Tab = 'signup' | 'signin' | 'forgot';
type Step = 'form' | 'code' | 'newpw';

/**
 * Account creation and sign-in.
 * - « Créer un compte »: e-mail + password → one-time code by e-mail (proves the address) → account created with that password.
 * - « Se connecter »: password, or a one-time code by e-mail.
 * - « Mot de passe oublié »: code by e-mail → choose a new password.
 */
export default function Auth() {
  const th = useTheme();
  const { lang } = useT();
  const fr = lang === 'fr';
  const { next, plan, currency, mode: modeParam } = useLocalSearchParams<{ next?: string; plan?: string; currency?: string; mode?: string }>();
  const toPremium = next === 'premium';
  const [tab, setTab] = useState<Tab>(modeParam === 'signin' ? 'signin' : modeParam === 'forgot' ? 'forgot' : 'signup');
  const [step, setStep] = useState<Step>('form');
  const [withCode, setWithCode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [show, setShow] = useState(false);
  const [accept, setAccept] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const input = { backgroundColor: th.card, color: th.text, borderRadius: radius.md, padding: space.md, borderWidth: 1, borderColor: th.border, fontSize: 16 } as const;
  const mail = email.trim().toLowerCase();
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail);
  const pwOk = password.length >= 10;

  const switchTab = (t: Tab) => { setTab(t); setStep('form'); setErr(null); setInfo(null); setCode(''); };

  async function afterSignIn(created = false) {
    if (toPremium) { router.replace({ pathname: '/premium', params: { connecte: '1', plan: plan ?? 'yearly', currency: currency ?? 'XOF' } }); return; }
    const p = created ? null : await api.investorProfile().catch(() => null);
    if (p) { if (router.canGoBack()) router.back(); else router.replace('/'); } else router.replace({ pathname: '/profil', params: { first: '1' } });
  }

  async function sendCode(createUser: boolean) {
    if (!supabase) return;
    setBusy(true); setErr(null); setInfo(null);
    const { error } = await supabase.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: createUser, data: { language: lang } } });
    setBusy(false);
    if (error) {
      setErr(/signups not allowed|not found|user not found/i.test(error.message)
        ? (fr ? 'Aucun compte avec cet e-mail. Créez-en un dans l’onglet « Créer un compte ».' : 'No account with this e-mail. Create one in the « Create account » tab.')
        : /rate|seconds/i.test(error.message) ? (fr ? 'Patientez une minute avant de redemander un code.' : 'Please wait a minute before asking for another code.')
        : error.message);
      return;
    }
    setStep('code'); setInfo(fr ? `Code envoyé à ${mail}. Saisissez-le ci-dessous (pensez aux indésirables).` : `Code sent to ${mail}. Enter it below (check your spam folder).`);
  }

  async function verifyCode() {
    if (!supabase) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.verifyOtp({ email: mail, token: code.trim(), type: 'email' });
    if (error) { setBusy(false); setErr(fr ? 'Code incorrect ou expiré.' : 'Wrong or expired code.'); return; }
    if (tab === 'signup') {
      // The address is verified: set the chosen password on the new account.
      const { error: e2 } = await supabase.auth.updateUser({ password });
      setBusy(false);
      if (e2 && !/same/i.test(e2.message)) setInfo(fr ? 'Compte créé. Le mot de passe n’a pas pu être enregistré : définissez-le dans Plus → Compte.' : 'Account created. Set your password in More → Account.');
      await afterSignIn(true);
      return;
    }
    setBusy(false);
    if (tab === 'forgot') { setStep('newpw'); setInfo(null); return; }
    await afterSignIn();
  }

  async function signInPassword() {
    if (!supabase) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.signInWithPassword({ email: mail, password });
    setBusy(false);
    if (error) setErr(fr ? 'E-mail ou mot de passe incorrect. Mot de passe oublié ? Utilisez le lien ci-dessous.' : 'Wrong e-mail or password.'); else await afterSignIn();
  }

  async function saveNewPassword() {
    if (!supabase) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error && !/same/i.test(error.message)) { setErr(error.message); return; }
    await afterSignIn();
  }

  const pwField = (value: string, set: (v: string) => void, placeholder: string, onSubmit?: () => void, auto: 'new-password' | 'current-password' = 'new-password') => (
    <View style={{ justifyContent: 'center' }}>
      <TextInput style={[input, { paddingRight: 90 }]} value={value} onChangeText={set} placeholder={placeholder} placeholderTextColor={th.textMuted}
        secureTextEntry={!show} autoCapitalize="none" autoComplete={auto} accessibilityLabel={placeholder} onSubmitEditing={onSubmit} />
      <Pressable accessibilityRole="button" accessibilityLabel={show ? (fr ? 'Masquer le mot de passe' : 'Hide password') : (fr ? 'Afficher le mot de passe' : 'Show password')}
        onPress={() => setShow(!show)} style={{ position: 'absolute', right: 10, paddingHorizontal: 8, paddingVertical: 6 }}>
        <Txt size="sm" color={th.accent} weight="700">{show ? (fr ? 'Masquer' : 'Hide') : (fr ? 'Afficher' : 'Show')}</Txt>
      </Pressable>
    </View>
  );
  const emailField = (
    <TextInput style={input} value={email} onChangeText={setEmail} placeholder="email@exemple.com" placeholderTextColor={th.textMuted}
      keyboardType="email-address" autoCapitalize="none" autoComplete="email" accessibilityLabel="E-mail" />
  );
  const tabBtn = (t: Tab, label: string) => (
    <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} onPress={() => switchTab(t)}
      style={{ flex: 1, paddingVertical: 11, borderRadius: radius.md, alignItems: 'center', backgroundColor: tab === t ? th.accent : 'transparent' }}>
      <Txt weight="800" color={tab === t ? th.accentText : th.text}>{label}</Txt>
    </Pressable>
  );

  const benefits = fr
    ? ['3 analyses IA par jour', 'Assistant IA', 'Liste de suivi et portefeuille', 'Alertes de prix', 'Consensus et historique 3 ans']
    : ['3 AI analyses a day', 'AI assistant', 'Watchlist and portfolio', 'Price alerts', 'Consensus and 3-year history'];

  if (!supabase) return <Screen edges={['bottom']}><Card><Txt muted>{fr ? 'Indisponible en mode démo.' : 'Unavailable in demo mode.'}</Txt></Card></Screen>;

  return (
    <Screen edges={['bottom']}>
      <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: space.md }}>
        <Txt size="xl" weight="800">{tab === 'signup' ? (fr ? 'Créer votre compte gratuit' : 'Create your free account') : tab === 'signin' ? (fr ? 'Connexion' : 'Sign in') : (fr ? 'Mot de passe oublié' : 'Forgot password')}</Txt>
        {toPremium ? <Txt size="sm" muted>{fr ? 'Dernière étape avant le paiement : créez votre compte ou connectez-vous, puis vous revenez à l’offre choisie.' : 'Last step before payment: create your account or sign in, then you return to your offer.'}</Txt> : null}

        {tab !== 'forgot' ? (
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: radius.md + 4, backgroundColor: th.cardAlt }}>
            {tabBtn('signup', fr ? 'Créer un compte' : 'Create account')}
            {tabBtn('signin', fr ? 'Se connecter' : 'Sign in')}
          </View>
        ) : null}

        {tab === 'signup' && step === 'form' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {benefits.map((b) => <View key={b} style={{ borderRadius: 999, borderWidth: 1, borderColor: th.border, paddingHorizontal: 10, paddingVertical: 4 }}><Txt size="xs">✓ {b}</Txt></View>)}
          </View>
        ) : null}

        <Card>
          {step === 'code' ? (
            <View style={{ gap: space.sm }}>
              <TextInput style={[input, { letterSpacing: 6, fontSize: 22, textAlign: 'center' }]} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} placeholder="12345678" placeholderTextColor={th.textMuted}
                keyboardType="number-pad" maxLength={8} autoComplete="one-time-code" accessibilityLabel="Code" onSubmitEditing={verifyCode} />
              <Button label={tab === 'signup' ? (fr ? 'Valider et créer mon compte' : 'Verify and create my account') : (fr ? 'Valider' : 'Verify')} loading={busy} disabled={code.length < 6} onPress={verifyCode} />
              <Pressable onPress={() => sendCode(tab === 'signup')}><Txt size="sm" color={th.accent}>{fr ? 'Renvoyer le code' : 'Resend the code'}</Txt></Pressable>
              <Pressable onPress={() => { setStep('form'); setInfo(null); }}><Txt size="sm" muted>← {fr ? 'Modifier l’e-mail' : 'Change e-mail'}</Txt></Pressable>
            </View>
          ) : step === 'newpw' ? (
            <View style={{ gap: space.sm }}>
              <Txt size="sm">{fr ? 'Choisissez votre nouveau mot de passe (10 caractères minimum).' : 'Choose your new password (10 characters min.).'}</Txt>
              {pwField(password, setPassword, fr ? 'Nouveau mot de passe' : 'New password', saveNewPassword)}
              <Button label={fr ? 'Enregistrer et continuer' : 'Save and continue'} loading={busy} disabled={!pwOk} onPress={saveNewPassword} />
            </View>
          ) : tab === 'signup' ? (
            <View style={{ gap: space.sm }}>
              {emailField}
              {pwField(password, setPassword, fr ? 'Mot de passe' : 'Password')}
              <Txt size="xs" muted>{fr ? '10 caractères minimum.' : '10 characters minimum.'}{password && !pwOk ? (fr ? ` Encore ${10 - password.length}.` : ` ${10 - password.length} more.`) : ''}</Txt>
              {pwField(password2, setPassword2, fr ? 'Confirmation' : 'Confirm')}
              {password2 && password2 !== password ? <Txt size="xs" color={th.down}>{fr ? 'Les deux mots de passe sont différents.' : 'Passwords do not match.'}</Txt> : null}
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: accept }} onPress={() => setAccept(!accept)} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                <View style={{ width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: accept ? th.accent : th.border, backgroundColor: accept ? th.accent : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
                  {accept ? <Txt size="xs" color={th.accentText} weight="800">✓</Txt> : null}
                </View>
                <Txt size="sm" style={{ flex: 1 }}>
                  {fr ? 'J’accepte les ' : 'I accept the '}
                  <Txt size="sm" color={th.accent} onPress={() => router.push('/legal/terms')}>{fr ? 'conditions d’utilisation' : 'terms of use'}</Txt>
                  {fr ? ' et la ' : ' and the '}
                  <Txt size="sm" color={th.accent} onPress={() => router.push('/legal/privacy')}>{fr ? 'politique de confidentialité' : 'privacy policy'}</Txt>.
                </Txt>
              </Pressable>
              <Button label={fr ? 'Créer mon compte gratuit' : 'Create my free account'} loading={busy} disabled={!emailOk || !pwOk || password !== password2 || !accept} onPress={() => sendCode(true)} />
              <Txt size="xs" muted>{fr ? 'Un code vous est envoyé par e-mail pour confirmer votre adresse. Gratuit, sans carte bancaire.' : 'A code is sent by e-mail to confirm your address. Free, no card needed.'}</Txt>
            </View>
          ) : tab === 'signin' ? (
            <View style={{ gap: space.sm }}>
              {emailField}
              {withCode ? (
                <Button label={fr ? 'Recevoir un code de connexion' : 'Get a sign-in code'} loading={busy} disabled={!emailOk} onPress={() => sendCode(false)} />
              ) : (
                <>
                  {pwField(password, setPassword, fr ? 'Mot de passe' : 'Password', signInPassword, 'current-password')}
                  <Button label={fr ? 'Se connecter' : 'Sign in'} loading={busy} disabled={!emailOk || password.length < 6} onPress={signInPassword} />
                </>
              )}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <Pressable onPress={() => switchTab('forgot')}><Txt size="sm" color={th.accent}>{fr ? 'Mot de passe oublié ?' : 'Forgot password?'}</Txt></Pressable>
                <Pressable onPress={() => setWithCode(!withCode)}><Txt size="sm" color={th.accent}>{withCode ? (fr ? 'Utiliser mon mot de passe' : 'Use my password') : (fr ? 'Recevoir un code par e-mail' : 'Get a code by e-mail')}</Txt></Pressable>
              </View>
            </View>
          ) : (
            <View style={{ gap: space.sm }}>
              <Txt size="sm">{fr ? 'Saisissez votre e-mail : vous recevez un code pour choisir un nouveau mot de passe.' : 'Enter your e-mail: you will get a code to choose a new password.'}</Txt>
              {emailField}
              <Button label={fr ? 'Recevoir un code' : 'Get a code'} loading={busy} disabled={!emailOk} onPress={() => sendCode(false)} />
              <Pressable onPress={() => switchTab('signin')}><Txt size="sm" muted>← {fr ? 'Retour à la connexion' : 'Back to sign in'}</Txt></Pressable>
            </View>
          )}
          {info ? <Txt size="sm" color={th.up}>{info}</Txt> : null}
          {err ? <Txt size="sm" color={th.down}>{err}</Txt> : null}
        </Card>
        {tab === 'signup' && step === 'form' ? (
          <Pressable onPress={() => switchTab('signin')}><Txt size="sm" muted style={{ textAlign: 'center' }}>{fr ? 'Déjà un compte ? ' : 'Already have an account? '}<Txt size="sm" color={th.accent} weight="700">{fr ? 'Se connecter' : 'Sign in'}</Txt></Txt></Pressable>
        ) : tab === 'signin' && step === 'form' ? (
          <Pressable onPress={() => switchTab('signup')}><Txt size="sm" muted style={{ textAlign: 'center' }}>{fr ? 'Pas encore de compte ? ' : 'No account yet? '}<Txt size="sm" color={th.accent} weight="700">{fr ? 'Créer un compte gratuit' : 'Create a free account'}</Txt></Txt></Pressable>
        ) : null}
      </View>
    </Screen>
  );
}
