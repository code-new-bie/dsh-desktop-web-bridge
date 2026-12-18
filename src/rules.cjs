const localHosts = new Set(['127.0.0.1', '[::1]']);
const localSources = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
function deploymentStatus(deployment) {
  const fallback = { root: null, origin: null, reason: 'invalid-url' };
  if (typeof deployment?.url !== 'string') return fallback;
  try {
    const u = new URL(deployment.url);
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return fallback;
    const origin = u.origin;
    if (localHosts.has(u.hostname) && u.protocol === 'http:' && deployment.availability === 'unreachable-host' &&
        deployment.loginUrlAllowed === true && u.pathname === '/' && !u.search && !u.hash) {
      return { root:u, origin, reason:null };
    }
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
function requestsFor(root, requests, managedPrivate = false) {
  if (!root || !Array.isArray(requests)) return [];
  return requests.filter(r => {
    if (!r || typeof r.code !== 'string' || typeof r.id !== 'string' || !(r.expiresInMs > 0)) return false;
    try {
      const u = new URL(r.authority);
      if (u.username || u.password || u.pathname !== '/' || u.search || u.hash ||
          !/^(https?:)$/.test(u.protocol) || u.host !== root.host) return false;
      if (root.protocol === 'https:') return true;
      return (managedPrivate || localHosts.has(root.hostname)) && u.origin === root.origin && localSources.has(r.sourceIp);
    } catch { return false; }
  });
}
function isCurrentPairingRequest(rows, selected) {
  return rows.some(row => row.id === selected.id && row.code === selected.code);
}
function safeInvitation(ticket, origin) {
  if (!ticket || typeof ticket.id !== 'string' || !Number.isFinite(ticket.lifetimeMs) ||
      ticket.lifetimeMs <= 0 || ticket.lifetimeMs > 120000) return false;
  try {
    const url = new URL(ticket.url);
    return ['http:','https:'].includes(url.protocol) && url.origin === origin && url.pathname === '/' &&
      url.search === '?login=qr' && /^#[A-Za-z0-9_-]{43}$/.test(url.hash) &&
      !url.username && !url.password;
  } catch { return false; }
}
function isCurrentLogoutTarget(directory, target) {
  return typeof target?.hostId === 'string' && target.hostId === directory?.hostId &&
    typeof target.id === 'string' && typeof directory.currentDeviceId === 'string' &&
    target.id !== directory.currentDeviceId &&
    Array.isArray(directory.devices) && directory.devices.some(row => row.id === target.id);
}
module.exports = { safeInvitation, deploymentStatus, httpsRoot, requestsFor, isCurrentPairingRequest, isCurrentLogoutTarget };
