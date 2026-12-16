import { useState } from 'react';
import { Text } from 'react-native';

import { submitCredentials, unavailable, useAuth } from '@/auth/provider';
import { Action, Field, NavigationLink, Paragraph, Screen } from '@/components/screen';
import { useLabTheme } from '@/theme/provider';

export function AuthForm({ register = false }: { register?: boolean }) {
  const { configured } = useAuth();
  const { styles } = useLabTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<'pending' | 'confirmed'>();
  const title = register ? 'Sign up' : 'Log in';

  async function submit() {
    if (busy || !configured) return;
    if (!/^[^\s@]+@[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    setBusy(true);
    setError('');
    const response = await submitCredentials(register, email, password);
    setPassword('');
    if (response.error) setError(response.error);
    if (response.result === 'pending' || response.result === 'confirmed') setNotice(response.result);
    setBusy(false);
  }

  if (!configured) return <Screen title={title}>
    <Paragraph>{unavailable}</Paragraph>
    <NavigationLink href="/">Back home</NavigationLink>
  </Screen>;

  if (notice) return <Screen title={notice === 'pending' ? 'Check your email' : 'Email confirmed'}>
    <Paragraph>{notice === 'pending'
      ? 'If this address is eligible, look for a confirmation email. Open the latest link on this device, then log in if needed. You are not signed in yet.'
      : 'Your email is confirmed. Log in to open your account.'}</Paragraph>
    <NavigationLink href="/login">Log in</NavigationLink>
  </Screen>;

  return <Screen title={title}>
    <Paragraph>Your email is private. Guest characters stay separate on this device.</Paragraph>
    <Field label="Email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
      autoComplete="email" editable={!busy} value={email} onChangeText={setEmail} />
    <Field label="Password" secureTextEntry autoCapitalize="none" autoCorrect={false}
      autoComplete={register ? 'new-password' : 'current-password'} editable={!busy}
      value={password} onChangeText={setPassword} />
    {!!error && <Text accessibilityRole="alert" style={styles.text}>{error}</Text>}
    <Action onPress={submit} disabled={busy || !email.trim() || !password}>
      {busy ? register ? 'Registering…' : 'Logging in…' : title}
    </Action>
    {!busy && (register
      ? <NavigationLink href="/login">Log in</NavigationLink>
      : <NavigationLink href="/sign-up">Sign up</NavigationLink>)}
  </Screen>;
}
