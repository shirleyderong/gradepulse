import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  apiRequest,
  clearStoredSession,
  getStoredSession,
  setStoredSession
} from '../lib/api.js';

const AuthContext = createContext(null);

// Warn user 5 minutes before JWT session expiry so entered scores are not lost (Section C Page 5)
const EXPIRY_WARNING_MS = 5 * 60 * 1000;

export function AuthProvider({ children }) {
  const initial = getStoredSession();
  const [user, setUser] = useState(initial?.user || null);
  const [token, setToken] = useState(initial?.token || null);
  const [expiresAt, setExpiresAt] = useState(initial?.expiresAt || null);
  const [secondsRemaining, setSecondsRemaining] = useState(null);
  const [showExpiryWarning, setShowExpiryWarning] = useState(false);

  const logout = useCallback(() => {
    clearStoredSession();
    setUser(null);
    setToken(null);
    setExpiresAt(null);
    setShowExpiryWarning(false);
    setSecondsRemaining(null);
  }, []);

  const applySession = useCallback((sessionData) => {
    setStoredSession(sessionData);
    setUser(sessionData.user);
    setToken(sessionData.token);
    setExpiresAt(sessionData.expiresAt);
    setShowExpiryWarning(false);
  }, []);

  const login = useCallback(
    async (email, password) => {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: { email, password }
      });
      applySession(data);
      return data.user;
    },
    [applySession]
  );

  const register = useCallback(
    async ({ name, email, password, id_number }) => {
      const data = await apiRequest('/auth/register', {
        method: 'POST',
        body: { name, email, password, id_number }
      });
      applySession(data);
      return data.user;
    },
    [applySession]
  );

  const refreshSession = useCallback(async () => {
    const data = await apiRequest('/auth/refresh', { method: 'POST' });
    applySession(data);
    return data;
  }, [applySession]);

  // Allows QA / instructors to preview the session-expiry protection banner immediately
  const triggerSessionWarningPreview = useCallback(() => {
    const previewExpiry = Date.now() + 4 * 60 * 1000; // 4 minutes left
    setExpiresAt(previewExpiry);
    setShowExpiryWarning(true);
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => logout();
    window.addEventListener('gradepulse:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('gradepulse:unauthorized', handleUnauthorized);
  }, [logout]);

  useEffect(() => {
    if (!token || !expiresAt) return undefined;

    const tick = () => {
      const msLeft = expiresAt - Date.now();
      if (msLeft <= 0) {
        logout();
        return;
      }
      setSecondsRemaining(Math.ceil(msLeft / 1000));
      if (msLeft <= EXPIRY_WARNING_MS) {
        setShowExpiryWarning(true);
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [token, expiresAt, logout]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        expiresAt,
        secondsRemaining,
        showExpiryWarning,
        login,
        register,
        refreshSession,
        logout,
        triggerSessionWarningPreview
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
