import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {once} from 'node:events';
import {randomBytes,webcrypto} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import WebSocket from 'ws';
import {pkg,polyMath,polyScene} from '../tools/runtime.mjs';
import bundled from '../Playground/Packages/com.polyspecs.bridge/Tools~/relay.cjs';

test('Play to Lens rejoins through the packaged local relay with fresh state after a pause',{timeout:40000},async t=>{
    const key=()=>randomBytes(32).toString('hex');
    const editorKey=key(),lanKey=key();
    const relay=bundled.start({port:0,editorKey,lensKey:key(),lanHost:'127.0.0.1',lanKey,lanPort:0});
    t.after(()=>relay.close());
    await Promise.all([once(relay.server,'listening'),once(relay.local,'listening')]);
    const uri=s=>'ws://127.0.0.1:'+s.address().port;
    const editor=new WebSocket(uri(relay.server)),inbox=[];
    editor.on('message',data=>inbox.push(JSON.parse(data.toString())));
    await once(editor,'open');
    const send=(packet)=>editor.send(JSON.stringify({v:1,...packet}));
    const take=async match=>{
        for(let i=0;i<450;i++){
            const item=inbox.findIndex(match);
            if(item>=0)return inbox.splice(item,1)[0];
            await delay(10);
        }
        assert.fail('Expected preview response. Received '+inbox.map(m=>m.t).join(','));
    };
    send({role:'unity',t:'join',key:editorKey,monitor:true});
    await take(m=>m.t==='waiting');
    const log=[],mounts=[],links=[],scene={createSceneObject:()=>({setParent(){},getTransform:()=>({setLocalPosition(){}}),createComponent:()=>({textFill:{}}),destroy(){}})};
    const script=['Tools~/lan','Runtime~/liveHands','Runtime~/live'].map(f=>readFileSync(pkg+'/'+f+'.js','utf8')).join('\n');
    const factory=runInNewContext(script+'\npolyLive',{polyMath,vec3:class{},vec4:class{},HorizontalAlignment:{},VerticalAlignment:{},
        TextEncoder,TextDecoder,crypto:webcrypto,Base64:{encode:a=>Buffer.from(a).toString('base64'),decode:s=>new Uint8Array(Buffer.from(s,'base64'))},
        global:{scene,deviceInfoSystem:{isEditor:()=>false,isSpectacles:()=>true}},script:{getSceneObject(){}},isNull:()=>false,
        require:()=>({createWebSocket:url=>{const ws=new WebSocket(url);links.push(ws);return ws}})});
    const app=factory({endpoint:uri(relay.local),lan:true,key:lanKey},doc=>{
        mounts.push(doc.title);
        return polyScene(doc,[],{sync(){}});
    },x=>log.push(x),()=>{});
    t.after(()=>app.close());
    for(const e of [1,2]){
        if(e===2)app.pause(false);
        await take(m=>m.t==='ready'&&m.devices===1);
        const snapshot=JSON.stringify({v:1,title:'Scene '+e,nodes:[]});
        for(let i=0;i<2;i++)send({t:'chunk',i,n:2,e,data:i?snapshot.slice(8):snapshot.slice(0,8)});
        await take(m=>m.t==='peers'&&m.mounted===1&&m.e===e);
        app.pointer(.1,.45,true,12);
        await take(m=>m.t==='input'&&m.held);
        if(e===1){
            app.pause(true);
            await take(m=>m.t==='input'&&!m.held);
            await take(m=>m.t==='waiting');
        }
    }
    assert.deepEqual(mounts,['Scene 1','Scene 2']);
    assert.equal(links.length,2);
    // Let an active real WebSocket heartbeat pass. The local clock below
    // represents frame time, so checking an idle Lens needs only one beat.
    app.tick(25);
    await once(links[1],'message');
    app.tick(12);
    app.message('afterPulse','yes');
    await take(m=>m.t==='message'&&m.topic==='afterPulse');
    assert.equal(links.length,2);
    assert.ok(log.every(x=>!x.includes(lanKey)&&!x.includes(editorKey)));
});
