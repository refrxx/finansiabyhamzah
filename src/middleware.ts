import { defineMiddleware } from 'astro/middleware';
import { env } from 'cloudflare:workers';
import { SESSION_COOKIE, verifySession } from './lib/auth';

const PUBLIC_PATHS = new Set(['/login', '/api/auth/login']);
const PUBLIC_PREFIXES = ['/_astro/', '/favicon', '/robots.txt'];

function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost');
}

export const onRequest = defineMiddleware(async (context, next) => {
  const url = context.url;
  const path = url.pathname;

  // Cloudflare bisa menyajikan http di edge. Cookie session Secure, jadi paksa https.
  // 308 menjaga method POST /api/auth/login saat redirect.
  const forwarded = context.request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  const protocol = forwarded || url.protocol.replace(':', '');
  if (protocol === 'http' && !isLocalHost(url.hostname)) {
    const secureUrl = new URL(url);
    secureUrl.protocol = 'https:';
    return context.redirect(secureUrl.toString(), 308);
  }

  if (PUBLIC_PATHS.has(path) || PUBLIC_PREFIXES.some((p) => path.startsWith(p))) return next();

  const valid = await verifySession(context.cookies.get(SESSION_COOKIE)?.value, env.ADMIN_PASSWORD);
  if (!valid) {
    if (path.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: 'Belum login' }), {
        status: 401,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
    return context.redirect('/login');
  }

  context.locals.authenticated = true;
  return next();
});
