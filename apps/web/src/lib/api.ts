import type { AuthUser, TenantItem } from './types';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessTokenStore: string | null = null;
let tenantSlugStore: string | null = null;
let onTokensRefreshed:
  ((payload: { accessToken: string; user: AuthUser; tenant: TenantItem }) => void) | null = null;

export function setAuthToken(token: string | null): void {
  accessTokenStore = token;
}

export function getAuthToken(): string | null {
  return accessTokenStore;
}

export function setTenantSlug(slug: string | null): void {
  tenantSlugStore = slug;
  if (typeof window !== 'undefined' && slug) {
    window.localStorage.setItem('va_tenant_slug', slug);
  }
}

export function getTenantSlug(): string | null {
  if (tenantSlugStore) return tenantSlugStore;
  if (typeof window !== 'undefined') {
    return window.localStorage.getItem('va_tenant_slug');
  }
  return null;
}

export function registerRefreshCallback(
  cb: ((payload: { accessToken: string; user: AuthUser; tenant: TenantItem }) => void) | null
): void {
  onTokensRefreshed = cb;
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const json = (await res.json()) as {
      error?: { code?: string; message?: string; details?: unknown };
    };
    return new ApiError(
      res.status,
      json.error?.code ?? 'API_ERROR',
      json.error?.message ?? `Request failed (${res.status})`,
      json.error?.details
    );
  } catch {
    return new ApiError(res.status, 'API_ERROR', `Request failed (${res.status})`);
  }
}

export async function refreshSessionTokens(): Promise<{
  accessToken: string;
  user: AuthUser;
  tenant: TenantItem;
} | null> {
  const res = await fetch('/api/v1/auth/refresh', {
    method: 'POST',
    credentials: 'include',
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    data: { accessToken: string; user: AuthUser; tenant: TenantItem };
  };
  accessTokenStore = json.data.accessToken;
  setTenantSlug(json.data.tenant.slug);
  onTokensRefreshed?.(json.data);
  return json.data;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { tenantSlug?: string; skipAuthRefresh?: boolean } = {}
): Promise<T> {
  const { tenantSlug, skipAuthRefresh, headers: customHeaders, ...rest } = options;

  const buildHeaders = () => {
    const headers = new Headers(customHeaders);
    if (!headers.has('Content-Type') && rest.body && !(rest.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }
    if (accessTokenStore) {
      headers.set('Authorization', `Bearer ${accessTokenStore}`);
    }
    const slug = tenantSlug ?? getTenantSlug();
    if (slug && !headers.has('x-tenant-id')) {
      headers.set('x-tenant-id', slug);
    }
    return headers;
  };

  let res = await fetch(`/api/v1${path}`, {
    ...rest,
    headers: buildHeaders(),
    credentials: 'include',
  });

  if (res.status === 401 && !skipAuthRefresh && !path.startsWith('/auth/')) {
    const refreshed = await refreshSessionTokens();
    if (refreshed) {
      res = await fetch(`/api/v1${path}`, {
        ...rest,
        headers: buildHeaders(),
        credentials: 'include',
      });
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export async function callRpc<T>(method: string, params: Record<string, unknown>): Promise<T> {
  const res = await apiFetch<{
    jsonrpc: '2.0';
    id: string;
    result?: T;
    error?: { code: number; message: string };
  }>('/rpc', {
    method: 'POST',
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: `${method}-${Date.now()}`,
      method,
      params,
    }),
  });

  if (res.error) {
    throw new ApiError(400, String(res.error.code), res.error.message);
  }
  return res.result as T;
}

export async function downloadProtectedFile(
  path: string,
  fallbackName: string,
  tenantSlugOverride?: string
): Promise<void> {
  const headers = new Headers();
  if (accessTokenStore) {
    headers.set('Authorization', `Bearer ${accessTokenStore}`);
  }
  const slug = tenantSlugOverride ?? getTenantSlug();
  if (slug) {
    headers.set('x-tenant-id', slug);
  }

  const res = await fetch(`/api/v1${path}`, {
    headers,
    credentials: 'include',
  });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fallbackName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
