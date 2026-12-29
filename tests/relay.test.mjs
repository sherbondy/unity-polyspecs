import test from 'node:test';
import assert from 'node:assert/strict';
import {hand} from '../tools/hands.mjs';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import WebSocket from 'ws';
import relay from '../tools/relay.cjs';
import bundled from '../Playground/Packages/com.polyspecs.bridge/Tools~/relay.cjs';

const secret=()=>randomBytes(24).toString('base64url');
const editorKey=secret(),lensKey=secret();

async function start(t,implementation=relay){
    const service=implementation.start({port:0,editorKey,lensKey});
    await once(service.server,'listening');
    t.after(()=>service.close());
    const url='ws://127.0.0.1:'+service.server.address().port;
    return async function join(role,key=role==='lens'?lensKey:editorKey,options={},info={}){
        const ws=new WebSocket(url,options);
        const queue=[],waiting=[];
        function emit(data){
            if(waiting.length)waiting.shift()(data);
            else queue.push(data);
        }
        ws.on('message',data=>emit(JSON.parse(data.toString())));
        ws.on('close',code=>emit({closed:code}));
        const next=()=>queue.length?Promise.resolve(queue.shift()):new Promise(resolve=>waiting.push(resolve));
        const send=obj=>ws.send(JSON.stringify({v:1,...obj}));
        await once(ws,'open');
        send({role,key,t:'join',...info});
        return {next,send,ws};
    };
}
test('The Editor distinguishes Studio, connected glasses and mounted scenes without leaking capabilities to older clients',{timeout:3000},async t=>{
    const join=await start(t);
    const editor=await join('unity',editorKey,{},{monitor:true});
    assert.equal((await editor.next()).t,'waiting');
    const studio=await join('lens',lensKey,{},{client:'studio',report:true});
    assert.equal((await studio.next()).report,true);
    assert.deepEqual(await editor.next(),{v:1,t:'ready',clients:1,previews:1,devices:0,mounted:0,e:0});
    const specs=await join('lens',lensKey,{},{client:'specs',report:true});
    assert.equal((await specs.next()).report,true);
    assert.deepEqual(await editor.next(),{v:1,t:'ready',clients:2,previews:1,devices:1,mounted:0,e:0});
    editor.send({t:'chunk',i:0,e:3,n:1,data:'{}'});
    assert.equal((await editor.next()).mounted,0);
    assert.equal((await specs.next()).e,3);
    specs.send({t:'mounted',e:2});specs.send({t:'mounted',e:3});
    assert.deepEqual(await editor.next(),{v:1,t:'peers',clients:2,previews:1,devices:1,mounted:1,e:3});
    editor.send({t:'chunk',i:0,e:4,n:1,data:'{}'});
    assert.equal((await editor.next()).mounted,0);
    specs.ws.close();
    assert.deepEqual(await editor.next(),{v:1,t:'peers',clients:1,previews:1,devices:0,mounted:0,e:4});
    studio.ws.close();
    assert.equal((await editor.next()).t,'waiting');
});
test('Refuse accidental unencrypted LAN exposure, weak keys and identical role keys',()=>{
    assert.throws(()=>relay.start({editorKey,lensKey,host:'0.0.0.0'}),/certificate/);
    assert.throws(()=>relay.start({editorKey,lensKey:editorKey}),/keys/);
    assert.throws(()=>relay.start({editorKey,lensKey:'123'}),/keys/);
});
for(const impl of [relay,bundled]){
    test('Pair one Unity editor with visible and headless Preview, release orphaned pointer and recover after reload '+(impl===relay?'source':'UPM'),{timeout:4000},async t=>{
        const join=await start(t,impl);
        const u=await join('unity');
        assert.equal((await u.next()).t,'waiting');
        const a=await join('lens');assert.equal((await u.next()).t,'ready');assert.equal((await a.next()).t,'ready');
        const b=await join('lens');assert.equal((await u.next()).t,'ready');assert.equal((await b.next()).t,'ready');
        const snapshot={v:1,t:'chunk',i:0,n:1,e:1,data:'{"nodes":[]}'};
        u.send(snapshot);
        assert.deepEqual(await a.next(),snapshot);assert.deepEqual(await b.next(),snapshot);
        a.send({t:'input',x:-1,y:3,held:true,id:12});
        assert.deepEqual(await u.next(),{v:1,t:'input',x:0,y:1,held:true,id:12});
        b.send({t:'input',x:.5,y:.5,held:false,id:1});
        b.send({t:'message',topic:'echo',value:'x'});
        assert.equal((await u.next()).t,'message');
        a.ws.close();
        assert.deepEqual(await u.next(),{v:1,t:'input',x:0,y:1,held:false,id:0});
        u.ws.close();assert.equal((await b.next()).t,'waiting');
        const again=await join('unity');assert.equal((await b.next()).t,'ready');
        assert.equal((await again.next()).t,'ready');
        b.send({t:'resync'});assert.equal((await again.next()).t,'resync');
        b.ws.close();assert.equal((await again.next()).t,'waiting');
    });
}
test('Reject role confusion, a duplicate editor, web origins and messages outside the protocol',{timeout:4000},async t=>{
    const join=await start(t);
    for(const [role,key] of [['lens',editorKey],['unity',lensKey],['spectator',lensKey]]){
        const x=await join(role,key);assert.equal((await x.next()).closed,1008);
    }
    const web=await join('lens',lensKey,{origin:'http://example.invalid'});
    assert.equal((await web.next()).closed,1008);
    const u=await join('unity');await u.next();
    const duplicate=await join('unity');assert.equal((await duplicate.next()).closed,1008);
    const l=await join('lens');await u.next();await l.next();
    l.send({t:'chunk',data:'untrusted'});
    assert.equal((await l.next()).closed,1008);
    assert.equal((await u.next()).t,'waiting');
});
for(const impl of [relay,bundled]){
    test('Play to Lens keeps a hand per source through a two-way preview and releases it on disconnect '+(impl===relay?'source':'UPM'),{timeout:3500},async t=>{
        const join=await start(t,impl);
        const editor=await join('unity');await editor.next();
        const left=await join('lens'),right=await join('lens');
        await editor.next();await editor.next();await left.next();await right.next();
        const a={t:'spatial',...hand(1,1,2,3,true)};
        const b={t:'spatial',...hand(2,3,1,2,false)};
        left.send(a);assert.deepEqual(await editor.next(),{...a,v:1});
        right.send({...a,held:false});
        right.send(b);assert.deepEqual(await editor.next(),{...b,v:1});
        const room={v:1,t:'surface',hit:[1,2,3,0,1,0]};
        right.send(room);assert.deepEqual(await editor.next(),room);
        left.ws.close();
        assert.deepEqual(await editor.next(),{v:1,t:'spatial',slot:1,cancel:true});
        right.send({...a,x:2,strength:-.1});
        assert.deepEqual(await editor.next(),{v:1,...a,x:1,strength:0});
        right.send({t:'spatial',slot:1,cancel:true});
        assert.deepEqual(await editor.next(),{v:1,t:'spatial',slot:1,cancel:true});
        right.send({...b,joints:b.joints.slice(1)});
        assert.equal((await right.next()).closed,1008);
        assert.deepEqual(await editor.next(),{v:1,t:'spatial',slot:2,cancel:true});
        assert.equal((await editor.next()).t,'waiting');
    });
}
for(const [name,implementation] of [['source',relay],['UPM',bundled]]){
    test(name+' routes the keyboard only to the mounted peer that pressed the control',{timeout:3500},async t=>{
        const join=await start(t,implementation);
        const editor=await join('unity',editorKey,{},{monitor:true,textInput:true});
        assert.equal((await editor.next()).t,'waiting');
        const attach=async client=>{
            const lens=await join('lens',lensKey,{},{client,report:true,textInput:true});
            assert.equal((await lens.next()).report,true);
            assert.equal((await editor.next()).t,'ready');
            return lens;
        };
        const host=await attach('specs'),other=await attach('studio');
        const snapshot=e=>editor.send({t:'chunk',i:0,e,n:1,data:'{}'});
        snapshot(4);
        assert.equal((await editor.next()).e,4);
        assert.equal((await host.next()).e,4);
        assert.equal((await other.next()).e,4);
        const pointer={t:'input',x:.25,y:.6,held:false,id:0,peer:9999,e:4};
        host.send(pointer);
        assert.equal((await editor.next()).peer,undefined,'An unmounted peer cannot access live text');
        for(const lens of [other,host]){
            lens.send({t:'mounted',e:4});
            assert.equal((await editor.next()).t,'peers');
        }
        const handData={...hand(2,0,.3,.1,false),t:'spatial',peer:9999,e:4};
        host.send(handData);
        const event=await editor.next();
        assert.equal(event.e,4);
        assert.ok(event.peer>0&&event.peer!==9999);
        const peer=event.peer;
        const open={t:'text',op:'open',request:1,e:4,layout:'Text',value:'',selectAll:true,peer};
        editor.send({...open,layout:'Password'});
        editor.send(open);
        editor.send({t:'frame',e:4,s:1,changes:[]});
        assert.deepEqual(await host.next(),{v:1,t:'text',op:'open',request:1,e:4,layout:'Text',value:'',selectAll:true});
        assert.equal((await host.next()).t,'frame');
        assert.equal((await other.next()).t,'frame','No keyboard request should reach other paired clients');
        const change={t:'text',op:'change',request:1,e:4,revision:1,value:'ok'};
        other.send({...change,peer,value:'wrong sender'});
        other.send(pointer);
        const marker=await editor.next();
        assert.equal(marker.t,'input');assert.notEqual(marker.peer,peer);
        host.send({...change,e:3,value:'old scene'});
        host.send({...change,request:22,value:'old request'});
        host.send(change);
        assert.deepEqual(await editor.next(),{v:1,...change,peer});
        editor.send({...change,op:'sync',peer,revision:0,value:'stale'});
        editor.send({...change,op:'sync',peer,value:'OK'});
        assert.deepEqual(await host.next(),{v:1,...change,op:'sync',value:'OK'});
        const extended={...open,request:2,line:'MultiLineNewline',value:'左\n右',anchor:3,focus:1};
        editor.send({...extended,unused:'filtered'});
        assert.equal((await host.next()).op,'close');
        assert.deepEqual(await host.next(),{v:1,t:'text',op:'open',e:4,request:2,
            line:'MultiLineNewline',layout:'Text',value:'左\n右',selectAll:true,anchor:3,focus:1});
        const select={...change,request:2,anchor:3,focus:0,value:'左\n右'};
        host.send({...select,peer:9999,extra:'filtered'});
        assert.deepEqual(await editor.next(),{v:1,...select,peer});
        editor.send({...select,op:'sync',peer,focus:3});
        assert.deepEqual(await host.next(),{v:1,...select,op:'sync',focus:3});
        snapshot(5);
        assert.equal((await host.next()).op,'close');
        assert.equal((await host.next()).e,5);
        assert.equal((await other.next()).e,5);
        assert.equal((await editor.next()).e,5);
        host.send({...change,op:'submit',revision:2});
        host.send({t:'mounted',e:5});
        assert.equal((await editor.next()).t,'peers');
        editor.send({...open,request:2,e:5});
        assert.equal((await host.next()).request,2);
        host.send({...change,request:2,e:5,revision:2});
        assert.equal((await host.next()).closed,1008,'A skipped revision must close the session');
        assert.deepEqual(await editor.next(),{v:1,t:'text',op:'lost',peer,request:2,e:5});
        assert.equal((await editor.next()).cancel,true);
        assert.equal((await editor.next()).clients,1);
    });
}

for(const [name,implementation] of [['source',relay],['packaged',bundled]]){
    test(name+' relay associates a touch batch with one mounted host and cancels it on disconnect',{timeout:5000},async t=>{
        const join=await start(t,implementation);
        const editor=await join('unity',editorKey,{},{monitor:true});
        await editor.next();
        const pair=async()=>{
            const lens=await join('lens',lensKey,{},{report:true,client:'studio'});
            await lens.next();await editor.next();
            return lens;
        };
        const a=await pair(),b=await pair();
        editor.send({t:'chunk',e:8,i:0,n:1,data:'{}'});
        await editor.next();await a.next();await b.next();
        const send=(lens,rows,e=8)=>lens.send({t:'touches',e,rows});
        const hold=[0,.15,.7,true,.8,false],extra=[3,.25,.33,true,1,false];
        send(a,[hold]);
        a.send({t:'mounted',e:8});
        assert.equal((await editor.next()).t,'peers');
        b.send({t:'mounted',e:8});
        await editor.next();
        send(a,[hold],7);send(a,[hold,extra]);
        assert.deepEqual(await editor.next(),{v:1,t:'touches',e:8,rows:[hold,extra]});
        send(b,[[3,.1,.1,false,0,true]]);
        b.send({t:'message',topic:'barrier',value:'ok'});
        assert.equal((await editor.next()).topic,'barrier');
        send(a,[[0,-.2,.6,true,2,false]]);
        assert.deepEqual((await editor.next()).rows,[[0,0,.6,true,1,false]]);
        a.ws.close();
        assert.deepEqual((await editor.next()).rows,[[0,0,0,false,0,true],[3,0,0,false,0,true]]);
        assert.equal((await editor.next()).clients,1);
        send(b,[extra]);
        assert.deepEqual((await editor.next()).rows,[extra]);
        send(b,[hold,hold]);
        assert.equal((await b.next()).closed,1008);
        assert.deepEqual((await editor.next()).rows,[[3,0,0,false,0,true]]);
        assert.equal((await editor.next()).t,'waiting');
    });
}

for(const [name,server] of [['source',relay],['bundle',bundled]]){
    test(name+' relay negotiates Lens pulses without changing legacy, waiting or Unity messages',{timeout:3500},async t=>{
        const connect=await start(t,server);
        const device=await connect('lens',lensKey,{},{pulse:true,report:true,client:'specs'});
        assert.deepEqual(await device.next(),{v:1,t:'pulse'});
        assert.deepEqual(await device.next(),{v:1,t:'waiting'});
        const old=await connect('lens');
        assert.deepEqual(await old.next(),{v:1,t:'waiting'});
        const unity=await connect('unity');
        assert.deepEqual(await old.next(),{v:1,t:'ready'});
        assert.deepEqual(await device.next(),{v:1,t:'ready',report:true});
        assert.deepEqual(await unity.next(),{v:1,t:'ready'});
        unity.ws.close();
        assert.equal((await old.next()).t,'waiting');
        assert.equal((await device.next()).t,'waiting');
    });
}
