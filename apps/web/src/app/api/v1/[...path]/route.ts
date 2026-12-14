import { NextRequest, NextResponse } from 'next/server';

export const maxDuration = 60;

const BACKEND_ORIGIN = (
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000/api/v1'
).replace(/\/api\/v1\/?$/, '');

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  const search = req.nextUrl.search;
  const targetUrl = `${BACKEND_ORIGIN}/api/v1/${path.join('/')}${search}`;

  const headers = new Headers();
  const forwardHeaders = [
    'authorization',
    'content-type',
    'x-tenant-id',
    'cookie',
    'if-none-match',
    'x-request-id',
  ];
  for (const name of forwardHeaders) {
    const val = req.headers.get(name);
    if (val) headers.set(name, val);
  }

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const body = hasBody ? await req.arrayBuffer() : undefined;

  const upstream = await fetch(targetUrl, {
    method: req.method,
    headers,
    body: body && body.byteLength > 0 ? body : undefined,
    redirect: 'manual',
  });

  const resHeaders = new Headers();
  const copyHeaders = [
    'content-type',
    'content-disposition',
    'cache-control',
    'etag',
    'x-cache',
    'x-cache-key',
    'x-cache-latency-ms',
    'x-request-id',
    'location',
  ];
  for (const name of copyHeaders) {
    const val = upstream.headers.get(name);
    if (val) resHeaders.set(name, val);
  }

  const getSetCookie = (upstream.headers as unknown as { getSetCookie?: () => string[] })
    .getSetCookie;
  if (typeof getSetCookie === 'function') {
    for (const cookie of getSetCookie.call(upstream.headers)) {
      resHeaders.append('set-cookie', cookie.replace(/;\s*Domain=[^;]+/gi, ''));
    }
  } else {
    const singleCookie = upstream.headers.get('set-cookie');
    if (singleCookie) {
      resHeaders.append('set-cookie', singleCookie.replace(/;\s*Domain=[^;]+/gi, ''));
    }
  }

  if (upstream.status === 302 || upstream.status === 301) {
    const location = upstream.headers.get('location');
    if (location) {
      return NextResponse.redirect(location, { status: upstream.status, headers: resHeaders });
    }
  }

  const responseBody =
    upstream.status === 204 || upstream.status === 304 ? null : await upstream.arrayBuffer();
  return new NextResponse(responseBody, {
    status: upstream.status,
    headers: resHeaders,
  });
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
