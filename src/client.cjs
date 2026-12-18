const React = require('react');
const { Button, Input, IconGlobeOutlineRegular, IconRemoteConnectionOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives');
const { QRCodeSVG } = qr;
const { deploymentStatus, requestsFor, isCurrentPairingRequest, isCurrentLogoutTarget, safeInvitation } = rules;
const h = React.createElement;
const btn = (label, action, disabled, primary = false) =>
  h(Button, { onClick: action, disabled, variant: primary ? 'primary' : 'outline', size: 'sm' }, label);
const stack = { display:'grid', gap:12, width:'100%', maxWidth:720, minWidth:0 };
const card = { display:'grid', gap:12, minWidth:0, padding:16, border:'0.5px solid var(--dsw-alias-settings-card-stroke, #555)',
  borderRadius:'var(--dsw-radius-xl, 16px)', background:'var(--dsw-alias-settings-card-fill, transparent)' };
const titleStyle = { margin:0, fontSize:14, lineHeight:'22px', fontWeight:500 };
const cardHeader = { display:'flex', flexWrap:'wrap', justifyContent:'space-between', alignItems:'center', gap:12, minWidth:0 };
const rowStyle = { display: 'flex', flexWrap: 'wrap', alignItems:'center', gap: 8 };
const muted = { margin:0, fontSize:13, lineHeight:'20px', color:'var(--dsw-alias-label-secondary, inherit)', overflowWrap:'anywhere' };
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
function PrivateAccess({ access, setAccess, onRefresh }) {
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
  const active = access?.active;
  const options = access?.addresses ?? [];
  const selected = options.some(x => x.address === address) ? address
    : saved?.address && address === saved.address ? '' : options[0]?.address ?? '';
  const run = async action => {
    setBusy(true); setMessage('');
    try {
      const next = await loadPrivate(action === 'on' ? { action, address:selected, port:Number(port), protocol, allowPlaintext, autoStart }
        : action === 'off' ? { action } : undefined);
      setAccess(next); setMessage(next.notice || ''); onRefresh(next);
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
  return h('section', { style:card, 'aria-label':'私网访问设置' },
    h('div',{style:cardHeader},h('h3',{style:titleStyle},'私网访问设置'),
      active && btn('关闭私网访问',()=>void run('off'),busy)),
    h('p', { style:muted }, active ? '入口已开启。关闭后可修改协议、网卡和端口。'
      : '需要从其他设备访问时，在这里开启私网入口。不要把端口映射到公网。'),
    (message || access?.launchNotice || access?.startupPending) && h('p', { role:'status', style:muted },
      message || access?.launchNotice || '正在恢复已保存的私网入口…'),
    active ? h(React.Fragment, null,
      h('label', null, h('input',{ type:'checkbox', checked:!!saved?.autoStart, disabled:busy,
        onChange:e=>void setRunningAutoStart(e.target.checked) }), '随 DSH 启动自动开启'),
      active.root && h('div',{style:rowStyle},btn('导出根证书', () => downloadRoot(active.root), busy)))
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
function AccessAndInvitation({ view, access, setAccess, refresh, remote }) {
  const [ticket,setTicket] = React.useState(null);
  const [showQr,setShowQr] = React.useState(false);
  const [now,setNow] = React.useState(0);
  const [message,setMessage] = React.useState('');
  const [busy,setBusy] = React.useState(false);
  const origin = access?.active?.origin;
  const displayAddress = origin || view.root?.href;
  React.useEffect(() => { setTicket(null); setShowQr(false); setMessage(''); },[origin]);
  React.useEffect(() => {
    if (!ticket) return;
    let live = true;
    let polling = false;
    const interval = setInterval(async () => {
      const time = performance.now();
      setNow(time);
      if (time >= ticket.until) { setTicket(null); setMessage('登录链接已过期，可重新生成。'); return; }
      if (polling) return;
      polling = true;
      try {
        const state = await remote.status(ticket.id);
        if (live && state.ok && state.value.ticket !== 'pending') {
          setTicket(null); setMessage(state.value.ticket === 'used' ? '设备已登录。' : '登录链接已失效，可重新生成。');
        }
      } catch { /* Host reconnects independently; the local deadline still applies. */ }
      finally { polling = false; }
    },1000);
    return () => { live = false; clearInterval(interval); };
  },[ticket,remote]);
  const invite = async mode => {
    if (!origin || busy) return;
    setBusy(true); setMessage('');
    try {
      let invitation = ticket && ticket.until > performance.now() ? ticket : null;
      if (invitation && mode === 'copy') {
        const status = await remote.status(invitation.id).catch(() => null);
        if (!status?.ok || status.value.ticket !== 'pending') invitation = null;
      }
      if (!invitation || mode === 'qr') {
        setTicket(null); setShowQr(false);
        const next = await loadPrivate({ action:'prepare-invitation' });
        setAccess(next); refresh();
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
        const ts = performance.now();
        invitation = {...result.value, until:ts+result.value.lifetimeMs};
        setNow(ts); setTicket(invitation);
      }
      if (mode === 'qr') setShowQr(true);
      else {
        try {
          await navigator.clipboard.writeText(invitation.url);
          setMessage('已复制一次性登录链接。');
        } catch { setMessage('无法自动复制，请复制下方的一次性登录链接。'); }
      }
    } catch (error) { setMessage(localError(error,'未能生成登录邀请，请重试。')); }
    finally { setBusy(false); }
  };
  const cancel = async () => {
    if (!ticket || busy) return;
    setBusy(true);
    try {
      const result = await remote.cancel(ticket.id);
      if (!result.ok) throw Error('取消失败。');
      setTicket(null); setShowQr(false);
      setMessage(result.value === 'used' ? '邀请已使用；如要退出该设备，请使用设备管理。' : '一次性链接已取消。');
    } catch { setMessage('取消未确认；该邀请会自动过期。'); }
    finally { setBusy(false); }
  };
  return h(React.Fragment,null,
    h('section',{style:card,'aria-label':'访问地址'},
      h('h3',{style:titleStyle},'访问地址'),
      displayAddress
        ? h('div',{style:rowStyle},
          h('a',{href:displayAddress,target:'_blank',rel:'noreferrer noopener',style:{ flex:'1 1 245px',fontSize:13,overflowWrap:'anywhere' }},displayAddress),
          btn('复制访问地址',async()=>{
            try { await navigator.clipboard.writeText(displayAddress); setMessage('已复制访问地址。'); }
            catch { setMessage('请选择上方地址手动复制。'); }
          },busy),
          origin && btn('复制一次性登录链接',()=>void invite('copy'),busy))
        : h('p',{style:muted},'还没有可用的访问地址。'),
      origin && access?.localOrigin && h('p',{style:muted},'本机浏览器： ',
        h('a',{href:access.localOrigin,target:'_blank',rel:'noreferrer noopener'},access.localOrigin)),
      h('p',{style:muted},origin?.startsWith('http:') ? 'HTTP 不加密，仅在可信私网使用。'
        : origin ? '另一台设备首次访问 HTTPS 时，请先信任此入口的根证书。'
        : '本机可直接打开上方地址。跨设备请先开启下方的私网访问。')),
    h('section',{style:card,'aria-label':'二维码登录'},
      h('div',{style:cardHeader},h('h3',{style:titleStyle},'二维码登录'),
        h('div',{style:rowStyle},
          btn(showQr && ticket ? '重新生成二维码' : '生成二维码',()=>void invite('qr'),busy || !origin,true),
          ticket && btn('取消登录链接',()=>void cancel(),busy))),
      !origin && h('p',{style:muted},'开启私网访问后可生成二维码。'),
      access?.logoutRealmState === 'fixed' && h('p',{style:muted},'登录分组已固定。设备仍可分别退出。'),
    access?.logoutRealmState === 'dynamic' && h('div',{style:rowStyle},
      h('p',{style:muted},'默认分组会随 DSH 重启变化。固定后，远程连接可能短暂重连。'),
      btn('固定当前登录分组',()=>void pinRealm(),pinBusy||busy)),
    pinNotice && h('p',{role:'status',style:muted},pinNotice),
    message && h('p',{role:'status',style:muted},message),
      ticket && h('div',{style:{...stack,gap:8}},
        showQr && h(QRCodeSVG,{value:ticket.url,size:216,marginSize:4,level:'M',role:'img','aria-label':'一次性登录二维码',
          style:{display:'block',margin:'0 auto',maxWidth:'100%',height:'auto',borderRadius:8}}),
        h('p',{role:'timer',style:muted},'仅可登录一次 · '+Math.max(0,Math.ceil((ticket.until-now)/1000))+' 秒后过期。'),
        h(Input,{'aria-label':'一次性登录链接',value:ticket.url,readOnly:true,onFocus:e=>e.target.select()}))));
}

function localError(error, fallback) {
  return error.message?.match(/[\u3400-\u9fff]/u) ? error.message : fallback;
}

const platformNames = {windows:'Windows', macos:'macOS', ios:'iOS', android:'Android', linux:'Linux', chromeos:'Chrome OS'};
function deviceName(row) {
  if (row.model) return row.model;
  const platform = platformNames[row.platform] ?? row.platform;
  return row.browser?.name ? (platform ? platform+' 上的 '+row.browser.name : row.browser.name)
    : platform ?? (row.kind==='desktop' ? '桌面设备' : '浏览器');
}
function presenceOf(row) {
  const states = row.states ?? [];
  if (states.some(s=>s.source==='dsh/gateway' && s.status==='live')) return ['在线',true];
  if (states.some(s=>s.source==='dsh/admission' && s.status==='pending')) return ['待配对',false];
  if (states.some(s=>s.source==='dsh/admission' && s.status==='preparing')) return ['等待连接',false];
  if (states.some(s=>s.source==='dsh/gateway' && s.status==='disconnected')) return ['离线',false];
  return ['状态未知',false];
}
function deviceLogoutMessage(frame) {
  if (frame?.ok === false) {
    switch (frame.error?.code) {
      case 'remote-access/denied': return 'DSH 未授权桌面端退出其他设备 [access-denied]。可在同实例的网页登录后操作。';
      case 'device-hub/device-required': return 'DSH 未识别发起操作的桌面端 [device-required]。请从同实例的已登录网页操作。';
      case 'device-hub/current-device': return '不能从当前设备退出自身 [current-device]。请从另一台已登录设备操作。';
      case 'gateway/internal': return 'DSH 处理退登时出错 [gateway-internal]。请刷新确认设备状态。';
    }
  }
  if (frame?.ok === true) {
    const result = frame.value;
    if (result?.status === 'completed') return '已退出该设备。';
    if (result?.status === 'rejected') {
      switch (result.reason) {
        case 'no-known-issuer': return 'DSH 找不到该设备的登录签发方 [no-known-issuer]。若它在旧分组配对，请按旧设备恢复流程处理；这次没有退出任何设备。';
        case 'not-found': return 'DSH 未找到该设备 [not-found]。请刷新设备列表。';
        case 'unsupported': return '该设备使用的登录方式不支持远程退登 [unsupported]。';
        case 'in-progress': return 'DSH 正在退出该设备 [in-progress]。请稍后刷新确认。';
      }
    }
    if (result?.status === 'failed') {
      return result.issuers?.some(row => row.state === 'revoked' || row.state === 'partial')
        ? '只撤销了部分登录凭据 [partial]。该设备可能仍可访问。'
        : 'DSH 未能撤销该设备的登录凭据 [failed]。';
    }
  }
  return '未收到可确认的退登结果 [unknown]。请刷新确认，不要连续重试。';
}
function DeviceManagement({ devices, access, setAccess }) {
  const ready = !!access;
  const [pinBusy,setPinBusy] = React.useState(false);
  const [pinNotice,setPinNotice] = React.useState('');
  const pinRealm = async () => {
    if (pinBusy) return;
    setPinBusy(true); setPinNotice('');
    try {
      const next = await loadPrivate({ action:'pin-logout-realm' });
      setAccess(next);
      setPinNotice('已固定当前登录分组。之后重启无需再设置。');
    } catch (error) {
      setPinNotice(localError(error,'未能确认固定分组，请刷新后查看。'));
    } finally { setPinBusy(false); }
  };
  const [directory,setDirectory] = React.useState(null);
  const [message,setMessage] = React.useState('');
  const [failed,setFailed] = React.useState(false);
  const [target,setTarget] = React.useState(null);
  const [busy,setBusy] = React.useState(false);
  const pull = React.useCallback(async signal => {
    try {
      const result = await devices.list(signal);
      if (signal.aborted) return;
      if (!result.ok) throw Error();
      setDirectory(result.value); setFailed(false);
    } catch { if (!signal.aborted) setFailed(true); }
  },[devices]);
  React.useEffect(() => {
    if (!ready || !devices) return;
    const controller = new AbortController();
    let busy = false;
    const poll = async () => {
      if (busy) return;
      busy = true; await pull(AbortSignal.any([controller.signal,AbortSignal.timeout(4000)])); busy = false;
    };
    void poll();
    const timer = setInterval(()=>void poll(),3500);
    return ()=>{controller.abort();clearInterval(timer);};
  },[devices,ready,pull]);
  const logout = async () => {
    if (!target || busy) return;
    setBusy(true); setMessage('');
    const signal = AbortSignal.timeout(10000);
    try {
      const latest = await devices.list(signal);
      if (!latest.ok || !isCurrentLogoutTarget(latest.value,target)) {
        setMessage('设备列表已变化，本次没有发送退出请求。请刷新后重新选择。');
        return;
      }
      const result = await devices.requestLogout(target.id,signal);
      setMessage(deviceLogoutMessage(result));
    } catch {
      setMessage(signal.aborted
        ? '等待 DSH 确认退登超时 [timeout]。请刷新确认，不要连续重试。'
        : deviceLogoutMessage());
    } finally {
      setTarget(null); setBusy(false);
      await pull(AbortSignal.timeout(5000));
    }
  };
  const current = directory?.currentDeviceId;
  const rows = directory?.devices?.slice().sort((a,b)=>Number(b.id===current)-Number(a.id===current) ||
    (b.lastLoginAt??0)-(a.lastLoginAt??0))??[];
  const badge = (label, bg) => h('span',{style:{fontSize:12,padding:'1px 5px',borderRadius:4,background:bg}},label);
  return h('section',{style:card,'aria-label':'设备管理'},
    h('div',{style:cardHeader},h('h3',{style:titleStyle},'设备管理'),
      devices && btn('刷新设备',()=>void pull(AbortSignal.timeout(5000)),!ready)),
    access?.logoutRealmState === 'fixed' && h('p',{style:muted},'登录分组已固定。设备仍可分别退出。'),
    access?.logoutRealmState === 'dynamic' && h('div',{style:rowStyle},
      h('p',{style:muted},'默认分组会随 DSH 重启变化。固定后，远程连接可能短暂重连。'),
      btn('固定当前登录分组',()=>void pinRealm(),pinBusy||busy)),
    pinNotice && h('p',{role:'status',style:muted},pinNotice),
    message && h('p',{role:'status',style:muted},message),
    failed ? h('p',{role:'status',style:muted},'暂时无法读取官方设备列表。')
      : !directory ? h('p',{style:muted},'正在读取官方设备列表…')
      : !rows.length ? h('p',{style:muted},'暂无设备。') : null,
    directory && !current && h('p',{style:muted},'当前 Desktop 尚未被 DSH 识别，暂时只能查看设备。'),
    ...rows.map((row,index)=>{
      const currentRow=row.id===current;
      const [presence,live]=currentRow ? ['在线',true] : presenceOf(row);
      const Icon=row.kind==='phone'?IconRemoteConnectionOutlineRegular:IconGlobeOutlineRegular;
      return h('div',{key:row.id,style:{...cardHeader,paddingTop:index?12:0,
        borderTop:index?'0.5px solid var(--dsw-alias-border-l2, #555)':undefined}},
        h('div',{style:{display:'grid',gap:4,flex:'1 1 160px',minWidth:0}},
          h('div',{style:rowStyle},Icon && h(Icon,{size:16,'aria-hidden':true}),h('span',{style:titleStyle},deviceName(row)),
            badge(presence,live?'var(--dsw-alias-state-success-tertiary,#263c2b)':'var(--dsw-alias-interactive-bg-active,#444)'),
            currentRow && badge('当前设备','var(--dsw-alias-state-business-tertiary,#293b60)')),
          Number.isFinite(row.lastLoginAt)&&h('p',{style:muted},'最近登录 ',new Date(row.lastLoginAt).toLocaleString('zh-CN'))),
        current && !currentRow && presence!=='待配对' &&
          btn('退出登录',()=>setTarget({id:row.id,hostId:directory.hostId}),busy||pinBusy||!ready),
        target?.id===row.id && target?.hostId===directory.hostId && h('div',{role:'group','aria-label':'确认退出设备',style:{flexBasis:'100%',...rowStyle}},
          h('p',{style:muted},'退出 '+deviceName(row)+'？此设备需要重新登录。'),
          btn('取消',()=>setTarget(null),busy),btn('确认退出',()=>void logout(),busy,true)));
    }));
}
function Page({ remote, devices }) {
  const [view, setView] = React.useState({ phase: 'loading', root: null, rows: [] });
  const [notice, setNotice] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const active = React.useRef(null);
  const submitting = React.useRef(false);
  const refreshing = React.useRef(false);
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
    refreshing.current = true;
    try {
      const v = await fetchView(ac.signal);
      if (!ac.signal.aborted) setView(v);
    } catch {
      if (!ac.signal.aborted) setView({ phase: 'error', root:null, rows: [] });
    } finally {
      if (active.current === ac) refreshing.current = false;
    }
  }, [fetchView]);
  React.useEffect(() => {
    let mounted = true;
    void refresh();
    void loadPrivate().then(next => {
      if (!mounted) return;
      setAccess(next);
      void refresh();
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
  React.useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden && !submitting.current && !refreshing.current) void refresh();
    },3000);
    return () => clearInterval(timer);
  },[refresh]);
  const decide = async (r, decision) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true); setNotice('');
    try {
      const signal = AbortSignal.timeout(10000);
      const current = await fetchView(signal);
      if (!isCurrentPairingRequest(current.rows, r)) {
        setNotice('申请已失效或不再可审批。请让浏览器重新申请。');
      } else {
        const result = await remote.decidePairing(r.id, decision, signal);
        setNotice(result.ok && result.value === 'approved' ? '已允许连接。浏览器会自动登录。'
          : result.ok && result.value === 'denied' ? '已拒绝。'
          : result.ok ? '申请已失效。' : '未能确认审批结果，请刷新核对。');
      }
    } catch { setNotice('未能确认审批结果，请刷新核对。'); }
    finally { await refresh(); setBusy(false); submitting.current = false; }
  };
  const localMode = view.root?.protocol === 'http:';
  return h('section', { style:stack },
    h('h2', { style:{...titleStyle,fontSize:16,lineHeight:'24px'} }, '远程连接'),
    h('p',{style:muted},'在本机浏览器或其他设备上连接当前 DSH Desktop。'),
    h(AccessAndInvitation, { view,access,setAccess,refresh,remote }),
    h('section',{style:card,'aria-label':'配对申请'},
      h('div',{style:cardHeader},h('h3',{style:titleStyle},'配对申请'),
        btn('刷新配对申请',()=>void refresh(),busy)),
      view.phase==='error' && h('p',{role:'status',style:muted},'无法读取官方配对服务，请刷新重试。'),
      view.phase==='setup' && h('p',{role:'status',style:muted},setupHelp[view.reason]),
      view.phase==='loading' && h('p',{role:'status',style:muted},'正在读取配对申请…'),
      notice && h('p',{role:'status',style:muted},notice),
      view.phase==='ready' && view.rows.length===0 && h('p',{style:muted},localMode && !access?.active
        ? '在本机浏览器打开访问地址并申请配对。'
        : '在另一台设备打开访问地址并申请配对，核对两端配对码后再批准。'),
      view.rows.length > 0 && h('p',{style:muted},'请核对两端的配对码。批准后，该浏览器将拥有此 DSH 实例的完整访问权限。'),
      ...view.rows.map(r => h('section', { key:r.id, style:{ ...stack, gap:8, border:'1px solid currentColor', borderRadius:8, padding:12 } },
        h('strong', null, '配对码：', r.code),
        h('div', { style:rowStyle },
          btn('批准', () => void decide(r,'allow'), busy, true),
          btn('拒绝', () => void decide(r,'deny'), busy))))),
    h(DeviceManagement, { devices, access, setAccess }),
    h(PrivateAccess, { access, setAccess, onRefresh:refresh }));
}
module.exports = {
  inject: ['slots','remote','remote.remoteConnection','remote.deviceHub'],
  apply(ctx) {
    if (!('dshDesktop' in globalThis)) return;
    ctx.slots.inject('settings.section', () => ctx.slots.register({
      name:'settings.section', id:'dsh-desktop-web-bridge', order:26,
      label:()=>'远程连接', inject:()=>({remote:ctx.remote.remoteConnection,devices:ctx.remote.deviceHub}),
    }, Page));
  }
};
