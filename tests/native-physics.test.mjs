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
