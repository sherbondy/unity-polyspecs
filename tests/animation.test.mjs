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
// The matching Signals scene also runs the compiled C# methods through
// Unity and the signed Lens. Here exercise disabled writes and two targets.
function curvedController(write,upper){
    const clip=(name,tracks)=>({name,time:1,events:[],tracks});
    const signal=values=>({path:'',key:'param:Hand.Strength',values});
    const clips=[clip('Rest',[]),clip('Raise',[signal([1,2]),{path:'',key:'param:Unknown',values:[5]}]),
        clip('Drop',[signal([-1,-2])])];
    const layer=(name,ids)=>({name,initial:0,weight:1,any:[],states:ids.map(i=>({
        name:clips[i].name,full:name+'.'+clips[i].name,motion:i,write,speed:1,transitions:[]
    }))});
    const layers=[layer('Base',[0,1,2])];
    if(upper)layers.push({...layer('Overlay',[2]),weight:.6,additive:true});
    const parameters=[{name:'Hand.Strength',value:3,type:'Float',hash:-2122499903},{name:'Free',value:.25,type:'Float',hash:47}];
    return {clips,layers,parameters};
}
test('Controller curves retain the previous value in unkeyed states with Write Defaults off',()=>{
    const config=curvedController(false);
    const s=polyScene({v:1,animation:true,nodes:[{id:1,animator:config},{id:2,animator:config}]},[]);
    const a=s.map[1].animator,b=s.map[2].animator;
    const call=(m,...args)=>s.call('Animator',m,a,args);
    const id=call('StringToHash','Hand.Strength');
    assert.equal(id,-2122499903);
    assert.equal(call('IsParameterControlledByCurve',id),1);
    assert.equal(call('IsParameterControlledByCurve','Unknown'),0);
    assert.equal(call('IsParameterControlledByCurve',47),0);
    call('SetFloat',id,8);call('SetFloat',47,.75);
    assert.equal(call('GetFloat',id),3);
    assert.equal(call('GetFloat','Free'),.75);
    call('Play','Drop',0,.2);call('Update',0);
    call('CrossFadeInFixedTime','Rest',.2,0,0);
    // Values from the same controller sampled by Unity 6000.2.6f2.
    for(const value of [-1.2375,-1.26875,-1.2890625,-1.2890625,-1.2890625]){
        call('Update',.05);
        assert.ok(Math.abs(call('GetFloat',id)-value)<1e-6);
    }
    call('SetFloat',id,17);call('Update',.05);
    call('CrossFadeInFixedTime','Raise',.2,0,0);
    for(const value of [-.7167969,.16660154,.86665046,1.15,1.2]){
        call('Update',.05);
        assert.ok(Math.abs(call('GetFloat','Hand.Strength')-value)<1e-6);
    }
    assert.equal(s.call('Animator','GetFloat',b,[id]),3);
    call('Rebind');
    assert.equal(call('GetFloat',id),3);
    assert.equal(call('GetFloat','Free'),.25);
    assert.equal(s.map[1]['param:Hand'],undefined);
});
test('Animated parameters survive culling. Additive and override layers do not accumulate between frames',()=>{
    for(const additive of [false,true]){
        const config=curvedController(true,true);
        config.layers[1].additive=additive;
        config.layers[0].states=config.layers[0].states.slice(0,1);
        config.clips[2].tracks.push({path:'',key:'p.x',values:[2,7]});
        const s=polyScene({v:1,animation:true,nodes:[{id:1,p:[10,0,0],animator:config}]},[]);
        const a=s.map[1].animator;
        for(const [dt,w,c,x] of [[0,.6,additive?3:.6,additive?10:5.2],[.3,.6,additive?2.82:.42,additive?10.9:6.1],
            [.2,.6,additive?2.7:.3,additive?11.5:6.7],[.15,0,3,10],[.1,.3,additive?2.775:1.575,additive?11.125:8.725]]){
            s.call('Animator','SetLayerWeight',a,[1,w]);
            s.animation.update(a,dt,null,true);
            assert.ok(Math.abs(s.call('Animator','GetFloat',a,['Hand.Strength'])-c)<1e-5);
            assert.equal(s.map[1].p.x,10);
            assert.ok(Math.abs(a.hiddenPose['1_p'].x-x)<1e-5);
            assert.deepEqual(Object.keys(a.hiddenPose),['1_p']);
        }
    }
});

test('Animated renderer properties preserve untouched components and indexed override priority',()=>{
    const tracks=[
        ['block:c:_BaseColor:r',.2,1],['block:v:_BaseMap_ST:x',1,3],['block:v:_BaseMap_ST:y',.5,.5],
        ['block:v:_BaseMap_ST:z',0,1],['block:f:_Metallic',0,1],['block:v:_Effect:w',1,0]
    ].map(([key,...values])=>({id:2,key,values}));
    const states=[{name:'Loop',full:'Base.Loop',speed:1,motion:0,write:true,transitions:[]}];
    const animator={clips:[{name:'Scroll',time:1,tracks,events:[]}],parameters:[],
        layers:[{name:'Base',states,initial:0,weight:1,any:[]}]};
    const s=polyScene({v:1,animation:true,nodes:[{id:1,animator},{id:2,parent:1,kind:'MeshRenderer',
        parts:[{mesh:'A',color:[1,1,1,1]},{mesh:'B',color:[1,1,1,1]}]}]},[]);
    const update=dt=>s.call('Animator','Update',s.map[1].animator,[dt]);
    const block=s.call('MaterialPropertyBlock','.ctor',null,[]);
    const prop=(name,...args)=>s.call('MaterialPropertyBlock',name,block,args);
    const r=s.component(s.map[2],'Renderer'),part=s.map[2].parts;
    const render=(name,...args)=>s.call('Renderer',name,r,args);
    update(.25);
    render('GetPropertyBlock',block);
    assert.deepEqual({...prop('GetColor','_BaseColor')},{r:.4,g:0,b:0,a:0});
    assert.deepEqual([...part[0].uv],[1.5,.5,.25,0]);
    assert.equal(prop('GetVector','_Effect').w,.75);
    prop('SetColor','_BaseColor',{r:0,g:.75,b:1,a:1});
    prop('SetFloat','_Other',12);
    render('SetPropertyBlock',block);
    prop('Clear');
    render('SetPropertyBlock',block,1);
    update(.5);
    render('GetPropertyBlock',block);
    assert.equal(prop('GetFloat','_Other'),12);
    assert.equal(prop('GetFloat','_Metallic'),.75);
    assert.equal(prop('GetColor','_BaseColor').b,1);
    assert.deepEqual([...part[0].uv],[2.5,.5,.75,0]);
    assert.deepEqual([...part[1].uv],[1,1,0,0]);
    render('GetPropertyBlock',block,1);
    assert.equal(prop('GetFloat','_Metallic'),0);
    render('SetPropertyBlock',null,1);
    assert.deepEqual([...part[1].uv],[2.5,.5,.75,0]);
});

test('Zero-phase cuts wait for a crossing, carry unused time and restore collider defaults on child paths',()=>{
    const track=(id,key,...values)=>({id,key:'collider:f:'+key,values});
    const clips=[{name:'Wind',time:.125,loop:false,events:[],tracks:[
        track(1,'CapsuleCollider2D:offset.y',0,.5),
        track(1,'CapsuleCollider2D:size.x',1,.25),
        track(2,'BoxCollider:center.z',.3,.7),
        track(2,'SphereCollider:radius',.25,1),
        {id:1,key:'collider:d:CapsuleCollider2D:isTrigger',values:[0,1],times:[0,.0625]}
    ]},{name:'Open',time:.5,events:[],tracks:[track(2,'BoxCollider:size.y',2,3)]}];
    const states=clips.map(({name},i)=>({name,full:'Gate.'+name,speed:1,motion:i,write:true,
        transitions:i?[]:[{exit:0,duration:0,fixed:true,offset:0,to:1,conditions:[]}]}));
    const s=polyScene({v:1,animation:true,world2D:{},nodes:[
        {id:1,animator:{clips,parameters:[],layers:[{name:'Gate',states,initial:0,weight:1,any:[]}]},
            shapes:[{d2:true,kind:'CapsuleCollider2D',capsule:1,size:[1,1.5,1],center:[.4,-.13,0]}]},
        {id:2,parent:1,shapes:[{kind:'BoxCollider',size:[1,2,1],center:[0,0,.2]},
            {kind:'SphereCollider',sphere:true,size:[1,1,1]}]}
    ]},[]);
    const a=(name,...args)=>s.call('Animator',name,s.map[1].animator,args);
    const arch=s.component(s.map[1],'CapsuleCollider2D');
    const ball=s.component(s.map[2],'SphereCollider'),box=s.component(s.map[2],'BoxCollider');
    const get=(c,name)=>s.call(c.$type,'get_'+name,c,[]);
    const close=(x,y)=>assert(Math.abs(x-y)<1e-6,x+' vs '+y);
    s.call('BoxCollider','set_center',box,[polyMath().v(.2,.6,.4)]);
    s.call('SphereCollider','set_radius',ball,[3]);
    a('Update',.0625);
    assert.equal(a('GetCurrentAnimatorStateInfo',0).shortNameHash,a('StringToHash','Wind'));
    close(get(arch,'offset').x,.4);close(get(arch,'offset').y,.25);
    close(get(arch,'size').x,.625);close(get(arch,'size').y,1.5);
    assert.equal(get(arch,'isTrigger'),1);
    close(get(box,'center').z,.5);close(get(box,'center').y,.6);
    close(get(ball,'radius'),.625);
    a('Update',.125);
    const info=a('GetCurrentAnimatorStateInfo',0);
    assert.equal(info.shortNameHash,a('StringToHash','Open'));
    close(info.normalizedTime,.125);
    close(get(arch,'offset').y,-.13);
    assert.equal(get(arch,'isTrigger'),0);
    close(get(ball,'radius'),.5);
    close(get(box,'center').z,.2);close(get(box,'center').x,.2);
    close(get(box,'size').y,2.125);
    s.physics.close();
});

test('Discrete state tracks cross the right side of a fractional key without shifting earlier samples',()=>{
    // First selected phase in Unity 6.7 relative to key / frames,
    // measured in Single increments. The two sides of each turn matter.
    for(const [frames,fps,duration,intervals] of [
        [16,12,1.33333337,[0,0,0,0,0,0,-1,0,0,0,-1,0,0,-1,-2]],
        [16,8,2,Array(15).fill(0)],
        [20,12,1.66666675,[-2,-2,-1,-2,-1,-1,-2,-2,0,-1,0,-1,-1,-2,-2,-2,-3,0,0]]
    ]){
        const clip={name:'Frame',time:duration,loop:false,events:[],tracks:[
            {id:1,key:'collider:d:BoxCollider:isTrigger',values:Array.from({length:frames},(_,i)=>i&1),
                times:Array.from({length:frames},(_,i)=>Math.fround(i/fps))}
        ]};
        const states=[{name:'Frame',full:'Gate.Frame',speed:1,motion:0,write:true,transitions:[]}];
        const s=polyScene({v:1,animation:true,nodes:[{id:1,shapes:[{kind:'BoxCollider',size:[1,1,1]}],
            animator:{clips:[clip],parameters:[],layers:[{name:'Gate',states,initial:0,weight:1,any:[]}]}}]},[]);
        const bits=new Uint32Array(1),value=new Float32Array(bits.buffer);
        const box=s.component(s.map[1],'BoxCollider'),a=(name,...args)=>s.call('Animator',name,s.map[1].animator,args);
        for(let key=1;key<frames;key++){
            value[0]=key/frames;
            const first=bits[0]+intervals[key-1];
            for(const step of [1,-1,0]){
                bits[0]=first+step;
                a('Play','Gate.Frame',0,value[0]);
                a('Update',0);
                assert.equal(+s.call('BoxCollider','get_isTrigger',box,[]),
                    (key-(step<0?1:0))&1,frames+' frames, key '+key+', step '+step);
            }
        }
        s.physics.close();
    }
});
