import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE, authToken } from '@/lib/auth';

export async function middleware(req: NextRequest) {
  const password = process.env.APP_PASSWORD;
  const cookie = req.cookies.get(AUTH_COOKIE)?.value;
  if (password && cookie && cookie === (await authToken(password))) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|login|api/login).*)'],
};
