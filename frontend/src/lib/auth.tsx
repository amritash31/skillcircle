import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { api, setCsrfToken, setUnauthorizedHandler } from "./api";
import type { AppConfig, Session } from "./types";
import { Spinner } from "../components/ui";

interface AuthState {
  session: Session | null; loading: boolean; config: AppConfig | null;
  login: (email: string, password: string) => Promise<Session>;
  register: (email: string, password: string, confirm: string) => Promise<Session>;
  logout: () => Promise<void>;
  refresh: () => Promise<Session | null>;
  setSession: (s: Session | null) => void;
}
const Ctx = createContext<AuthState | null>(null);
export const useAuth = () => { const c = useContext(Ctx); if (!c) throw new Error("useAuth outside AuthProvider"); return c; };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const apply = useCallback((s: Session | null) => { setCsrfToken(s?.csrf_token ?? null); setSession(s); }, []);
  const refresh = useCallback(async () => {
    try { const s = await api<Session>("/auth/me", { silent401: true }); apply(s); return s; }
    catch { apply(null); return null; }
  }, [apply]);

  useEffect(() => {
    setUnauthorizedHandler(() => apply(null));
    (async () => {
      await Promise.all([refresh(), api<AppConfig>("/config").then(setConfig).catch(() => undefined)]);
      setLoading(false);
    })();
    return () => setUnauthorizedHandler(null);
  }, [apply, refresh]);

  const value = useMemo<AuthState>(() => ({
    session, loading, config, setSession: apply, refresh,
    login: async (email, password) => { const s = await api<Session>("/auth/login", { body: { email, password } }); apply(s); return s; },
    register: async (email, password, password_confirm) => { const s = await api<Session>("/auth/register", { body: { email, password, password_confirm } }); apply(s); return s; },
    logout: async () => { try { await api("/auth/logout", { method: "POST", body: {}, silent401: true }); } finally { apply(null); } },
  }), [session, loading, config, apply, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Where should a signed-in person land? Incomplete profiles resume onboarding. */
export const homeFor = (s: Session) => (s.onboarding_completed ? "/discover" : "/onboarding");

export function RequireAuth({ children, onboarded = true }: { children: ReactNode; onboarded?: boolean }) {
  const { session, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="grid min-h-screen place-items-center"><Spinner label="Loading your circle" /></div>;
  if (!session) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (onboarded && !session.onboarding_completed) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

/** Login/signup pages: bounce signed-in people to where they belong. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return <div className="grid min-h-screen place-items-center"><Spinner label="Loading" /></div>;
  if (session) return <Navigate to={homeFor(session)} replace />;
  return <>{children}</>;
}
