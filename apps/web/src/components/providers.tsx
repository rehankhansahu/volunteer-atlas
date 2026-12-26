'use client';

import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { LiveToast } from '@/components/clean-pro';
import {
  apiFetch,
  refreshSessionTokens,
  registerRefreshCallback,
  setAuthToken,
  setTenantSlug,
} from '@/lib/api';
import { playNotificationPing, unlockNotificationAudio } from '@/lib/notification-sound';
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

export interface PlatformStatusState {
  readOnly: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

const DEFAULT_PLATFORM_STATUS: PlatformStatusState = {
  readOnly: false,
  updatedAt: null,
  updatedBy: null,
};

export function usePlatformStatus() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ['platform', 'status'],
    queryFn: async () => {
      const res = await apiFetch<{ data: PlatformStatusState }>('/platform/status', {
        skipAuthRefresh: true,
      });
      return res.data;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  const setPlatformStatus = useCallback(
    (next: PlatformStatusState) => {
      queryClient.setQueryData(['platform', 'status'], next);
    },
    [queryClient]
  );

  return {
    ...(data ?? DEFAULT_PLATFORM_STATUS),
    isReadOnly: Boolean(data?.readOnly),
    setPlatformStatus,
  };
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

    socket.on('platform:read-only', (payload: PlatformStatusState) => {
      queryClient.setQueryData(['platform', 'status'], payload);
      onNotice(
        payload.readOnly
          ? 'Platform Read-Only Mode enabled by SuperAdmin'
          : 'Platform Read-Only Mode disabled — normal operations resumed'
      );
    });

    socket.on('org-registration:updated', (payload: { orgName?: string; status?: string }) => {
      onNotice(`Organization "${payload.orgName ?? 'Update'}": ${payload.status ?? 'updated'}`);
      void queryClient.invalidateQueries({ queryKey: ['org-registrations'] });
      void queryClient.invalidateQueries({ queryKey: ['tenants'] });
    });

    socket.on('org-registration:status', (payload: { orgName?: string; status?: string }) => {
      onNotice(`Organization "${payload.orgName ?? ''}" status: ${payload.status ?? 'updated'}`);
      void queryClient.invalidateQueries({ queryKey: ['org-registrations'] });
    });

    socket.on('progress:updated', (payload: { status?: string; progressPercent?: number }) => {
      onNotice(
        `Live update: Progress ${payload.status ?? 'updated'} (${payload.progressPercent ?? 0}%)`
      );
      void queryClient.invalidateQueries({ queryKey: ['progress'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    });

    socket.on('notification:new', (payload: { title?: string }) => {
      onNotice(payload.title ? `New notification: ${payload.title}` : 'New notification received');
      playNotificationPing();
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    });

    socket.on('connect', () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, onNotice, queryClient]);

  return null;
}

function resolveEffectiveTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  const attr = document.documentElement.dataset.theme;
  if (attr === 'light' || attr === 'dark') return attr;
  try {
    const saved = window.localStorage.getItem('va_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage access errors
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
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

  const [theme, setTheme] = useState<Theme>('light');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tenant, setTenant] = useState<TenantItem | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);

  useEffect(() => {
    setTheme(resolveEffectiveTheme());
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange = () => {
      try {
        const saved = window.localStorage.getItem('va_theme');
        if (saved === 'light' || saved === 'dark') return;
      } catch {
        // Ignore storage access errors
      }
      setTheme(media.matches ? 'dark' : 'light');
    };
    media.addEventListener('change', onMediaChange);
    return () => media.removeEventListener('change', onMediaChange);
  }, []);

  const toggleTheme = useCallback(() => {
    const root = document.documentElement;
    const currentIsDark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    const next: Theme = currentIsDark ? 'light' : 'dark';
    root.dataset.theme = next;
    try {
      window.localStorage.setItem('va_theme', next);
    } catch {
      // Ignore storage access errors
    }
    setTheme(next);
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
    const onInteract = () => {
      unlockNotificationAudio();
      window.removeEventListener('pointerdown', onInteract);
      window.removeEventListener('keydown', onInteract);
    };
    window.addEventListener('pointerdown', onInteract, { passive: true });
    window.addEventListener('keydown', onInteract, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onInteract);
      window.removeEventListener('keydown', onInteract);
    };
  }, []);

  useEffect(() => {
    if (!liveNotice) return;
    const timer = window.setTimeout(() => setLiveNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [liveNotice]);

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
          <LiveToast message={liveNotice} onDismiss={() => setLiveNotice(null)} />
        </AuthContext.Provider>
      </ThemeContext.Provider>
    </QueryClientProvider>
  );
}
