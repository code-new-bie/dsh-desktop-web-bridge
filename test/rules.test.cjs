const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deploymentStatus, httpsRoot, requestsFor, matchesCode } = require('../src/rules.cjs');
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
test('requires exact displayed code',()=> {
  assert.ok(matchesCode({code:'0123'},'0123'));
  assert.ok(!matchesCode({code:'0123'},'123'));
  assert.ok(!matchesCode(undefined,'0123'));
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
