"use client";
import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { apiFetch, clearTokens, getTokens, setTokens, User } from "./api";

type AuthCtx = {
  user: User | null;
  loading: boolean;
  login: (identifier: string, password: string, campusId?: string | null) => Promise<User>;
  loginWithOtp: (identifier: string, otp: string, campusId?: string | null) => Promise<User>;
  register: (payload: any) => Promise<User>;
  updateProfile: (payload: any) => Promise<User>;
  logout: () => void;
  refreshMe: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    const { access } = getTokens();
    if (!access) { setUser(null); setLoading(false); return; }
    try {
      const me = await apiFetch<User>("/auth/me");
      setUser(me);
    } catch {
      clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refreshMe(); }, [refreshMe]);

  const login = async (identifier: string, password: string, campusId?: string | null) => {
    const tokens = await apiFetch<{ access_token: string; refresh_token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password, campus_id: campusId || null }),
    });
    setTokens(tokens.access_token, tokens.refresh_token);
    const me = await apiFetch<User>("/auth/me");
    setUser(me);
    return me;
  };

  const loginWithOtp = async (identifier: string, otp: string, campusId?: string | null) => {
    const tokens = await apiFetch<{ access_token: string; refresh_token: string }>("/auth/otp/verify", {
      method: "POST",
      body: JSON.stringify({ identifier, otp, campus_id: campusId || null }),
    });
    setTokens(tokens.access_token, tokens.refresh_token);
    const me = await apiFetch<User>("/auth/me");
    setUser(me);
    return me;
  };

  const register = async (payload: any) => {
    await apiFetch<User>("/auth/register", { method: "POST", body: JSON.stringify(payload) });
    return login(payload.email, payload.password, payload.campus_id);
  };

  const updateProfile = async (payload: any) => {
    const updated = await apiFetch<User>("/auth/profile", { method: "PATCH", body: JSON.stringify(payload) });
    setUser(updated);
    return updated;
  };

  const logout = () => {
    clearTokens();
    setUser(null);
    window.location.href = "/login";
  };

  return (
    <Ctx.Provider value={{ user, loading, login, loginWithOtp, register, updateProfile, logout, refreshMe }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used within AuthProvider");
  return v;
}
