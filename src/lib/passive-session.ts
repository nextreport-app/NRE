// Auth.js rolls the JWT on every session read. A slow read can otherwise undo
// sign-out or overwrite a newer login after the browser has switched users.
// Match both Auth.js defaults and their numbered chunks, never unrelated cookies.
const sessionCookie = /^(?:__Secure-)?authjs\.session-token(?:\.\d+)?=([^;]*)/;

export function withoutSessionRefresh<T extends Response | null | void>(response: T): T {
  if (!response) return response;
  const cookies = response.headers.getSetCookie();
  // A deletion-only response clears an invalid or expired session. Keep it.
  if (!cookies.some(cookie => sessionCookie.exec(cookie)?.[1])) return response;

  // A refresh can both delete obsolete chunks and set replacements. Drop the
  // entire refresh together so an existing multi-cookie session stays intact.
  response.headers.delete("set-cookie");
  for (const cookie of cookies) {
    if (!sessionCookie.test(cookie)) response.headers.append("set-cookie", cookie);
  }
  return response;
}
