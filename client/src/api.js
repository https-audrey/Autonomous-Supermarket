const cache = new Map();
export async function api(path, { method = 'GET', body, noCache } = {}) {
  if (method === 'GET' && !noCache && cache.has(path)) return cache.get(path);
  const res = await fetch(`/api${path}`, {
    method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  if (method === 'GET' && !noCache) cache.set(path, data);
  return data;
}
export function clearCache() { cache.clear(); }
