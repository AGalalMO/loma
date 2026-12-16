/**
 * The company workspace named by the address: `acme` on acme.loma.app (or acme.localhost in
 * development), or null on the bare domain, where the login form asks for it.
 */
export function workspaceFromHost(hostname: string): string | null {
  const root = (process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? 'localhost').toLowerCase();
  const host = hostname.toLowerCase();
  if (host === root || !host.endsWith(`.${root}`)) return null;
  const sub = host.slice(0, -(root.length + 1));
  return sub && !sub.includes('.') && sub !== 'www' ? sub : null;
}
