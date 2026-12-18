const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

const TOKEN_KEY = 'gradepulse_token';
const USER_KEY = 'gradepulse_user';
const EXPIRES_KEY = 'gradepulse_expires_at';

export function getStoredSession() {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const rawUser = localStorage.getItem(USER_KEY);
    const rawExp = localStorage.getItem(EXPIRES_KEY);
    if (!token || !rawUser) return null;
    return {
      token,
      user: JSON.parse(rawUser),
      expiresAt: rawExp ? Number(rawExp) : null
    };
  } catch {
    return null;
  }
}

export function setStoredSession({ token, user, expiresAt }) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  if (expiresAt) {
    localStorage.setItem(EXPIRES_KEY, String(expiresAt));
  }
}

export function clearStoredSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(EXPIRES_KEY);
}

export async function apiRequest(endpoint, { method = 'GET', body, token } = {}) {
  const session = getStoredSession();
  const authToken = token || session?.token;

  const headers = {
    Accept: 'application/json'
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (
      res.status === 401 &&
      !endpoint.startsWith('/auth/login') &&
      !endpoint.startsWith('/auth/register') &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent('gradepulse:unauthorized'));
    }
    const err = new Error(
      data?.error || `Request failed (${res.status}). Please check your connection and try again.`
    );
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}
