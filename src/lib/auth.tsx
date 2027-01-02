import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ApiError,
  clearToken,
  getSession,
  loadToken,
  saveToken,
  setOnUnauthorized,
  slideSession,
  type Session,
} from './api';
import { clearModuleAccessCache } from './useModuleAccess';

type AuthState = {
  ready: boolean;
  session: Session | null;
  /** Set when a saved token could not be checked (no network, server down). The token is kept. */
  bootError: string;
  retry: () => Promise<void>;
  /** Store a session JWT obtained from the login flow and load its context. */
  establish: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/* Only these mean the server refused the session; anything else may work on the next try. */
const REJECTED_STATUSES = [401, 402, 403];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [bootError, setBootError] = useState('');

  /*
   * Startup: a saved token is only a CLAIM — the server decides.
   *   valid session   -> straight into the app (mobile sessions last days)
   *   revoked/expired -> token dropped, login screen shown
   * Then slide: silently renew the window so active devices never get logged out.
   */
  const bootstrap = useCallback(async () => {
    setReady(false);
    setBootError('');
    try {
      const token = await loadToken();
      if (token) {
        const s = await getSession();
        setSession(s);
        const slid = await slideSession();       // fresh JWT + TTL reset (best effort)
        if (slid) await saveToken(slid.token);
      }
    } catch (e) {
      if (e instanceof ApiError && REJECTED_STATUSES.includes(e.status)) {
        await clearToken();
      } else {
        setBootError(e instanceof Error ? e.message : 'Could not check your session.');
      }
    }
    setReady(true);
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  /* Any 401 from the API drops us back to the login screen. */
  useEffect(() => {
    setOnUnauthorized(() => {
      clearToken().catch(() => {});
      setBootError('');
      setSession(null);
    });
  }, []);

  const establish = useCallback(async (token: string) => {
    clearModuleAccessCache();
    await saveToken(token);
    const s = await getSession();
    setSession(s);
  }, []);

  const signOut = useCallback(async () => {
    clearModuleAccessCache();
    await clearToken();
    setBootError('');
    setSession(null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setSession(await getSession());
    } catch { /* keep current state */ }
  }, []);

  const value = useMemo(() => ({ ready, session, bootError, retry: bootstrap, establish, signOut, refresh }), [ready, session, bootError, bootstrap, establish, signOut, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
