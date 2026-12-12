'use client';

import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  apiFetch,
  refreshSessionTokens,
  registerRefreshCallback,
  setAuthToken,
  setTenantSlug,
} from '@/lib/api';
import type { AuthUser, TenantItem } from '@/lib/types';

type Theme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  toggleTheme: () => undefined,
});

export function useTheme() {
  return useContext(ThemeContext);
}

interface AuthContextValue {
  user: AuthUser | null;
  tenant: TenantItem | null;
  accessToken: string | null;
  isLoading: boolean;
  liveNotice: string | null;
  clearNotice: () => void;
  setSession: (payload: { accessToken: string; user: AuthUser; tenant: TenantItem }) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  tenant: null,
  accessToken: null,
  isLoading: true,
  liveNotice: null,
  clearNotice: () => undefined,
  setSession: () => undefined,
  logout: async () => undefined,
});

export function useAuth() {
  return useContext(AuthContext);
}

function SocketBridge({
  accessToken,
  onNotice,
}: {
  accessToken: string | null;
  onNotice: (msg: string) => void;
}) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL;
    if (!accessToken || !socketUrl) return;

    const socket: Socket = io(socketUrl, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
    });

    socket.on('application:updated', (payload: { status?: string }) => {
      onNotice(`Live update: Application status changed to ${payload.status ?? 'updated'}`);
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    });

    socket.on('attendance:updated', (payload: { attendanceStatus?: string }) => {
      onNotice(`Live update: Attendance marked ${payload.attendanceStatus ?? 'updated'}`);
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    });

    socket.on('role:assigned', (payload: { roleName?: string }) => {
      onNotice(`Live update: Role assigned (${payload.roleName ?? 'updated'})`);
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
    });

    socket.on('certificate:ready', (payload: { certificateCode?: string }) => {
      onNotice(`Live update: Certificate ${payload.certificateCode ?? ''} is ready`);
      void queryClient.invalidateQueries({ queryKey: ['certificates'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, onNotice, queryClient]);

  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      })
  );

  const [theme, setTheme] = useState<Theme>('dark');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tenant, setTenant] = useState<TenantItem | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);

  useEffect(() => {
    const saved = (window.localStorage.getItem('va_theme') as Theme | null) ?? 'dark';
    setTheme(saved);
    document.documentElement.setAttribute('data-theme', saved);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      window.localStorage.setItem('va_theme', next);
      return next;
    });
  }, []);

  const setSession = useCallback(
    (payload: { accessToken: string; user: AuthUser; tenant: TenantItem }) => {
      setAuthToken(payload.accessToken);
      setTenantSlug(payload.tenant.slug);
      setAccessToken(payload.accessToken);
      setUser(payload.user);
      setTenant(payload.tenant);
    },
    []
  );

  const logout = useCallback(async () => {
    await apiFetch('/auth/logout', { method: 'POST', skipAuthRefresh: true }).catch(
      () => undefined
    );
    setAuthToken(null);
    setAccessToken(null);
    setUser(null);
    setTenant(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    registerRefreshCallback(setSession);
    void (async () => {
      try {
        const refreshed = await refreshSessionTokens();
        if (refreshed) {
          setSession(refreshed);
        }
      } finally {
        setIsLoading(false);
      }
    })();
    return () => registerRefreshCallback(null);
  }, [setSession]);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeContext.Provider value={{ theme, toggleTheme }}>
        <AuthContext.Provider
          value={{
            user,
            tenant,
            accessToken,
            isLoading,
            liveNotice,
            clearNotice: () => setLiveNotice(null),
            setSession,
            logout,
          }}
        >
          <SocketBridge accessToken={accessToken} onNotice={setLiveNotice} />
          {children}
        </AuthContext.Provider>
      </ThemeContext.Provider>
    </QueryClientProvider>
  );
}
