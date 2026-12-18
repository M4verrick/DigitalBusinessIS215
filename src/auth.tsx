import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setToken, syncClock, whenSignedOut } from './api';
import { tokenStore } from './storage';
import type { User } from './types';

type Auth = {
  user: User | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  async function forget() {
    setToken(null);
    setUser(null);
    await tokenStore.clear();
  }

  // On start, resume a saved session if the server still accepts it.
  useEffect(() => {
    whenSignedOut(forget);
    (async () => {
      await syncClock().catch(() => {}); // offline: fall back to the device clock
      const saved = await tokenStore.get();
      if (saved) {
        setToken(saved);
        try {
          setUser(await api<User>('/api/me'));
        } catch {
          await forget();
        }
      }
      setReady(true);
    })();
  }, []);

  async function start(session: { token: string; user: User }) {
    setToken(session.token);
    await tokenStore.set(session.token);
    setUser(session.user);
  }

  const value: Auth = {
    user,
    ready,
    signIn: async (email, password) => start(await api('/api/auth/login', { method: 'POST', body: { email, password } })),
    register: async (name, email, password) =>
      start(await api('/api/auth/register', { method: 'POST', body: { name, email, password } })),
    signOut: async () => {
      await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
      await forget();
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside AuthProvider');
  return auth;
}
