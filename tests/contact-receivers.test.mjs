// Replay Unity 6.7's message sequence. Cross-object order isn't guaranteed,
// so compare the first receiver with the first receiver and preserve the
// order of callbacks, including the exact point at which Disable fires.
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync,existsSync} from 'node:fs';
import {sceneFactory,polyMath} from '../tools/runtime.mjs';
import {nativePlanar,driverPath} from '../tools/planar-host.mjs';
import {available,openDriver} from '../tools/compare-native.mjs';

const capture=readFileSync('Validation/Fixtures/dispatch.txt','utf8').trim().split(/\r?\n/);
assert.equal(capture.shift(),'Unity 6000.7.1f1');
assert.equal(capture.length,100);
const {v}=polyMath();
const shape=(d2,trigger=false)=>({kind:d2?'BoxCollider2D':'BoxCollider',center:[0,0,0],size:[1,1,1],d2,enabled:true,trigger});
const body=d2=>({d2,bodyType:0,mass:1,gravity:0});
const base={v:1,physicsVersion:67,scale:100,dt:.02,queries2D:true};
const solvers=[
    ['2D script',true,true,()=>[{},{}]],
    ['2D native',true,existsSync(driverPath),()=>[{nativeStep:true},nativePlanar()]],
    ['PhysX',false,available,()=>[{},openDriver()]]
];
function open(d2,driver,scene,methods){
    const [options,native]=driver();
    return sceneFactory({...base,...scene,[d2?'world2D':'world3D']:{...options,simulationMode:2,callbacksOnDisable:true}},
        methods,d2?native:{},d2?null:native);
}
function step(s,d2){
    if(d2)assert.equal(s.physics.simulate(.02),1);
    else s.physics.simulate3D(.02);
}
function compare(row){
    assert.match(row[0],/^[ab]0E$/);
    return row.map(x=>x[0]==='a'||x[0]==='b'?(x[0]===row[0][0]?'L':'R')+x.slice(1):x);
}
function visit(driver,d2,trigger,mode){
    const row=[];
    const words=['On'+(trigger?'Trigger':'Collision')+'Enter','On'+(trigger?'Trigger':'Collision')+'Stay',
        'On'+(trigger?'Trigger':'Collision')+'Exit'];
    const hooks=[...words.map(w=>w+(d2?'2D':'')),'OnDisable','OnDestroy'];
    const type=Object.fromEntries(hooks.map((k,i)=>[k,i]));
    const scripts=()=>['First','Next'].map(type=>({type,enabled:true,fields:{}}));
    let observed=false;
    function on(receiver,index){
        const n=receiver.$node,name=n.name+(receiver.$type==='First'?0:1);
        row.push(name+'ESXDF'[index]);
        if(observed||index!==0)return;
        observed=true;
        const target=mode>5?n:s.map[3-n.id];
        const go=target.components.GameObject,other=target.scripts[0];
        const destroy=x=>s.call('Object','Destroy',null,[x]);
        switch(mode>5?mode-5:mode){
            case 1:destroy(go);break;
            case 2:destroy(other);break;
            case 3:s.call('GameObject','SetActive',go,[0]);break;
            case 4:s.call('Behaviour','set_enabled',other,[0]);break;
            case 5:destroy(target.shapes[0].component);break;
        }
        row.push(name+'r');
    }
    const s=open(d2,driver,{types:{First:type,Next:type},nodes:[
        {id:1,name:'a',p:[0,0,0],scripts:scripts(),body:body(d2),shapes:[shape(d2,trigger)]},
        {id:2,name:'b',p:[.9,0,0],scripts:scripts(),shapes:[shape(d2)]}
    ]},hooks.map((_,i)=>(self,[receiver])=>on(receiver,i)));
    try{
        step(s,d2);row.push('/');
        step(s,d2);row.push('/');
        s.tick(.02);row.push('|');
        step(s,d2);
        return row;
    }finally{s.physics.close()}
}
function measures(driver,d2,mode){
    const types={$queries:{Component:true},$contracts:{Component:['Transform','Rigidbody','BoxCollider','Rigidbody2D','BoxCollider2D']}};
    const s=open(d2,driver,{types,nodes:[{id:1,name:'Parent'},{id:2,name:'Body',parent:1,body:body(d2),shapes:[shape(d2)]}]},[]);
    const n=s.map[2],go=n.components.GameObject,b=s.component(n,d2?'Rigidbody2D':'Rigidbody'),c=n.shapes[0].component;
    const alive=x=>!!s.call('Object','op_Implicit',null,[x]);
    const rows=[];
    function observe(phase){
        const active=alive(go)&&s.active(n);
        const enabled=alive(c)&&s.call(d2?'Collider2D':'Collider','get_enabled',c,[]);
        const simulated=alive(b)&&(!d2||s.call('Rigidbody2D','get_simulated',b,[]));
        const hits=d2?s.call('Physics2D','OverlapPointAll',null,[v()]).length:
            s.call('Physics','OverlapSphere',null,[v(),.05]).length;
        const count=alive(go)?s.call('GameObject','GetComponents',go,[],'Component').length:0;
        const attached=alive(b)&&d2?s.call('Rigidbody2D','get_attachedColliderCount',b,[]):-1;
        rows.push([+(d2===false)+'-'+mode,phase,+active,+enabled,+simulated,hits,count,attached].join(' '));
    }
    try{
        observe('init');
        if(mode===4)s.call('GameObject','SetActive',go,[0]);
        else s.call('Object','Destroy',null,[[go,b,c,s.map[1].components.GameObject][mode]]);
        observe('call');step(s,d2);observe('step');s.tick(.02);observe('next');
        return rows;
    }finally{s.physics.close()}
}
for(const [engine,d2,enabled,driver] of solvers){
    test(engine+' | both receivers and their siblings finish in-flight messages across Destroy and SetActive',{skip:!enabled},()=>{
        for(let j=0;j<22;j++){
            const i=d2?j:22+j,mode=j%11,trigger=j<11;
            const [key,...row]=capture[i].split(' ');
            assert.equal(key,Math.floor(i/11)+'-'+mode);
            const actual=visit(driver,d2,trigger,mode);
            assert.deepEqual(compare(actual),compare(row),key+' '+actual.join(' ')+' vs '+row.join(' '));
        }
    });
    test(engine+' | collider availability before Destroy, during simulation and after the frame',{skip:!enabled},()=>{
        for(let mode=0;mode<5;mode++){
            const i=(d2?44:64)+mode*4;
            assert.deepEqual(measures(driver,d2,mode),capture.slice(i,i+4));
        }
    });
    test(engine+' | destroying a fixed joint in the input frame and across a frame boundary',{skip:!enabled},()=>{
        const suffix=d2?'2D':'',constraint='FixedJoint'+suffix,actor='Rigidbody'+suffix;
        for(const line of capture.slice(d2?92:84,d2?100:92)){
            const [dimensions,primed,mode,visible,x]=line.split(' ');
            assert.equal(dimensions,d2?'2':'3');
            const s=open(d2,driver,{joints3D:!d2,joints2D:d2,nodes:[{id:1,body:body(d2)}]},[]);
            try{
                const n=s.map[1],go=n.components.GameObject,b=s.component(n,actor);
                const joint=s.call('GameObject','AddComponent',go,[],constraint);
                if(primed==='True')step(s,d2);
                if(mode!=='keep')s.call('Object',mode==='immediate'?'DestroyImmediate':'Destroy',null,[joint]);
                if(mode==='yield')s.tick(0);
                s.call(actor,'set_linearVelocity',b,[v(1,0,0)]);
                assert.equal(!!s.component(n,constraint),visible==='True',line);
                step(s,d2);
                step(s,d2);
                const p=s.call(actor,'get_position',b,[]).x;
                assert.ok(Math.abs(p-Number(x))<1e-5,line+' measured '+p);
            }finally{s.physics.close()}
        }
    });
}
