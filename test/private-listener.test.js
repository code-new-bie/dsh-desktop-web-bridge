import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import https from 'node:https';
import { checkServerIdentity } from 'node:tls';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkTarget, privateAddresses, upstreamHeaders, startPrivateListener, controlPath } from '../src/private-listener.js';
import { nativeDesktopRequest } from '../src/index.js';
import { certificateFor } from '../src/certificate.js';

test('only explicit addresses assigned to private interfaces may start an entrance', () => {
  const interfaces = { Ethernet:['10.7.0.3','8.8.8.8','0.0.0.0','127.0.0.1'].map(address=>({ address })) };
  assert.deepEqual(privateAddresses(interfaces), [{ name:'Ethernet', address:'10.7.0.3' }]);
  assert.equal(checkTarget('10.7.0.3',8443, interfaces).origin,'https://10.7.0.3:8443');
  for (const address of ['10.7.0.1','127.0.0.1','0.0.0.0','8.8.8.8','10.7.0.3:8443','localhost']) {
    assert.throws(() => checkTarget(address,8443,interfaces));
  }
  assert.throws(() => checkTarget('10.7.0.3',443,interfaces));
});

test('forwarding retains external authority and origin but not forgeable forwarding headers or private native cookie', () => {
  assert.deepEqual(upstreamHeaders({
    host:'10.7.0.3:8443', origin:'https://10.7.0.3:8443', cookie:'dsh-desktop-session=fake; dsh-remote=fixture',
    connection:'host, origin', forwarded:'anything', 'x-forwarded-for':'127.0.0.1',
  }), { host:'10.7.0.3:8443', origin:'https://10.7.0.3:8443', cookie:' dsh-remote=fixture' });
});

test('native control verifies the desktop credential independently of any other owner cookie', () => {
  const cookie = 'dsh-desktop-session=' + 'A'.repeat(43);
  const peer = { principal:{ kind:'owner' } };
  const auth = { authenticate: ({headers})=> headers.cookie === cookie ? {peer} : {rejection:401} };
  const req = {socket:{remoteAddress:'127.0.0.1'}, headers:{host:'127.0.0.1:4100', cookie}};
  assert.equal(nativeDesktopRequest(req,peer,auth,4100),true);
  assert.equal(nativeDesktopRequest({...req,headers:{...req.headers,cookie:'dsh-remote=owner; '+cookie.replace(/A/g,'B')}},peer,auth,4100),false);
  assert.equal(nativeDesktopRequest(req,{ ...peer },auth,4100),false);
  assert.equal(nativeDesktopRequest({...req,socket:{remoteAddress:'10.7.0.2'}},peer,auth,4100),false);
});

test('TLS relay preserves DSH admission for HTTP and streams, then closes active clients', async t => {
  const data = await mkdtemp(join(tmpdir(),'dsh-bridge-test-'));
  t.after(() => rm(data,{recursive:true,force:true}));
  const tls = await certificateFor(data,'10.7.0.3');
  assert.deepEqual(await certificateFor(data,'10.7.0.3'),tls);
  const host = http.createServer((req,res) => {
    if (!req.headers.cookie) return res.writeHead(401).end();
    res.setHeader('Set-Cookie',['dsh-remote=fixture; HttpOnly']);
    res.end(req.headers.host);
  });
  host.on('upgrade',(req,socket) => {
    if (!req.headers.cookie) return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
  });
  await new Promise(resolve => host.listen(0,'127.0.0.1',resolve));
  t.after(() => host.close());
  const spare = http.createServer();
  await new Promise(resolve => spare.listen(0,'127.0.0.1',resolve));
  const port = spare.address().port;
  await new Promise(resolve => spare.close(resolve));
  const origin = new URL(`https://10.7.0.3:${port}/`);
  const gateway = await startPrivateListener({ address:'127.0.0.1', port, origin, upstreamPort:host.address().port, ...tls });
  t.after(() => gateway.close());
  const request = (path='/', headers={}) => new Promise((resolve,reject) => {
    const client = https.get({ host:'127.0.0.1', port, path, ca:tls.root,
      checkServerIdentity:(_host, cert)=>checkServerIdentity('10.7.0.3',cert), agent:false,
      headers:{host:origin.host,...headers} }, async res => {
      let body = '';
      for await (const data of res) body += data;
      resolve({ status:res.statusCode, body, cookies:res.headers['set-cookie'] });
    });
    client.on('upgrade', (_res, socket) => resolve({ status:101, socket }));
    client.on('error',reject);
  });
  assert.equal((await request()).status,401);
  assert.equal((await request('/',{host:'unrelated.test'})).status,403);
  assert.equal((await request('/',{origin:'https://unrelated.test'})).status,403);
  assert.equal((await request(controlPath)).status,403);
  const approved = await request('/',{cookie:'dsh-remote=fixture'});
  assert.equal(approved.body,origin.host);
  assert.match(approved.cookies[0],/; Secure$/);
  const ws = { origin:origin.origin, connection:'Upgrade', upgrade:'websocket' };
  assert.equal((await request('/api/remote.mux',ws)).status,401);
  const upgraded = await request('/api/remote.mux',{...ws,cookie:'dsh-remote=fixture'});
  assert.equal(upgraded.status,101);
  const closed = new Promise(resolve => upgraded.socket.once('close',resolve));
  upgraded.socket.resume();
  await gateway.close();
  await closed;
});

test('explicit HTTP mode forwards official cookies without imposing or stripping Secure', async t => {
  const host = http.createServer((req,res)=>{
    if (!req.headers.cookie) return res.writeHead(401).end();
    res.setHeader('Set-Cookie', ['native-http=fixture; HttpOnly', 'native-secure=fixture; Secure']);
    res.end(req.headers.host);
  });
  await new Promise(resolve=>host.listen(0,'127.0.0.1',resolve));
  t.after(()=>host.close());
  const spare = http.createServer();
  await new Promise(resolve=>spare.listen(0,'127.0.0.1',resolve));
  const port = spare.address().port;
  await new Promise(resolve=>spare.close(resolve));
  const origin = new URL(`http://10.7.0.3:${port}`);
  const gateway = await startPrivateListener({ address:'127.0.0.1', port, origin, upstreamPort:host.address().port });
  t.after(()=>gateway.close());
  const request = (cookie) => new Promise((resolve,reject)=>{
    http.get({ hostname:'127.0.0.1', port, agent:false,
      headers:{host:origin.host, ...(cookie && {cookie})} }, res=>{ res.resume(); resolve(res); }).on('error',reject);
  });
  assert.equal((await request()).statusCode,401);
  const accepted = await request('native-http=fixture');
  assert.equal(accepted.statusCode,200);
  assert.deepEqual(accepted.headers['set-cookie'],['native-http=fixture; HttpOnly','native-secure=fixture; Secure']);
  assert.ok(!accepted.headers['strict-transport-security']);
  await gateway.close();
});

test('client TCP reset during an HTTP body or an upgraded stream does not stop the gateway', async t => {
  const net = await import('node:net');
  const host = http.createServer((req,res)=>{
    req.on('error',()=>{});
    if (req.method === 'GET') res.end('still running');
    else req.resume();
  });
  host.on('upgrade',(_req,socket)=>{
    socket.on('error',()=>{});
    socket.resume();
    socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
  });
  await new Promise(resolve=>host.listen(0,'127.0.0.1',resolve));
  t.after(()=>host.close());
  const spare = http.createServer();
  await new Promise(resolve=>spare.listen(0,'127.0.0.1',resolve));
  const port = spare.address().port;
  await new Promise(resolve=>spare.close(resolve));
  const origin = new URL(`http://10.7.0.3:${port}`);
  const gateway = await startPrivateListener({address:'127.0.0.1',port,origin,upstreamPort:host.address().port});
  t.after(()=>gateway.close());
  const opened = async () => {
    const socket = net.connect(port,'127.0.0.1');
    await new Promise((resolve,reject)=>{
      socket.once('connect',resolve); socket.once('error',reject);
    });
    return socket;
  };
  const upload = await opened();
  await new Promise(resolve=>upload.write('POST /upload HTTP/1.1\r\nHost: '+origin.host+
    '\r\nContent-Length: 1000\r\n\r\npartial', resolve));
  upload.resetAndDestroy();
  const live = await opened();
  live.write('GET /api/remote.mux HTTP/1.1\r\nHost: '+origin.host+'\r\nOrigin: '+origin.origin+
    '\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
  const first = await new Promise((resolve,reject)=>{live.once('data',resolve);live.once('error',reject);});
  assert.match(String(first),/^HTTP\/1.1 101 /);
  live.resetAndDestroy();
  const outcome = await new Promise((resolve,reject)=>http.get({
    hostname:'127.0.0.1', port, headers:{host:origin.host}, agent:false,
  }, async res=>{
    let body=''; for await (const chunk of res) body+=chunk; resolve(body);
  }).on('error',reject));
  assert.equal(outcome,'still running');
  await gateway.close();
});
