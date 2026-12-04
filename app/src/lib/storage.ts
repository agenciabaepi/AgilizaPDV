import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Chaveiro do aparelho (iOS Keychain / Android Keystore); no navegador, localStorage. */
export const secureStorage = {
  async get(key: string): Promise<string | null> {
    if (Platform.OS === 'web') return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    return SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') return void localStorage.setItem(key, value);
    await SecureStore.setItemAsync(key, value);
  },
  async remove(key: string): Promise<void> {
    if (Platform.OS === 'web') return void localStorage.removeItem(key);
    await SecureStore.deleteItemAsync(key);
  },
};
