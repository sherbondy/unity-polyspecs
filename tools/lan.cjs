// Development LAN profile. Only the editor's loopback socket accepts Unity.
// Both peers contribute fresh 256-bit challenges. Session keys are directional.
// Ordered WebSocket delivery lets each receiver enforce an exact implicit counter.
const {hkdf}=require('@noble/hashes/hkdf.js');
const {sha256}=require('@noble/hashes/sha2.js');
const {xchacha20poly1305}=require('@noble/ciphers/chacha.js');
function channel(secret,client,io){
    if(!/^[a-fA-F0-9]{64}$/.test(secret))throw Error('Use a random 256-bit LAN key');
    const encoder=new TextEncoder(),decoder=new TextDecoder();
    const token=Uint8Array.from(secret.match(/../g),x=>parseInt(x,16));
    const local=io.random(32);
    const prefix='PSL1 ';
    const hello=prefix+io.encode(local);
    let seal=null,open=null;
    function stream(key,decrypt) {
        const nonce=new Uint8Array(24);
        let count=0;
        return message=>{
            if(count>=0xffffffff)throw Error('LAN session expired');
            new DataView(nonce.buffer).setUint32(20,count++,false);
            const cipher=xchacha20poly1305(key,nonce);
            return decrypt?decoder.decode(cipher.decrypt(io.decode(message))):io.encode(cipher.encrypt(encoder.encode(message)));
        };
    }
    return {
        hello,
        get ready(){return !!seal},
        accept(message){
            if(seal||!message.startsWith(prefix)||message.length!==prefix.length+44)throw Error('Invalid LAN hello');
            const peer=io.decode(message.slice(prefix.length));
            if(peer.length!==32)throw Error('Invalid LAN salt');
            const salt=new Uint8Array(64);
            salt.set(local,client?32:0);salt.set(peer,client?0:32);
            const keys=hkdf(sha256,token,salt,encoder.encode('PolySpecs/PlayToLens/LAN/v1'),64);
            token.fill(0);
            const outbound=client?0:32,inbound=32-outbound;
            seal=stream(keys.subarray(outbound,outbound+32),false);
            open=stream(keys.subarray(inbound,inbound+32),true);
        },
        encrypt(value){return seal(value)},
        decrypt(value){return open(value)}
    };
}
module.exports={channel};
