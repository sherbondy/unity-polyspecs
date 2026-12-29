import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {pkg,polyMath,polyScene} from '../tools/runtime.mjs';

const code=['liveHands','live'].map(k=>readFileSync(pkg+'/Runtime~/'+k+'.js','utf8')).join('\n');
function bench(){
    const wire=[],log=[],observed=[],status={textFill:{}};
    const scene={createSceneObject:()=>({setParent(){},getTransform:()=>({setLocalPosition(){}}),createComponent:()=>status,destroy(){}})};
    const open=()=>{
        const ws={readyState:0,out:[],send(s){this.out.push(JSON.parse(s))},
            close(){this.readyState=3;this.onclose?.({code:1000})},live(){this.readyState=1;this.onopen()},
            receive(message){this.onmessage({data:JSON.stringify({v:1,...message})})}};
        wire.push(ws);
        return ws;
    };
    const factory=runInNewContext(code+'\npolyLive',{polyMath,vec3:class{},vec4:class{},HorizontalAlignment:{},VerticalAlignment:{},
        global:{scene,deviceInfoSystem:{isEditor:()=>true}},script:{getSceneObject(){}},isNull:()=>false,require:()=>({createWebSocket:open})});
    const app=factory({endpoint:'ws://127.0.0.1',key:'local'},doc=>{
        const state=polyScene(doc,[],{sync(){}});
        observed.push(state);return state;
    },line=>log.push(line),()=>{});
    function mount(ws,e=1){
        ws.live();
        ws.receive({t:'pulse'});
        ws.receive({t:'ready',report:true});
        ws.receive({t:'chunk',i:0,n:1,e,data:JSON.stringify({v:1,nodes:[]})});
        assert.equal(ws.out.at(-1).t,'mounted');
    }
    return {wire,log,app,mount,observed,status,tick:t=>app.tick(t)};
}

test('Silent opens, missing join replies and stale events cannot strand a live preview',()=>{
    const {wire,tick,status,mount,observed}=bench();
    const first=wire[0];
    tick(11.9);assert.equal(first.readyState,0);
    tick(.2);assert.equal(first.readyState,3);
    assert.match(status.text,/Check relay/);
    tick(1);const second=wire[1];second.live();
    assert.equal(second.out[0].pulse,true);
    tick(10.1);assert.equal(second.readyState,3);
    tick(1.5);assert.equal(wire.length,2);
    tick(.5);mount(wire[2],4);
    first.onopen();second.receive({t:'waiting'});second.onclose({code:1008});
    tick(1);
    assert.equal(observed.length,1);
    assert.equal(wire[2].readyState,1);
    assert.equal(first.out.length,0);
});
test('Negotiated heartbeat accepts idle Unity sessions while detecting a silent connection loss',()=>{
    const {app,wire,tick}=bench(),ws=wire[0];
    ws.live();ws.receive({t:'waiting'});
    tick(90);assert.equal(ws.readyState,1); // older host
    for(let i=0;i<8;i++){ws.receive({t:'pulse'});tick(15)}
    tick(19);assert.equal(ws.readyState,1);
    tick(2);assert.equal(ws.readyState,3);
    tick(1);assert.equal(wire.length,2);
    app.close();tick(100);
    assert.equal(wire.length,2);
});
test('A stalled transfer expires even with pulses and a resumed preview mounts only the new scene',()=>{
    const {app,wire,observed,mount,tick}=bench(),ws=wire[0];
    mount(ws);
    ws.receive({t:'chunk',i:0,n:2,e:3,data:'{'});
    tick(8);ws.receive({t:'pulse'});tick(8);
    assert.equal(ws.readyState,3);
    app.pause(true);tick(300);
    assert.equal(wire.length,1);
    app.pause(false);app.pause(false);
    assert.equal(wire.length,2);
    const fresh=wire[1];mount(fresh,7);
    ws.receive({t:'chunk',i:1,n:2,e:3,data:'"v":1,"nodes":[]}'});
    assert.equal(observed.length,2);
    app.pause(true);assert.equal(fresh.readyState,3);
    app.pause(false);assert.equal(wire.length,3);
    app.close();app.pause(false);assert.equal(wire.length,3);
});
test('Failed sends retire the session without logging input or connection strings',()=>{
    const {app,wire,log,mount,tick}=bench(),ws=wire[0];
    mount(ws);
    ws.send=()=>{throw Error('ws://local/private')};
    ws.close=()=>{throw Error('ws://local/private')};
    app.message('topic','user input');tick(1.1);
    assert.equal(wire.length,2);
    wire[1].onerror({message:'ws://local/private'});
    assert.doesNotMatch(log.join(' '),/local\/private|user input/);
});
