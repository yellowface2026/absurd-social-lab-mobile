import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { getClient } from '@/auth/client';
import { unavailable, useAuth } from '@/auth/provider';
import { NavigationLink, Paragraph, Screen } from '@/components/screen';

export default function Confirm() {
  const { configured } = useAuth();
  const { code, error } = useLocalSearchParams<{ code?: string; error?: string }>();
  const [failed, setFailed] = useState(false);
  const handled = useRef<string | null>(null);
  const valid = !error && typeof code === 'string' && /^[a-zA-Z0-9_-]{8,512}$/.test(code);

  useEffect(() => {
    if (!valid || !configured || handled.current === code) return;
    handled.current = code;
    setFailed(false);
    // Only the code is accepted. Supabase also requires this installation's
    // stored verifier. Never take tokens or a redirect destination from a link.
    getClient()?.auth.exchangeCodeForSession(code).then(result => {
      if (handled.current === code && (result.error || !result.data.session)) setFailed(true);
    }).catch(() => { if (handled.current === code) setFailed(true); });
  }, [code, configured, valid]);

  const waiting = configured && valid && !failed;
  return <Screen title={waiting ? 'Confirming email…' : 'Could not finish sign-in'}>
    {!waiting && <>
      <Paragraph>{configured
        ? 'Open the most recent confirmation link on the device where you signed up. If your email is already confirmed, log in with your password.'
        : unavailable}</Paragraph>
      <NavigationLink href="/login">Log in</NavigationLink>
      <NavigationLink href="/">Back home</NavigationLink>
    </>}
  </Screen>;
}
