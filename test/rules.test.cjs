const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deploymentStatus, httpsRoot, requestsFor, isCurrentPairingRequest, isCurrentLogoutTarget } = require('../src/rules.cjs');
const root = httpsRoot({availability:'available',url:'https://dsh.example.net/'});
test('requires an available HTTPS origin without path, secrets or query',()=>{
  assert.equal(root.hostname,'dsh.example.net');
  for(const url of ['http://dsh.example.net/','https://dsh.example.net/ui/','https://u:p@dsh.example.net/','https://dsh.example.net/?token=x','https://dsh.example.net/#secret','bogus'])
    assert.equal(httpsRoot({availability:'available',url}),null);
  assert.equal(httpsRoot({availability:'untrusted-host',url:root.href}),null);
});
test('skips other authorities, spoofed authority, expired and malformed rows',()=>{
  const row = {id:'a',code:'1111',expiresInMs:5000};
  const one = {...row,authority:'http://dsh.example.net'};
  const two = {...row,authority:'https://dsh.example.net'};
  assert.deepEqual(requestsFor(root,[one,two, null,{...row,expiresInMs:0,authority:two.authority},
    {...row,authority:'https://dsh.example.net.evil.test'},{...row,authority:'https://dsh.example.net:8443'},
    {...row,authority:'https://dsh.example.net@other.test'},{...row,authority:'https://u@dsh.example.net'}]),[one,two]);
  assert.deepEqual(requestsFor(null,[one]),[]);
  const nonstandard = httpsRoot({availability:'available',url:'https://dsh.example.net:8443/'});
  assert.deepEqual(requestsFor(nonstandard,[one,two]),[]);
});
test('a decision requires the same pending request and displayed code', () => {
  const selected = { id: 'original', code: '0123' };
  assert.ok(isCurrentPairingRequest([{ ...selected, expiresInMs: 500 }], selected));
  assert.ok(!isCurrentPairingRequest([], selected));
  assert.ok(!isCurrentPairingRequest([{ ...selected, code: '123' }], selected));
  assert.ok(!isCurrentPairingRequest([{ ...selected, id: 'replacement' }], selected));
});

test('distinguishes host, trust, HTTP and malformed setup without displaying credentials',()=>{
  const status=(url, availability='available')=>deploymentStatus({url,availability});
  assert.equal(status('http://127.0.0.1:18783/','unreachable-host').reason,'unreachable-host');
  assert.equal(status('https://example.invalid/','untrusted-host').reason,'untrusted-host');
  assert.equal(status('http://example.invalid/').reason,'https-required');
  const token=status('https://example.invalid/?token=do-not-display');
  assert.equal(token.reason,'root-required');
  assert.equal(token.origin,'https://example.invalid');
  assert.equal(token.root,null);
  assert.equal(status('https://user:secret@example.invalid/').origin,null);
});

test('same-PC mode requires the advertised loopback URL and official admission',()=>{
  const spec={url:'http://127.0.0.1:61804/',availability:'unreachable-host',loginUrlAllowed:true};
  assert.equal(deploymentStatus(spec).root.href,spec.url);
  assert.equal(httpsRoot({...spec,loginUrlAllowed:false}),null);
  assert.equal(httpsRoot({...spec,url:'http://192.168.1.20:61804/'}),null);
  assert.equal(httpsRoot({...spec,url:'http://127.0.0.1:61804/?token=no'}),null);
});
test('loopback approval accepts only requests arriving from loopback at the exact listener',()=>{
  const root=new URL('http://127.0.0.1:61804/');
  const row={id:'x',code:'AB23CD45',expiresInMs:1000,authority:root.origin,sourceIp:'127.0.0.1'};
  assert.deepEqual(requestsFor(root,[row,{...row,sourceIp:'192.168.1.20'},{...row,sourceIp:null},
    {...row,authority:'http://127.0.0.1:61805'},{...row,authority:'https://127.0.0.1:61804'},
    {...row,authority:'http://localhost:61804'}]),[row]);
});

test('only the explicitly enabled private HTTP origin admits its own pending requests', () => {
  const root = new URL('http://10.7.0.3:3081/');
  const request = { id:'one', code:'ABC123', expiresInMs:100, authority:root.origin, sourceIp:'127.0.0.1' };
  assert.deepEqual(requestsFor(root,[request]),[]);
  assert.deepEqual(requestsFor(root,[request],true),[request]);
  assert.deepEqual(requestsFor(root,[{ ...request, authority:'http://10.7.0.3:3082' }],true),[]);
  assert.deepEqual(requestsFor(root,[{ ...request, sourceIp:'10.7.0.2' }],true),[]);
});

test('accepts a bounded DSH invitation with the exact selected scheme and authority', () => {
  const { safeInvitation } = require('../src/rules.cjs');
  const origin='https://10.7.0.3:3081';
  const token='a'.repeat(43);
  const ticket={id:'ticket', lifetimeMs:120000,url:origin+'/?login=qr#'+token};
  assert.equal(safeInvitation(ticket,origin),true);
  const httpOrigin=origin.replace('https:','http:');
  assert.equal(safeInvitation({...ticket,url:ticket.url.replace('https:','http:')},httpOrigin),true);
  for (const url of [origin+'/?token='+token, origin+'/?login=qr&token='+token,
    ticket.url.replace('https:','http:'), ticket.url.replace(':3081',':3082')]) {
    assert.equal(safeInvitation({...ticket,url},origin),false);
  }
  assert.equal(safeInvitation({...ticket,lifetimeMs:120001},origin),false);
});

test('logout confirmation uses the exact fresh target, not its display name or row position', () => {
  const target = {hostId:'host-a',id:'a'};
  const a = {id:'a',model:'Safari'};
  const b = {id:'b',model:'Safari'};
  const list = {hostId:'host-a',currentDeviceId:'desktop',devices:[b,a]};
  assert.equal(isCurrentLogoutTarget(list,target), true);
  assert.equal(isCurrentLogoutTarget({...list,hostId:'host-b'},target), false);
  assert.equal(isCurrentLogoutTarget({...list,devices:[b]},target), false);
  assert.equal(isCurrentLogoutTarget({...list,currentDeviceId:'a'},target), false);
  assert.equal(isCurrentLogoutTarget({...list,currentDeviceId:null},target), false);
});
