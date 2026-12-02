export const SESSION_COOKIE = 'hf_session';
const SESSION_DAYS = 7;

type SessionPayload = { v: 1; iat: number; exp: number };

function base64url(input: string): string {
  return btoa(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  return atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
}

async function key(password: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`hamzah-finance|${password}`));
  return crypto.subtle.importKey('raw', material, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function sign(data: string, password: string): Promise<string> {
  const signature = await crypto.subtle.sign('HMAC', await key(password), new TextEncoder().encode(data));
  return base64url(String.fromCharCode(...new Uint8Array(signature)));
}

function equal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSession(password: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = { v: 1, iat: now, exp: now + SESSION_DAYS * 86400 };
  const body = base64url(JSON.stringify(payload));
  return `${body}.${await sign(body, password)}`;
}

export async function verifySession(token: string | undefined, password: string): Promise<boolean> {
  if (!token) return false;
  const [body, signature] = token.split('.');
  if (!body || !signature) return false;
  if (!equal(signature, await sign(body, password))) return false;
  try {
    const payload = JSON.parse(fromBase64url(body)) as SessionPayload;
    if (payload.v !== 1 || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return false;
    return true;
  } catch {
    return false;
  }
}

export async function passwordMatches(input: string, expected: string): Promise<boolean> {
  const a = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(expected));
  return equal(
    Array.from(new Uint8Array(a)).map((x) => x.toString(16).padStart(2, '0')).join(''),
    Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join(''),
  );
}

export const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: SESSION_DAYS * 86400,
};
