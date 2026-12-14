function httpsRoot(deployment) {
  if (deployment?.availability !== 'available') return null;
  try {
    const u = new URL(deployment.url);
    if (u.protocol !== 'https:' || u.username || u.password || u.pathname !== '/' || u.search || u.hash) return null;
    return u;
  } catch { return null; }
}
// At rc.1 the pairing registry identifies a request with the upstream listener
// scheme (which can be HTTP behind TLS termination) and the forwarded authority.
function requestsFor(root, requests) {
  if (!root || !Array.isArray(requests)) return [];
  return requests.filter(r => {
    if (!r || typeof r.code !== 'string' || typeof r.id !== 'string' || !(r.expiresInMs > 0)) return false;
    try {
      const u = new URL(r.authority);
      return !u.username && !u.password && u.pathname === '/' && !u.search && !u.hash &&
        /^(https?:)$/.test(u.protocol) && u.host === root.host;
    } catch { return false; }
  });
}
function matchesCode(row, typed) { return !!row && typeof typed === 'string' && typed.trim() === row.code; }
module.exports = { httpsRoot, requestsFor, matchesCode };
