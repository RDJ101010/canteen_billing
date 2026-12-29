const TOKEN_KEY = 'canteen-billing-token';
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } };
export const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} };

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: 'Bearer ' + getToken() } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { const e = new Error('No internet connection.'); e.status = 0; throw e; }
  let json = {};
  try { json = await res.json(); } catch {}
  if (!res.ok) { const err = new Error(json.error || 'Something went wrong.'); err.status = res.status; err.body = json; throw err; }
  return json;
}
