import AsyncStorage from '@react-native-async-storage/async-storage';
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const bytes = (value: string) => new TextEncoder().encode(value);

// SecureStore only holds a short, device-bound key. Auth records can exceed 2 KB.
// Bind each encrypted record to its own storage name, including PKCE verifiers.
export function nativeSessionStorage(storageKey: string) {
  const alias = storageKey + '.aes';
  let creating: Promise<AESEncryptionKey> | undefined;

  async function getKey() {
    const saved = await SecureStore.getItemAsync(alias);
    if (saved) return AESEncryptionKey.import(saved, 'hex');
    const key = await AESEncryptionKey.generate();
    await SecureStore.setItemAsync(alias, await key.encoded('hex'), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    return key;
  }

  return {
    async setItem(name: string, value: string) {
      creating ??= getKey().finally(() => { creating = undefined; });
      const sealed = await aesEncryptAsync(bytes(value), await creating, { additionalData: bytes(name) });
      await AsyncStorage.setItem(name, await sealed.combined('base64'));
    },
    async getItem(name: string) {
      const sealed = await AsyncStorage.getItem(name);
      if (!sealed) return null;
      const saved = await SecureStore.getItemAsync(alias);
      if (!saved) return null;
      const key = await AESEncryptionKey.import(saved, 'hex');
      try {
        const plaintext = await aesDecryptAsync(AESSealedData.fromCombined(sealed), key, {
          additionalData: bytes(name),
        });
        return new TextDecoder().decode(plaintext);
      } catch {
        // Corrupt ciphertext or an installation restored without its original key.
        return null;
      }
    },
    removeItem: (name: string) => AsyncStorage.removeItem(name),
  };
}
