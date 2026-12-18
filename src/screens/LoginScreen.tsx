import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../auth';
import { colors, fonts, space } from '../theme';
import { Button, Card, Field, Logo, Notice, text } from '../ui';

const DEMO_PASSWORD = 'salon-demo-1';

export default function LoginScreen() {
  const { signIn, register } = useAuth();
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (!email.trim() || !password || (mode === 'register' && !name.trim())) {
      setError('Please fill in every field.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signin') await signIn(email, password);
      else await register(name, email, password);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  // One tap signs in to a seeded demo account.
  async function demo(demoEmail: string) {
    setMode('signin');
    setEmail(demoEmail);
    setPassword(DEMO_PASSWORD);
    setError(null);
    setBusy(true);
    try {
      await signIn(demoEmail, DEMO_PASSWORD);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.column}>
          <View style={styles.brand}>
            <Logo size={56} />
            <Text style={styles.name} role="heading" aria-level={1}>Mirrorline</Text>
            <Text style={text.soft}>Cut, colour and care at three outlets</Text>
          </View>

          <Card style={{ padding: space.xl }}>
            <Text style={[text.display, { marginBottom: space.lg }]}>{mode === 'signin' ? 'Sign in' : 'Create an account'}</Text>
            {error ? <Notice text={error} /> : null}
            {mode === 'register' ? <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" /> : null}
            <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} onSubmitEditing={submit} placeholder={mode === 'register' ? 'At least 8 characters' : undefined} />
            <Button label={mode === 'signin' ? 'Sign in' : 'Create account'} onPress={submit} busy={busy} />
            <Pressable role="button" onPress={() => { setMode(mode === 'signin' ? 'register' : 'signin'); setError(null); }} style={styles.switch}>
              <Text style={styles.switchText}>{mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}</Text>
            </Pressable>
          </Card>

          <View style={styles.demo}>
            <Text style={text.label}>Try it as</Text>
            <View style={styles.demoRow}>
              <Button small kind="secondary" label="Ava, a customer" onPress={() => demo('ava@example.test')} />
              <Button small kind="secondary" label="Lantern Walk front desk" onPress={() => demo('staff.lantern@example.test')} />
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.porcelain },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: space.xl },
  column: { width: '100%', maxWidth: 420, alignSelf: 'center' },
  brand: { alignItems: 'center', marginBottom: space.xl, gap: space.sm },
  name: { fontFamily: fonts.display, fontWeight: '500', fontSize: 38, color: colors.ink, letterSpacing: -0.8, marginTop: space.sm },
  switch: { paddingVertical: space.md, marginTop: space.sm, alignItems: 'center' },
  switchText: { color: colors.plum, fontWeight: '600', fontSize: 14 },
  demo: { marginTop: space.xl, gap: space.sm, alignItems: 'center' },
  demoNote: { textAlign: 'center' },
  demoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center', marginTop: space.xs },
});
