/** The address the request body names, normalized, or `''`. Used to rate-limit guesses per account. */
export function accountEmail(req: { body?: { email?: unknown; workspace?: unknown } }): string {
  const email = req.body?.email;
  if (typeof email !== 'string') return '';
  const workspace = typeof req.body?.workspace === 'string' ? req.body.workspace.trim().toLowerCase() : '';
  return `${workspace}/${email.trim().normalize('NFC').toLowerCase()}`;
}
