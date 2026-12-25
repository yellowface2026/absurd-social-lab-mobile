import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { config, getClient, memberClient } from './client';
import { confirmationUrl, preparePKCE } from './pkce';
import { accessFor, accountScope, authMessage, registrationResult, type AuthState } from './policy';
import { watchSession } from './session';

export const unavailable = 'Accounts are not configured in this build. You can still use the lab as a guest.';

export async function submitCredentials(register: boolean, email: string, password: string) {
  try {
    const client = getClient();
    if (!client) return { error: unavailable };
    const credentials = { email: email.trim(), password };
    if (register) {
      preparePKCE();
      const { data, error } = await client.auth.signUp({
        ...credentials, options: { emailRedirectTo: confirmationUrl() },
      });
      if (error) return { error: authMessage(error) };
      return { result: registrationResult(!!data.session, !!data.user?.email_confirmed_at) };
    }
    const { data, error } = await client.auth.signInWithPassword(credentials);
    if (error || !data.session) return { error: authMessage(error) };
    return { result: 'session' as const };
  } catch {
    return { error: 'Could not sign in securely. Check your connection and device storage, then try again.' };
  }
}

async function signOut() {
  try {
    const result = await getClient()?.auth.signOut({ scope: 'local' });
    if (!result || result.error) return 'Could not finish signing out. Check your connection and try again.';
  } catch {
    return 'Could not clear the session. Please try again.';
  }
}

function useAuthState() {
  const [state, setState] = useState<AuthState>({ status: config ? 'loading' : 'signedOut' });
  const [guest, setGuest] = useState(!config);
  const verified = useRef<ReturnType<typeof watchSession> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!config) return;
    const client = getClient();
    if (!client) return;
    const { auth } = client;
    const watcher = watchSession(auth, next => {
      if (next.status === 'signedIn') setGuest(false);
      setState(next);
    });
    verified.current = watcher;
    const onActive = () => {
      watcher.checkExpiry();
      if (Platform.OS !== 'web') void auth.startAutoRefresh();
    };
    const subscription = AppState.addEventListener('change', status => {
      if (status === 'active') onActive();
      else if (Platform.OS !== 'web') void auth.stopAutoRefresh();
    });
    if (AppState.currentState === 'active') onActive();
    return () => {
      verified.current = null;
      watcher.stop();
      subscription.remove();
      if (Platform.OS !== 'web') void auth.stopAutoRefresh();
    };
  }, [attempt]);

  const account = state.status === 'signedIn' ? state.account : undefined;
  const accountId = account?.id;
  const openMemberClient = useCallback(() => {
    const watcher = verified.current;
    if (!accountId || !watcher) throw new Error('Account unavailable');
    return memberClient(async () => watcher.tokenFor(accountId));
  }, [accountId]);

  return {
    openMemberClient,
    status: state.status, account, configured: !!config, access: accessFor(state, guest),
    scope: account && config ? accountScope(config.project, account.id) : 'guest',
    enterGuest: () => setGuest(true),
    leaveGuest: () => setGuest(false),
    retry: () => setAttempt(n => n + 1),
    signOut,
  };
}

const AuthContext = createContext<ReturnType<typeof useAuthState> | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = useAuthState();
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth requires AuthProvider');
  return auth;
}
