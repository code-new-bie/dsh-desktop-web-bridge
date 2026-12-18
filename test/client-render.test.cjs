const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const bundled = readFileSync(join(__dirname,'../lib/client.js'),'utf8');

function renderSettings(access) {
  const fragment = Symbol('Fragment');
  let registration;
  let plugin;
  let inPage = false;
  const React = {
    createElement: (type,props,...children) => ({type,props:props??{},children}),
    Fragment: fragment,
    forwardRef: render => render,
    useState: initial => [inPage && initial === null ? access : initial, () => {}],
    useRef: current => ({current}),
    useEffect() {},
    useCallback: callback => callback,
  };
  const primitives = {Button:'button',Input:'input',IconGlobeOutlineRegular:'svg',IconRemoteConnectionOutlineRegular:'svg'};
  runInNewContext(bundled,{
    window: {__ModuleLoader__: {load({factory}) {
      plugin = factory((id) => id === 'react' ? React : primitives);
    }}},
    dshDesktop: {},
    URL,
  });
  plugin.apply({ slots: {
    inject: (_name, register) => register(),
    register: (_options, component) => { registration = component; },
  }});
  assert.equal(typeof registration,'function');
  const all = [];
  const text = [];
  function walk(node) {
    if (typeof node === 'string') text.push(node);
    else if (typeof node?.type === 'function') walk(node.type(node.props));
    else if (node?.children) {
      all.push(node.props['aria-label']);
      node.children.forEach(walk);
    }
  }
  inPage = true;
  const root = registration({ remote:{}, devices:{} });
  inPage = false;
  walk(root);
  return { all, text };
}

for (const state of [null, 'fixed', 'dynamic']) {
  test(`renders full Desktop remote settings in ${state ?? 'loading'} state`, () => {
    const view = renderSettings(state ? {logoutRealmState:state,addresses:[]} : null);
    for (const section of ['访问地址','二维码登录','配对申请','设备管理']) assert.ok(view.all.includes(section),section);
    assert.equal(view.text.includes('固定当前登录分组'),state === 'dynamic');
    assert.equal(view.text.includes('登录分组已固定。设备仍可分别退出。'),state === 'fixed');
  });
}
