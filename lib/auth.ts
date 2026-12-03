export const AUTH_COOKIE = 'pf_session';

// Cookie value is a hash of the password, so changing APP_PASSWORD logs everyone out.
// Works in both the Edge runtime (middleware) and Node (route handlers).
export async function authToken(password: string): Promise<string> {
  const data = new TextEncoder().encode(`product-finder:v1:${password}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
