import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';
import { Platform } from 'react-native';

// Supabase uses Web Crypto for its verifier and SHA-256 challenge. Supply only
// the two missing methods on native runtimes, avoiding the SDK's plain fallback.
export function preparePKCE() {
  if (Platform.OS !== 'web') {
    if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
    if (!globalThis.crypto.getRandomValues) Object.assign(globalThis.crypto, { getRandomValues });
    if (!globalThis.crypto.subtle) {
      Object.assign(globalThis.crypto, { subtle: {
        digest(algorithm: string, input: BufferSource) {
          if (algorithm !== 'SHA-256') throw new Error('Unsupported digest');
          return digest(CryptoDigestAlgorithm.SHA256, input);
        },
      } });
    }
  }
  if (!globalThis.crypto?.subtle?.digest || !globalThis.crypto.getRandomValues) {
    throw new Error('Secure context required for registration');
  }
}

export function confirmationUrl() {
  if (Platform.OS !== 'web') return 'absurdsociallabmobile://auth/confirm';
  return window.location.origin + '/auth/confirm';
}
