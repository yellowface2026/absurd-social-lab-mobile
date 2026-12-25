import type { Session, SupabaseClient } from '@supabase/supabase-js';
import type { AuthState } from './policy';

type SessionClient = Pick<SupabaseClient['auth'], 'getSession' | 'getUser' | 'onAuthStateChange'>;

// Only a server-verified identity can select an account's local collection.
// Ignore late reads and verifications after a different sign-in or logout.
export function watchSession(auth: SessionClient, publish: (state: AuthState) => void) {
  let revision = 0;
  let closed = false;
  let verifiedId: string | undefined;
  let verifiedToken: string | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let deadline = 0;

  function reset(status: 'loading' | 'signedOut' | 'blocked') {
    clearTimeout(expiry);
    deadline = 0;
    verifiedId = undefined;
    verifiedToken = undefined;
    publish({ status });
  }

  async function accept(session: Session | null, restoring = false) {
    if (closed) return;
    const ticket = ++revision;
    if (!session) return reset('signedOut');
    const expires = (session.expires_at ?? 0) * 1000;
    if (!session.access_token || !Number.isFinite(expires) || expires <= Date.now()) return reset('blocked');
    if (!restoring && (!verifiedId || verifiedId !== session.user?.id)) reset('loading');
    try {
      // Defer all Supabase calls until the auth event callback has returned.
      await Promise.resolve();
      if (ticket !== revision) return;
      const { data, error } = await auth.getUser(session.access_token);
      if (ticket !== revision) return;
      const user = data.user;
      if (error || !user || user.id !== session.user?.id ||
        !/^[a-f0-9-]{36}$/i.test(user.id) || expires <= Date.now()) return reset('blocked');
      verifiedId = user.id;
      verifiedToken = session.access_token;
      clearTimeout(expiry);
      deadline = expires;
      expiry = setTimeout(checkExpiry, Math.min(expires - Date.now(), 2_147_483_647));
      publish({ status: 'signedIn', account: {
        id: user.id, email: user.email ?? '', confirmed: !!user.email_confirmed_at,
      } });
    } catch {
      if (ticket === revision) reset('blocked');
    }
  }

  async function restore() {
    const ticket = ++revision;
    reset('loading');
    try {
      const { data, error } = await auth.getSession();
      if (ticket !== revision) return;
      if (error) return reset('blocked');
      await accept(data.session, true);
    } catch {
      if (ticket === revision) reset('blocked');
    }
  }

  function checkExpiry() {
    if (closed || !deadline) return;
    if (Date.now() >= deadline) void restore();
    else {
      clearTimeout(expiry);
      expiry = setTimeout(checkExpiry, Math.min(deadline - Date.now(), 2_147_483_647));
    }
  }

  const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
    // Explicit restore also surfaces storage/network errors hidden by INITIAL_SESSION.
    if (event !== 'INITIAL_SESSION') void accept(event === 'SIGNED_OUT' ? null : session);
  });
  void restore();

  return {
    checkExpiry,
    // A query queued by A must never borrow the next account's session.
    tokenFor(id: string) {
      if (closed || id !== verifiedId || !verifiedToken || Date.now() >= deadline) {
        throw new Error('Verification required');
      }
      return verifiedToken;
    },
    stop() {
      closed = true;
      verifiedToken = undefined;
      revision++;
      clearTimeout(expiry);
      subscription.unsubscribe();
    },
  };
}
