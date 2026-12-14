import http from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import { certificateFor } from './certificate.js';
import { checkTarget, controlPath, privateAddresses, startPrivateListener } from './private-listener.js';

export const name = 'dsh-desktop-web-bridge';
export const inject = ['webServer', 'configEditor', 'profileContext'];
const nativeCookie = 'dsh-desktop-session';

export function nativeDesktopRequest(req, peer, auth, port) {
  if (!peer || peer.principal.kind !== 'owner' || !auth ||
      req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== `127.0.0.1:${port}`) return false;
  const cookies = String(req.headers.cookie ?? '').split(';').map(value => value.trim())
    .filter(value => value.startsWith(nativeCookie + '='));
  if (cookies.length !== 1 || !/^dsh-desktop-session=[A-Za-z0-9_-]{43}$/.test(cookies[0])) return false;
  // Ask DSH to validate the private Desktop cookie in isolation. Other owner cookies do not qualify.
  return auth.authenticate({ headers:{ cookie:cookies[0] }, socket:req.socket }).peer === peer;
}

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' }).end(JSON.stringify(body));
}

async function readInput(req) {
  if (req.headers['content-type'] !== 'application/json') throw Error('请求格式不正确。');
  let body = '';
  for await (const chunk of req) {
    body += chunk.toString('utf8');
    if (body.length > 1024) throw Error('请求过长。');
  }
  const input = JSON.parse(body);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('请求格式不正确。');
  return input;
}

export function hostAcceptsAuthority(port, origin) {
  return new Promise(resolve => {
    const req = http.get({
      hostname:'127.0.0.1', port, path:'/pairing/client.js', agent:false, timeout:2000,
      headers:{ host:origin.host, origin:origin.origin },
    }, res => {
      res.resume();
      resolve(res.statusCode === 200 && /javascript/i.test(res.headers['content-type'] ?? ''));
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => req.destroy());
  });
}

export default function apply(ctx) {
  const webServer = ctx.webServer;
  const profile = ctx.profileContext;
  const editor = ctx.configEditor;
  let auth;
  let advertised;
  let active;
  let closing = false;
  let busy = false;

  ctx.inject(['connection.authentication'], scope => {
    const current = scope['connection.authentication'];
    auth = current;
    scope.effect(() => () => { if (auth === current) auth = undefined; });
  });

  ctx.inject(['webApp'], scope => {
    const current = scope.webApp;
    advertised = current;
    scope.effect(() => () => { if (advertised === current) advertised = undefined; });
  });

  async function restore(record) {
    if (!record) return true;
    const row = editor.entries().find(item => item.options.id === 'connection');
    if (!row) return false;
    let changed = false;
    try {
      await editor.edit(row, current => {
        // Do not overwrite a newer edit, including updates to the existing trust list.
        if (!isDeepStrictEqual(current.trustedHosts, record.next)) return current;
        changed = true;
        if (record.before === undefined) delete current.trustedHosts;
        else current.trustedHosts = record.before;
        return current;
      });
      return changed;
    } catch { return false; }
  }

  function state() {
    return { addresses:privateAddresses(), active:active ? { origin:active.origin, root:active.root } : null };
  }

  const unregister = webServer.register({ kind:'exact', path:controlPath, auth:'required',
    async handler(req, res, peer) {
      const root = new URL(webServer.getOrigin());
      const port = Number(root.port || 80);
      if (root.protocol !== 'http:' || root.hostname !== '127.0.0.1' || !nativeDesktopRequest(req, peer, auth, port)) {
        return send(res, 403, { error:'只允许当前 DSH Desktop 窗口管理私网入口。' });
      }
      if (req.method === 'GET') return send(res, 200, state());
      if (req.method !== 'POST') return send(res, 405, { error:'不支持此请求。' });
      if (busy || closing) return send(res, 409, { error:'请等当前操作完成。' });
      busy = true;
      let record;
      let listener;
      try {
        const input = await readInput(req);
        if (input.action === 'off') {
          const prior = active;
          active = undefined;
          await prior?.close();
          const restored = await restore(prior?.trusted);
          return send(res, 200, { ...state(), ...(!restored && { notice:'端口已关闭；宿主的可信地址列表有后续改动，未覆盖它。' }) });
        }
        if (input.action !== 'on') throw Error('不支持此操作。');
        if (active) throw Error('请先关闭当前入口再更换地址。');
        const origin = checkTarget(input.address, input.port, undefined, input.protocol ?? 'https');
        const secure = origin.protocol === 'https:';
        if (!secure && input.allowPlaintext !== true) throw Error('请先确认只在可信私网中使用未加密的 HTTP。');
        if (!secure && advertised?.getAdvertisedUrl?.().startsWith('https:')) {
          throw Error('当前宿主公布的是 HTTPS 地址，官方配对将签发仅限 HTTPS 的 Cookie。请继续使用 HTTPS，插件不会降低该安全要求。');
        }
        const tls = secure ? await certificateFor(profile.dir, input.address) : {};

        if (!await hostAcceptsAuthority(port, origin)) {
          const row = editor.entries().find(item => item.options.id === 'connection');
          if (!row || !Array.isArray(row.fiber?.effectiveConfig?.trustedHosts)) {
            throw Error('当前宿主无法通过配置编辑器添加私网可信地址；没有开放端口。');
          }
          await editor.edit(row, current => {
            const list = row.fiber?.effectiveConfig?.trustedHosts;
            if (!Array.isArray(list)) throw Error('无法读取当前可信地址。');
            const next = [...new Set([...list, origin.host])];
            record = { before:current.trustedHosts, next };
            return {...current, trustedHosts:next};
          });
          if (!await hostAcceptsAuthority(port, origin)) throw Error('宿主未接受私网地址；没有开放端口。');
        }
        if (closing) throw Error('插件正在退出。');
        listener = await startPrivateListener({ address:input.address, port:input.port, origin, upstreamPort:port,
          key:tls.key, cert:tls.cert });
        if (closing) throw Error('插件正在退出。');
        active = {...listener, root:tls.root, trusted:record};
        return send(res, 200, state());
      } catch (error) {
        await listener?.close();
        const restored = await restore(record);
        ctx.logger?.warn?.('private browser access: %s', error.code ?? error.name);
        const message = error.code === 'EADDRINUSE' ? '端口已占用，请换一个入口端口。'
          : error.code === 'EADDRNOTAVAIL' ? '此网卡地址已不可用，请刷新后重选。'
          : error.code === 'EACCES' ? '没有权限在该端口启动入口。'
          : /[\u3400-\u9fff]/u.test(error.message) ? error.message : '入口未开启，请重试；本机连接不受影响。';
        return send(res, 400, { error:message + (restored ? '' : ' 可信地址可能仍保存在宿主配置。') });
      } finally { busy = false; }
    },
  });
  ctx.effect(() => async () => {
    closing = true;
    unregister();
    const prior = active;
    active = undefined;
    await prior?.close();
  });
}

apply.inject = inject;
