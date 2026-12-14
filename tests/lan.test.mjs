import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {once} from 'node:events';
import {createHash,randomBytes} from 'node:crypto';
import WebSocket from 'ws';
import source from '../tools/relay.cjs';
import bundle from '../Playground/Packages/com.polyspecs.bridge/Tools~/relay.cjs';
import local from '../tools/lan.cjs';

const lens=runInNewContext(readFileSync('Playground/Packages/com.polyspecs.bridge/Tools~/lan.js','utf8')+';polyLan',{TextEncoder,TextDecoder});
const key=()=>randomBytes(32).toString('hex');
const io={random:n=>new Uint8Array(randomBytes(n)),encode:a=>Buffer.from(a).toString('base64'),decode:s=>new Uint8Array(Buffer.from(s,'base64'))};
function pair(secret=key()){
    const a=local.channel(secret,false,io),b=lens.channel(secret,true,io);
    a.accept(b.hello);b.accept(a.hello);
    return {a,b};
}
test('Per-connection keys, two directions, UTF-8, ordering and frame authentication',()=>{
    const key1=key(),{a,b}=pair(key1);
    const packet='Hello こんにちは 🪐'.repeat(3000);
    const x=a.encrypt(packet),y=b.encrypt(packet);
    assert.notEqual(x,y);
    // A five-letter substring can occur by chance in a long base64 frame.
    // Inspect decoded payloads, independent of the transport encoding.
    for(const frame of [x,y]){
        const sealed=Buffer.from(frame,'base64');
        assert.equal(sealed.length,Buffer.byteLength(packet)+16);
        assert.equal(sealed.includes(Buffer.from('Hello こんにちは 🪐')),false);
    }
    assert.equal(a.decrypt(y),packet);assert.equal(b.decrypt(x),packet);
    assert.throws(()=>b.decrypt(x));
    assert.throws(()=>pair(key1).b.decrypt(x));
    const p=pair(key1);
    const bytes=io.decode(p.a.encrypt(packet));bytes[17]^=1;
    assert.throws(()=>p.b.decrypt(io.encode(bytes)));
    assert.throws(()=>p.a.accept(p.b.hello));
});
test('A fixed test handshake produces the same directional frame bytes on the host and UPM Lens',()=>{
    // Only this test uses fixed inputs. Keep pair() above on fresh random bytes.
    const testIO=fill=>({...io,random:n=>new Uint8Array(n).fill(fill)});
    const a=local.channel('01'.repeat(32),false,testIO(2));
    const b=lens.channel('01'.repeat(32),true,testIO(3));
    a.accept(b.hello);b.accept(a.hello);
    const digest=peer=>createHash('sha256').update(io.decode(peer.encrypt('Hello こんにちは 🪐'.repeat(3000)))).digest('hex');
    assert.equal(digest(a),'4ff3a480c7f43f5f331675d23f13b1dd03945701e13a955f5c8a23ec65f2e67e');
    assert.equal(digest(b),'b6e98204c82c4bf7e0a9c4ddf2eb993d135176caf8bb409b1e5e7969c897ee42');
});
for(const impl of [source,bundle]){
    const suite=impl===source?'source':'UPM';
    test('LAN bind requires one private address and a separate key '+suite,()=>{
        const base={editorKey:key(),lensKey:key(),lanHost:'192.168.0.30'};
        assert.throws(()=>impl.start(base));
        assert.throws(()=>impl.start({...base,lanKey:base.editorKey}));
        assert.throws(()=>impl.start({...base,lanKey:key(),lanHost:'0.0.0.0'}));
        assert.throws(()=>impl.start({...base,lanKey:key(),lanHost:'203.0.113.10'}));
    });
    test('Separate LAN listener only accepts the paired development player '+suite,{timeout:5000},async t=>{
        const editorKey=key(),lanKey=key(),lensKey=key();
        const app=impl.start({port:0,editorKey,lensKey,lanHost:'127.0.0.1',lanKey,lanPort:0});
        t.after(()=>app.close());
        await Promise.all([once(app.server,'listening'),once(app.local,'listening')]);
        const ws=s=>new WebSocket('ws://127.0.0.1:'+s.address().port);
        const send=(s,data)=>s.send(JSON.stringify(data));
        const read=async s=>(await once(s,'message'))[0].toString();
        const editor=ws(app.server);await once(editor,'open');
        send(editor,{t:'join',role:'unity',key:editorKey,v:1});
        assert.equal(JSON.parse(await read(editor)).t,'waiting');
        const join=async (secret,role)=>{
            const socket=ws(app.local);
            const channel=lens.channel(secret,true,io);
            channel.accept(await read(socket));
            socket.send(channel.hello);
            socket.send(channel.encrypt(JSON.stringify({v:1,t:'join',role})));
            return {socket,channel};
        };
        const plain=ws(app.local);await read(plain);
        send(plain,{v:1,t:'join',role:'lens',key:lensKey});
        assert.equal((await once(plain,'close'))[0],1007);
        const other=await join(key(),'lens');
        assert.equal((await once(other.socket,'close'))[0],1007);
        const untrusted=await join(lanKey,'unity');
        assert.equal((await once(untrusted.socket,'close'))[0],1008);
        const joined=read(editor);
        const {socket,channel}=await join(lanKey,'lens');
        assert.equal(JSON.parse(channel.decrypt(await read(socket))).t,'ready');
        assert.equal(JSON.parse(await joined).t,'ready');
        send(editor,{v:1,t:'chunk',i:0,e:1,n:1,data:'private scene'});
        const raw=await read(socket);assert.ok(!raw.includes('private'));
        assert.equal(JSON.parse(channel.decrypt(raw)).data,'private scene');
        const press={v:1,t:'input',x:.2,y:.4,held:true,id:13};
        const cipher=channel.encrypt(JSON.stringify(press));
        socket.send(cipher);
        assert.deepEqual(JSON.parse(await read(editor)),press);
        socket.send(cipher);
        assert.equal((await once(socket,'close'))[0],1007);
    });
}
