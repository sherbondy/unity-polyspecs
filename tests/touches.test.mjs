import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {play,polyScene} from '../tools/runtime.mjs';

const input='InputSystem.',enhanced=input+'EnhancedTouch.',touch=enhanced+'Touch',finger=enhanced+'Finger';
const reference=JSON.parse(readFileSync('Validation/Fixtures/touches/reference.json'));
function setup(paths=[],xr=true){
    const actions=paths.map(path=>({type:'action',kind:0,bindings:[{path}]}));
    const s=polyScene({v:1,camera:1,aspect:2,touches:true,input:actions,xr:xr?{hands:true}:null,
        nodes:[{id:1,camera:true,p:[0,0,-1],enableActions:actions.map((_,i)=>i)}]},[]);
    const get=(type,key,self=null)=>s.call(type,'get_'+key,self,[]);
    const set=(type,key,value)=>s.call(type,'set_'+key,null,[value]);
    const support=name=>s.call(enhanced+'EnhancedTouchSupport',name,null,[]);
    const ticks=(n=1)=>{for(let i=0;i<n;i++)s.tick(.05)};
    const latest=()=>get(touch,'activeTouches');
    const screen=get(input+'Touchscreen','current');
    const raw=get(input+'Touchscreen','touches',screen);
    const main=get(input+'Touchscreen','primaryTouch',screen);
    const read=(c,k)=>s.call('InputSystem.InputControl`1','ReadValue',get(input+'Controls.TouchControl',k,c),[]);
    const button=(c,k,property)=>get(input+'Controls.ButtonControl',property,get(input+'Controls.TouchControl',k,c));
    const hook=s.broadcast;
    s.broadcast=(fn,args)=>typeof fn==='function'?fn(args[0]):hook(fn,args);
    return {s,get,set,support,ticks,latest,screen,raw,main,read,button};
}

test('Unity 1.14.2 Play Mode and Lens agree across raw controls, active touches, finger events and history',()=>{
    const {s,get,support,latest,screen,raw,main,read,button}=setup();
    support('Enable');support('Enable');support('Disable');
    assert.equal(get(enhanced+'EnhancedTouchSupport','enabled'),1);
    assert.equal(raw.length,reference.slots);assert.equal(get(touch,'maxHistoryLengthPerFinger'),reference.history);
    function record(t){
        const value=k=>get(touch,k,t);
        assert.equal(value('valid'),1);assert.equal(value('screen'),screen);
        const p=value('screenPosition'),d=value('delta'),from=value('startScreenPosition');
        return [value('touchId'),value('phase'),p.x,p.y,d.x,d.y,get(finger,'index',value('finger')),from.x,from.y,
            value('startTime'),value('pressure'),value('tapCount'),value('isTap'),value('time'),value('history').length];
    }
    function state(c){
        const p=read(c,'position'),d=read(c,'delta'),from=read(c,'startPosition');
        return [read(c,'touchId'),read(c,'phase'),p.x,p.y,d.x,d.y,button(c,'press','isPressed'),from.x,from.y,
            read(c,'startTime'),read(c,'pressure'),read(c,'tapCount'),button(c,'tap','wasPressedThisFrame'),
            button(c,'press','wasPressedThisFrame'),button(c,'press','wasReleasedThisFrame')];
    }
    const changes=[],errors=[];
    for(const suffix of ['Down','Up','Move'])
        s.call(touch,'add_onFinger'+suffix,null,[f=>changes.push(record(get(finger,'currentTouch',f)))]);
    let compared=0;
    for(const [i,frame] of reference.frames.entries()){
        changes.length=0;
        for(const {values:[id,phase,x,y,force]} of frame.events)
            s.contacts.sample(id,x/1280,y/640,phase<3,force,phase===4);
        s.tick(frame.time-s.time.unscaledTime);
        const active=latest().map(record);
        const fingers=get(touch,'activeFingers').map(f=>{
            const t=get(finger,'currentTouch',f),p=get(finger,'screenPosition',f),d=get(touch,'delta',t);
            return [get(finger,'index',f),get(touch,'touchId',t),get(touch,'phase',t),get(finger,'touchHistory',f).length,p.x,p.y,d.x,d.y];
        });
        const controls=[main,...raw.slice(0,3)].map(state);
        for(const [key,rows] of Object.entries({active,fingers,controls,changes})){
            if(rows.length!==frame[key].length)errors.push([i,key,'count',rows.length,frame[key].length]);
            for(const [j,row] of rows.entries())for(const [k,actual] of row.entries()){
                const expected=frame[key][j]?.values[k];compared++;
                if(!(Math.abs(actual-expected)<1e-6))errors.push([i,key,j,k,actual,expected]);
            }
        }
    }
    assert.equal(errors.length,0,JSON.stringify({compared,count:errors.length,errors:errors.slice(0,18)}));
    assert.equal(compared,2825);
    support('Disable');assert.equal(get(enhanced+'EnhancedTouchSupport','enabled'),0);
});
test('Two hand rays keep independent legacy IDs, button edges and gesture distances while paused game time continues sampling',()=>{
    const {s,get,set,support,ticks,latest,read,raw}=setup(['<Touchscreen>/touch*/press','<Touchscreen>/touch1/position',
        '<TouchscreenGestureInputController>/pinchGap']);
    support('Enable');s.time.timeScale=0;
    const aim=(slot,x,y,held=true)=>s.spatial.update({slot,x,y,held});
    const one=i=>s.call('Input','GetTouch',null,[i]);
    const value=i=>s.actions.at(i).value;
    aim(2,.75,.5);aim(1,.25,.5);ticks();
    assert.equal(value(0),1);assert.equal(value(1).x,320);assert.equal(value(2),640);
    assert.equal(get('Input','touchCount'),2);assert.equal(get('Input','touches').length,2);
    const a=one(0),b=one(1);
    assert.equal(a.phase,0);assert.equal(b.phase,0);assert.notEqual(a.fingerId,b.fingerId);
    assert.equal(get('Touch','position',a).x,960);assert.equal(b.position.x,320);
    assert.equal(latest()[1].position.x,320);assert.equal(read(raw[0],'touchId'),latest()[0].touchId);
    set('Input','simulateMouseWithTouches',0);
    assert.equal(s.call('Input','GetMouseButton',null,[0]),0);
    assert.equal(s.input.held,true);
    set('Input','multiTouchEnabled',0);assert.equal(get('Input','touchCount'),1);assert.equal(latest().length,2);
    set('Input','multiTouchEnabled',1);aim(1,.125,.5);ticks();
    assert.equal(one(0).phase,2);assert.equal(one(1).phase,1);assert.equal(one(1).deltaPosition.x,-160);
    assert.equal(value(2),800);assert.equal(s.time.time,0);assert.equal(s.time.unscaledTime,.1);
    aim(2,.75,.5,false);ticks();
    assert.equal(one(0).phase,3);assert.equal(value(0),1);
    ticks();assert.equal(get('Input','touchCount'),1);assert.equal(one(0).fingerId,b.fingerId);
    s.spatial.update({slot:1,cancel:true});ticks();
    assert.equal(one(0).phase,4);assert.equal(value(0),0);assert.equal(latest()[0].isTap,false);
    ticks();assert.equal(get('Input','touchCount'),0);
    assert.throws(()=>one(0));
});
test('Bounded contacts, history expiry, device pause and reentry do not leave a held press',()=>{
    const {s,get,support,ticks,latest,raw,button}=setup([],false);support('Enable');
    for(let i=0;i<11;i++)assert.equal(s.contacts.sample(i,.1,.2,true),i<10);
    ticks();assert.equal(latest().length,10);
    const start=latest()[0];
    for(let i=0;i<68;i++){s.contacts.sample(0,.2+i*.001,.25,true);ticks()}
    assert.equal(get(touch,'valid',start),0);
    assert.equal(get(finger,'touchHistory',get(touch,'fingers')[0]).length,64);
    assert.equal(latest()[0].phase,2);
    s.pause(true);s.pause(false);ticks();
    assert.equal(latest().length,10);
    assert.ok(latest().every(t=>t.phase===4&&!t.isTap));
    ticks();assert.equal(latest().length,0);
    assert.equal(button(raw[0],'press','isPressed'),0);
    for(let i=0;i<1300;i++)s.contacts.sample(i%2,i/1300,.75,i%4<2);
    ticks(3);assert.equal(latest().length,0);
    s.pointer(.1,.1,true);s.pointer(.1,.1,false);ticks();
    assert.equal(latest()[0].phase,1);ticks();assert.equal(latest()[0].phase,3);
});

test('Exported Unity C# executes the same contact replay as the native Simulator',()=>{
    const game=play('../Validation/Fixtures/touches'),lines=[];
    assert.ok(game.doc.touches&&game.doc.xr);
    const trace=runInNewContext(readFileSync('Validation/Interop/TouchTrace.js','utf8')+';polyExtension.beforeTick',
        {touchData:reference,print:line=>lines.push(line)});
    for(let i=0;i<31;i++){trace(game.state);game.tick()}
    assert.ok(lines.some(s=>s.includes('3980 Unity values PASS')));
    const p=game.script('TouchProbe');
    game.state.enable(p.$node,false);
    assert.equal(game.state.call(enhanced+'EnhancedTouchSupport','get_enabled',null,[]),0);
    assert.equal(game.state.call('Input','get_simulateMouseWithTouches',null,[]),1);
    game.state.enable(p.$node,true);
    game.state.pointer(.2,.3,true);game.tick();
    assert.equal(p.events,1,'disable must unsubscribe finger events');
});
test('Lens touch IDs, normal release, interrupted drag and ignored orphan moves',()=>{
    const {s,get,latest,support,ticks}=setup();support('Enable');
    const router=runInNewContext(readFileSync('Playground/Packages/com.polyspecs.bridge/Runtime~/lens.js','utf8')+';polyTouchRouter');
    const stream=router((pos,held,slot,cancel)=>{
        if(slot)cancel?s.contacts.end(slot):s.contacts.sample(slot,pos.x,1-pos.y,held);
        else s.spatial.update({slot,x:pos.x,y:1-pos.y,held,cancel});
    });
    const send=(id,phase,x,y,cancel=false)=>stream.receive({
        getTouchId:()=>id,getTouchPosition:()=>({x,y}),isCancelled:()=>cancel
    },phase);
    send(809,2,.3,.6);
    send(51,1,.3,.65);send(603,1,.55,.3);ticks();
    assert.equal(latest().length,2);
    const first=latest()[0].touchId;
    assert.equal(latest()[0].position.y,224);assert.equal(s.input.point.x,.3);
    send(603,2,.8,.35);ticks();assert.equal(s.input.point.x,.3);
    assert.equal(latest()[1].position.x,1024);assert.equal(latest()[1].position.y,416);
    send(51,3,.3,.65);ticks();
    assert.equal(latest()[0].phase,3);assert.equal(s.input.held,false);
    send(51,1,.4,.7);ticks();
    assert.equal(latest().length,2);assert.notEqual(latest()[0].touchId,first);
    assert.equal(s.input.held,false);
    send(603,3,.8,.35,true);ticks();
    assert.equal(get('Input','touchCount'),2);
    assert.equal(latest()[1].phase,4);
    stream.reset();ticks(2);assert.equal(latest().length,0);
    send(603,1,.6,.2);ticks();
    assert.equal(s.input.held,true);
    send(603,2,NaN,.3);ticks();
    assert.equal(latest()[0].phase,4);assert.equal(s.input.held,false);
});

test('Unity wildcard Value, PassThrough and Button callbacks agree in order and state on every touch update',()=>{
    const {s,get,read,button}=setup();
    const seen=[],errors=[];
    let compared=0;
    ['<Touchscreen>/touch*','<touchscreen>/touch*','<Touchscreen>/touch*/press'].forEach((path,kind)=>{
        const a=s.call(input+'InputAction','.ctor',null,['Input'+kind,[0,2,1][kind],path]);
        for(const name of ['started','performed','canceled'])a[name]=ctx=>{
            const c=kind===2?get(input+'InputControl','parent',ctx.control):ctx.control;
            const p=read(c,'position'),d=read(c,'delta');
            seen.push([kind,ctx.phase,read(c,'touchId'),read(c,'phase'),p.x,p.y,+a.pressed,d.x,d.y,
                button(c,'tap','isPressed'),read(c,'tapCount')]);
        };
        s.call(input+'InputAction','Enable',a,[]);
        assert.equal(get(input+'InputAction','controls',a).length,10);
    });
    for(const [i,frame] of reference.frames.entries()){
        seen.length=0;
        for(const {values:[id,phase,x,y,force]} of frame.events)
            s.contacts.sample(id,x/1280,y/640,phase<3,force,phase===4);
        s.tick(frame.time-s.time.unscaledTime);
        const expected=frame.actions.map(r=>r.values);
        if(JSON.stringify(seen)!==JSON.stringify(expected))errors.push([i,seen.slice(),expected]);
        compared+=seen.length;
    }
    assert.equal(errors.length,0,JSON.stringify({count:errors.length,first:errors[0]}));
    assert.equal(compared,105);
});
