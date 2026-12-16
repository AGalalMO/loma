/** Calls the API through the web app's own origin (`/api` is proxied to Nest). */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errorCode?: string,
    readonly details?: string[],
  ) {
    super(message);
  }

  get isVersionConflict() {
    return this.status === 409 && this.errorCode === 'version_conflict';
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Query;
  signal?: AbortSignal;
}

/** Listeners told when the session is gone (a 401 anywhere), so the app can go to the login page. */
const unauthorizedListeners = new Set<() => void>();
export const onUnauthorized = (listener: () => void) => {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
};

export async function api<T = void>(
  path: string,
  { method = 'GET', body, query, signal }: Options = {},
): Promise<T> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const url = `/api${path}${params.size ? `?${params}` : ''}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      signal,
      credentials: 'same-origin',
      // FormData (file uploads) sets its own multipart content type.
      headers:
        body === undefined || body instanceof FormData ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError(0, 'network', 'network');
  }

  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as
    (T & { message?: string | string[]; errorCode?: string }) | null;

  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/'))
      unauthorizedListeners.forEach((listener) => listener());
    const message = data?.message;
    throw new ApiError(
      response.status,
      Array.isArray(message) ? message.join(', ') : (message ?? response.statusText),
      data?.errorCode,
      Array.isArray(message) ? message : undefined,
    );
  }
  return data as T;
}
