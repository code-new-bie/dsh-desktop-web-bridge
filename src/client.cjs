const React = require('react');
const { Button, Input } = require('@deepseek-ai/dsh-client-ui-primitives');
const { deploymentStatus, requestsFor, matchesCode, safeInvitation } = rules;
const h = React.createElement;
const btn = (label, action, disabled, primary = false) =>
  h(Button, { onClick: action, disabled, variant: primary ? 'primary' : 'outline', size: 'sm' }, label);
const stack = { display: 'grid', gap: 12, maxWidth: 660 };
const rowStyle = { display: 'flex', flexWrap: 'wrap', alignItems:'center', gap: 8 };
const muted = { margin: 0, opacity: 0.8, overflowWrap: 'anywhere' };
const setupHelp = {
  'unreachable-host': '宿主公布的是本机回环地址或其他不可用地址。检查 Desktop profile 中 web-runtime.config.publicUrl 是否已设为私网 HTTPS 地址，保存后完全退出并重开 DSH。',
  'untrusted-host': '宿主不信任该访问地址。检查 Desktop profile 中 connection.config.trustedHosts 是否包含该域名（如用非默认端口也要核对端口），保存后完全退出并重开 DSH。',
  'https-required': '宿主公布的是 HTTP。请用私网代理提供 HTTPS，并把同一个 HTTPS 地址填入 web-runtime.config.publicUrl。',
  'root-required': '连接地址应是 HTTPS 根地址，不要带子路径、查询参数、Token 或片段。',
  'invalid-url': '宿主没有提供可用的连接地址。请检查 Desktop profile 中 web-runtime.config.publicUrl。'
};
const privateControl = '/dsh-desktop-web-bridge/private-access';
async function loadPrivate(input) {
  const response = await fetch(new URL(privateControl, globalThis.location.href), {
    ...(input && { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(input) }),
    cache:'no-store', signal:AbortSignal.timeout(30_000),
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.error || '无法操作私网入口。');
  return value;
}
function downloadRoot(pem) {
  const url = URL.createObjectURL(new Blob([pem], { type:'application/x-x509-ca-cert' }));
  const link = document.createElement('a');
  link.href = url; link.download = 'DSH-Desktop-Private-Access.crt';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function PrivateAccess({ access, setAccess, onRefresh, remote }) {
  const [protocol, setProtocol] = React.useState('https');
  const [allowPlaintext, setAllowPlaintext] = React.useState(false);
  const [autoStart, setAutoStart] = React.useState(false);
  const saved = access?.saved;
  React.useEffect(() => {
    if (!saved) return;
    setProtocol(saved.protocol); setAddress(saved.address); setPort(String(saved.port));
    setAllowPlaintext(saved.allowPlaintext); setAutoStart(saved.autoStart);
  }, [saved?.protocol, saved?.address, saved?.port, saved?.allowPlaintext, saved?.autoStart]);
  const [address, setAddress] = React.useState('');
  const [port, setPort] = React.useState('8443');
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [invitation, setInvitation] = React.useState(null);
  const active = access?.active;
  React.useEffect(() => {
    if (!invitation) return;
    const timer = setTimeout(() => setInvitation(null), invitation.lifetimeMs);
    return () => clearTimeout(timer);
  }, [invitation]);
  const options = access?.addresses ?? [];
  const selected = options.some(x => x.address === address) ? address
    : saved?.address && address === saved.address ? '' : options[0]?.address ?? '';
  const run = async action => {
    setBusy(true); setMessage('');
    try {
      const next = await loadPrivate(action === 'on' ? { action, address:selected, port:Number(port), protocol, allowPlaintext, autoStart }
        : action === 'off' ? { action } : undefined);
      setAccess(next); setMessage(next.notice || ''); onRefresh(next);
      if (action === 'off') setInvitation(null);
    } catch (error) { setMessage(error.message?.match(/[㐀-鿿]/u) ? error.message : '暂时无法读取入口状态，请重新检查。'); }
    finally { setBusy(false); }
  };
  const setRunningAutoStart = async enabled => {
    setBusy(true); setMessage('');
    try {
      const next = await loadPrivate({ action:'auto-start', enabled });
      setAccess(next); onRefresh(next);
      setMessage(enabled ? '已设为随 DSH 启动开启。' : '已取消随 DSH 启动开启。');
    } catch (error) { setMessage(error.message?.match(/[\u3400-\u9fff]/u) ? error.message : '保存启动设置失败。'); }
    finally { setBusy(false); }
  };
  const invite = async () => {
    setBusy(true); setMessage(''); setInvitation(null);
    try {
      const next = await loadPrivate({ action:'prepare-invitation' });
      setAccess(next);
      onRefresh(next);
      let ready = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        const status = await remote.status(null).catch(() => null);
        if (status?.ok && status.value.availability === 'available' &&
            status.value.url === next.active.origin + '/') { ready = true; break; }
        await new Promise(resolve => setTimeout(resolve,300));
      }
      if (!ready) throw Error('官方邀请服务尚未就绪，请重试。');
      const result = await remote.create();
      if (!result.ok || !safeInvitation(result.value,next.active.origin)) throw Error('未能生成当前入口的一次性链接。');
      setInvitation(result.value);
      try {
        await navigator.clipboard.writeText(result.value.url);
        setMessage('已复制一次性登录链接。到另一台设备打开，不用输入配对码。');
      } catch { setMessage('无法自动复制，请复制下方的一次性链接。'); }
    } catch (error) {
      setMessage(error.message?.match(/[\u3400-\u9fff]/u) ? error.message : '未能生成一次性链接，请重试。');
    } finally { setBusy(false); }
  };
  const cancel = async () => {
    if (!invitation) return;
    setBusy(true);
    try {
      const result = await remote.cancel(invitation.id);
      if (!result.ok) throw Error('取消失败。');
      setInvitation(null);
      setMessage(result.value === 'used' ? '链接已被使用；需要退出设备请到官方设备管理。' : '一次性链接已取消。');
    } catch { setMessage('取消未确认；该链接会在到期后自动失效。'); }
    finally { setBusy(false); }
  };
  return h('section', { style:{ ...stack, border:'1px solid currentColor', borderRadius:8, padding:12 }, 'aria-label':'私网访问' },
    h('h3', { style:{ margin:0 } }, '私网访问'),
    h('p', { style:muted }, '只允许可信私网设备连接。配对获得完整管理权限，不要把此端口映射到公网。'),
    (message || access?.launchNotice || access?.startupPending) && h('p', { role:'status', style:muted },
      message || access?.launchNotice || '正在恢复已保存的私网入口…'),
    active ? h(React.Fragment, null,
      h('a', { href:active.origin, target:'_blank', rel:'noreferrer noopener' }, active.origin),
      h('p', { style:muted }, active.root
        ? '先在访问设备上信任此入口的根证书，再打开链接并申请配对。不要跳过浏览器的证书警告。'
        : '当前为明文 HTTP，无需证书。可申请配对，也可复制一次性登录链接；只在可信私网使用。'),
      h('label', null, h('input',{ type:'checkbox', checked:!!saved?.autoStart, disabled:busy,
        onChange:e=>void setRunningAutoStart(e.target.checked) }), '随 DSH 启动自动开启'),
      h('div', { style:rowStyle },
        btn('复制访问地址', async () => {
          try { await navigator.clipboard.writeText(active.origin); setMessage('已复制链接。'); }
          catch { setMessage('无法自动复制，请选择上方链接手动复制。'); }
        }, busy),
        btn('复制一次性登录链接', () => void invite(), busy),
        active.root && btn('导出根证书', () => downloadRoot(active.root), busy),
        btn('关闭私网访问', () => void run('off'), busy)),
      invitation && h('div', { style:stack },
        h('p', { style:muted }, active.root
          ? '任何拿到这条链接的人都能以管理员身份登录一次。只发给你自己的设备。'
          : 'HTTP 不加密登录。任何拿到这条链接的人都能以管理员身份登录一次。只在可信私网发给自己的设备。'),
        h(Input, { 'aria-label':'一次性登录链接', value:invitation.url, readOnly:true, onFocus:e=>e.target.select() }),
        btn('取消登录链接', () => void cancel(), busy)))
    : h(React.Fragment, null,
      access && !options.length && h('p', { style:muted }, '未找到可用的私网 IPv4。请先连接私网，再重新检查。'),
      saved?.address && !options.some(x => x.address === saved.address) &&
        h('p',{role:'status',style:muted},'已保存的网卡地址当前不可用；自动开启不会改用其他网卡。'),
      options.length > 0 && h(React.Fragment, null,
        h('label', null, h('input',{type:'checkbox',checked:autoStart,disabled:busy || access?.startupPending,
          onChange:e=>setAutoStart(e.target.checked)}),'随 DSH 启动自动开启'),
        h('label', null, '访问协议 ', h('select', { 'aria-label':'访问协议', value:protocol, disabled:busy,
          onChange:e=>{ setProtocol(e.target.value); setAllowPlaintext(false); } },
          h('option', { value:'https' }, 'HTTPS（推荐）'),
          h('option', { value:'http' }, 'HTTP（仅可信私网）'))),
        protocol === 'http' && h('label', { style:muted },
          h('input', { type:'checkbox', checked:allowPlaintext, disabled:busy, onChange:e=>setAllowPlaintext(e.target.checked) }),
          '我确认仅在可信私网使用。HTTP 不加密会话、登录 Cookie 或配对数据。'),
        h('div', { style:rowStyle },
        h('label', null, '私网网卡 ', h('select', { 'aria-label':'私网网卡', value:selected, disabled:busy, onChange:e=>setAddress(e.target.value) },
          !selected && h('option',{ value:'',disabled:true },'请选择当前网卡'),
          options.map(x=>h('option',{ key:x.name+x.address,value:x.address },x.name+' · '+x.address)))),
        h(Input, { 'aria-label':'入口端口', value:port, inputMode:'numeric', onChange:e=>setPort(e.target.value), disabled:busy }),
        btn('开启私网访问', () => void run('on'), busy || access?.startupPending || !selected || !/^\d{4,5}$/.test(port) || +port < 1024 || +port > 65535 || (protocol === 'http' && !allowPlaintext), true))),
      saved?.autoStart && btn('取消自动开启', () => void setRunningAutoStart(false), busy),
      btn('重新检查网卡', () => void run('read'), busy)));
}
function Page({ remote }) {
  const [view, setView] = React.useState({ phase: 'loading', root: null, rows: [] });
  const [notice, setNotice] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [review, setReview] = React.useState(null);
  const [typed, setTyped] = React.useState('');
  const active = React.useRef(null);
  const submitting = React.useRef(false);
  const privateRef = React.useRef(null);
  const [access, setPrivate] = React.useState(null);
  const setAccess = next => { privateRef.current = next; setPrivate(next); };
  const fetchView = React.useCallback(async signal => {
    signal.throwIfAborted();
    const status = await remote.status(null);
    signal.throwIfAborted();
    if (!status.ok) return { phase: 'error', root: null, rows: [] };
    const {root:advertisedRoot, origin, reason} = deploymentStatus(status.value);
    const localUrl = privateRef.current?.localOrigin;
    const localRoot = localUrl ? deploymentStatus({url:localUrl,availability:'unreachable-host',loginUrlAllowed:true}).root : null;
    const root = privateRef.current?.active && localRoot ? localRoot : advertisedRoot;
    const privateRoot = privateRef.current?.active ? new URL(privateRef.current.active.origin) : null;
    if (!root && !privateRoot) return { phase: 'setup', root: null, origin, reason, rows: [] };
    const pending = await remote.pairingRequests(signal);
    return pending.ok ? { phase: 'ready', root, rows: [...new Map([
      ...requestsFor(root, pending.value.requests), ...requestsFor(localRoot, pending.value.requests), ...requestsFor(privateRoot, pending.value.requests, true),
    ].map(item => [item.id,item])).values()] }
      : { phase: 'error', root: null, rows: [] };
  }, [remote]);
  const refresh = React.useCallback(async () => {
    active.current?.abort();
    const ac = new AbortController();
    active.current = ac;
    try {
      const v = await fetchView(ac.signal);
      if (!ac.signal.aborted) setView(v);
    } catch {
      if (!ac.signal.aborted) setView({ phase: 'error', root:null, rows: [] });
    }
  }, [fetchView]);
  React.useEffect(() => {
    let mounted = true;
    void refresh();
    void loadPrivate().then(next => {
      if (!mounted) return;
      setAccess(next);
      if (next.active) void refresh();
    }, () => {});
    return () => { mounted = false; active.current?.abort(); };
  }, [refresh]);
  React.useEffect(() => {
    if (!access?.startupPending) return;
    let mounted = true;
    const timer = setInterval(() => {
      void loadPrivate().then(next => {
        if (!mounted) return;
        setAccess(next);
        if (next.active || !next.startupPending) void refresh();
      }, () => {});
    },1000);
    return () => { mounted = false; clearInterval(timer); };
  }, [access?.startupPending, refresh]);
  const decide = async (r, decision) => {
    if (submitting.current || (decision === 'allow' && (!matchesCode(r, typed) || review?.id !== r.id))) return;
    submitting.current = true;
    setBusy(true); setNotice('');
    try {
      const signal = AbortSignal.timeout(10000);
      const current = await fetchView(signal);
      if (!current.rows.some(item => item.id === r.id && item.code === r.code)) {
        setNotice('申请已失效或不再可审批。请让浏览器重新申请。');
      } else {
        const result = await remote.decidePairing(r.id, decision, signal);
        setNotice(result.ok && result.value === 'approved' ? '已允许连接。浏览器会自动登录。'
          : result.ok && result.value === 'denied' ? '已拒绝。'
          : result.ok ? '申请已失效。' : '未能确认审批结果，请刷新核对。');
      }
    } catch { setNotice('未能确认审批结果，请刷新核对。'); }
    finally { setReview(null); setTyped(''); await refresh(); setBusy(false); submitting.current = false; }
  };
  const localMode = view.root?.protocol === 'http:';
  return h('section', { style: stack },
    h('h2', { style: { margin: 0 } }, '浏览器连接'),
    h('p', { style: muted }, '连接此 Desktop 宿主。只批准你刚发起的配对申请。获批的浏览器拥有完整管理权限。'),
    view.phase === 'setup' && h('div', { role:'status', style:stack },
      h('p', { style:muted }, setupHelp[view.reason]),
      view.origin && h('p', { style:muted }, '宿主当前公布：', h('code', null, view.origin))),

    view.phase === 'error' && h('p', { role:'status', style:muted }, '无法读取官方配对服务。请确认使用 DSH 0.3.0-rc.1，且当前桌面会话拥有管理权限。'),
    view.phase === 'loading' && h('p', { role:'status', style:muted }, '正在读取官方配对状态…'),
    notice && h('p', { role:'status', style:muted }, notice),
    localMode && h('p', { style:muted }, '同机模式：只在这台电脑的浏览器打开下方地址并申请配对。不用修改配置，也不要转发此端口。另一台电脑请使用下方的私网入口。'),
    view.root && h('a', { href:view.root.href, target:'_blank', rel:'noreferrer noopener' }, view.root.href),
    h('div', { style:rowStyle }, btn(view.phase === 'setup' || view.phase === 'error' ? '重新检查配置' : '刷新配对申请', () => { setReview(null); setTyped(''); void refresh(); }, busy)),
    h(PrivateAccess, { access, setAccess, onRefresh:refresh, remote }),
    view.phase === 'ready' && view.rows.length === 0 && h('p', { style:muted }, localMode && !access?.active ? '没有待批准的本机申请。在本机浏览器点「申请配对」，再回这里刷新。' : '没有待批准的申请。先在另一台设备打开地址并点击「申请配对」，再刷新。'),
    ...view.rows.map(r => h('section', { key:r.id, style:{ ...stack, gap:8, border:'1px solid currentColor', borderRadius:8, padding:12 } },
      h('strong', null, '配对码：', r.code),
      review?.id === r.id
        ? h('div', { style:rowStyle },
          h(Input, { 'aria-label':'输入浏览器上的配对码', placeholder:'输入浏览器上的配对码', value:typed,
            autoComplete:'off', onChange:e=>setTyped(e.target.value), disabled:busy }),
          btn('允许连接', () => void decide(r,'allow'), busy || !matchesCode(r,typed), true),
          btn('取消核对', () => { setReview(null); setTyped(''); }, busy))
        : h('div', { style:rowStyle }, btn('核对配对码', () => { setReview(r); setTyped(''); }, busy),
          btn('拒绝', () => void decide(r,'deny'), busy)))),
    h('p', { style:muted }, '撤销设备请在已登录的浏览器打开官方「设置 → 远程连接 → 设备管理」。关闭私有代理可立即关闭该浏览器入口。'));
}
module.exports = {
  inject: ['slots', 'remote', 'remote.remoteConnection'],
  apply(ctx) {
    if (!('dshDesktop' in globalThis)) return;
    ctx.slots.inject('settings.section', () => ctx.slots.register({
      name:'settings.section', id:'dsh-desktop-web-bridge', order:26,
      label:()=>'浏览器连接', inject:()=>({remote:ctx.remote.remoteConnection}),
    }, Page));
  }
};
