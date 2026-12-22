import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene} from '../tools/runtime.mjs';

// Display updates are deliberately separate from player ticks. Use a
// one-channel readback to distinguish each submission from stale pixels.
function fixture({stage='Update',delayed=0,attempts=2,schedule=false}={}){
    const order=[],program=[
        function* (R,[self]){
            order.push('begin '+self.$type);
            try{
                for(let i=0;i<attempts;i++){
                    R.call('Camera','Render',camera,[]);
                    order.push('render '+i);
                    yield* R.loadCall(1,[i]);
                    order.push('read '+image.data[0]);
                }
            }catch(e){order.push(e.message)}
            finally{order.push('finally')}
        },
        function* (R){
            R.call('RenderTexture','set_active',null,[surface]);
            yield* R.pixelCall('Texture2D','ReadPixels',image,[{x:0,y:0,width:2,height:2},0,0,false]);
        },
        R=>order.push('other '+R.time.frameCount)
    ];
    const s=polyScene({v:1,camera:1,types:{Capture:{[stage]:0},Follower:{LateUpdate:2}},
        targets:{linear:true},pixels:true,renderSteps:[0,1],hasDisplay:true,aspect:1,
        ...(schedule?{scheduling:true,playerLoop:['', ['PlayerLoop.Update',['PlayerLoop.Update+ScriptRunBehaviourUpdate']]]}:{}),
        nodes:[{id:1,camera:true,tag:'MainCamera',p:[0,0,-10]},
            {id:2,camera:true,p:[1,2,-3],projection:{enabled:false}},
            {id:3,name:'Client',scripts:[{type:'Capture',enabled:true},{type:'Follower',enabled:true}]}]},program,
    {deferDraw:true,drawReady:()=>--delayed<0,readTexture:t=>new Uint8Array(t.width*t.height*4).fill(color),
        sync:state=>{
            const list=state.targets.passes();
            for(const pass of list){order.push('submit '+pass.info.target);color++}
        }});
    const camera=s.map[2].components.Camera;
    const surface=s.call('RenderTexture','.ctor',null,[2,2,0,0]);
    const image=s.call('Texture2D','.ctor',null,[2,2,4,false]);
    s.call('Camera','set_targetTexture',camera,[surface]);
    let color=40;
    return {s,order,id:surface.id,camera,surface};
}

test('a synchronous callback never observes the previous image of a queued camera',()=>{
    const {s,camera,surface}=fixture();
    surface.cpu=new Uint8Array(16).fill(7);
    s.call('Camera','Render',camera,[]);
    assert.throws(()=>s.targets.data(surface),/synchronous callback/);
    const other=s.call('RenderTexture','.ctor',null,[2,2,0,0]);
    other.cpu=new Uint8Array(16).fill(6);
    assert.equal(s.targets.data(other)[0],6);
});
for(const stage of ['Start','FixedUpdate','Update','LateUpdate']){
    test('same-frame readback retains '+stage+' locals and resumes once per submitted draw',()=>{
        const {s,order,id}=fixture({stage,schedule:stage==='Update'});
        s.tick(1/60);
        const first=['begin Capture','render 0','submit '+id];
        assert.deepEqual(order,first);
        const now=s.time.time,fixed=s.time.fixedTime;
        assert.equal(s.waitingForRender,true);
        s.tick(.4);
        const second=[...first,'read 41','render 1','submit '+id];
        assert.deepEqual(order,second);
        assert.equal(s.time.frameCount,1);
        assert.equal(s.time.time,now);assert.equal(s.time.fixedTime,fixed);
        s.tick(.5);
        assert.deepEqual(order,[...second,'read 42','finally','other 1']);
        assert.equal(s.waitingForRender,false);
        assert.equal(s.time.frameCount,1);
        assert.equal(s.exceptionCount,0);
    });
}
test('an outstanding target stays suspended until loaded, including pause and resume',()=>{
    const {s,order}=fixture({delayed:2,attempts:1});
    s.tick(1/60);
    s.tick(1/60);s.pause(true);s.tick(1/60);s.pause(false);s.tick(1/60);
    assert.equal(s.waitingForRender,true);
    s.tick(1/60);
    assert.deepEqual(order.slice(-3),['read 41','finally','other 1']);
    assert.equal(s.time.frameCount,1);
});
test('a failed target unwinds through the suspended guest catch and finally',()=>{
    const {s,order}=fixture({delayed:20,attempts:1});
    for(let i=0;i<9;i++)s.tick(1/60);
    assert.match(order.at(-3),/timed out/);
    assert.deepEqual(order.slice(-2),['finally','other 1']);
    assert.equal(s.waitingForRender,false);
    assert.equal(s.exceptionCount,0);
});
