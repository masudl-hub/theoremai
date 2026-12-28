/** @module A browser's `fetch`, straight to a handler. */

/** A `fetch` that keeps the session's cookie, as a browser and a phone do. */
export function browserOf(handler: (request: Request) => Promise<Response>): typeof fetch {
  let cookie = '';
  return async (url, init) => {
    const headers = new Headers(init?.headers);
    if (cookie) headers.set('cookie', cookie);
    const response = await handler(new Request(url, { ...init, headers }));
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return response;
  };
}
