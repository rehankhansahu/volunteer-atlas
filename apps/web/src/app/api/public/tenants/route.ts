import { NextResponse } from 'next/server';
import type { TenantItem } from '@/lib/types';

export const revalidate = 60;

export async function GET() {
  const apiUrl =
    process.env.API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:4000/api/v1';

  try {
    const res = await fetch(`${apiUrl.replace(/\/$/, '')}/tenants`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return NextResponse.json({ data: [] as TenantItem[] }, { status: res.status });
    }
    const json = (await res.json()) as { data?: TenantItem[] };
    return NextResponse.json(
      { data: json.data ?? [] },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      }
    );
  } catch {
    return NextResponse.json({ data: [] as TenantItem[] }, { status: 200 });
  }
}
