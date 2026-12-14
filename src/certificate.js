import { generateKeyPair, randomBytes, X509Certificate, createPrivateKey } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import forge from 'node-forge';
import { isPrivateIPv4 } from './private-listener.js';

const makePair = () => promisify(generateKeyPair)('rsa', { modulusLength:2048,
  publicKeyEncoding:{ type:'spki', format:'pem' }, privateKeyEncoding:{ type:'pkcs8', format:'pem' } });

function newCert(publicKey, commonName, days) {
  const cert = forge.pki.createCertificate();
  cert.publicKey = forge.pki.publicKeyFromPem(publicKey);
  cert.serialNumber = '01' + randomBytes(15).toString('hex');
  cert.validity.notBefore = new Date(Date.now() - 300_000);
  cert.validity.notAfter = new Date(Date.now() + days * 86_400_000);
  cert.setSubject([{ name:'commonName', value:commonName }]);
  return cert;
}

export async function certificateFor(profileDir, address) {
  if (!isPrivateIPv4(address)) throw new Error('Invalid HTTPS certificate address');
  const dir = join(profileDir, 'desktop-web-bridge-tls');
  const file = join(dir, address + '.json');
  try {
    const { key, cert, root } = JSON.parse(await readFile(file, 'utf8'));
    const leaf = new X509Certificate(cert);
    const anchor = new X509Certificate(root);
    if (leaf.checkIP(address) && Date.parse(leaf.validTo) > Date.now() + 86400000 &&
        Date.parse(anchor.validTo) > Date.now() + 86400000 &&
        leaf.checkPrivateKey(createPrivateKey(key)) && leaf.verify(anchor.publicKey) && anchor.ca) return { key, cert, root };
  } catch (e) {
    if (e.code && e.code !== 'ENOENT' && !e.code.startsWith('ERR_')) throw e;
  }
  const [caPair, leafPair] = await Promise.all([makePair(), makePair()]);
  const root = newCert(caPair.publicKey, 'DSH Desktop Private Access ' + address, 397);
  root.setIssuer(root.subject.attributes);
  root.setExtensions([
    { name:'basicConstraints', cA:true, pathLenConstraint:0, critical:true },
    { name:'keyUsage', keyCertSign:true, cRLSign:true, critical:true },
    { name:'subjectKeyIdentifier' },
  ]);
  const caKey = forge.pki.privateKeyFromPem(caPair.privateKey);
  root.sign(caKey, forge.md.sha256.create());
  const leaf = newCert(leafPair.publicKey, address, 395);
  leaf.setIssuer(root.subject.attributes);
  leaf.setExtensions([
    { name:'basicConstraints', cA:false, critical:true },
    { name:'keyUsage', digitalSignature:true, keyEncipherment:true, critical:true },
    { name:'extKeyUsage', serverAuth:true },
    { name:'subjectAltName', altNames:[{ type:7, ip:address }] },
  ]);
  leaf.sign(caKey, forge.md.sha256.create());
  // Persist only the leaf private key. No stored signing key can mint another certificate.
  const result = { key:leafPair.privateKey, cert:forge.pki.certificateToPem(leaf), root:forge.pki.certificateToPem(root) };
  await mkdir(dir, { recursive:true, mode:0o700 });
  const temp = file + '.' + randomBytes(6).toString('hex');
  try {
    await writeFile(temp, JSON.stringify(result), { flag:'wx', mode:0o600 });
    await rename(temp, file);
  } finally { await unlink(temp).catch(() => {}); }
  return result;
}
