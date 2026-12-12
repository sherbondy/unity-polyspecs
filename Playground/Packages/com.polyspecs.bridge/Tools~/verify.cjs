// Verify Lens Studio 5.25's Ed25519 SPK signature with Node's platform crypto.
// This checks consistency with the embedded public key. Distribution trust and
// owner identity are separate checks performed by Snap.
'use strict';
const {createPublicKey, createHash, verify}=require('node:crypto');
function decode(value){
  if(typeof value!=='string'||!value||!/^[\w-]+$/.test(value))throw Error('Invalid base64url');
  const bytes=Buffer.from(value,'base64url');
  if(bytes.toString('base64url')!==value)throw Error('Noncanonical base64url');
  return bytes;
}
function check({envelope,manifest,payload}) {
  if(envelope.signedPackageVersion!=='2.0')throw Error('Unsupported SPK signature version');
  const jws=envelope.jws;
  const header=JSON.parse(decode(jws.protected).toString());
  if(header.alg!=='EdDSA'||header.typ!=='JWS'||header.crit||header.b64!==undefined||header.jwk.kty!=='OKP'||
     header.jwk.crv!=='Ed25519'||header.jwk.d!==undefined)throw Error('Unsupported signature header');
  const raw=decode(header.jwk.x);
  if(raw.length!==32)throw Error('Missing 32-byte public key');
  const key=createPublicKey({key:header.jwk,format:'jwk'});
  const body=decode(jws.payload);
  if(!verify(null,Buffer.from(jws.protected+'.'+jws.payload,'ascii'),key,decode(jws.signature)))throw Error('Invalid Ed25519 signature');
  const files=JSON.parse(body.toString());
  if(files.payloadVersion!=='1.1')throw Error('Unsupported signed payload format');
  for(const [name,hash] of [['manifest.json',manifest],['pkg.zip',payload]]){
    if(!/^[a-f0-9]{128}$/.test(hash)||files[name]?.algorithm!=='SHA-512'||files[name]?.value!==hash)
      throw Error('Digest mismatch in '+name);
  }
  return createHash('sha256').update(raw).digest('hex');
}
module.exports={check};
if(require.main===module) {
  try{process.stdout.write(check(JSON.parse(require('node:fs').readFileSync(0,'utf8'))))}
  catch{process.stderr.write('SPK signature or digest verification failed');process.exitCode=1}
}
