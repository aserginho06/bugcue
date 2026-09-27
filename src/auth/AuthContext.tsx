import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { ApiError } from "../api/client";
import { api } from "../api";
import type { User } from "../types";

type AuthValue = {
  user?: User;
  loading: boolean;
  error?: string;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  useEffect(() => {
    void api.auth
      .me()
      .then((response) => setUser(response.user))
      .catch((error: unknown) => {
        if (!(error instanceof ApiError) || error.status !== 401) {
          setError(
            error instanceof Error
              ? error.message
              : "Unable to restore session.",
          );
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      error,
      login: async (email, password) => {
        const response = await api.auth.login({ email, password });
        setUser(response.user);
      },
      register: async (name, email, password) => {
        await api.auth.register({ name, email, password });
        const response = await api.auth.login({ email, password });
        setUser(response.user);
      },
      logout: async () => {
        await api.auth.logout();
        setUser(undefined);
      },
      refresh: async () => {
        const response = await api.auth.me();
        setUser(response.user);
      },
    }),
    [error, loading, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
