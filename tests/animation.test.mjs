import test from 'node:test';
import {compareLoop} from '../tools/loop-evidence.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {play,loadExample,polyScene,polyMath} from '../tools/runtime.mjs';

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

test('A clip cut one float below exit time still delivers its terminal event once',()=>{
    for(const looping of [false,true])for(const hz of [3,6,12,30,60,90]){
        const {doc,program}=loadExample('../Validation/Fixtures/loop');
        const actor=doc.nodes.find(n=>n.name==='Actor 0');
        const clip=actor.animator.clips[0];
        doc.maxDt=1/3;
        clip.loop=looping;
        clip.time=clip.events.at(-1).time=0.6666667;
        const s=polyScene(doc,program),n=s.find('Actor 0');
        const handler=n.scripts.find(c=>c.$type.endsWith('.LoopProbe'));
        const label=hz+' Hz, loop='+looping;
        for(let i=0;i<hz;i++){
            s.tick(1/hz);
            const idle=n.animator.layers[0].current.state.name==='Idle';
            assert.deepEqual([handler.begins,handler.ends,!!handler.busy],[1,+idle,!idle],label+' frame '+i);
        }
        assert.equal(handler.ends,1,label);
    }
});

test('The signed 6 Hz Animator run matches each Unity activation and release',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/loop.json','utf8'));
    const values=proof.comparison.readings;
    assert.equal(values.length,120);
    assert.deepEqual(compareLoop(proof,values),proof.comparison);
    assert(proof.checkpoints.includes('Loop | 6 actors, 120 values compared with Unity PASS'));
    const missingEnd=[...values];
    const finish=(3*6+3)*4+1;
    assert.equal(values[finish],1);
    missingEnd[finish]=0;
    assert.throws(()=>compareLoop(proof,missingEnd));
    assert.throws(()=>compareLoop({...proof,signatureVerified:false},values));
    assert.throws(()=>compareLoop({...proof,packageId:'dev.polyspecs.tests.other'},values));
    assert.throws(()=>compareLoop(proof,values.slice(1)));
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
    assert.equal(frames.length,516);
});

test('Transition metadata follows Unity during authored, Any State, normalized and fixed fades',()=>{
    const rows=JSON.parse(readFileSync('Validation/transitions.json','utf8'));
    assert.equal(rows.length,20);
    const names=['Surface.Rest -> Surface.Run','Rest -> Run','Surface.Rest -> Run','AnyState -> Run',
        'AnyState -> Surface.Run','Surface.AnyState -> Surface.Run','Surface.Run','Run','','Launch'];
    for(const mode of ['authored','any','fade','fixed']){
        const tr={name:'Launch',to:1,duration:.25,exit:-1,fixed:mode==='any',offset:0,conditions:[['Go','If',0]]};
        const states=['Rest','Run'].map((name,i)=>({name,full:'Surface.'+name,speed:1,motion:0,write:true,
            transitions:i===0&&mode==='authored'?[tr]:[]}));
        const machine={clips:[{name:'Loop',time:2,tracks:[],events:[]}],parameters:[{name:'Go',type:'Bool',value:0}],
            layers:[{name:'Surface',states,initial:0,weight:1,any:mode==='any'?[tr]:[]}]};
        const s=polyScene({v:1,animation:true,nodes:[{id:1,animator:machine}]},[]);
        const a=(name,...args)=>s.call('Animator',name,s.map[1].animator,args);
        for(const row of rows.filter(x=>x.mode===mode)){
            if(row.moment==='start'){
                if(mode==='fade')a('CrossFade','Surface.Run',.25);
                else if(mode==='fixed')a('CrossFadeInFixedTime','Surface.Run',.25);
                else a('SetBool','Go',1);
            }
            a('Update',({initial:0,start:.05,middle:.1,end:.5,after:.01})[row.moment]);
            if(row.moment==='start')a('SetBool','Go',0);
            const t=a('GetAnimatorTransitionInfo',0);
            const get=(key,...args)=>s.call('AnimatorTransitionInfo',key,t,args);
            const context=mode+' '+row.moment;
            for(const field of ['nameHash','fullPathHash','userNameHash','duration'])
                assert.equal(get('get_'+field),row[field],context+' '+field);
            assert.equal(get('get_durationUnit'),+(row.durationUnit==='Normalized'),context);
            assert.equal(get('get_anyState'),+row.anyState,context);
            assert.equal(a('IsInTransition',0),+row.inTransition,context);
            assert.equal(a('GetCurrentAnimatorStateInfo',0).shortNameHash,row.current,context);
            assert(Math.abs(get('get_normalizedTime')-row.normalizedTime)<1e-6,context);
            assert.equal(get('IsUserName','Launch'),+row.user,context);
            assert.equal(get('IsUserName',''),+row.blank,context);
            assert.deepEqual(names.filter(n=>get('IsName',n)),row.matches,context);
        }
    }
});
