import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { normalizePreferences, preferencesFile } from './preferences.js';
import { readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { certificateFor } from './certificate.js';
import { checkTarget, controlPath, isPrivateIPv4, privateAddresses, startPrivateListener } from './private-listener.js';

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
  let hub;
  let desktopBinding;
  let desktopPeer;
  const desktopId = randomUUID();
  const desktopPlatform = { win32:'windows', darwin:'macos', linux:'linux' }[process.platform];
  function bindDesktopIdentity(peer) {
    if (!hub || desktopPeer === peer) return;
    desktopBinding?.();
    desktopBinding = undefined;
    desktopPeer = peer;
    try {
      desktopBinding = hub.bind(peer, { id:desktopId, kind:'desktop', model:'DSH Desktop',
        platform:desktopPlatform, secure:false, loginAt:Date.now() });
    } catch (error) {
      if (error.code !== 'DEVICE_HUB_DUPLICATE') ctx.logger?.warn?.('desktop device directory: %s', error.code ?? error.name);
    }
  }
  let active;
  let closing = false;
  let busy = false;
  let recovery;
  const preferences = preferencesFile(profile.dir);
  let saved = preferences.read();
  let launchNotice = '';
  let startupPending = Boolean(saved?.autoStart);
  const startup = new AbortController();
  let startupTask;
  const receipt = join(profile.dir,'desktop-web-bridge-invitation.json');

  function clearReceipt() {
    try { unlinkSync(receipt); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }

  function saveReceipt(record) {
    const json = JSON.stringify(record);
    if (!isDeepStrictEqual(JSON.parse(json).before,record.before)) throw Error('宿主的原有公告地址无法安全恢复。');
    const tmp = receipt + '.new';
    writeFileSync(tmp,json,{ mode:0o600 });
    renameSync(tmp,receipt);
  }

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

  ctx.inject(['deviceHub'], scope => {
    const current = scope.deviceHub;
    hub = current;
    scope.effect(() => () => {
      if (hub !== current) return;
      desktopBinding?.();
      desktopBinding = undefined;
      desktopPeer = undefined;
      hub = undefined;
    });
  });

  async function restore(record) {
    if (!record) return true;
    const row = editor.entries().find(item => item.options.id === record.id);
    if (!row) return false;
    let changed = false;
    try {
      await editor.edit(row, current => {
        // Do not overwrite a newer edit, including updates to the existing trust list.
        if (!isDeepStrictEqual(current[record.key], record.next)) return current;
        changed = true;
        if (record.before === undefined) delete current[record.key];
        else current[record.key] = record.before;
        return current;
      });
      return changed;
    } catch { return false; }
  }

  async function restoreInvitation(record) {
    if (!record) return true;
    const restored = await restore(record);
    const entry = editor.entries().find(item => item.options.id === 'web-runtime');
    if (restored || (entry && entry.options.config?.publicUrl !== record.next)) clearReceipt();
    return restored;
  }

  function recoverInvitation() {
    if (active) return;
    return recovery ??= (async () => {
      try {
        const saved = JSON.parse(readFileSync(receipt,'utf8'));
        const url = new URL(saved.next);
        if (saved.id === 'web-runtime' && saved.key === 'publicUrl' && ['http:','https:'].includes(url.protocol) &&
            isPrivateIPv4(url.hostname) && url.href === url.origin+'/' && url.href === saved.next) {
          await restoreInvitation(saved);
        }
      } catch (error) {
        if (error.code !== 'ENOENT') ctx.logger?.warn?.('private browser invitation recovery: %s', error.code ?? error.name);
      }
    })().finally(() => { recovery = undefined; });
  }


  async function open(input, persist, signal) {
    const root = new URL(webServer.getOrigin());
    const port = Number(root.port || 80);
    const prefs = normalizePreferences({ ...input, protocol:input.protocol ?? 'https' });
    if (!prefs) throw Error('请检查私网 IP、端口、访问协议及 HTTP 确认。');
    const origin = checkTarget(prefs.address, prefs.port, undefined, prefs.protocol);
    if (origin.protocol === 'http:' && advertised?.getAdvertisedUrl?.().startsWith('https:')) {
      throw Error('宿主公告地址为 HTTPS，官方配对只签发 HTTPS Cookie；没有开启 HTTP。');
    }
    if (root.protocol !== 'http:' || root.hostname !== '127.0.0.1' ||
        !await hostAcceptsAuthority(port,root)) throw Error('DSH 官方配对服务尚未就绪。');
    // Keep the active default realm when persisting it, before admitting private clients.
    // No credential migration and no change to any explicitly configured realm.
    let realmWarning = '';
    try { await pinLogoutRealm(); }
    catch (error) {
      realmWarning = /[\u3400-\u9fff]/u.test(error.message) ? error.message : '请检查 DSH Desktop 配置权限。';
      ctx.logger?.warn?.('private browser logout realm: %s', error.code ?? error.name);
    }
    signal?.throwIfAborted();
    if (closing) throw Error('插件正在退出。');
    let record;
    let listener;
    try {
      const secure = origin.protocol === 'https:';
      const tls = secure ? await certificateFor(profile.dir, prefs.address) : {};
      if (!await hostAcceptsAuthority(port, origin)) {
        const row = editor.entries().find(item => item.options.id === 'connection');
        if (!row || !Array.isArray(row.fiber?.effectiveConfig?.trustedHosts)) {
          throw Error('当前宿主无法添加私网可信地址；没有开放端口。');
        }
        await editor.edit(row, current => {
          const list = row.fiber?.effectiveConfig?.trustedHosts;
          if (!Array.isArray(list)) throw Error('无法读取当前可信地址。');
          const next = [...new Set([...list, origin.host])];
          record = { id:'connection', key:'trustedHosts', before:current.trustedHosts, next };
          return {...current, trustedHosts:next};
        });
        if (!await hostAcceptsAuthority(port, origin)) throw Error('宿主未接受私网地址；没有开放端口。');
      }
      signal?.throwIfAborted();
      if (closing) throw Error('插件正在退出。');
      listener = await startPrivateListener({ address:prefs.address, port:prefs.port, origin, upstreamPort:port,
        key:tls.key, cert:tls.cert, allowInvitation:() => active?.origin === origin.origin && active.invitationReady === true });
      signal?.throwIfAborted();
      if (closing) throw Error('插件正在退出。');
      if (persist) saved = preferences.write(prefs);
      active = {...listener, root:tls.root, trusted:record};
      launchNotice = realmWarning ? '登录分组未自动固定，重启后可能无法退出旧设备。' + realmWarning : '';
    } catch (error) {
      await listener?.close();
      await restore(record);
      throw error;
    }
  }

  function launchError(error) {
    return error.code === 'EADDRINUSE' ? '端口已占用，请换一个入口端口。'
      : error.code === 'EADDRNOTAVAIL' ? '此网卡地址已不可用，请重新选择。'
      : error.code === 'EACCES' ? '没有权限在该端口启动入口。'
      : /[\u3400-\u9fff]/u.test(error.message) ? error.message : '入口未开启，请重试；本机连接不受影响。';
  }

  async function resume() {
    let problem;
    try {
      for (const wait of [350, 800, 1500, 3000, 5000, 9000]) {
        await delay(wait,undefined,{ signal:startup.signal, ref:false });
        if (!saved?.autoStart || active || closing) return;
        if (busy) continue;
        busy = true;
        try {
          await recoverInvitation();
          await open(saved,false,startup.signal);
          return;
        } catch (error) { problem = error; }
        finally { busy = false; }
      }
      if (!startup.signal.aborted) launchNotice = '启动时未能开启私网入口：' +
        (problem ? launchError(problem) : '宿主暂未就绪。');
    } catch (error) {
      if (error.name !== 'AbortError') launchNotice = '未能恢复私网入口。';
    } finally { startupPending = false; }
  }
  function remoteLogoutEntry() {
    return editor.entries().find(row => row.options.id === 'remote-connection' &&
      row.options.name === '@deepseek-ai/dsh-client-remote-connection' && row.fiber?.effectiveConfig);
  }
  function logoutRealmState(entry = remoteLogoutEntry()) {
    if (!entry) return 'unavailable';
    const configured = entry.fiber.effectiveConfig.logoutRealm;
    return typeof configured === 'string' && configured.length > 0 ? 'fixed' : 'dynamic';
  }
  function requireProfileOnly() {
    // The editor can write to a shared home override. This operation may only change the active profile.
    if (typeof profile.home !== 'string') throw Error('无法确认 Desktop 配置范围，未修改分组。');
    try {
      const shared = readFileSync(join(profile.home, 'cordis.patch.yml'), 'utf8')
        .replace(/^\s*#.*$/gm, '').replace(/\s+/g,'');
      if (shared && shared !== '[]') {
        throw Error('检测到主目录级配置。为避免影响其他配置，请手动固定 Desktop 登录分组。');
      }
    } catch (error) {
      if (error.code !== 'ENOENT') {
        if (error.code) throw Error('无法检查主目录级配置，未修改分组。');
        throw error;
      }
    }
  }
  async function pinLogoutRealm() {
    const row = remoteLogoutEntry();
    const existing = logoutRealmState(row);
    if (existing === 'fixed') return;
    if (existing !== 'dynamic') throw Error('DSH 官方远程连接服务尚未就绪。');
    const { protocol, port } = webServer;
    if (protocol !== 'http:' || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw Error('无法确认当前 DSH 内部分组，未修改配置。');
    }
    await editor.edit(row, current => {
      // Recheck under the editor's lock; never overwrite a customization.
      if (current.logoutRealm !== undefined) return current;
      requireProfileOnly();
      if (webServer.protocol !== protocol || webServer.port !== port) throw Error('DSH 内部地址已变更，请重新打开设置。');
      return { ...current, logoutRealm: protocol + String(port) };
    });
    if (logoutRealmState() !== 'fixed') throw Error('DSH 未确认固定分组，请刷新检查。');
  }
  function state() {
    return { localOrigin:webServer.getOrigin(), addresses:privateAddresses(), saved, startupPending, launchNotice, logoutRealmState:logoutRealmState(),
      active:active ? { origin:active.origin, root:active.root, invitationReady:active.invitationReady } : null };
  }

  const unregister = webServer.register({ kind:'exact', path:controlPath, auth:'required',
    async handler(req, res, peer) {
      const root = new URL(webServer.getOrigin());
      const port = Number(root.port || 80);
      if (root.protocol !== 'http:' || root.hostname !== '127.0.0.1' || !nativeDesktopRequest(req, peer, auth, port)) {
        return send(res, 403, { error:'只允许当前 DSH Desktop 窗口管理私网入口。' });
      }
      bindDesktopIdentity(peer);
      if (!busy) await recoverInvitation();
      if (req.method === 'GET') return send(res, 200, state());
      if (req.method !== 'POST') return send(res, 405, { error:'不支持此请求。' });
      if (busy || closing) return send(res, 409, { error:'请等当前操作完成。' });
      busy = true;
      let record;
      try {
        const input = await readInput(req);
        if (input.action === 'auto-start') {
          if (typeof input.enabled !== 'boolean' || !saved || (input.enabled && !active)) throw Error('请先开启私网入口。');
          saved = preferences.write({ ...saved, autoStart:input.enabled });
          if (!input.enabled) { startup.abort(); startupPending = false; launchNotice = ''; }
          return send(res,200,state());
        }
        if (input.action === 'off') {
          startup.abort();
          startupPending = false;
          launchNotice = '';
          let preferenceFailed = false;
          if (saved?.autoStart) {
            try { saved = preferences.write({ ...saved, autoStart:false }); }
            catch { preferenceFailed = true; }
          }
          const prior = active;
          active = undefined;
          await prior?.close();
          const advertisedRestored = await restoreInvitation(prior?.advertisement);
          const restored = await restore(prior?.trusted) && advertisedRestored;
          return send(res, 200, { ...state(), ...(preferenceFailed && { notice:'端口已关闭，但无法保存自动开启开关；重启前请重试。' }),
            ...(!restored && !preferenceFailed && { notice:'端口已关闭；宿主配置有后续改动，未覆盖它。' }) });
        }
        if (input.action === 'prepare-invitation') {
          const privateOrigin = active?.origin;
          if (!privateOrigin || !/^https?:/.test(privateOrigin)) throw Error('请先开启私网访问。');
          if (privateOrigin.startsWith('http:') && saved?.allowPlaintext !== true)
            throw Error('请先确认在可信私网使用 HTTP。');
          const wanted = new URL('/',privateOrigin).href;
          const currentUrl = advertised?.getAdvertisedUrl?.();
          if (currentUrl !== wanted) {
            if (!currentUrl || new URL(currentUrl).href !== root.href) throw Error('宿主已设置其他公告地址；未替换原配置。');
            const row = editor.entries().find(item => item.options.id === 'web-runtime');
            if (!row) throw Error('宿主没有公开可编辑的 Web 地址配置。');
            await editor.edit(row, current => {
              record = { id:'web-runtime', key:'publicUrl', before:current.publicUrl, next:wanted };
              saveReceipt(record);
              return { ...current, publicUrl:wanted };
            });
            if (advertised?.getAdvertisedUrl?.() !== wanted) throw Error('宿主未接受邀请地址。');
            active.advertisement = record;
          }
          active.invitationReady = true;
          return send(res, 200, state());
        }
        if (input.action !== 'on') throw Error('不支持此操作。');
        if (active) throw Error('请先关闭当前入口再更换地址。');
        startup.abort();
        startupPending = false;
        await open(input,true);
        return send(res, 200, state());
      } catch (error) {
        const restored = record?.id === 'web-runtime' ? await restoreInvitation(record) : await restore(record);
        ctx.logger?.warn?.('private browser access: %s', error.code ?? error.name);
        const message = launchError(error);
        return send(res, 400, { error:message + (restored ? '' : ' 入口地址可能仍保存在宿主配置。') });
      } finally { busy = false; }
    },
  });
  if (startupPending) startupTask = resume();
  ctx.effect(() => async () => {
    closing = true;
    startup.abort();
    await startupTask;
    unregister();
    const prior = active;
    active = undefined;
    await prior?.close();
  });
}

apply.inject = inject;
