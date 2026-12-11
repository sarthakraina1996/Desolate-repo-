// Sign in to a brand workspace. Simulated in the demo: any team member's email signs in,
// with any password of six or more characters, or through the Google account picker.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LinearGradient } from 'expo-linear-gradient';

import { Logo } from '../components/brand';
import { showDialog } from '../components/dialog';
import { Avatar, Button, Field, Notice, OptionSheet } from '../components/ui';
import { normaliseEmail } from '../lib/format';
import { DEMO_LOGIN } from '../store/seed';
import { useStore } from '../store/store';
import { colors, GRADIENT, radius, space, type } from '../theme';

const FACES = [
  { name: 'Aanya Shah', avatar: 'aanya' },
  { name: 'Kabir Mehta', avatar: 'kabir' },
  { name: 'Sara Ali', avatar: 'sara' },
  { name: 'Dev Khanna', avatar: 'dev' },
] as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginScreen() {
  const { state, actions } = useStore();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);

  function finish(address: string, method: 'password' | 'google') {
    setBusy(true);
    setTimeout(() => {
      const result = actions.signIn(address, method);
      setBusy(false);
      if (!result.ok) setErrors({ form: result.error });
    }, 600);
  }

  function submit() {
    const next: typeof errors = {};
    if (!email.trim()) next.email = 'Enter your work email.';
    else if (!EMAIL_RE.test(email.trim())) next.email = 'That doesn’t look like an email address.';
    if (!password) next.password = 'Enter your password.';
    else if (password.length < 6) next.password = 'Passwords have at least 6 characters.';
    setErrors(next);
    if (next.email || next.password) return;
    finish(email.trim(), 'password');
  }

  function forgot() {
    showDialog({
      title: 'Reset your password',
      body: 'We’ll email you a link to choose a new password.',
      input: { placeholder: 'Work email', initial: email.trim() },
      actions: [
        { label: 'Cancel', style: 'cancel' },
        {
          label: 'Send link',
          style: 'primary',
          onPress: (value) =>
            showDialog({
              title: 'Check your inbox',
              body: `In the live app, a reset link goes to ${value.trim() || 'your email'}. The demo doesn’t send email.`,
            }),
        },
      ],
    });
  }

  function fillDemo() {
    setEmail(DEMO_LOGIN);
    setPassword('roster2026');
    setErrors({});
  }

  const known = state.workspace.team.some((m) => normaliseEmail(m.email) === normaliseEmail(email));

  return (
    <View style={[s.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <View style={s.inner}>
            <Logo width={168} style={{ alignSelf: 'center' }} />

            <LinearGradient
              colors={GRADIENT}
              start={{ x: 0, y: 1 }}
              end={{ x: 1, y: 0 }}
              style={s.hero}
            >
              <View style={{ flexDirection: 'row' }}>
                {FACES.map((f, i) => (
                  <View key={f.name} style={[s.face, { marginLeft: i ? -14 : 0, zIndex: 10 - i }]}>
                    <Avatar name={f.name} avatar={f.avatar} size={44} />
                  </View>
                ))}
                <View style={[s.face, s.more]}>
                  <Ionicons name="logo-whatsapp" size={20} color={colors.whatsapp} />
                  <Ionicons
                    name="mail"
                    size={16}
                    color={colors.primary}
                    style={{ marginLeft: 2 }}
                  />
                </View>
              </View>
              <Text style={s.heroText}>
                Agencies, their creators, campaigns and every WhatsApp and email, in one place.
              </Text>
            </LinearGradient>

            <Text style={[type.title, { fontSize: 28, marginBottom: 4 }]}>Sign in</Text>
            <Text style={[type.small, { marginBottom: space.lg }]}>
              Use the email your brand workspace invited.
            </Text>

            <View style={s.demo}>
              <Ionicons name="key-outline" size={20} color={colors.accentText} />
              <Text style={[type.small, { flex: 1, color: colors.text }]}>
                <Text style={{ fontWeight: '700' }}>Demo: </Text>
                {DEMO_LOGIN}, any password with 6+ characters
              </Text>
              <Pressable
                testID="login-demo"
                onPress={fillDemo}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={s.link}>Fill in</Text>
              </Pressable>
            </View>

            {errors.form ? (
              <Notice
                tone="red"
                icon="alert-circle-outline"
                title="Couldn’t sign you in"
                body={errors.form}
              />
            ) : null}

            <Field
              testID="login-email"
              label="Work email"
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                if (errors.email || errors.form)
                  setErrors({ ...errors, email: undefined, form: undefined });
              }}
              placeholder="you@yourbrand.in"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="username"
              returnKeyType="next"
              error={errors.email}
              right={
                known ? (
                  <Ionicons name="checkmark-circle" size={20} color={colors.successText} />
                ) : null
              }
            />
            <Field
              testID="login-password"
              label="Password"
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                if (errors.password) setErrors({ ...errors, password: undefined });
              }}
              placeholder="At least 6 characters"
              secureTextEntry={!show}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={submit}
              error={errors.password}
              right={
                <Pressable
                  testID="toggle-password"
                  onPress={() => setShow((v) => !v)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={show ? 'Hide password' : 'Show password'}
                >
                  <Ionicons
                    name={show ? 'eye-off-outline' : 'eye-outline'}
                    size={22}
                    color={colors.textMuted}
                  />
                </Pressable>
              }
            />
            <Pressable testID="login-forgot" onPress={forgot} style={s.forgot} hitSlop={8}>
              <Text style={s.link}>Forgot password?</Text>
            </Pressable>

            <Button
              testID="login-submit"
              label={busy ? 'Signing in…' : 'Sign in'}
              onPress={submit}
              disabled={busy}
            />

            <View style={s.or}>
              <View style={s.orLine} />
              <Text style={type.small}>or</Text>
              <View style={s.orLine} />
            </View>

            <Button
              testID="login-google"
              label="Continue with Google"
              icon="logo-google"
              variant="secondary"
              disabled={busy}
              onPress={() => setPicker(true)}
            />

            <Text style={[type.tiny, { textAlign: 'center', marginTop: space.xl }]}>
              Collavue for BrainADZ · demo build. Sign-in is simulated.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <OptionSheet
        visible={picker}
        title="Choose a Google account"
        options={state.workspace.team.map((m) => ({
          value: m.email,
          label: m.name,
          description: m.email,
          left: <Avatar name={m.name} size={36} />,
        }))}
        onSelect={(value) => finish(value, 'google')}
        onClose={() => setPicker(false)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: {
    flexGrow: 1,
    paddingHorizontal: space.xl,
    paddingTop: space.xxl,
    paddingBottom: space.xxl,
  },
  inner: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  hero: {
    borderRadius: radius.lg,
    padding: 16,
    marginTop: space.lg,
    marginBottom: space.lg,
    gap: 10,
  },
  face: { borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)', borderRadius: 30 },
  more: {
    marginLeft: -14,
    width: 50,
    height: 50,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: { fontSize: 17, fontWeight: '800', color: colors.white, lineHeight: 23 },
  forgot: { alignSelf: 'flex-end', marginTop: -4, marginBottom: space.lg },
  link: { color: colors.primary, fontWeight: '700', fontSize: 15 },
  or: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: space.lg },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong },
  demo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: space.lg,
  },
});
