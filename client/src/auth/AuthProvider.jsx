import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api/endpoints.js';
import { getToken, setToken, setUnauthorizedHandler } from '../api/client.js';

const AuthContext = createContext(null);

/**
 * Holds the signed-in account for the whole app.
 *
 * A token in localStorage is only a claim, not proof: on startup it is
 * verified against /auth/me, so an expired or revoked token signs the user
 * out instead of showing an empty, permanently failing dashboard.
 */
export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(() => (getToken() ? 'restoring' : 'anonymous'));

  const signOut = useCallback(() => {
    setToken(null);
    setUser(null);
    setStatus('anonymous');
    // Drop every cached response so the next account cannot see this one's
    // data for a frame before the refetch lands.
    queryClient.clear();
  }, [queryClient]);

  // Any 401 from anywhere in the app ends the session.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (getToken()) signOut();
    });
    return () => setUnauthorizedHandler(() => {});
  }, [signOut]);

  useEffect(() => {
    if (status !== 'restoring') return;

    let cancelled = false;
    api.auth
      .me()
      .then(({ user: restored }) => {
        if (cancelled) return;
        setUser(restored);
        setStatus('authenticated');
      })
      .catch(() => {
        if (!cancelled) signOut();
      });

    return () => {
      cancelled = true;
    };
  }, [status, signOut]);

  const acceptSession = useCallback(({ token, user: nextUser }) => {
    setToken(token);
    setUser(nextUser);
    setStatus('authenticated');
  }, []);

  const value = useMemo(
    () => ({
      user,
      status,
      isAuthenticated: status === 'authenticated',
      signIn: async (credentials) => acceptSession(await api.auth.login(credentials)),
      signUp: async (details) => acceptSession(await api.auth.register(details)),
      signOut,
    }),
    [user, status, acceptSession, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
