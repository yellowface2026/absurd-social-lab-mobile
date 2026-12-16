export type Account = { id: string; email: string; confirmed: boolean };
export type AuthState =
  | { status: 'loading' | 'signedOut' | 'blocked' }
  | { status: 'signedIn'; account: Account };

export function readConfig(url?: string, key?: string) {
  const publishableKey = key?.trim();
  if (!url || !publishableKey || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search ||
      parsed.hash || parsed.pathname !== '/' || !/^[a-z0-9.-]+$/.test(parsed.hostname) || parsed.port) return null;
    return { url: parsed.origin, project: parsed.hostname, publishableKey };
  } catch {
    return null;
  }
}

export function accessFor(state: AuthState, guest: boolean) {
  const signedIn = state.status === 'signedIn';
  const signedOut = state.status === 'signedOut';
  return { account: signedIn, auth: signedOut, lab: signedIn || (signedOut && guest) };
}

export function accountScope(project: string, id: string) {
  if (!/^[a-z0-9.-]+$/.test(project) || !/^[a-f0-9-]{36}$/i.test(id)) {
    throw new Error('Invalid account scope');
  }
  return project + '-' + id;
}

export function registrationResult(hasSession: boolean, confirmed: boolean) {
  if (hasSession) return 'session';
  return confirmed ? 'confirmed' : 'pending';
}

export function authMessage(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  switch (code) {
    case 'email_not_confirmed': return 'Confirm your email using the link in your inbox, then log in.';
    case 'invalid_credentials': return 'The email or password is incorrect.';
    case 'email_address_invalid':
    case 'validation_failed': return 'Check the email address and password and try again.';
    case 'weak_password': return 'Choose a longer, stronger password and try again.';
    case 'user_already_exists':
    case 'email_exists': return 'Try logging in with this email instead.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit': return 'Too many attempts. Please wait a few minutes and try again.';
    case 'signup_disabled':
    case 'email_provider_disabled': return 'Email registration is currently unavailable.';
    case 'email_address_not_authorized': return 'This project can only send email to approved test addresses.';
    case 'user_banned': return 'This account is currently unavailable.';
    default: return 'Could not complete the request. Check your connection and try again.';
  }
}
