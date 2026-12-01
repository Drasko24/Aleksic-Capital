import { NextResponse, type NextRequest } from 'next/server';
import { propertyRepository } from '@/data/repository';

/** Returns card summaries for the given ids (used by the Saved page). */
export async function GET(request: NextRequest) {
  const ids = (request.nextUrl.searchParams.get('ids') ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => /^[a-z0-9-]{1,64}$/i.test(id))
    .slice(0, 100);
  const items = await propertyRepository.listByIds(ids);
  return NextResponse.json({ items });
}
