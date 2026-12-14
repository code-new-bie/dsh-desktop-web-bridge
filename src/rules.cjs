function deploymentStatus(deployment) {
  const fallback = { root: null, origin: null, reason: 'invalid-url' };
  if (typeof deployment?.url !== 'string') return fallback;
  try {
    const u = new URL(deployment.url);
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return fallback;
    const origin = u.origin;
    if (deployment.availability === 'unreachable-host') return { root:null, origin, reason:'unreachable-host' };
    if (deployment.availability === 'untrusted-host') return { root:null, origin, reason:'untrusted-host' };
    if (deployment.availability !== 'available') return fallback;
    if (u.protocol !== 'https:') return { root:null, origin, reason:'https-required' };
    if (u.pathname !== '/' || u.search || u.hash) return { root:null, origin, reason:'root-required' };
    return { root:u, origin, reason:null };
  } catch { return fallback; }
}
function httpsRoot(deployment) { return deploymentStatus(deployment).root; }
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
module.exports = { deploymentStatus, httpsRoot, requestsFor, matchesCode };
