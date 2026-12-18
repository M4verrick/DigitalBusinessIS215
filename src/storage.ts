// Native: the session token lives in the device keychain / keystore.
import * as SecureStore from 'expo-secure-store';

export const tokenStore = {
  get: () => SecureStore.getItemAsync('session'),
  set: (token: string) => SecureStore.setItemAsync('session', token),
  clear: () => SecureStore.deleteItemAsync('session'),
};
