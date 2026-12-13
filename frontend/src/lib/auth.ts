import { API_BASE } from "./config";

export { API_BASE };

const TOKEN_KEY = "lekhadesk_token";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  plan: string;
  plan_expires_at: string;
  is_plan_active: boolean;
  created_at: string;
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
}

export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getToken();
  if (!token) return extra;
  return {
    ...extra,
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const token = getToken();
  if (!token) return null;
  try {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      clearToken();
      return null;
    }
    const data = await res.json();
    return data.user ?? null;
  } catch {
    return null;
  }
}
