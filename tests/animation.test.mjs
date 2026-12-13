import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,polyScene,polyMath} from '../tools/runtime.mjs';

test('Animator hashes match Unity for state paths and Unicode',()=>{
    const c=polyScene({v:1,nodes:[],animation:true},[]);
    for(const [name,value] of [['Idle',2081823275],['Base Layer.Idle',1432961145],['Run',1748754976],['你好',1352841281]])
        assert.equal(c.call('Animator','StringToHash',null,[name]),value);
});

test('Two hundred authored Animator frames match Unity through a blend tree, exit time, crossfade and seek',()=>{
    const reference=JSON.parse(readFileSync(new URL('../Examples/animator/unity.json',import.meta.url),'utf8'));
    const {state,script,tick,messages}=play('animator'),driver=script('AnimationProbe');
    const call=m=>state.call('Animator',m,driver.animator,[0]);
    for(const frame of reference){
        tick();
        const c=call('GetCurrentAnimatorStateInfo'),next=call('GetNextAnimatorStateInfo');
        assert.equal(c.shortNameHash,frame.state);
        assert.equal(next.shortNameHash||0,frame.next);
        assert.equal(!!call('IsInTransition'),frame.blending);
        assert.ok(Math.abs(c.normalizedTime-frame.t)<1e-6);
        assert.ok(Math.abs((next.normalizedTime||0)-frame.n)<1e-6);
        assert.ok(Math.abs(driver.indicator.$node.p.y-frame.y)<1e-6);
        const actual=polyMath().ar(driver.indicator.$node.q);
        const unit=actual.reduce((sum,x,i)=>sum+x*frame.q[i],0)<0?-1:1;
        for(let i=0;i<4;i++)assert.ok(Math.abs(actual[i]-unit*frame.q[i])<1e-6);
    }
    assert.equal(reference.length,200);
    assert.deepEqual(messages,[['check.animation','PASS']]);
});

test('Legacy flipbook advances discrete sprite keys and handles manual stop and rewind',()=>{
    const clip={name:'wave',time:1,loop:true,events:[],tracks:[{id:2,key:'sprite',times:[0,.5],values:[0,1]}]};
    const scene={v:1,animation:true,sprites:[{name:'left',mesh:'A'},{name:'right',mesh:'B'}],
        nodes:[{id:1,animator:{legacy:true,clips:[clip],parameters:[],play:true,layers:[
            {initial:0,weight:1,states:[{name:'wave',motion:0,write:true,transitions:[],speed:1}],any:[]}
        ]}},{id:2,parent:1,kind:'SpriteRenderer',sprite:0,parts:[{mesh:'A',color:[1,1,1,1]}]}]};
    const s=polyScene(scene,[]),actor=s.component(s.map[1],'Animation');
    for(let i=0;i<6;i++)s.tick(.1);
    assert.equal(s.map[2].sprite.name,'right');
    s.call('Animation','Stop',actor,[]);s.tick(.1);
    assert.ok(!s.call('Animation','get_isPlaying',actor,[]));
    s.call('Animation','Play',actor,[]);s.tick(.1);
    assert.equal(s.map[2].sprite.name,'left');
    const clone=s.duplicate(s.map[1],[]),child=s.childNodes(clone)[0];
    s.call('Animation','Stop',actor,[]);
    for(let i=0;i<6;i++)s.tick(.1);
    assert.equal(child.sprite.name,'right');assert.equal(s.map[2].sprite.name,'left');
});

test('Events at loop boundaries release tool control when Unity exits and repeat when it stays',()=>{
    const frames=JSON.parse(readFileSync('Validation/Fixtures/loop/reference.json','utf8'));
    let app;
    for(const frame of frames){
        if(frame.i===0)app=play('../Validation/Fixtures/loop');
        app.tick(1,frame.dt);
        const n=app.state.find(frame.actor);
        const handler=n.scripts.find(s=>s.$type.endsWith('.LoopProbe'));
        const idle=n.animator.layers[0].current.state.name==='Idle';
        assert.deepEqual([handler.begins,handler.ends,!!handler.busy,idle],
            [frame.begins,frame.ends,frame.busy,frame.idle],JSON.stringify(frame));
    }
    assert.equal(frames.length,234);
});
