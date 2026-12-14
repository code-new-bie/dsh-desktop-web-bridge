import http from 'node:http';
import https from 'node:https';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';

export const controlPath = '/dsh-desktop-web-bridge/private-access';
const wsPath = '/api/remote.mux';
const hop = ['connection', 'proxy-connection', 'keep-alive', 'transfer-encoding', 'te', 'trailer', 'upgrade', 'proxy-authorization', 'proxy-authenticate'];

export function isPrivateIPv4(address) {
  if (typeof address !== 'string' || !isIPv4(address)) return false;
  const [a,b] = address.split('.').map(Number);
  return a === 10 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31 || a === 100 && b >= 64 && b <= 127;
}

export function privateAddresses(interfaces) {
  if (!interfaces) {
    try { interfaces = networkInterfaces(); } catch { return []; }
  }
  return Object.entries(interfaces).flatMap(([name, rows]) =>
    (rows ?? []).filter(row => !row.internal && isPrivateIPv4(row.address)).map(row => ({ name, address: row.address })));
}

export function checkTarget(address, port, interfaces, protocol = "https") {
  if (protocol !== "https" && protocol !== "http") throw Error('不支持此访问协议。');
  if (!privateAddresses(interfaces).some(x => x.address === address)) throw Error('请选择本机当前可用的私网 IPv4 地址。');
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('入口端口必须在 1024 到 65535 之间。');
  return new URL(`${protocol}://${address}:${port}/`);
}

function filteredHeaders(headers) {
  const out = { ...headers };
  for (const name of [...hop, ...String(out.connection ?? '').split(',').map(s => s.trim().toLowerCase())]) delete out[name];
  return out;
}

export function upstreamHeaders(headers, upgrade = false) {
  const out = filteredHeaders(headers);
  out.host = headers.host;
  if (headers.origin !== undefined) out.origin = headers.origin;
  for (const name of Object.keys(out)) {
    if (name === 'forwarded' || name.startsWith('x-forwarded-')) delete out[name];
  }
  if (typeof out.cookie === 'string') {
    out.cookie = out.cookie.split(';').filter(s => !/^\s*dsh-desktop-session\s*=/.test(s)).join(';');
    if (!out.cookie.trim()) delete out.cookie;
  }
  if (upgrade) { out.connection = 'Upgrade'; out.upgrade = 'websocket'; }
  return out;
}

function requestAllowed(req, origin, allowInvitation) {
  if (origin.protocol === 'http:') {
    const source = req.socket.remoteAddress?.replace(/^::ffff:/i, '');
    if (!isPrivateIPv4(source) && source !== '127.0.0.1' && source !== '::1') return false;
  }
  if (req.headers.host !== origin.host || req.headers.origin != null && req.headers.origin !== origin.origin ||
      req.headers['sec-fetch-site'] === 'cross-site' || !/^\/(?!\/)/.test(req.url ?? '') || /[\\\x00-\x20]/.test(req.url)) return false;
  const url = new URL(req.url, origin);
  return url.origin === origin.origin && !url.pathname.startsWith(controlPath) &&
    url.pathname !== '/connect' && !url.searchParams.has('token') &&
    !(url.pathname === '/' && url.searchParams.has('login') &&
      !(origin.protocol === 'https:' && allowInvitation() && url.searchParams.getAll('login').length === 1 &&
        url.searchParams.get('login') === 'qr' && ['GET','HEAD','POST'].includes(req.method)));
}

function reply(res, status) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) return res.destroy();
  res.writeHead(status, { 'Cache-Control':'no-store', 'Content-Type':'text/plain; charset=utf-8' }).end(
    status === 502 ? 'DSH Desktop upstream unavailable' : 'Request not allowed');
}

export async function startPrivateListener({ address, port, origin, upstreamPort, key, cert, allowInvitation = () => false }) {
  const secure = origin.protocol === 'https:';
  const requestHandler = (req, res) => {
      if (!requestAllowed(req, origin, allowInvitation)) return reply(res, 403);
      const upstream = http.request({ host:'127.0.0.1', port:upstreamPort, method:req.method,
        path:req.url, headers:upstreamHeaders(req.headers), agent:false }, (result) => {
        const headers = filteredHeaders(result.headers);
        if (secure && headers['set-cookie']) headers['set-cookie'] = headers['set-cookie'].map(value =>
          /;\s*secure(?:;|$)/i.test(value) ? value : value + '; Secure');
        if (secure) headers['strict-transport-security'] = 'max-age=300';
        res.writeHead(result.statusCode ?? 502, headers);
        result.on('error', () => res.destroy());
        result.pipe(res);
      });
      upstream.on('error', () => reply(res, 502));
      const endUpstream = () => upstream.destroy();
      req.on('error', endUpstream);
      res.on('error', endUpstream);
      res.once('close', endUpstream);
      req.pipe(upstream);
    };
  const timeouts = { requestTimeout:30_000, headersTimeout:10_000 };
  const server = secure ? https.createServer({ ...timeouts, key, cert, minVersion:'TLSv1.2' }, requestHandler)
    : http.createServer(timeouts, requestHandler);

  const sockets = new Set();
  const observeSocket = socket => {
    if (sockets.has(socket)) return;
    sockets.add(socket);
    // Own errors on both the transport and the TLS wrapper, including before upgrade admission.
    socket.on('error', () => socket.destroy());
    socket.once('close', () => sockets.delete(socket));
  };
  server.on('connection', observeSocket);
  if (secure) server.on('secureConnection', observeSocket);
  server.on('clientError', (_error, socket) => socket.destroy());
  server.on('upgrade', (req, client, clientHead) => {
    observeSocket(client);
    req.on('error', () => client.destroy());
    if (!requestAllowed(req, origin, allowInvitation) || new URL(req.url, origin).pathname !== wsPath ||
        req.method !== 'GET' || req.headers.upgrade?.toLowerCase() !== 'websocket' || req.headers.origin !== origin.origin) {
      return client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    }
    const upstream = http.request({ host:'127.0.0.1', port:upstreamPort, method:'GET',
      path:req.url, headers:upstreamHeaders(req.headers, true), agent:false, timeout:10_000 });
    const end = (status, reason) => {
      if (!client.destroyed && !client.writableEnded) {
        client.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      }
    };
    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => end(502, 'Bad Gateway'));
    upstream.on('response', res => { res.resume(); end(res.statusCode ?? 502, res.statusMessage ?? 'Rejected'); });
    upstream.on('upgrade', (response, remote, head) => {
      if (client.destroyed) {
        remote.on('error', () => {});
        remote.destroy();
        return;
      }
      remote.setTimeout(0);
      client.on('error', () => remote.destroy());
      client.once('close', () => remote.destroy());
      remote.on('error', () => client.destroy());
      remote.once('close', () => client.destroy());
      const headers = filteredHeaders(response.headers);
      for (const name of ['set-cookie', 'set-cookie2']) delete headers[name];
      let message = 'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n';
      for (const [name, val] of Object.entries(headers)) {
        for (const item of Array.isArray(val) ? val : [val]) message += `${name}: ${item}\r\n`;
      }
      client.write(message + '\r\n');
      if (head.length) client.write(head);
      if (clientHead.length) remote.write(clientHead);
      remote.pipe(client).pipe(remote);
    });
    client.once('close', () => upstream.destroy());
    client.on('error', () => upstream.destroy());
    upstream.end();
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ host:address, port, exclusive:true }, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  return {
    origin: origin.origin,
    close: () => new Promise(resolve => {
      server.close(resolve);
      for (const socket of sockets) socket.destroy();
    }),
  };
}
