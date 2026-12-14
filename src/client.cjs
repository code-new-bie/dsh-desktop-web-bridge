const React = require('react');
const { Button, Input } = require('@deepseek-ai/dsh-client-ui-primitives');
const { httpsRoot, requestsFor, matchesCode } = rules;
const h = React.createElement;
const btn = (label, action, disabled, primary = false) =>
  h(Button, { onClick: action, disabled, variant: primary ? 'primary' : 'outline', size: 'sm' }, label);
const stack = { display: 'grid', gap: 12, maxWidth: 660 };
const rowStyle = { display: 'flex', flexWrap: 'wrap', alignItems:'center', gap: 8 };
const muted = { margin: 0, opacity: 0.8, overflowWrap: 'anywhere' };
function Page({ remote }) {
  const [view, setView] = React.useState({ phase: 'loading', root: null, rows: [] });
  const [notice, setNotice] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [review, setReview] = React.useState(null);
  const [typed, setTyped] = React.useState('');
  const active = React.useRef(null);
  const submitting = React.useRef(false);
  const fetchView = React.useCallback(async signal => {
    signal.throwIfAborted();
    const status = await remote.status(null);
    signal.throwIfAborted();
    if (!status.ok) return { phase: 'error', root: null, rows: [] };
    const root = httpsRoot(status.value);
    if (!root) return { phase: 'setup', root: null, rows: [] };
    const pending = await remote.pairingRequests(signal);
    return pending.ok ? { phase: 'ready', root, rows: requestsFor(root, pending.value.requests) }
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
  React.useEffect(() => { void refresh(); return () => active.current?.abort(); }, [refresh]);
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
  return h('section', { style: stack },
    h('h2', { style: { margin: 0 } }, '浏览器连接'),
    h('p', { style: muted }, '连接此 Desktop 宿主。仅批准你刚刚在私有 HTTPS 地址发起的请求。获批的浏览器拥有完整管理权限。'),
    view.phase === 'setup' && h('p', { role:'status', style:muted }, '未配置受信任的私有 HTTPS 地址。请先按安装说明配置代理和 Desktop profile；插件不会自动开放端口。'),
    view.phase === 'error' && h('p', { role:'status', style:muted }, '无法读取官方配对服务。请确认使用 DSH 0.3.0-rc.1，且当前桌面会话拥有管理权限。'),
    view.phase === 'loading' && h('p', { role:'status', style:muted }, '正在读取官方配对状态…'),
    notice && h('p', { role:'status', style:muted }, notice),
    view.root && h('a', { href:view.root.href, target:'_blank', rel:'noreferrer noopener' }, view.root.href),
    h('div', { style:rowStyle }, btn('刷新配对申请', () => { setReview(null); setTyped(''); void refresh(); }, busy)),
    view.phase === 'ready' && view.rows.length === 0 && h('p', { style:muted }, '没有等待批准的申请。先在另一台设备打开地址并点击「申请配对」，再刷新。'),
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
