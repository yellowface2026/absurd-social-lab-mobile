import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { readConfig } from './policy';
import { nativeSessionStorage } from './session-storage';

export const config = readConfig(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);

let client: SupabaseClient | undefined;

// Called after mount so server rendering never restores a browser session.
export function getClient() {
  if (!config) return null;
  const storageKey = 'asl.auth.' + config.project;
  client ??= createClient(config.url, config.publishableKey, {
    auth: {
      storageKey,
      ...(Platform.OS === 'web' ? {} : { storage: nativeSessionStorage(storageKey) }),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
  return client;
}

// No second Auth store. Resolve the verified token at request time, including
// the second request of a community feed page. Do not retry uncertain writes.
export function memberClient(accessToken: () => Promise<string>) {
  if (!config) throw new Error('Accounts unavailable');
  return createClient(config.url, config.publishableKey, { accessToken, db: { retry: false } });
}
