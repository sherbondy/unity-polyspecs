// Ground truth from Validation/Runtime/ContactStudy.cs in a Unity 6.7 macOS player.
import {createHash} from 'node:crypto';

import {sceneFactory,polyMath} from '../tools/runtime.mjs';
import {nativePlanar,driverPath} from '../tools/planar-host.mjs';
import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const {v,v2}=polyMath();
const actions=['disable','off','pause','ignore','filter','mode','kinematic','teleport','body','destroy'];
const names=['OnCollisionEnter2D','OnCollisionStay2D','OnCollisionExit2D','OnTriggerEnter2D','OnTriggerStay2D','OnTriggerExit2D'];
const hooks=Object.fromEntries(names.map((name,i)=>[name,i]));
const script=()=>[{type:'Control',fields:{},enabled:true}];
const shape=()=>({d2:true,kind:'BoxCollider2D',center:[0,0,0],size:[1,1,1],enabled:true});
const common={v:1,scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40,
    physicsVersion:67,queries2D:true,types:{Control:hooks}};
const bool=a=>a?'True':'False';

function life(index,native){
    const inside=index%2===1,change=actions[(index>>1)%10],trigger=(index%40)>=20,callbacks=index>=40;
    const mark=[index,+callbacks,+trigger,change,inside?'inside':'outside'].join(' '),x=index*3+10;
    const s=sceneFactory({...common,world2D:{nativeStep:native,simulationMode:2,reuseCollisionCallbacks:true,callbacksOnDisable:callbacks},
        nodes:[{id:1,name:'Floor',p:[x,0,0],shapes:[shape()],scripts:script()},
            {id:2,name:'Move',p:[x,Math.fround(.96),0],body:{d2:true,bodyType:0,mass:1,gravity:0},scripts:script(),
                shapes:[{...shape(),kind:'CircleCollider2D',sphere:true,trigger}]}]
    },names.map((_,i)=>(self,[record,c])=>save('ESXTUV'[i],record.$node.name,i<3?c:null)),native?nativePlanar():{});
    const n=s.map[2],m=n.shapes[0].component,f=s.map[1].shapes[0].component;
    const rb=s.component(n,'Rigidbody2D'),go=s.component(n,'GameObject');
    let phase='build',last=null,changed=false;
    const result=[];
    const note=(key,value)=>result.push(key+' '+mark+' '+value);
    function seen(){
        if(m.$dead)return 'gone';
        const others=[],points=[];
        const live=s.call('Collider2D','IsTouching',m,[f]);
        s.call('Collider2D','GetContacts',m,[others],null,null,3);
        s.call('Collider2D','GetContacts',m,[points],null,null,1);
        return [bool(live),others.length,points.length].join(' ');
    }
    function save(kind,name,c){
        note('Hook',[phase,kind,name,seen(),bool(c===last)].join(' '));
        last=c;
        if(inside&&!changed&&name==='Move'&&phase==='solve'){
            mutate(false);
            if(c)note('Reuse',c.contactCount+' '+c.collider.$node.name);
        }
    }
    function mutate(restore){
        const prev=phase;
        if(!restore){
            changed=true;
            phase='mutate';
            note('Before',seen());
        }
        switch(change){
            case 'disable':s.call('Collider2D','set_enabled',m,[+restore]);break;
            case 'off':s.call('GameObject','SetActive',go,[+restore]);break;
            case 'pause':s.call('Rigidbody2D','set_simulated',rb,[+restore]);break;
            case 'ignore':s.call('Physics2D','IgnoreCollision',null,[m,f,+!restore]);break;
            case 'filter':s.call('Collider2D','set_excludeLayers',m,[restore?0:-1]);break;
            case 'mode':s.call('Collider2D','set_isTrigger',m,[+(trigger===restore)]);break;
            case 'kinematic':s.call('Rigidbody2D','set_bodyType',rb,[+!restore]);break;
            case 'teleport':{
                const p=s.call('Rigidbody2D','get_position',rb,[]);
                s.call('Rigidbody2D','set_position',rb,[v2(x,p.y+(restore?-10:10))]);break;
            }
            case 'body':case 'destroy':if(!inside&&!restore)s.call('Object','DestroyImmediate',null,[change==='body'?rb:m]);break;
        }
        if(!restore)note('After',seen());
        phase=prev;
    }
    try{
        for(const [before,after] of [['solve','after'],['next','next'],['again','end']]){
            phase=before;
            assert.equal(s.physics.simulate(.02),1);
            phase=after;note('Seen',phase+' '+seen());
            if(before==='solve'&&!inside)mutate(false);
            if(before==='next'){phase='restore';mutate(true)}
        }
        assert.equal(s.physics.planar.steps[native?'native':'script'],3);
        return result;
    }finally{s.physics.close()}
}

function probe({index,circle,continuous,threshold,shift,native,speed,changing}){
    const wall={d2:true,kind:'BoxCollider2D',center:[0,0,0],size:[1,1,1],enabled:true};
    const x=(index%200)*3+10;
    const s=sceneFactory({
        ...common,world2D:{nativeStep:native,simulationMode:2,contactThreshold:threshold,reuseCollisionCallbacks:index%2===0},
        nodes:[{id:1,name:'Floor',scripts:script(),p:[x,0,0],shapes:[wall]},
            {id:2,name:'Move',scripts:script(),p:[x,Math.fround(1+Math.fround(shift)),0],body:{d2:true,bodyType:0,mass:1,continuous,gravity:0},
                shapes:[{...wall,kind:circle?'CircleCollider2D':'BoxCollider2D',sphere:circle}]}]
    },names.map((_,i)=>(self,[record,c])=>recordHit(record.$node,'ESX'[i],c)),native?nativePlanar():{});
    const n=s.map[2],m=n.shapes[0].component,f=s.map[1].shapes[0].component;
    const rb=s.component(n,'Rigidbody2D');
    n.body.velocity=v(0,Math.fround(speed));
    const hits=[],states=[],queries=[];
    let last=null,moving=null,step=0;
    function recordHit(node,kind,c){
        const p=c.contactCount?s.call('Collision2D','GetContact',c,[0]):null;
        hits.push([step,kind,node.name,!!c.enabled,c.contactCount,!!p?.enabled,
            p?.separation??0,p?.normalImpulse??0,c===last,c===moving,c.collider.$node.name]);
        last=c;
        if(node===n)moving=c;
    }
    for(;step<3;step++){
        if(changing&&step===1)s.call('Physics2D','set_contactThreshold',null,[Math.fround(.03)]);
        if(changing&&step===2)s.call('Rigidbody2D','set_linearVelocity',rb,[v2(0,-.75)]);
        assert.equal(s.physics.simulate(.02),1);
        const pts=[],others=[],both=[];
        s.call('Collider2D','GetContacts',m,[pts],null,null,1);
        s.call('Collider2D','GetContacts',m,[others],null,null,3);
        s.call('Physics2D','GetContacts',null,[m,f,s.call('ContactFilter2D','get_noFilter',null,[]),both],null,null,1);
        if(pts.length)queries.push([others.length,both.length,!!s.call('Collider2D','IsTouchingLayers',m,[-1]),
            !!s.call('Physics2D','IsTouching',null,[m,f]),!!s.call('Rigidbody2D','IsTouching',rb,[f]),
            !!pts[0].enabled,both.length?!!both[0].enabled:'-']);
        states.push([step,s.call('Rigidbody2D','get_position',rb,[]).y,n.body.velocity.y,pts.length,
            !!s.call('Collider2D','IsTouching',m,[f]),...(pts.length?[pts[0].separation,!!pts[0].enabled]:['-'])]);
    }
    assert.equal(s.physics.planar.steps[native?'native':'script'],3);
    for(const actor of [n,s.map[1]])s.call('GameObject','SetActive',s.component(actor,'GameObject'),[0]);
    s.physics.close();
    return {states,hits,queries};
}

function runSweeps(rows,native){
    const s=sceneFactory({...common,world2D:{nativeStep:native,simulationMode:2,contactThreshold:Math.fround(.03)},nodes:[]},[],native?nativePlanar():{});
    const results=[];
    function make(name,x,y,type,continuous,box,vx,vy){
        const game=s.call('GameObject','.ctor',null,[name]);
        const add=type=>s.call('GameObject','AddComponent',game,[],type);
        const t=s.component(game.$node,'Transform');
        s.call('Transform','set_position',t,[v(x,y,0)]);
        const body=type&&add('Rigidbody2D');
        if(type){
            const set=(name,value)=>s.call('Rigidbody2D','set_'+name,body,[value]);
            set('gravityScale',0);
            if(type!==2)set('bodyType',type===1?1:2);
            set('collisionDetectionMode',+continuous);
            if(type!==3)set('linearVelocity',v2(vx,vy));
        }
        return {game,body,c:add(box?'BoxCollider2D':'CircleCollider2D')};
    }
    try{
        for(const [index,type,box,continuous,bullet,y,lateral,speed,other] of rows){
            const x=3*(index%60)+20;
            const floor=()=>make('Floor',x,0,type,bullet,true,0,Math.fround(other));
            const mover=()=>make('Move',x,Math.fround(y),2,continuous,box,Math.fround(lateral),Math.fround(speed));
            let a,b;
            if(index%2){b=mover();a=floor()}else{a=floor();b=mover()}
            s.call('Physics2D','SyncTransforms',null,[]);
            assert.equal(s.physics.simulate(.02),1);
            results.push([s.call('Rigidbody2D','get_position',b.body,[]).y,s.call('Rigidbody2D','get_linearVelocity',b.body,[]).y,
                !!s.call('Collider2D','IsTouching',b.c,[a.c])]);
            for(const actor of [b,a])s.call('GameObject','SetActive',actor.game,[0]);
        }
        assert.equal(s.physics.planar.steps[native?'native':'script'],rows.length);
        return results;
    }finally{s.physics.close()}
}

function parse(){
    const motion=[],sweeps=[],lifecycle=Array.from({length:80},()=>[]);
    const capture=readFileSync('Validation/Fixtures/contact-study.txt','utf8');
    assert.equal(createHash('sha256').update(capture).digest('hex'),'596d3b1c89539778770a802423c6604756e106901674226df2d3ca10bb41f0de');
    const lines=capture.trim().split(/\r?\n/);
    assert.equal(lines.shift(),'Unity 6000.7.1f1 0.01');
    for(const line of lines){
        const [kind,...fields]=line.split(' ');
        const row=fields.map(x=>x==='True'?true:x==='False'?false:Number.isFinite(+x)?+x:x);
        if(kind==='Motion'){
            const [index,circle,continuous,threshold,shift,speed,changing]=row;
            assert.equal(index,motion.length);
            motion.push({index,circle:!!circle,continuous:!!continuous,threshold,shift,speed,changing,states:[],hits:[],queries:[]});
        }else if(kind==='Sweep'){
            assert.equal(row[0],sweeps.length);sweeps.push(row);
        }else if(kind==='State'||kind==='Hit'||kind==='Query'){
            motion.at(-1)[{Hit:'hits',State:'states',Query:'queries'}[kind]].push(row);
        }else{
            assert(['Before','After','Seen','Hook','Reuse'].includes(kind));
            lifecycle[row[0]].push(line);
        }
    }
    return {motion,sweeps,lifecycle};
}
const {motion,sweeps,lifecycle}=parse();


function match(values,expected,where,continuous){
    assert.equal(values.length,expected.length,where);
    for(let i=0;i<expected.length;i++){
        const target=expected[i],value=values[i],label=where+' field '+i;
        if(typeof target==='number'&&continuous.includes(i))
            assert(typeof value==='number'&&Math.abs(value-target)<1e-6,label+' '+value+' vs '+target);
        else assert.equal(value,target,label);
    }
}

// Compare reuse at the instant of delivery. The same Collision2D is
// recycled across receivers when enabled. Unity can invoke the two
// different objects in either order. Keep each object's timeline exact.
function timeline(hits,index){
    let seen=false;
    const result={Floor:[],Move:[]};
    for(const [j,hit] of hits.entries()){
        const reusable=index%2===0;
        assert.equal(hit[8],reusable&&j>0,'previous reference '+index+' '+j);
        assert.equal(hit[9],reusable&&seen,'moving reference '+index+' '+j);
        if(hit[2]==='Move')seen=true;
        result[hit[2]].push([...hit.slice(0,8),hit[10]]);
    }
    return result;
}

for(const native of [false,true]){
    const engine=native?'native':'script',options={skip:native&&!existsSync(driverPath)};
    test(engine+' | 440 Unity 6.7 cases of contact depth, impulses, queries and callback lifetimes',options,t=>{
        assert.equal(motion.length,440);
        let states=0,queries=0,hits=0,crossOrder=0;
        for(const row of motion){
            const actual=probe({...row,native});
            const check=(left,right,property,continuous)=>{
                const label=row.index+' '+property;
                assert.equal(left.length,right.length,label);
                for(let i=0;i<right.length;i++)match(left[i],right[i],label+' '+i,continuous);
            };
            check(actual.states,row.states,'step',[1,2,5]);
            check(actual.queries,row.queries,'contact query',[]);
            const a=timeline(actual.hits,row.index),b=timeline(row.hits,row.index);
            for(const key of ['Floor','Move'])check(a[key],b[key],key,[6,7]);
            actual.hits.forEach((hit,j)=>{
                assert.equal(hit[0],row.hits[j][0]);
                if(hit[2]!==row.hits[j][2])crossOrder++;
            });
            states+=actual.states.length;
            queries+=actual.queries.length;
            hits+=actual.hits.length;
        }
        assert.deepEqual([states,queries,hits],[1320,1008,2744]);
        t.diagnostic(crossOrder+' of '+hits+' deliveries differ in order between objects');
        assert(crossOrder<=16);
    });
    test(engine+' | 664 Unity 6.7 glancing, separating and approaching sweeps in one world',options,()=>{
        assert.equal(sweeps.length,664);
        const measured=runSweeps(sweeps,native);
        for(const [i,row] of sweeps.entries())match(measured[i],row.slice(9),'sweep '+i,[0,1]);
    });
    test(engine+' | 80 Unity 6.7 reentrant collision and trigger lifecycles with both exit policies',options,()=>{
        let hooks=0;
        for(const [index,expected] of lifecycle.entries()){
            const actual=life(index,native);
            assert.deepEqual(actual,expected,'life '+index);
            hooks+=actual.filter(line=>line.startsWith('Hook ')).length;
        }
        assert.equal(hooks,436);
    });
}
