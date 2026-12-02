import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { cookieOptions, createSession, passwordMatches, SESSION_COOKIE } from '../../../lib/auth';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
  const form = await request.formData();
  const password = String(form.get('password') ?? '');
  if (!(await passwordMatches(password, env.ADMIN_PASSWORD))) {
    return redirect('/login?error=1', 303);
  }
  cookies.set(SESSION_COOKIE, await createSession(env.ADMIN_PASSWORD), cookieOptions);
  return redirect('/ringkasan', 303);
};

export const GET: APIRoute = ({ redirect }) => redirect('/login', 303);
