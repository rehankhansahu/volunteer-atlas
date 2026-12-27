import crypto from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  const configuredSecret = process.env.REVALIDATE_SECRET;
  if (configuredSecret) {
    const provided = req.headers.get('x-revalidate-secret') ?? '';
    const a = Buffer.from(provided);
    const b = Buffer.from(configuredSecret);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }

  revalidateTag('public-tenants');
  revalidatePath('/api/public/tenants');
  revalidatePath('/admin/login');
  revalidatePath('/volunteer/login');
  revalidatePath('/volunteer/register');

  return NextResponse.json({ revalidated: true, tag: 'public-tenants' }, { status: 200 });
}
