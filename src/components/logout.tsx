import { useState } from 'react';

import { useAuth } from '@/auth/provider';
import { Action, Paragraph } from '@/components/screen';

export function Logout() {
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function submit() {
    setBusy(true);
    setError(await signOut());
    setBusy(false);
  }
  return <>
    <Action onPress={submit} disabled={busy}>{busy ? 'Logging out…' : 'Log out'}</Action>
    {!!error && <Paragraph>{error}</Paragraph>}
  </>;
}
