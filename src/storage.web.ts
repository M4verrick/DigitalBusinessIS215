// Web: SecureStore does not exist in browsers, so the token goes in localStorage.
export const tokenStore = {
  get: async () => localStorage.getItem('session'),
  set: async (token: string) => localStorage.setItem('session', token),
  clear: async () => localStorage.removeItem('session'),
};
