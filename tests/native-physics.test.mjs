import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyMass} from '../tools/mass-evidence.mjs';
import {available,digest,nativeReport,openDriver} from '../tools/compare-native.mjs';
import {polyMath,play,polyScene} from '../tools/runtime.mjs';

const saved=JSON.parse(readFileSync('Validation/native-physics.json','utf8'));
const withDriver={skip:!available&&'Use Native~/build-physics.py --targets host with --node-include for the native replay'};
function check(report){
    for(const [key,count] of [['rigid',2160],['hinges',2640]]){
        const r=report[key];
        assert.equal(r.samples,count);
        assert.equal(r.steps,120);
        assert.equal(r.checks,key==='rigid'?18:12);
        assert.equal(r.within1mmAnd1deg,count,JSON.stringify(r.firstMiss));
        assert(r.maxPositionErrorMm<=1&&r.maxAngleErrorDegrees<=1);
    }
    assert(report.hinges.maxMotorAngleError<.02);
    assert(report.hinges.maxMotorSpeedError<.01);
    assert(report.hinges.maxForceError<.01);
    assert(report.hinges.maxTorqueError<.01);
    for(const row of Object.values(report.penetration)){
        assert.equal(row.matches,row.samples);
        assert.equal(row.within2mmAnd3deg,row.hits);
    }
    for(const row of Object.values(report.overlaps))assert.equal(row.matches,row.samples);
    for(const [shape,row] of Object.entries(report.sweeps)){
        assert.equal(row.matches,row.samples);
        for(const metric of ['distancesWithin1mm','pointsWithin5mm','normalsWithin3deg','matchingTriangles'])
            assert(row[metric]===row.hits,shape+' '+metric+' '+row[metric]+'/'+row.hits);
    }
}

test('Archived Unity 3D comparisons match the complete exports and reference inputs',()=>{
    for(const key of ['rigid','hinges','surfaces','sweeps'])assert.equal(digest(key),saved.fixtures[key],key);
    check(saved);
});
test('PhysX host replay follows Unity poses, joint limits, cast hits and callbacks',withDriver,()=>{
    check(nativeReport());
});
test('mass properties match Unity for all eight automatic and manual modes',()=>{
    const proof=JSON.parse(readFileSync('Validation/simulator/mass.json'));
    assert(verifyMass(proof)<=1e-5);
    const bytes=Buffer.from(proof.comparison.simulator,'base64');
    bytes.writeFloatLE(.5,16*4*(13*4+3));
    proof.comparison.simulator=bytes.toString('base64');
    assert.throws(()=>verifyMass(proof));
});
test('a kinematic prop retains its current centre until dynamic simulation resumes',withDriver,()=>{
    const s=polyScene({v:1,world3D:{simulationMode:2},nodes:[{id:1,p:[1,.2,0],body:{
        mass:1,gravity:0,kinematic:true,savedCenter:[.36,.15,0],savedInertia:[4,5,6],
        savedInertiaRotation:[0,0,0,1],inertia:[.1666667,.1666667,.1666667]},
        shapes:[{enabled:true,size:[1,1,1],center:[0,0,0]}]}]},[],{},openDriver());
    const body=s.component(s.map[1],'Rigidbody');
    const call=(name,...args)=>s.call('Rigidbody',name,body,args);
    const near=(v,w)=>assert(Math.abs(v-w)<1e-5,v+' vs '+w);
    try{
        call('set_automaticCenterOfMass',false);
        assert(!call('get_automaticCenterOfMass'));
        near(call('get_worldCenterOfMass').x,1);
        call('set_isKinematic',false);
        near(call('get_worldCenterOfMass').x,1.36);
        call('ResetCenterOfMass');
        near(call('get_worldCenterOfMass').x,1);
        call('set_automaticInertiaTensor',false);
        near(call('get_inertiaTensor').y,5);
        call('ResetInertiaTensor');
        near(call('get_inertiaTensor').y,1/6);
        const shape=s.component(s.map[1],'BoxCollider');
        s.call('BoxCollider','set_center',shape,[polyMath().v(.2,0,0)]);
        near(call('get_worldCenterOfMass').x,1.2);
    }finally{s.physics.close()}
});

test('3D state belongs to one scene and survives variable render rates',withDriver,()=>{
    const native=openDriver();
    for(const rate of [15,24,30,60,90,120]){
        const a=play('../Validation/Fixtures/hinges',new Map(),{native});
        const b=play('../Validation/Fixtures/rigid',new Map(),{native});
        try{
            a.tick(1);b.tick(1);
            for(let i=0;i<rate*2;i++){a.tick(1,1/rate);b.tick(1,1/rate)}
            a.tick(rate,1/rate);
            assert.equal(a.script('HingeProbe').breaks,1);
            assert.equal(a.script('HingeProbe').threshold,5);
            assert.equal(a.script('HingeProbe').checks,12);
            assert.equal(a.script('HingeProbe').fuse.$dead,true);
            a.state.physics.world3D.close();
            b.tick(rate,1/rate);
            assert.equal(b.script('RigidProbe').checks,18);
            assert.deepEqual(a.logs,[]);assert.deepEqual(b.logs,[]);
        }finally{
            a.state.physics.world3D.close();b.state.physics.world3D.close();
        }
    }
});
test('Cloned and disabled constraints keep their own settings and release native actors',withDriver,()=>{
    const native=openDriver(),app=play('../Validation/Fixtures/hinges',new Map(),{native});
    const {state:s}=app,{v,q}=polyMath(),joints=s.physics.joints3D;
    try{
        app.tick(10,.02);
        const original=s.find('Motor'),motor=s.component(original,'HingeJoint');
        const copy=s.duplicate(original,[v(0,6,-4),q()]),clone=s.component(copy,'Joint');
        assert.notEqual(clone,motor);
        assert.equal(clone.$joint3D.connectedAnchor.y,6);
        const config=joints.call(clone,'get_motor');
        config.targetVelocity=15;
        assert.equal(joints.call(clone,'get_motor').targetVelocity,90);
        joints.call(clone,'set_motor',config);
        assert.equal(joints.call(motor,'get_motor').targetVelocity,90);
        app.tick(10,.02);
        assert(Math.abs(clone.$joint3D.velocity-15)<.01);
        s.enable(copy,false);app.tick(2,.02);
        assert(!clone.attached);
        s.enable(copy,true);app.tick(2,.02);assert(clone.attached);
        const body=s.component(copy,'Rigidbody'),shape=s.component(copy,'Collider');
        s.call('Object','Destroy',null,[shape]);
        app.tick(2,.02);
        assert(!copy.dead&&shape.$dead&&s.component(copy,'Collider')===null);
        s.call('Object','Destroy',null,[clone]);
        app.tick(2,.02);
        assert(!s.component(copy,'Joint'));
        s.call('Object','Destroy',null,[body]);
        app.tick(2,.02);
        assert(!copy.dead&&body.$dead&&!s.component(copy,'Rigidbody'));
        assert(s.component(original,'Joint')===motor);
    }finally{s.physics.world3D.close()}
});

const moving=(id,extra={},parent=0)=>({id,name:'Body '+id,parent,active:true,p:[0,0,0],q:[0,0,0,1],s:[1,1,1],
    body:{mass:1,gravity:0,initialVelocity:[1,0,0],...extra},
    shapes:[{size:[.1,.1,.1],center:[0,0,0],enabled:true,d2:!!extra.d2}]});
test('Single scene switches detach dead native colliders and retain persistent bodies before the next fixed step',withDriver,()=>{
    const scenes=['Start','Level'].map((name,index)=>({name,index,path:'Assets/'+name+'.unity',scale:100,
        offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40}));
    const nodes=[moving(1),{...moving(2),p:[0,2,0]},{...moving(3),p:[0,-2,0],scene:1}];
    const received=[],driver=openDriver();
    const native={openPhysics3D(){
        const exec=driver.openPhysics3D();
        return (input,output)=>{
            const cmd=new Float32Array(input);
            if(cmd[0]===13||cmd[0]===14)received.push([cmd[0],cmd[1]]);
            return exec(input,output);
        };
    }};
    const s=polyScene({...scenes[0],v:1,world3D:{},nodes,scenes},[],{sceneSliceMs:4},native);
    try{
        s.tick(.02);s.tick(.02);
        const keep=s.map[2],old=s.map[1];
        s.scenes.keep(keep);
        const before=s.world(keep).p.x;
        const load=(index,mode=0)=>{
            s.call('SceneManagement.SceneManager','LoadScene',null,[index,mode]);
            const work=s.scenes.tick();
            assert(work);
            while(!work.next().done){}
        };
        load(1);
        assert.equal(old.dead,true);
        assert.equal(s.map[2],keep);
        assert.equal(s.world(keep).p.x,before);
        assert.deepEqual(received,[[13,1],[14,1]]);
        s.tick(.02);s.tick(.02);
        assert(s.world(keep).p.x>before,'persistent body still moving');
        assert.deepEqual(received,[[13,1],[14,1]],'no second removal');
        load(0,1);
        assert.equal(received.length,2,'additive loads keep both levels');
        s.tick(.02);
        load(1);
        assert.equal(s.map[2],keep);
        assert.equal(received.filter(([c])=>c===14).length,4);
        assert(!received.some(([cmd,id])=>cmd===14&&id===2));
        s.tick(.02);
        assert.equal(s.exceptionCount,0);
    }finally{s.physics.close()}
});

function interpolation(d2,native){
    const seen=[];
    const s=polyScene({v:1,dt:.02,world3D:native?{}:null,world2D:d2?{}:null,nodes:[moving(1,{d2,interpolation:1})]},[],
        {sync:state=>seen.push(state.world(state.map[1]).p.x)},native);
    const n=s.map[1],b=s.component(n,d2?'Rigidbody2D':'Rigidbody'),near=(x,y)=>assert(Math.abs(x-y)<1e-5,x+' vs '+y);
    try{
        s.tick(.005);near(seen.at(-1),.005);near(s.world(n).p.x,.02);
        s.tick(.01);near(seen.at(-1),.015);near(s.world(n).p.x,.02);
        s.tick(.01);near(seen.at(-1),.025);near(s.world(n).p.x,.04);
        s.call(b.$type,'set_interpolation',b,[2]);
        s.tick(.02);near(seen.at(-1),.065);near(s.world(n).p.x,.06);
        assert.throws(()=>s.physics.present(.01,()=>{throw Error('interrupted render')}),/interrupted/);
        near(s.world(n).p.x,.06);
        s.move(n,{x:4,y:1,z:0});s.tick(.001);near(seen.at(-1),4);
        s.call(b.$type,'set_interpolation',b,[0]);s.tick(.02);
        near(seen.at(-1),s.world(n).p.x);assert.equal(s.physics.smooth.size,0);
    }finally{s.physics.world3D?.close()}
}
test('Interpolation and extrapolation affect presentation only, including Box2D',()=>{
    interpolation(false,null);interpolation(true,null);
});
test('PhysX interpolation leaves authoritative poses intact',withDriver,()=>interpolation(false,openDriver()));
test('Parent and child rigidbodies consume a world-space step in hierarchy order',withDriver,()=>{
    const parent=moving(2),child=moving(1,{initialVelocity:[-1,0,0]},2);
    child.p=[0,1,0];
    for(const nodes of [[parent,child],[child,parent]]){
        const s=polyScene({v:1,dt:.02,world3D:{},nodes},[],{},openDriver());
        try{
            s.tick(.001);
            for(let i=0;i<9;i++)s.tick(.02);
            assert(Math.abs(s.world(s.map[2]).p.x-.2)<1e-6);
            assert(Math.abs(s.world(s.map[1]).p.x+.2)<1e-6);
        }finally{s.physics.world3D.close()}
    }
});

test('Unity additive clock and interpolation agree at Update for Transform and Rigidbody separately',withDriver,()=>{
    const rows=JSON.parse(readFileSync('Validation/physics-clock.json','utf8')).data;
    assert.equal(rows.length,14);
    const nodes=[0,1,2].map((interpolation,i)=>({
        ...moving(i+1,{interpolation,initialAngular:[0,1,0],angularDrag:.05}),p:[0,0,i*2]
    }));
    const s=polyScene({v:1,dt:.02,world3D:{},nodes},[],{},openDriver());
    try{
        const c=s.time;
        c.loadedAt=c.time=c.unscaledTime=rows[0].seconds-1/60;
        c.fixedTime=c.fixedUnscaledTime=rows[0].fixedSeconds;
        for(const r of rows){
            s.tick(1/60);
            assert(Math.abs(c.fixedTime-r.fixedSeconds)<1e-6);
            assert.equal(r.values.length,12);
            const actual=[];
            for(let i=1;i<=3;i++){
                for(const [name,axis] of [['position','x'],['rotation','y']]){
                    for(const type of ['Rigidbody','Transform']){
                        const comp=s.component(s.map[i],type);
                        actual.push(s.call(type,'get_'+name,comp,[])[axis]);
                    }
                }
            }
            for(const [i,a] of actual.entries())
                assert(Math.abs(a-r.values[i])<2e-6,`${r.frame}/${i}  ${a} vs ${r.values[i]}`);
        }
        const n=s.map[2];
        s.call('Transform','set_localPosition',s.component(n,'Transform'),[polyMath().v(5,6,7)]);
        assert.equal(s.world(n).p.y,6);
        assert.equal(s.unityWorld(n).p.y,6);
    }finally{s.physics.world3D.close()}
});

test('3D ray index refits after edits, preserving every ordered hit, layer and trigger',withDriver,()=>{
    const {v}=polyMath();
    let state=31,contacts=0;
    function next(){state=1664525*state+1013904223>>>0;return state/4294967296}
    const nodes=Array.from({length:448},(_,i)=>{
        const h=i===1?0:i;
        return {id:i+1,p:[(h%16-8)*2,(Math.floor(h/16)%7-3)*2,Math.floor(h/112)*2],
            layer:h%5===1?3:0,shapes:[{enabled:true,size:[1,1,1],center:[0,0,0],
                sphere:h%5===3,trigger:h%9===5}]};
    });
    const s=polyScene({v:1,world3D:{simulationMode:2},nodes},[],{},openDriver());
    try{
        function check(origin,direction,max=Infinity,mask=-1,trigger=0){
            const args=[{origin,direction},max,mask,trigger,false,-Infinity,Infinity];
            const compact=hits=>hits.map(hit=>[hit.collider.$node.id,hit.distance,hit.point,hit.normal]);
            const expected=compact(s.physics.cast(...args,s.physics.all(false,mask)));
            const actual=compact(s.physics.cast(...args));
            assert.deepEqual(actual,expected);
            contacts+=expected.length;
            return Array.from(actual,hit=>hit[0]);
        }
        const forward=v(0,0,1),near=v(-16,-6,-9);
        assert.deepEqual(check(near,forward).slice(0,2),[1,2]);
        const col=s.component(s.map[1],'BoxCollider');
        s.call('BoxCollider','set_center',col,[v(50,0,0)]);
        assert.equal(check(near,forward)[0],2);
        assert.deepEqual(check(v(34,-6,-9),forward),[1]);
        s.call('BoxCollider','set_enabled',col,[false]);
        assert.deepEqual(check(v(34,-6,-9),forward),[]);
        s.call('BoxCollider','set_enabled',col,[true]);
        s.call('BoxCollider','set_size',col,[v(1,3,2)]);
        assert.deepEqual(check(v(34,-4.55,-9),forward,8),[1]);
        for(let i=0;i<132;i++){
            const id=3+Math.floor(next()*446);
            const dest=v(32*next()-16,12*next()-6,6*next());
            s.call('Transform','set_position',s.component(s.map[id],'Transform'),[dest]);
            const x=32*next()-16,y=12*next()-6;
            const target=i%3===0?forward:v(dest.x-x,dest.y-y,dest.z+8);
            check(v(x,y,-8),target,i%4===0?10:Infinity,[-1,1,-5,9,-9][i%5],i%3);
        }
        s.physics.destroy(col);
        assert.deepEqual(check(v(34,-6,-9),forward),[]);
        assert(contacts>100);
    }finally{s.physics.close()}
});

test('compiled ray batches end at a nested unclassified call, exception and phase boundary',withDriver,()=>{
    const {v}=polyMath();
    const nodes=Array.from({length:144},(_,i)=>({id:i+1,p:[i*2,0,0],
        shapes:[{enabled:true,size:[1,1,1],center:[0,0,0]}]}));
    nodes.push({id:145,scripts:[{type:'Look',enabled:true,fields:{}}]});
    const hit=(s,x)=>s.physics.raycast({origin:v(x,0,-2),direction:v(0,0,1)})?.collider.$node.id;
    let visits=0;
    const methods=[
        s=>{
            assert(s.spatialRead);
            const a=visits;
            for(let i=0;i<40;i++)assert.equal(hit(s,i*2),i+1);
            assert.equal(visits-a,144);
            assert.throws(()=>s.run(1,[]),/nested/);
            assert.equal(hit(s,0),undefined);
            assert.equal(hit(s,-5),1);
            assert.equal(visits-a,288);
        },
        s=>{
            assert(!s.spatialRead);
            s.call('Transform','set_position',s.component(s.map[1],'Transform'),[v(-5,0,0)]);
            throw Error('nested');
        },
        s=>assert.equal(hit(s,-5),1)
    ];
    const s=polyScene({v:1,types:{Look:{Update:0,LateUpdate:2}},spatialReads:[0,2],
        world3D:{simulationMode:2,autoSyncTransforms:true},nodes},methods,{},openDriver());
    try{
        const world=s.physicsWorld;
        s.physicsWorld=n=>{visits++;return world(n)};
        s.tick(1/60);
        assert(!s.spatialRead);
        s.move(s.map[1],v());
        assert.equal(hit(s,0),1);
        s.tick(1/60);
        assert(!s.spatialRead);
    }finally{s.physics.close()}
});

test('spatial batches match full native sweeps and overlaps for mixed layers, triggers and moving probes',withDriver,()=>{
    const {v,q,add}=polyMath();
    let state=115;
    function next(){state=1664525*state+1013904223>>>0;return state/4294967296}
    const nodes=Array.from({length:448},(_,i)=>{
        const k=i===1?0:i,angle=.6*next();
        return {id:i+1,p:[(k%16-8)*2,(Math.floor(k/16)%7-3)*2,Math.floor(k/112)*2],
            q:[0,Math.sin(angle),0,Math.cos(angle)],layer:k%5===1?3:0,
            shapes:[{enabled:true,size:[1,1.5,1],center:[0,0,0],
                capsule:k%5===4?1:undefined,sphere:k%5===3,trigger:k%9===5}]};
    });
    const s=polyScene({v:1,world3D:{simulationMode:2},queriesHitTriggers:false,nodes},[],{},openDriver());
    const p=s.physics,w=p.sweeps,compact=hits=>hits.map(hit=>[hit.collider.$node.id,hit.distance,hit.point,hit.normal]);
    const ids=hits=>hits.map(c=>c.$node.id);
    try{
        s.spatialRead=true;
        const index=p.indexed(1);
        assert(index.tree);
        let overlaps=0,sweeps=0;
        for(let i=0;i<132;i++){
            const mask=[1,-1,-5,9,8,-9,0][i%7],trigger=i%3;
            const edge=i%13===0;
            const pos=edge?v(-16,-6,-1):v(32*next()-16,12*next()-6,10*next()-2);
            const max=i%4===0?Infinity:10*next(),d=i%5===0?v(0,0,1):v(next()-.5,next()-.5,next());
            const a=add(pos,v(-.35,.4,.1)),b=add(pos,v(.35,-.4,-.1)),half=v(.75,1,1.5);
            const r=edge?.5:1.1*next(),angle=2.5*next(),rot=q(Math.sin(angle),0,0,Math.cos(angle));
            const kind=Math.floor(i/3)%3;
            const shape=kind===0?w.capsule(pos,pos,r):kind===1?w.capsule(a,b,r):w.box(pos,half,rot);
            const full=p.all(false,mask),args=[shape,d,max,mask,trigger,!!(i%2)];
            const expected=compact(w.cast(...args,full));
            assert.deepEqual(compact(w.cast(...args)),expected);
            sweeps+=expected.length;
            const contacts=full.filter(h=>(!h.source.trigger||trigger===2)&&p.spatial(h.n).overlap(shape,h));
            const actual=kind===0?p.overlap(pos,r,mask,trigger):kind===1?p.overlapCapsule(a,b,r,mask,trigger):
                p.overlap(pos,half,mask,trigger,false,-Infinity,Infinity,rot);
            assert.deepEqual(ids(actual),contacts.map(h=>h.n.id));
            overlaps+=contacts.length;
            assert.equal(p.indexed(mask)===index,true);
        }
        assert(sweeps>30&&overlaps>15);
    }finally{s.spatialRead=false;p.endRead();p.close()}
});

test('spatial batches refit compound bodies and respect pending poses and transform synchronization',withDriver,()=>{
    const {v}=polyMath();
    for(const autoSyncTransforms of [true,false]){
        const box=(id,x,z=0,parent=0)=>({id,parent,p:[x,0,z],shapes:[{enabled:true,size:[1,1,1],center:[0,0,0]}]});
        const nodes=[moving(1),box(2,2,0,1),box(3,1,0,2),box(4,-8,4),box(5,-7,5),
            box(6,3,3),box(7,12),box(8,1,0,7),moving(9,{kinematic:true}),
            ...Array.from({length:150},(_,i)=>box(10+i,22+i))];
        const s=polyScene({v:1,world3D:{simulationMode:2,autoSyncTransforms},nodes},[],{},openDriver());
        const p=s.physics,at=x=>Array.from(p.overlap(v(x),.01),c=>c.$node.id);
        const sweep=()=>Array.from(p.sweeps.body(s.map[1],v(0,0,1),7,2),h=>h.collider.$node.id);
        try{
            s.spatialRead=true;
            assert.deepEqual(sweep(),[6]);
            assert.deepEqual(at(2),[2]);
            const index=p.indexed();
            assert(index.tree);
            s.call('Rigidbody','MovePosition',s.component(s.map[1],'Rigidbody'),[v(-10)]);
            assert.deepEqual(at(2),[]);
            assert.deepEqual(at(-8),[2]);
            assert.deepEqual(at(-7),[3]);
            assert.deepEqual(sweep(),[4,5]);
            s.call('Rigidbody','MovePosition',s.component(s.map[9],'Rigidbody'),[v(-12)]);
            assert.deepEqual(at(0),[9]);
            assert.deepEqual(at(-12),[]);
            s.move(s.map[7],v(-22));
            assert.deepEqual(at(-21),autoSyncTransforms?[8]:[]);
            assert.deepEqual(at(13),autoSyncTransforms?[]:[8]);
            assert.equal(p.indexed()===index,true);
            p.endRead();s.spatialRead=false;
            p.sync(false);
            assert.deepEqual(at(-21),[8]);
            assert.deepEqual(at(13),[]);
        }finally{p.close()}
    }
});

test('Ray and volume pruning retain parallel faces, endpoint ties and edited ancestors',withDriver,()=>{
    const {v}=polyMath();
    const nodes=Array.from({length:392},(_,i)=>({id:i+1,parent:500,
        p:[i%14-6,(i/14|0)%7-3,Math.floor(i/98)*4],
        shapes:[{enabled:true,size:[.5,.5,.5],center:[0,0,0]}]}));
    nodes.push({id:500,p:[10000,0,0]});
    const s=polyScene({v:1,world3D:{simulationMode:2,autoSyncTransforms:true},nodes},[],{},openDriver());
    try{
        const all=s.physics.indexed(-1);
        assert.ok(all.tree);
        const zero=v(),mid=v(10000,0,0);
        const identity=b=>b.n.id;
        const test=(index,o,d,limit,h)=>{
            const set=s.physics.subset(index,o,d,limit,h);
            assert.deepEqual(set.map(identity),set.map(identity).slice().sort((a,b)=>a-b));
            // Reference the full swept segment, independently of the tree
            // and the candidate set chosen by each broad-phase call.
            const expected=index.list.filter(b=>{
                let lo=0,hi=limit;
                for(const k of ['x','y','z']){
                    const a=b.min[k]-(h?.[k]||0),z=b.max[k]+(h?.[k]||0);
                    if(!d[k]){if(o[k]<a||o[k]>z)return false;continue}
                    const enter=(a-o[k])/d[k],exit=(z-o[k])/d[k];
                    lo=Math.max(lo,Math.min(enter,exit));hi=Math.min(hi,Math.max(enter,exit));
                }
                return lo<=hi;
            });
            assert.ok(expected.length);
            assert.ok(expected.every(b=>set.includes(b)));
            assert.ok(set.length<index.list.length/4);
        };
        test(all,mid,zero,0,v(1,1,1));
        test(all,v(10000.25,.25,-1),v(0,-0,1),.75);
        test(all,v(10000,-.5,13),v(-0,0,-1),Infinity,v(0,.25,0));
        test(all,v(9993,0,4),v(1,0,-0),14);
        test(all,v(10000,8,8),v(0,-1,0),12);
        test(all,v(10000,-8,8),v(0,1,0),12);
        s.map[500].p.x=-10000;s.map[500].s.z=2;
        const next=s.physics.indexed(-1);
        test(next,v(-9992,1,24),v(-1,0,0),14);
        assert.equal(s.physicsWorld(s.map[1]).p.x,-10006);
    }finally{s.physics.close()}
});

test('A static shape republish follows edits to layers, material values, offsets and contact flags',withDriver,()=>{
    const driver=openDriver(),packets=[];
    const native={openPhysics3D(){
        const stream=driver.openPhysics3D();
        return (input,output)=>{
            const data=new Float32Array(input);
            if(data[0]===12)packets.push(data.slice());
            return stream(input,output);
        };
    }};
    const s=polyScene({v:1,dt:.02,world3D:{simulationMode:2},matrix:Array(32).fill(-1),nodes:[
        {id:1,p:[0,-2,0],shapes:[{enabled:true,size:[8,1,8],center:[0,0,0]}]},
        {id:2,p:[0,3,0],body:{gravity:false,kinematic:true}}
    ]},[],{},native);
    try{
        const n=s.map[1],collider=s.component(n,'BoxCollider');
        const set=(property,value)=>s.call('Collider','set_'+property,collider,[value]);
        const step=()=>s.physics.simulate3D(.02);
        step();
        assert.equal(packets.length,1);
        step();assert.equal(packets.length,1);
        set('includeLayers',0x84214202|0);set('excludeLayers',0x81fdba98|0);
        set('layerOverridePriority',43);set('contactOffset',.031);
        n.shapes[0].material3D={staticFriction:.375,dynamicFriction:.25,bounciness:.125};
        s.doc.matrix[0]=0xfffebab0|0;
        step();assert.equal(packets.length,2);
        assert.deepEqual([...packets.at(-1).slice(5,17)],
            [0xbab0,0xfffe,0,0x4202,0x8421,0xba98,0x81fd,43,Math.fround(.031),.375,.25,.125]);
        n.shapes[0].material3D.bounciness=.875;
        step();assert.equal(packets.length,3);
        assert.equal(packets.at(-1)[16],.875);
        set('isTrigger',1);
        step();assert.equal(packets.length,4);assert.equal(packets.at(-1)[3],1);
        set('isTrigger',0);n.layer=7;
        step();assert.equal(packets.length,5);assert.equal(packets.at(-1)[4],7);
        step();assert.equal(packets.length,5);
    }finally{s.physics.close()}
});

test('Repeated tree refits retain shared branches, changed membership and full-scan fallback for invalid bounds',withDriver,()=>{
    const {v}=polyMath();
    const nodes=Array.from({length:384},(_,i)=>({id:i+1,p:[i*2,0,0],
        shapes:[{enabled:true,size:[1,1,1],center:[0,0,0]}]}));
    const s=polyScene({v:1,world3D:{simulationMode:2,autoSyncTransforms:true},nodes},[],{},openDriver());
    const p=s.physics;
    try{
        const initial=p.indexed();
        assert(initial.tree);
        const root=initial.tree.root;
        for(let j=0;j<6;j++){
            const active=[2,3,4,5,6,201,247,381,384];
            for(const id of active)s.map[id].p.x=(j%2?-1:1)*(id*4+1000+j);
            const index=p.indexed();
            assert.equal(index.tree.root,root);
            for(const id of active){
                const origin=v(s.map[id].p.x,0,0);
                const ids=Array.from(p.subset(index,origin,v(),0),b=>b.n.id);
                assert(ids.includes(id));
                assert.deepEqual(Array.from(p.overlap(origin,.01),x=>x.$node.id),[id]);
            }
            assert.equal(p.indexed().tree,initial.tree);
        }
        const size=s.map[201].shapes[0].size;
        size.x=Infinity;
        s.map[2].p.x=-3500;
        assert.equal(p.indexed().tree,null);
        size.x=1;
        const restored=p.indexed();
        assert(restored.tree);
        assert.deepEqual(Array.from(p.overlap(v(-3500,0,0),.01),x=>x.$node.id),[2]);
        s.map[5].shapes[0].enabled=false;
        assert.equal(p.indexed().list.length,383);
        s.map[6].shapes[0].enabled=false;
        s.map[5].shapes[0].enabled=true;
        const next=p.indexed();
        assert.equal(next.tree.slots.get(s.map[5].shapes[0]),4);
        assert(!next.tree.slots.has(s.map[6].shapes[0]));
    }finally{p.close()}
});

test('animation callbacks reuse a cast after a world turn and refit children before the next query',withDriver,()=>{
    const {v,q}=polyMath();
    const nodes=Array.from({length:144},(_,i)=>({id:i+1,p:[i*3+12,0,0],
        shapes:[{enabled:true,size:[.5,.5,.5],center:[0,0,0]}]}));
    nodes[0].parent=145;
    nodes[0].p=[2,0,0];
    nodes.push({id:145,scripts:[{type:'Turn',enabled:true,fields:{}}]});
    const hit=(s,x)=>s.physics.raycast({origin:v(x,0,-4),direction:v(0,0,1)})?.collider.$node.id;
    let visits=0,calls=0;
    const methods=[s=>{
        calls++;
        assert.equal(s.spatialRead,true);
        const t=s.component(s.map[145],'Transform');
        assert.equal(hit(s,2),1);
        s.call('Transform','set_rotation',t,[q(0,1,0,0)]);
        assert.equal(hit(s,2),undefined);
        assert.equal(hit(s,-2),1);
        s.call('Transform','set_position',t,[v(5,0,0)]);
        assert.equal(hit(s,3),1);
        assert.equal(hit(s,-2),undefined);
        assert(visits>=146&&visits<160,visits);
    }];
    const s=polyScene({v:1,types:{Turn:{OnAnimatorMove:0}},spatialReads:[0],
        world3D:{simulationMode:2,autoSyncTransforms:true},nodes},methods,{},openDriver());
    try{
        const world=s.physicsWorld;
        s.physicsWorld=n=>{visits++;return world(n)};
        s.hook(s.map[145],'OnAnimatorMove');
        assert.equal(calls,1);
        assert.equal(s.exceptionCount,0);
        assert(!s.spatialRead);
        s.map[145].p.x=7;
        assert.equal(hit(s,5),1);
        assert.equal(hit(s,3),undefined);
    }finally{s.physics.close()}
});

function immediate(){
    const {v,q}=polyMath();
    const s=polyScene({v:1,world3D:{required:true},buffers:true,immediatePhysics:true,nodes:[
        {id:1,name:'Box',p:[3,0,0],s:[2,1,1],shapes:[{kind:'BoxCollider',size:[1,3,2],center:[0,0,0],enabled:true}]},
        {id:2,name:'Cap',p:[0,3,0],shapes:[{kind:'CapsuleCollider',capsule:1,size:[1,3,1],center:[0,0,0],enabled:true}]}
    ]},[],{},openDriver());
    const low='LowLevelPhysics.',t=x=>low+x,box=t('BoxGeometry'),holder=t('GeometryHolder'),sphere=t('SphereGeometry'),cap=t('CapsuleGeometry'),
        tr=t('ImmediateTransform'),pt=t('ImmediateContact'),physics=t('ImmediatePhysics'),
        b=s.buffers,arr='Unity.Collections.NativeArray`1',
        ctor=(n,...args)=>s.call(n,'.ctor',null,args),
        hold=x=>s.call(holder,'Create',null,[x],x.$type),
        pose=(x=0,y=0,z=0)=>({...s.zero(tr),Position:v(x,y,z),Rotation:q()}),
        shape=i=>s.map[i].shapes[0].component,
        get=i=>s.call('Collider','get_GeometryHolder',shape(i),[]),
        alloc=(key,n)=>b.make(arr,n,3,s.zero(key),64),
        slice=(src,i,n)=>b.call(arr,'GetSubArray',src,[i,n]),
        read=x=>b.call(arr,'AsReadOnly',x,[]),
        fill=(src,make)=>{for(let i=0;i<b.count(src);++i)b.put(src,i,make(i));return src},
        simulate=(a,c,p,q,n,output,counts,skin=.01)=>s.call(physics,'GenerateContacts',null,[read(a),read(c),read(p),read(q),n,output,counts,skin]);
    return {v,s,b,box,sphere,cap,holder,tr,pt,alloc,fill,slice,read,simulate,get,shape,ctor,pose,hold};
}

test('Geometry snapshots keep world scale but do not follow a later resize',withDriver,()=>{
    const {v,s,box,sphere,cap,holder,get,shape,ctor,hold}=immediate();
    try{
        const held=get(1);
        assert.equal(s.call(holder,'get_Type',held,[]),3);
        s.call('BoxCollider','set_size',shape(1),[v(4,4,4)]);
        const halves=()=>s.call(holder,'As',held,[],box).HalfExtents;
        assert.deepEqual(halves(),v(1,1.5,1));
        const first=halves();first.x=12;
        assert.equal(halves().x,1);
        assert.deepEqual(s.call('Collider','GetGeometry',shape(1),[],box).HalfExtents,v(4,2,2));
        const capsule=s.call('Collider','GetGeometry',shape(2),[],cap);
        assert.equal(capsule.Radius,.5);
        assert.equal(capsule.HalfLength,1);
        assert.throws(()=>s.call('Collider','GetGeometry',shape(1),[],cap),/shape/);
        assert.throws(()=>s.call(holder,'As',held,[],sphere),/shape/);
        const data=ctor(cap,.3,1.75),h=hold(data);
        s.call(cap,'set_Radius',data,[2]);
        assert.equal(s.call(holder,'As',h,[],cap).Radius,.3);
        assert.equal(s.call(cap,'get_Radius',data,[]),2);
        assert.equal(s.call(cap,'get_GeometryType',data,[]),2);
    }finally{s.physics.close()}
});

test('Immediate contacts preserve pair boundaries, world poses and untouched buffer tails across packets',withDriver,()=>{
    const {v,s,b,box,sphere,cap,holder,tr,pt,alloc,fill,slice,simulate,ctor,pose,hold}=immediate();
    try{
        const count=99;
        const ball=hold(ctor(sphere,.5)),crate=hold(ctor(box,v(1,1,1))),pole=hold(ctor(cap,.5,1));
        const set=(type,fn)=>fill(alloc(type,count),i=>fn(i%5));
        const a=set(holder,i=>i===2?crate:i===4?pole:ball);
        const c=set(holder,i=>i===2?crate:ball);
        const p=set(tr,()=>pose());
        const q=set(tr,i=>[pose(.75),pose(3),pose(0,1.75),pose(-1.005),pose(1.75)][i]);
        const contacts=fill(alloc(pt,2*count+3),()=>({...s.zero(pt),Separation:41}));
        const counts=fill(alloc('System.Int32',count+5),()=>-1);
        const length=simulate(a,c,p,q,count,slice(contacts,1,2*count),slice(counts,2,count));
        let offset=0;
        for(let i=0;i<count;++i){
            const mode=i%5,n=[1,0,4,1,1][mode];
            assert.equal(b.get(counts,i+2),n);
            for(let k=0;k<n;++k){
                const contact=b.get(contacts,1+offset++);
                const wanted=mode===2?v(0,-1):mode===3?v(1):v(-1);
                assert(Math.abs(contact.Separation-(mode===3 ? .005 : -.25))<1e-6);
                for(const key of ['x','y','z'])assert(Math.abs(contact.Normal[key]-wanted[key])<1e-6);
                if(mode===0)assert.equal(contact.Point.x,.25);
            }
        }
        assert.equal(length,offset);
        assert.equal(b.get(contacts,0).Separation,41);
        assert.equal(b.get(contacts,length+1).Separation,41);
        for(const i of [0,1,count+2,count+4])assert.equal(b.get(counts,i),-1);
        assert.equal(simulate(a,c,p,q,0,contacts,counts),0);
        const lone=alloc(pt,1);
        assert.throws(()=>simulate(a,c,p,q,3,lone,counts),/small/);
        assert.throws(()=>simulate(a,c,p,q,-1,contacts,counts),/count/);
        assert.throws(()=>simulate(a,c,p,q,count+1,contacts,counts),/geometry/);
        assert.throws(()=>simulate(a,c,p,q,count,contacts,slice(counts,0,count-1)),/count/);
        assert.throws(()=>simulate(a,c,p,q,count,contacts,counts,-.01),/distance/);
        assert.equal(simulate(a,c,p,q,4,contacts,counts,.001),5);
        assert.equal(b.get(counts,3),0);
        b.dispose(q);
        assert.throws(()=>simulate(a,c,p,q,count,contacts,counts),/disposed/);
    }finally{s.physics.close()}
});

function contactScene(ccd=0){
    const scene={index:0,name:'Main',path:'Assets/Main.unity',scale:100,offset:[0,0,0],rotation:[0,0,0,1],origin:[0,0,-1],dt:.02,aspect:1.5,fov:40};
    const block=(xyz=[0,0,0],extra={})=>({kind:'BoxCollider',size:[1,1,1],center:xyz,enabled:true,...extra});
    const s=polyScene({...scene,v:1,scenes:[scene],world3D:{simulationMode:2},gravity:[0,-9.81,0],entityBits:64,buffers:true,
        contactEvents:{headerSize:96,modifySize:128,motion:true},scenePhysics:true,nodes:[
            {id:1,name:'Ground',p:[0,-.5,0],shapes:[block([0,0,0],{size:[18,1,18],provides:true})]},
            {id:2,name:'Cart',p:[0,.51,0],body:{mass:2,gravity:1,ccd},shapes:[block([-1,0,0]),block([1,0,0])]},
            {id:3,name:'Sensor',p:[0,.5,0],shapes:[block([0,0,0],{size:[6,.5,3],trigger:true,provides:true})]}
        ].map(n=>({...n,scene:0}))},[],{},openDriver());
    const physics=(name,...args)=>s.call('Physics',name,null,args),body=s.component(s.map[2],'Rigidbody'),floor=s.map[1].shapes[0].component;
    const prop=(x,name,...args)=>s.call(s.get(x).$type,name,x,args);
    const watch=fn=>{const delegate={$nativeDelegate:fn};physics('add_ContactEvent',delegate);return ()=>physics('remove_ContactEvent',delegate)};
    const step=()=>s.physics.simulate3D(.02);
    return {s,b:s.buffers,prop,body,floor,watch,step};
}

test('ContactEvent groups compound shapes by actor and preserves per-point impulses and velocities through separation',withDriver,()=>{
    const {v}=polyMath(),{s,b,prop,body,floor,watch,step}=contactScene();
    const events=[];
    try{
        const stop=watch((world,rows)=>events.push({world,rows}));
        for(let i=0;i<6;i++){
            if(i===5)s.call('Rigidbody','set_position',body,[v(0,7,0)]);
            step();
            assert.equal(events.length,i+1);
            const {world,rows}=events[i];
            assert.equal(s.call('PhysicsScene','IsValid',world,[]),1);
            assert.equal(world.index,0);assert.equal(b.count(rows),1);
            const header=b.get(rows,0);
            assert.equal(prop(header,'get_pairCount'),2);
            assert.equal(prop(header,'get_body'),body);assert.equal(prop(header,'get_otherBody'),null);
            assert.equal(prop(header,'get_BodyInstanceID'),s.identity(body));
            assert.deepEqual(prop(header,'get_bodyEntityId'),s.entityId(body));
            assert.deepEqual(prop(header,'get_otherBodyAngularVelocity'),v());
            assert.equal(prop(header,'get_otherBodyEntityId').m_rawData,0);
            if(i===1)assert.ok(prop(header,'get_bodyLinearVelocity').y<-.18);
            const contacted=new Set();
            for(let j=0;j<2;j++){
                const pair=prop(header,'GetContactPair',j);
                contacted.add(prop(pair,'get_collider'));
                assert.equal(prop(pair,'get_otherCollider'),floor);
                assert.deepEqual(prop(pair,'get_otherColliderEntityId'),s.entityId(floor));
                assert.equal(prop(pair,'get_otherColliderInstanceID'),s.identity(floor));
                assert.equal(prop(pair,'get_isCollisionEnter'),+(i===0));
                assert.equal(prop(pair,'get_isCollisionStay'),+(i>0&&i<5));
                assert.equal(prop(pair,'get_isCollisionExit'),+(i===5));
                const count=prop(pair,'get_contactCount');
                assert.equal(count,i===5?0:4);
                let total=0;
                for(let k=0;k<count;k++){
                    const point=prop(pair,'GetContactPoint',k);
                    assert.ok(prop(point,'get_normal').y>.99);
                    assert.ok(Math.abs(prop(point,'get_position').x)>.45);
                    assert.ok(Math.abs(prop(point,'get_separation'))<.025);
                    assert.equal(prop(pair,'GetContactPointFaceIndex',k),0xffffffff);
                    total+=prop(point,'get_impulse').y;
                }
                assert.equal(total,prop(pair,'get_impulseSum').y);
                if(i>0&&i<5)assert.ok(total>0);
            }
            assert.deepEqual(contacted,new Set(s.map[2].shapes.map(shape=>shape.component)));
        }
        step();assert.equal(events.length,6);stop();
    }finally{s.physics.close()}
});

test('Published headers are read-only and expire at the next Run. Copies of points survive the step and shutdown',withDriver,()=>{
    const {s,b,prop,watch,step}=contactScene();
    const events=[],stage=mask=>s.physics.simulate3D(.02,0,mask);
    const alloc=n=>b.make('Unity.Collections.NativeArray`1',n,3,s.zero('ContactPairPoint'),40);
    const points=alloc(6),short=alloc(2);
    let sample,held;
    try{
        const stop=watch((world,rows)=>events.push(rows));
        stage(1);stage(2);assert.equal(events.length,0);
        stage(4);assert.equal(events.length,1);
        const rows=events[0],h=b.get(rows,0),pair=prop(h,'GetContactPair',0);
        assert.throws(()=>prop(h,'GetContactPair',2),/contact index/);
        assert.throws(()=>prop(pair,'GetContactPoint',-1),/contact index/);
        assert.throws(()=>b.put(rows,0,h),/read-only/);
        assert.throws(()=>prop(pair,'CopyToNativeArray',short),/fit/);
        const sub=b.call(points.$type,'GetSubArray',points,[1,4]);
        prop(pair,'CopyToNativeArray',sub);
        assert.deepEqual({...b.get(points,0)},{...b.get(short,0)});
        assert.deepEqual({...b.get(points,5)},{...b.get(short,0)});
        held=b.get(points,1);
        sample=prop(prop(pair,'GetContactPoint',0),'get_position');
        assert.deepEqual(prop(held,'get_position'),sample);
        stage(1);assert.equal(prop(b.get(rows,0),'get_pairCount'),2);
        stage(2);assert.throws(()=>b.get(rows,0),/disposed/);
        assert.throws(()=>prop(pair,'get_contactCount'),/simulated/);
        assert.throws(()=>prop(h,'GetContactPair',0),/simulated/);
        assert.equal(events.length,1);stage(4);assert.equal(events.length,2);
        stop();step();assert.equal(events.length,2);
        watch((world,rows)=>events.push(rows));step();assert.equal(events.length,3);
    }finally{s.physics.close()}
    assert.throws(()=>b.get(events[2],0),/disposed/);
    assert.deepEqual(prop(held,'get_position'),sample);
    assert.deepEqual(prop(b.get(points,1),'get_position'),sample);
});

test('Only requested contacts arrive and changes to subscriptions take effect on the following publication',withDriver,()=>{
    const {s,b,prop,floor,watch,step}=contactScene();
    try{
        const hits=[];
        const first=watch((scene,rows)=>{
            hits.push(['first',prop(b.get(rows,0),'get_pairCount')]);
            first();watch(()=>hits.push(['last']));
        });
        const second=watch(()=>hits.push(['second']));
        s.call('Collider','set_providesContacts',floor,[0]);
        step();assert.equal(hits.length,0);
        const shape=s.map[2].shapes[0].component;
        s.call('Collider','set_providesContacts',shape,[1]);step();
        assert.deepEqual(hits,[['first',1],['second']]);
        step();assert.deepEqual(hits.slice(2),[['second'],['last']]);
        second();step();assert.deepEqual(hits.slice(4),[['last']]);
        s.call('Collider','set_providesContacts',shape,[0]);step();
        assert.equal(hits.length,5);
    }finally{s.physics.close()}
});

test('Contact frames belong to the publishing scene and a released world cannot invalidate other scenes',withDriver,()=>{
    const {v,q}=polyMath(),{s,b,prop,watch,step}=contactScene();
    try{
        const manager=(name,...args)=>s.call('SceneManagement.SceneManager',name,null,args);
        const views=[];
        watch((scene,rows)=>views.push([scene,rows]));
        step();
        const other=manager('CreateScene','Forecast',{localPhysicsMode:2});
        const world=s.call('PhysicsSceneExtensions','GetPhysicsScene',null,[other]);
        manager('SetActiveScene',other);
        const tile=s.duplicate(s.map[1],[v(0,-.5,0),q()]);
        const cart=s.duplicate(s.map[2],[v(0,.499,0),q()]);
        const advance=()=>s.call('PhysicsScene','Simulate',world,[.02]);
        advance();
        assert.equal(views.length,2);
        const [[primary,one],[local,two]]=views;
        assert.equal(primary.domain,0);
        assert.equal(local.domain,world.domain);
        assert.equal(prop(local,'Equals',world),1);
        assert.equal(prop(b.get(two,0),'get_body').$node,cart);
        assert.equal(prop(prop(b.get(two,0),'GetContactPair',0),'get_otherCollider').$node,tile);
        assert.equal(prop(b.get(one,0),'get_body').$node,s.map[2]);
        step();
        assert.throws(()=>b.get(one,0),/disposed/);
        assert.equal(prop(b.get(two,0),'get_pairCount'),2);
        manager('UnloadSceneAsync',other);
        s.tick(.02);s.tick(.02);
        assert.throws(()=>b.get(two,0),/disposed/);
        assert.equal(prop(local,'IsValid'),0);
        assert.equal(prop(b.get(views[2][1],0),'get_pairCount'),2);
    }finally{s.physics.close()}
});

test('Immediate mesh contacts and world events preserve orientation and authored face IDs after cooking and BVH sorting',withDriver,()=>{
    const {v,q}=polyMath();
    const s=polyScene({v:1,dt:.02,world3D:{simulationMode:2},gravity:[0,-9.81,0],entityBits:64,buffers:true,
        contactEvents:{headerSize:96,modifySize:128},scenePhysics:true,immediatePhysics:true,cooking:true,mutableMeshes:[],collisionMeshes:[],nodes:[
            {id:1,name:'Road',shapes:[{kind:'MeshCollider',empty:true,size:[0,0,0],enabled:true,provides:true,modify:true}]},
            {id:2,name:'Ball',p:[0,.495,0],body:{mass:1,gravity:1},shapes:[{kind:'SphereCollider',sphere:true,center:[0,0,0],size:[1,1,1],enabled:true}]}
        ]},[],{},openDriver());
    try{
        const road=s.map[1].shapes[0].component;
        const strip=s.meshes.create('Road surface');
        const xOrder=[10,-5,9,-2,7,0,4,-3,8,-7,11,2,3,-4,-1,6,5,1,-6,-8];
        const vertices=[],indices=[];
        for(const i of xOrder){
            const x=i*3,n=vertices.length;
            vertices.push(v(x-1,0,-1),v(x,0,1),v(x+1,0,-1));
            indices.push(n,n+1,n+2);
        }
        s.call('Mesh','set_vertices',strip,[vertices]);
        s.call('Mesh','set_triangles',strip,[indices]);
        s.call('MeshCollider','set_sharedMesh',road,[strip]);
        const step=()=>s.physics.simulate3D(.02);
        const prop=(x,name,...args)=>s.call(s.get(x).$type,name,x,args);
        const events=[];
        s.call('Physics','add_ContactEvent',null,[{$nativeDelegate:(scene,rows)=>events.push(rows)}]);
        const body=s.component(s.map[2],'Rigidbody');
        const ns='LowLevelPhysics.',b=s.buffers,arr='Unity.Collections.NativeArray`1';
        const make=(t,n=1)=>b.make(arr,n,3,s.zero(ns+t),64);
        const input=(t,x)=>{const a=make(t);b.put(a,0,x);return b.call(arr,'AsReadOnly',a,[])};
        const pose=(x=0,y=0)=>input('ImmediateTransform',{...s.zero(ns+'ImmediateTransform'),Position:v(x,y,0),Rotation:q()});
        const shape=c=>input('GeometryHolder',s.call('Collider','get_GeometryHolder',c,[]));
        const a=shape(s.map[2].shapes[0].component),m=shape(road);
        const contacts=make('ImmediateContact',8),counts=b.make(arr,1,3,0,4);
        const go=(x,y,flip=false)=>s.call(ns+'ImmediatePhysics','GenerateContacts',null,[
            ...(flip?[m,a,pose(),pose(x,y)]:[a,m,pose(x,y),pose()]),
            1,contacts,counts,.01
        ]);
        for(const flip of [true,false]){
            assert.equal(go(1.3,.49,flip),0);assert.equal(b.get(counts,0),0);
            for(const x of [0,15,-9,21]){
                assert.equal(go(x,.49,flip),1);
                const point=b.get(contacts,0);
                assert.equal(point.Normal.y,flip?-1:1);
                assert.equal(point.Point.x,x);
                assert.ok(Math.abs(point.Separation+.01)<1e-6);
            }
        }
        assert.equal(events.length,0);
        const edited=[];
        s.call('Physics','add_ContactModifyEvent',null,[{$nativeDelegate:(scene,rows)=>{
            for(let j=0;j<b.count(rows);j++){
                const pair=b.get(rows,j);
                for(let k=0;k<prop(pair,'get_contactCount');k++)edited.push(prop(pair,'GetFaceIndex',k));
            }
        }}]);
        for(const [i,tile] of [0,-5,10,6].entries()){
            s.call('Rigidbody','set_position',body,[v(3*tile,.495,0)]);step();
            assert.equal(events.length,i+1);
            const faces=[];
            for(let j=0;j<b.count(events[i]);j++){
                const h=b.get(events[i],j);
                for(let k=0;k<prop(h,'get_pairCount');k++){
                    const pair=prop(h,'GetContactPair',k);
                    if(prop(pair,'get_contactCount'))faces.push(prop(pair,'GetContactPointFaceIndex',0));
                }
            }
            assert.deepEqual(faces,[xOrder.indexOf(tile)]);
            assert.equal(edited.length,i+1);
            assert.equal(edited[i],xOrder.indexOf(tile));
        }
    }finally{s.physics.close()}
});

function contactEdits(ccd=0){
    const {v}=polyMath();
    const scene=contactScene(ccd);
    const {s,body}=scene;
    const physics=(name,...args)=>s.call('Physics',name,null,args);
    const edit=(fn,pass='')=>{const delegate={$nativeDelegate:fn};physics('add_ContactModifyEvent'+pass,delegate);return ()=>physics('remove_ContactModifyEvent'+pass,delegate)};
    const change=(c,flag=true)=>s.call('Collider','set_hasModifiableContacts',c,[+flag]);
    const drive=y=>s.call('Rigidbody','set_linearVelocity',body,[v(0,y,0)]);
    const velocity=()=>s.call('Rigidbody','get_linearVelocity',body,[]);
    const position=()=>s.call('Rigidbody','get_position',body,[]);
    return {...scene,change,edit,drive,position,velocity};
}

test('Modifying a contact changes the current native solver step, including CCD',withDriver,()=>{
    const {v}=polyMath();
    function speed(mode,ccd=0){
        const {s,b,body,edit,prop,step,drive,change,floor,velocity,position}=contactEdits(ccd);
        try{
            change(floor,mode!=='off');
            drive(ccd?-180:-5);
            s.call('Rigidbody','set_position',body,[v(0,ccd?2:.499,0)]);
            const calls=[];
            for(const pass of ['','CCD']){
                edit((scene,rows)=>{
                    for(let i=0;i<rows.size;++i){
                        const x=b.get(rows,i);
                        if(mode==='scale'){
                            const h=prop(x,'get_massProperties');
                            h.inverseMassScale=.01;
                            prop(x,'set_massProperties',h);
                        }
                        const normals=[];
                        for(let j=0;j<x.contactCount;++j){
                            normals.push(prop(x,'GetNormal',j).y);
                            if(mode==='cancel')prop(x,'IgnoreContact',j);
                            if(mode==='limit')prop(x,'SetMaxImpulse',j,.1);
                            if(mode==='bounce')prop(x,'SetBounciness',j,.92);
                            if(mode==='conveyor'||mode==='slip')prop(x,'SetTargetVelocity',j,v(.4,0,0));
                            if(mode==='slip'){prop(x,'SetStaticFriction',j,0);prop(x,'SetDynamicFriction',j,0)}
                            if(mode==='slope')prop(x,'SetNormal',j,v(.8,.6,0));
                        }
                        calls.push({pass,normals});
                    }
                },pass);
            }
            step();
            assert.equal(!!calls.length,mode!=='off');
            for(const {pass,normals} of calls){
                assert.equal(pass,ccd?'CCD':'');
                assert(normals.every(y=>ccd?y<-.99:y>.99));
            }
            return {p:position(),v:velocity()};
        }finally{s.physics.close()}
    }
    assert.ok(Math.abs(speed('off').v.y)<.03);
    assert.ok(Math.abs(speed('observe').v.y)<.03);
    assert.ok(speed('cancel').v.y<-5);
    assert.ok(Math.abs(speed('limit').v.y+4.7962)<.001);
    assert.ok(speed('bounce').v.y>4.5);
    assert.ok(Math.abs(speed('conveyor').v.x-.4)<.02);
    assert.ok(Math.abs(speed('slip').v.x)<.001);
    assert.ok(speed('scale').v.y<-3);
    assert.ok(speed('slope').v.x>.2);
    assert.ok(speed('observe',1).p.y>.49);
    assert.ok(speed('cancel',1).p.y<-1);
});

test('Contact edits share one manifold across subscribers, expire on return and follow runtime shape flags',withDriver,()=>{
    const {v}=polyMath();
    const {s,b,body,floor,edit,prop,step,drive,change}=contactEdits();
    try{
        const shape=s.map[2].shapes[0].component;
        change(shape);
        assert.equal(s.call('Collider','get_hasModifiableContacts',shape,[]),1);
        assert.equal(s.call('Collider','get_hasModifiableContacts',floor,[]),0);
        drive(-2);
        let old,first;
        const stop=edit((scene,rows)=>{
            old=rows;first=b.get(rows,0);
            const mass=prop(first,'get_massProperties');
            mass.otherInverseInertiaScale=.25;
            prop(first,'set_massProperties',mass);
            mass.otherInverseInertiaScale=1;
            const pt=prop(first,'GetPoint',0);
            prop(first,'SetPoint',0,v(pt.x,.003,pt.z));
            prop(first,'SetSeparation',0,-.045);
            prop(first,'SetTargetVelocity',0,v(.1,.2,.3));
            prop(first,'SetStaticFriction',0,.75);
            prop(first,'SetDynamicFriction',0,.375);
            prop(first,'SetBounciness',0,.125);
            prop(first,'IgnoreContact',1);
        });
        const seen=[];
        const done=edit((scene,rows)=>{
            const x=b.get(rows,0);
            const failed=[];
            for(const call of [()=>prop(x,'GetPoint',-1),()=>prop(x,'SetBounciness',0,2),
                ()=>prop(x,'SetTargetVelocity',0,v(1,Infinity,3)),()=>prop(x,'SetNormal',0,v())]){
                try{call()}catch(e){failed.push(e.$type)}
            }
            seen.push([scene.index,b.count(rows),prop(x,'get_contactCount'),
                prop(x,'get_colliderEntityId').m_rawData,prop(x,'get_bodyInstanceID'),prop(x,'get_otherColliderInstanceID'),
                prop(x,'get_otherBodyEntityId').m_rawData,
                prop(x,'get_bodyVelocity').y,prop(x,'get_bodyAngularVelocity').x,
                prop(x,'get_otherBodyVelocity').x,prop(x,'get_otherBodyAngularVelocity').x,
                prop(x,'get_massProperties').otherInverseInertiaScale,prop(x,'GetPoint',0).y,
                prop(x,'GetSeparation',0),prop(x,'GetTargetVelocity',0).y,
                prop(x,'GetStaticFriction',0),prop(x,'GetDynamicFriction',0),prop(x,'GetBounciness',0),
                prop(x,'GetFaceIndex',0),prop(x,'GetMaxImpulse',1),failed.length]);
        });
        step();
        assert.deepEqual(seen,[[0,1,4,s.identity(shape),s.identity(body),s.identity(floor),0,
            -2,0,0,0,.25,Math.fround(.003),Math.fround(-.045),Math.fround(.2),.75,.375,.125,0xffffffff,0,4]]);
        assert.throws(()=>prop(first,'GetPoint',0),/ended/);
        assert.throws(()=>b.get(old,0),/disposed/);
        change(shape,false);
        step();assert.equal(seen.length,1);
        stop();done();
        change(floor);
        step();assert.equal(seen.length,1);
    }finally{s.physics.close()}
});

test('Both message recipients see the pre-solver velocities, compound shape and body that belong to their side',withDriver,()=>{
    const {v}=polyMath(),{s,body,floor,prop,drive,step}=contactEdits();
    const events=[];
    try{
        s.hook=(n,name,args)=>{
            if(!name.startsWith('OnCollision'))return;
            const x=args[0],get=k=>prop(x,'get_'+k);
            events.push({n,name,source:get('thisCollider'),target:get('collider'),
                own:get('thisBody'),opposite:get('body'),rb:get('thisRigidbody'),
                self:get('thisGameObject'),transform:get('thisTransform'),
                linear:get('thisLinearVelocity'),other:get('linearVelocity'),
                angular:get('thisAngularVelocity'),spin:get('angularVelocity'),
                relative:get('relativeVelocity')});
        };
        drive(-3);
        s.call('Rigidbody','set_angularVelocity',body,[v(0,0,.4)]);
        step();step();
        assert.equal(events.length,8);
        const shapes=new Set();
        for(let i=0;i<events.length;i+=2){
            const x=events[i],y=events[i+1];
            assert.equal(x.name,i<4?'OnCollisionEnter':'OnCollisionStay');
            assert.equal(y.name,x.name);
            assert.equal(x.own,body);assert.equal(x.rb,body);
            assert.equal(x.self.$node,x.n);assert.equal(x.transform.$node,x.n);
            assert.equal(y.self.$node,y.n);assert.equal(y.transform.$node,y.n);
            assert.equal(y.opposite,body);assert.equal(x.opposite,null);
            assert.equal(y.own,null);assert.equal(y.rb,null);
            assert.equal(x.target,floor);assert.equal(x.source,y.target);
            assert.equal(y.source,floor);shapes.add(x.source);
            assert.deepEqual(x.other,v());assert.deepEqual(y.linear,v());
            assert.deepEqual(x.linear,y.other);assert.deepEqual(x.angular,y.spin);
            assert.equal(x.other.y-x.linear.y,x.relative.y);
            assert.equal(x.relative.y,-y.relative.y);
            if(i<4){assert.equal(x.linear.y,-3);assert.equal(x.angular.z,Math.fround(.4))}
        }
        assert.equal(shapes.size,2);
    }finally{s.physics.close()}
});

test('ReleaseLastSimulationStepBuffers frees views without resetting solver state or disabled trigger stay policy',withDriver,()=>{
    const {s,b,prop,watch,step}=contactScene();
    const scene=s.call('Physics','get_defaultPhysicsScene',null,[]);
    const rows=[],messages=[];
    try{
        s.physics.spatialSettings.generateOnTriggerStayEvents=false;
        assert.equal(s.call('Physics','get_generateOnTriggerStayEvents',null,[]),0);
        s.hook=(n,name)=>messages.push(name);
        watch((world,batch)=>rows.push(batch));
        step();assert.ok(messages.includes('OnTriggerEnter'));
        assert.ok(!messages.includes('OnTriggerStay'));
        assert.ok(messages.includes('OnCollisionEnter'));
        prop(scene,'ReleaseLastSimulationStepBuffers');
        assert.throws(()=>b.get(rows[0],0),/disposed/);
        messages.length=0;
        step();
        assert.equal(rows.length,2);
        assert.equal(prop(prop(b.get(rows[1],0),'GetContactPair',0),'get_isCollisionStay'),1);
        assert.ok(messages.includes('OnCollisionStay'));
        assert.ok(!messages.includes('OnCollisionEnter'));
        assert.ok(!messages.includes('OnTriggerStay'));
    }finally{s.physics.close()}
});

test('Continuous contacts expose incoming velocity to both messages and the grouped header',withDriver,()=>{
    const {v}=polyMath(),{s,b,body,watch,prop,drive,step}=contactEdits(1);
    const impacts=[],headers=[];
    try{
        watch((scene,rows)=>{
            for(let i=0;i<rows.size;++i){
                const pair=b.get(rows,i);
                headers.push([pair.body,pair.otherBody,pair.bodyLinearVelocity,pair.otherBodyLinearVelocity,
                    pair.bodyAngularVelocity,pair.otherBodyAngularVelocity]);
            }
        });
        s.hook=(n,name,args)=>{
            if(name!=='OnCollisionEnter')return;
            const get=k=>prop(args[0],'get_'+k);
            impacts.push([get('thisBody'),get('body'),get('thisLinearVelocity'),get('linearVelocity'),
                get('thisAngularVelocity'),get('angularVelocity'),get('relativeVelocity')]);
        };
        s.call('Rigidbody','set_position',body,[v(0,2,0)]);
        drive(-180);
        s.call('Rigidbody','set_angularVelocity',body,[v(0,.25,0)]);
        step();
        assert.ok(impacts.length>=2);
        assert.equal(headers.length,1);
        assert.ok(impacts.some(x=>x[0]===body)&&impacts.some(x=>x[1]===body));
        for(const [a,d,va,vd,wa,wd,rel] of headers.concat(impacts)){
            assert.equal(a||d,body);
            assert.equal((a?va:vd).y,-180);
            assert.equal((a?wa:wd).y,.25);
            assert.deepEqual(a?vd:va,v());
            assert.deepEqual(a?wd:wa,v());
            if(rel)assert.equal(rel.y,vd.y-va.y);
        }
    }finally{s.physics.close()}
});

test('BakeMesh caches only matching geometry, mesh versions and flags before or after an upload',withDriver,()=>{
    const {v}=polyMath();
    const s=polyScene({v:1,dt:.02,world3D:{simulationMode:2},gravity:[0,-9.81,0],entityBits:64,buffers:true,
        contactEvents:{headerSize:96},scenePhysics:true,immediatePhysics:true,resourceIndex:true,cooking:true,mutableMeshes:[],collisionMeshes:[],nodes:[
            {id:1,name:'Road',shapes:[{kind:'MeshCollider',empty:true,size:[0,0,0],enabled:true,provides:true}]},
            {id:2,name:'Ball',p:[0,.495,0],body:{mass:1,gravity:1},shapes:[{kind:'SphereCollider',sphere:true,center:[0,0,0],size:[1,1,1],enabled:true}]}
        ]},[],{},openDriver());
    try{
        const road=s.map[1].shapes[0].component;
        const strip=s.meshes.create('Road surface');
        const xOrder=[10,-5,9,-2,7,0,4,-3,8,-7,11,2,3,-4,-1,6,5,1,-6,-8];
        const vertices=[],indices=[];
        for(const i of xOrder){
            const x=i*3,n=vertices.length;
            vertices.push(v(x-1,0,-1),v(x,0,1),v(x+1,0,-1));
            indices.push(n,n+1,n+2);
        }
        s.call('Mesh','set_vertices',strip,[vertices]);
        s.call('Mesh','set_triangles',strip,[indices]);
        s.call('Mesh','set_uv',strip,[vertices.map(()=>polyMath().v2(.25,.5))]);

        const step=()=>s.physics.simulate3D(.02);
        const bake=(mesh,c=0,flags=30)=>s.call('Physics','BakeMesh',null,[mesh,c,flags]);
        const set=(key,x)=>s.call('MeshCollider','set_'+key,road,[x]);
        const get=key=>s.call('MeshCollider','get_'+key,road,[]);
        const entity=s.entityId(strip);
        const prepared=new Map(),sample=()=>s.physics.castCollider(road,{origin:v(0,3,0),direction:v(0,-1,0)},8);
        assert.equal(get('cookingOptions'),30);
        for(let mask=0;mask<=30;mask+=2){
            bake(entity,0,mask);
            set('cookingOptions',mask);set('sharedMesh',strip);step();
            assert.equal(get('cookingOptions'),mask);
            assert.equal(sample().triangleIndex,xOrder.indexOf(0));
            assert.ok(road.shape.cooked.prepared);
            prepared.set(mask,road.shape.cooked);
            set('sharedMesh',null);step();
        }
        assert.equal(new Set(prepared.values()).size,16);
        const first=prepared.get(30);
        bake(s.identity(strip));set('sharedMesh',strip);
        assert.equal(road.shape.cooked,first);
        s.call('Mesh','set_vertices',strip,[vertices.map(p=>v(p.x,p.y+1,p.z))]);
        assert.equal(first.prepared,false);
        assert.equal(sample().point.y,0);
        bake(entity);set('sharedMesh',strip);
        assert.notEqual(road.shape.cooked,first);
        assert.equal(sample().point.y,1);
        const fresh=road.shape.cooked;
        const kept=sample(),uv=(hit,key)=>s.call('RaycastHit','get_'+key,hit,[]);
        assert.deepEqual(uv(kept,'textureCoord'),polyMath().v2(.25,.5));
        set('sharedMesh',null);
        s.call('Mesh','UploadMeshData',strip,[1]);
        set('sharedMesh',strip);
        assert.equal(road.shape.cooked,fresh);
        assert.equal(sample().point.y,1);
        for(const hit of [kept,sample()]){
            assert.equal(hit.triangleIndex,xOrder.indexOf(0));
            for(const key of ['textureCoord','textureCoord2','lightmapCoord'])
                assert.deepEqual(uv(hit,key),polyMath().v2());
        }
        assert.throws(()=>set('cookingOptions',2),/readable/);
        assert.equal(get('cookingOptions'),30);
        assert.equal(road.shape.cooked,fresh);
        set('sharedMesh',null);
        s.meshes.destroy(strip);
        assert.equal(fresh.prepared,false);
        bake(entity); // A retired handle cannot cook an unrelated mesh.
    }finally{s.physics.close()}
});

test('Convex and triangle baking retain independent local-space geometry when colliders use different scales',withDriver,()=>{
    const {v}=polyMath();
    const item={kind:'MeshCollider',empty:true,enabled:true,size:[0,0,0]};
    const s=polyScene({v:1,world3D:{simulationMode:2},entityBits:64,resourceIndex:true,
        cooking:true,mutableMeshes:[],collisionMeshes:[],nodes:[
            {id:1,name:'Original',shapes:[{...item}]},
            {id:2,name:'Clone',s:[2,2,2],p:[10,0,0],shapes:[{...item}]}
        ]},[],{},openDriver());
    try{
        const m=s.meshes.create('Tetrahedron');
        s.call('Mesh','set_vertices',m,[[v(-1,0,-1),v(1,0,-1),v(0,0,1),v(0,2,0)]]);
        s.call('Mesh','set_triangles',m,[[0,1,2,0,3,1,1,3,2,0,2,3]]);
        const a=s.map[1].shapes[0].component,b=s.map[2].shapes[0].component;
        for(const convex of [0,1])s.call('Physics','BakeMesh',null,[s.entityId(m),convex]);
        s.call('Mesh','UploadMeshData',m,[1]);
        for(const c of [a,b])s.call('MeshCollider','set_sharedMesh',c,[m]);
        assert.equal(a.shape.cooked,b.shape.cooked);
        s.call('MeshCollider','set_convex',b,[1]);
        assert.notEqual(a.shape.cooked,b.shape.cooked);
        assert.equal(a.shape.cooked.convex,false);assert.equal(b.shape.cooked.convex,true);
        const hit=(c,x)=>s.physics.castCollider(c,{origin:v(x,5,0),direction:v(0,-1,0)},10);
        assert.ok(Math.abs(hit(a,.05).point.y-1.8)<.001);
        assert.ok(Math.abs(hit(b,10.1).point.y-3.6)<.01);
        s.call('MeshCollider','set_convex',b,[0]);
        assert.equal(a.shape.cooked,b.shape.cooked);
    }finally{s.physics.close()}
});

test('Manual joint orientation survives disable and re-enable while an automatic frame uses the newly enabled rest pose',withDriver,()=>{
    const {q}=polyMath();
    const root=M=>[0,Math.sin(M*Math.PI/360),0,Math.cos(M*Math.PI/360)],s=polyScene({v:1,dt:.02,world3D:{simulationMode:2},gravity:[0,0,0],joints3D:true,physicsVersion:67,nodes:[
        {id:1,name:'Support',body:{mass:3,gravity:0,kinematic:true},q:root(30)},
        {id:2,name:'Boom',body:{mass:1,gravity:0},q:root(70),joints3D:[{kind:'FixedJoint',connectedBody:{$id:1,kind:'Rigidbody'}}]}
    ]},[],{},openDriver());
    const boom=s.map[2],joint=s.component(boom,'FixedJoint'),support=s.component(s.map[1],'Rigidbody'),item=s.component(boom,'GameObject');
    const set=(key,x)=>s.call('Joint','set_'+key,joint,[x]),get=key=>s.call('Joint','get_'+key,joint,[]);
    const active=x=>s.call('GameObject','SetActive',item,[x]),step=(n=1)=>{for(let i=0;i<n;++i)s.physics.simulate3D(.02)};
    const yaw=t=>2*Math.atan2(t.y,t.w)*180/Math.PI,rot=()=>yaw(s.world(boom).q),zero=()=>yaw(get('connectedOrientation'));
    try{
        const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,a+' and '+b);
        assert.equal(get('connectedBody'),support);
        assert.equal(get('autoConfigureConnectedOrientation'),1);
        near(zero(),40);
        set('connectedOrientation',q(...root(120)));
        near(zero(),40);
        step(3);near(rot(),70);
        set('autoConfigureConnectedOrientation',0);
        set('connectedOrientation',q(...root(-15)));
        step(35);
        near(rot(),15);near(zero(),-15);
        active(0);s.turn(boom,q(...root(80)));active(1);
        near(zero(),-15);step(32);near(rot(),15);
        set('autoConfigureConnectedOrientation',1);
        active(0);s.turn(boom,q(...root(55)));active(1);
        near(zero(),25);step(4);near(rot(),55);
        set('connectedBody',null);
        near(zero(),55);
        set('autoConfigureConnectedOrientation',0);
        set('connectedOrientation',q(...root(-30)));
        step(35);near(rot(),-30);
    }finally{s.physics.close()}
});

test('native character motion matches step, wall, slide and landing, including a flush starting foot',withDriver,async()=>{
    const {loadExample}=await import('../tools/runtime.mjs');
    const trace=JSON.parse(readFileSync('Validation/Fixtures/capsules/reference.json'));
    const source=loadExample('../Validation/Fixtures/capsules');
    source.doc.world3D={characterMotion:true};
    const app=play(null,new Map(),{native:openDriver()},source);
    const {len,sub,vec}=polyMath(),trial=app.script('CapsuleProbe');
    try{
        for(const row of trace){
            app.tick();
            assert.equal(trial.body.collisionFlags,row.flags);
            assert.equal(!!app.state.call('CharacterController','get_isGrounded',trial.body,[]),row.isGrounded);
            assert.ok(len(sub(trial.$node.p,vec(row.p)))<.000002);
        }
        assert.equal(trial.count,trace.length);
        assert.equal(trial.lastSurface,'Floor');
        assert.equal(trial.grounded,4);
        assert.equal(trial.walls,1);
        assert.equal(trial.hits,5);
    }finally{app.state.physics.close()}
});

test('native sweeps filter before clipping and report each pass even when another controller moves in a hit callback',withDriver,()=>{
    const {v}=polyMath();
    const avatar=()=>({kind:'CharacterController',center:[0,.9,0],capsule:1,size:[.5,1.8,.5],skinWidth:.01,stepOffset:.3});
    const s=polyScene({v:1,characters:true,physicsVersion:67,world3D:{characterMotion:true,simulationMode:2},nodes:[
        {id:1,p:[0,.01,0],shapes:[avatar()]},
        {id:2,p:[0,-.5,0],shapes:[{size:[20,1,20]}]},
        {id:3,p:[2.1,1,0],shapes:[{size:[.2,4,14]}]},
        {id:4,p:[.6,1,0],shapes:[{size:[.1,4,14],trigger:true}]},
        {id:5,p:[1.2,1,0],shapes:[{size:[.1,4,14]}]},
        {id:6,p:[0,1.5,4],shapes:[avatar()]}
    ]},[],{},openDriver());
    const walk=(id,by)=>s.call('CharacterController','Move',s.map[id].character,[by]);
    try{
        s.tick(1/30);
        const first=s.map[1],second=s.map[6];
        s.physics.ignore(first.character.shape,s.map[5].shapes[0],true);
        const recorded=[];
        s.hook=(n,name,args)=>{
            if(name!=='OnControllerColliderHit')return;
            const hit=args[0];
            assert.equal(hit.controller,n.character);
            assert.equal(hit.collider.$node,hit.gameObject.$node);
            assert.equal(hit.collider.$node,hit.transform.$node);
            assert.equal(hit.rigidbody,null);
            recorded.push([n.id,hit.collider.$node.id,hit.moveDirection,hit.moveLength]);
            if(n===first&&recorded.length===1)assert.equal(walk(6,v(0,-2,0)),4);
        };
        assert.equal(walk(1,v(3,-.03,.5)),5);
        assert.deepEqual(recorded.map(r=>r.slice(0,2)),[[1,3],[6,2],[1,2]]);
        assert.ok(Math.abs(recorded[0][3]-Math.hypot(3,.5))<.00001);
        assert.ok(Math.abs(recorded[2][3]-.33)<.00001);
        assert.equal(recorded[2][2].y,-1);
        assert.ok(Math.abs(first.p.x-1.74)<.0002);
        assert.ok(Math.abs(first.p.z-.5)<.0002);
        assert.ok(Math.abs(second.p.y-.01)<.00001);
        s.physics.ignore(first.character.shape,s.map[5].shapes[0],false);
        walk(1,v(-1.5,0,0));
        assert.deepEqual(recorded.slice(3).map(r=>r[1]),[5,2]);
        assert.ok(Math.abs(first.p.x-1.51)<.0002);
    }finally{s.physics.close()}
});

test('ControllerColliderHit exposes the impacted child while retaining its parent Rigidbody',withDriver,()=>{
    const {v}=polyMath();
    for(const characterMotion of [false,true]){
        const s=polyScene({v:1,characters:true,physicsVersion:67,world3D:{characterMotion,simulationMode:2},nodes:[
            {id:1,p:[0,0,0],shapes:[{kind:'CharacterController',center:[0,.9,0],capsule:1,
                size:[.5,1.8,.5],skinWidth:.01,stepOffset:.3}]},
            {id:2,p:[2,0,0],body:{mass:3,kinematic:true,gravity:0}},
            {id:3,parent:2,p:[.1,1,0],shapes:[{kind:'BoxCollider',size:[.2,4,14]}]}
        ]},[],{},openDriver());
        try{
            s.tick(1/30);
            const rows=[];
            s.hook=(n,name,args)=>{
                if(name!=='OnControllerColliderHit')return;
                const hit=args[0];
                rows.push([hit.gameObject.$node.id,hit.transform.$node.id,hit.collider.$node.id,hit.rigidbody?.$node.id]);
            };
            assert.equal(s.call('CharacterController','Move',s.map[1].character,[v(3,0,0)]),1);
            assert.deepEqual(rows,[[3,3,3,2]]);
        }finally{s.physics.close()}
    }
});

test('A planar teleport sets the interpolation origin while a queued move travels from that pose',()=>{
    const seen=[],{v2}=polyMath();
    const s=polyScene({v:1,dt:.02,world2D:{},nodes:[
        moving(1,{d2:true,interpolation:1,kinematic:true,bodyType:1,initialVelocity:[0,0,0]})
    ]},[],{sync:state=>seen.push(state.world(state.map[1]).p.x)});
    const n=s.map[1],b=s.component(n,'Rigidbody2D');
    const call=(name,...args)=>s.call(b.$type,name,b,args);
    try{
        call('set_position',v2(5,0));
        s.tick(.005);
        assert.equal(seen.at(-1),5);
        call('set_position',v2(7,0));
        call('MovePosition',v2(7.4,0));
        s.tick(.02);
        assert(Math.abs(seen.at(-1)-7.1)<1e-5,seen.at(-1));
        assert(Math.abs(call('get_position').x-7.4)<1e-5);
    }finally{s.physics.close()}
});

test('Sleep, constraints and body type changes affect the 2D velocity and force APIs before the next step',()=>{
    const {v2}=polyMath();
    const s=polyScene({v:1,dt:.02,world2D:{},nodes:[moving(1,{d2:true,com:[.25,0],bodyType:0})]},[]);
    const b=s.component(s.map[1],'Rigidbody2D');
    const call=(name,...args)=>s.call(b.$type,name,b,args);
    try{
        call('AddForce',v2(12,6));call('AddTorque',2);
        assert.equal(call('get_totalForce').x,12);assert.equal(call('get_totalTorque'),2);
        call('Sleep');
        assert.equal(call('get_totalForce').x,0);assert.equal(call('get_totalTorque'),0);
        call('WakeUp');
        call('set_linearVelocity',v2(3,4));call('set_angularVelocity',90);
        call('set_constraints',5);
        assert.equal(call('get_linearVelocity').x,0);
        assert.equal(call('get_linearVelocity').y,4);
        assert.equal(call('get_angularVelocity'),0);
        call('set_constraints',0);
        call('set_bodyType',1);
        assert.equal(call('get_centerOfMass').x,0);
        call('set_angularVelocity',180);
        call('set_bodyType',0);
        assert.equal(call('get_centerOfMass').x,.25);
        assert(Math.abs(call('get_linearVelocity').y-4-Math.PI/4)<1e-5);
        call('set_bodyType',2);
        assert.equal(call('get_linearVelocity').y,0);
    }finally{s.physics.close()}
});

test('Staged PhysX rotations drive relative forces and obsolete density leaves mass unchanged',withDriver,()=>{
    const {v,euler}=polyMath();
    const s=polyScene({v:1,dt:.02,world3D:{},physicsVersion:67,nodes:[
        moving(1,{mass:3,initialVelocity:[0,0,0]})
    ]},[],{},openDriver());
    const b=s.component(s.map[1],'Rigidbody'),call=(name,...args)=>s.call(b.$type,name,b,args);
    try{
        call('SetDensity',77);
        assert.equal(call('get_mass'),3);
        call('set_rotation',euler(v(0,0,90)));
        call('AddRelativeForce',v(3,0,0),0);
        const first=call('GetAccumulatedForce',.02);
        assert(Math.abs(first.x)<1e-5);
        assert(Math.abs(first.y-3)<1e-5);
        call('set_angularVelocity',v(0,0,2));
        const point=call('GetRelativePointVelocity',v(1,0,0));
        assert(Math.abs(point.x+2)<1e-5);
        assert(Math.abs(point.y)<1e-5);
    }finally{s.physics.close()}
});
