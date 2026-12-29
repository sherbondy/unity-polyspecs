import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script,createContext} from 'node:vm';
import {play} from '../tools/runtime.mjs';
import {verifyCapture} from '../tools/installed-sample.mjs';

test('braking results in the physics guide match both recorded courses',()=>{
    const guide=readFileSync('Manual/Physics.md','utf8');
    const {loaded,instantiated}=JSON.parse(readFileSync('Validation/rally-motion.json','utf8'));
    const columns=[loaded.stats,instantiated.stats];
    const size=backend=>JSON.parse(readFileSync('Validation/simulator/rally-'+backend+'.json','utf8'))
        .packageBytes.toLocaleString('en-US');
    assert(guide.includes(size('native')+' bytes with native Box2D and '+size('script')+' with script Box2D'));
    function row(title,cell){
        const expected='| '+title+' | '+columns.map(cell).join(' | ')+' |';
        assert(guide.includes(expected),expected);
    }
    row('Successful stops',s=>s.passes);
    row('Both tires and body within 1 mm',s=>s.within1mm+' of '+s.poseCount+' poses');
    row('Largest tire position gap',s=>s.maxTireMm.toFixed(3)+' mm');
    const archived=JSON.parse(readFileSync('Validation/installed-rally.json','utf8'));
    for(const scenario of [archived.loaded,archived.instantiated]){
        assert.equal(scenario.matchingStation,91);
        assert.equal(scenario.contactsMatched,484);
    }
    assert(guide.includes('The largest tire position gap was '+archived.loaded.maxTireMm.toFixed(3)+
        ' mm for the loaded course and '+archived.instantiated.maxTireMm.toFixed(3)+' mm for its clone.'));
});

test('Both installed courses require their matching Unity file, signed package and capture',()=>{
    const expected={courseSha256:'a'.repeat(64),packageSha256:'b'.repeat(64),captureSha256:'c'.repeat(64)};
    for(const label of ['Port','Rally']){
        verifyCapture({...expected},expected,label);
        for(const field of Object.keys(expected)){
            const failure=new RegExp(label+' capture mismatch .*'+field);
            for(const value of [undefined,'0'.repeat(64)])
                assert.throws(()=>verifyCapture({...expected,[field]:value},expected,label),failure);
        }
    }
});

test('Port Shift compares loaded and cloned drops against the corresponding Unity physics worlds',()=>{
    const read=key=>JSON.parse(readFileSync('Validation/'+key+'.json'));
    const unity=read('port-unity'),clone=read('port-clone-unity');
    const different=unity.rows.filter((r,i)=>{
        const other=clone.rows[i];
        assert.deepEqual([r.step,r.aligned,r.score,r.contact],[other.step,other.aligned,other.score,other.contact]);
        return r.arrival.x!==other.arrival.x||r.arrival.y!==other.arrival.y||r.finalAngle!==other.finalAngle;
    });
    assert.equal(different.length,24);
    const kit=read('installed-port'),proof=read('simulator/kit-port');
    assert.ok(proof.signatureVerified&&!proof.errors);
    for(const key of ['packageSha256','scriptSha256','unity'])assert.equal(kit[key],proof[key]);
    for(const [instantiated,base,key] of [[false,'port','loaded'],[true,'port-clone','instantiated']]){
        const reference=read(base+'-unity'),host=read(base+'-motion');
        assert.equal(reference.instantiated,instantiated);
        assert.equal(host.instantiated,instantiated);
        assert.equal(host.rows.length,240);
        const {within1mm,within1deg,maxArrivalMm,maxAngleDegrees,largestAtMs}=host.comparison;
        assert.equal(within1mm,host.rows.filter(r=>r.errorMm<=1).length);
        assert.equal(within1deg,host.rows.filter(r=>r.angleErrorDegrees<=1).length);
        assert.equal(maxArrivalMm,Math.max(...host.rows.map(r=>r.errorMm)));
        assert.equal(maxAngleDegrees,Math.max(...host.rows.map(r=>r.angleErrorDegrees)));
        assert.equal(host.rows.find(r=>r.t===largestAtMs).errorMm,maxArrivalMm);
        const expected=['[Unity](../Validation/'+base+'-unity.json)',within1mm+' of 240',within1deg+' of 240',
            maxArrivalMm.toFixed(3)+' mm',maxAngleDegrees.toFixed(3)+'°'].join(' | ');
        assert(readFileSync('Manual/Physics.md','utf8').includes(expected),expected);
        for(const [i,row] of host.rows.entries()){
            const r=reference.rows[i];
            assert.deepEqual([row.t,row.aligned,Number(row.result==='Delivered'),row.contacts[0][0]],
                [r.step*20,r.aligned,r.score,r.contact]);
        }
        for(const stats of [host.comparison,kit[key]]){
            assert.equal(stats.unity,reference.version);
            assert.match(stats.sha256,/^[a-f0-9]{64}$/);
            for(const field of ['matchingScore','matchingGuide','matchingContactStep'])assert.equal(stats[field],240);
            assert.ok(stats.maxLaunchMm<1&&stats.maxGuideMm<1);
            assert.ok(stats.maxArrivalMm<=5&&stats.maxAngleDegrees<=3);
        }
    }
    assert.notEqual(kit.loaded.sha256,kit.instantiated.sha256);
});

test('Dusk Rally uses XRI rays and fingertip press through overshoot, reverse, parking, win and reset',()=>{
    const fixture=new Script(readFileSync('Validation/Interop/RallyTrace.js','utf8')+'\n;polyExtension.beforeTick');
    for(const hz of [15,24,30,60,90,120]){
        const logs=[],store=new Map();
        const before=fixture.runInContext(createContext({print:line=>logs.push(line)}));
        const app=play('dusk-rally',store),s=app.state,g=app.script('DuskRally');
        let moving=false;
        for(let frame=0;frame<24*hz&&!logs.at(-1)?.endsWith(' PASS');frame++){
            before(s,packet=>s.spatial.update(packet));
            app.tick(1,1/hz);
            if(g.direction&&Math.abs(g.front.$node.body.angular.z)>5)moving=true;
        }
        assert.ok(moving);
        assert.equal(logs.length,4);
        assert.match(logs.at(-1),/reverse, 3 stops, poke reset PASS$/);
        assert.equal(g.station,0);
        assert.equal(g.direction,0);
        assert.ok(g.best>0&&g.best<220);
        assert.deepEqual(app.logs,[]);
        const next=play('dusk-rally',store);
        next.tick();
        const reload=next.script('DuskRally');
        assert.equal(reload.best,g.best);
        assert.match(reload.prompt.$node.label.text,/Best/);
    }
});

test('Loaded and instantiated courses follow their own Unity suspension and contact references',()=>{
    for(const copy of [false,true]){
        const app=play('dusk-rally'),s=app.state;
        let g=app.script('DuskRally');
        const ref=JSON.parse(readFileSync('Validation/rally'+(copy?'-clone':'')+'-unity.json'));
        assert.equal(app.doc.dt,ref.dt);
        if(copy){
            s.enable(g.$node,false);
            const clone=s.duplicate(g.$node,[]);
            s.enable(clone,true);
            g=clone.scripts.find(c=>c.$type.endsWith('.DuskRally'));
        }
        app.tick(ref.settle-1,.02);
        const button=s.world(g.drive.$node).p;
        const aim=held=>s.spatial.update({slot:0,x:.5,y:.5,held,ray:[0,0,-18,button.x,button.y,button.z+18]});
        // The reference applies SetDrive before the first motor step.
        const clock=s.time.fixedTime;
        aim(true);
        assert.equal(g.direction,0);
        app.tick(1,0);
        assert.equal(g.direction,1);
        assert.equal(s.time.fixedTime,clock);
        for(const [i,row] of ref.forward.entries()){
            if(i)app.tick(1,.02);
            if(i===1)aim(false);
            for(const name of ['chassis','front','rear']){
                const p=s.world(g[name].$node).p;
                const d=Math.hypot(p.x-row[name].x,p.y-row[name].y);
                assert.ok(d<.00005,name+' '+i+' drifted by '+d);
                if(name!=='chassis')
                    assert.equal(!!s.call('Rigidbody2D','IsTouching',g[name],[g.road]),row[name+'Touch']);
            }
        }
    }
});

test('Cloning an assembly keeps live joint settings, remaps the wheels and clears queued motion',()=>{
    const app=play('dusk-rally'),s=app.state,g=app.script('DuskRally');
    app.tick(4);
    const a=g.chassis,rig=s.map[a.$node.parent];
    const set=(key,v)=>s.call('Rigidbody2D','set_'+key,a,[v]);
    set('linearVelocity',{x:1,y:2});set('angularVelocity',31);
    set('centerOfMass',{x:.03,y:.06});set('mass',1.375);
    set('inertia',.044);set('linearDamping',.31);
    set('totalForce',{x:1,y:-5});
    for(const c of [g.frontAxle,g.rearAxle])
        s.call('WheelJoint2D','set_motor',c,[{...c.$joint.motor,motorSpeed:316.8}]);
    s.enable(rig,false);
    const duplicate=s.duplicate(rig,[]);
    s.enable(duplicate,true);
    const node=s.nodes.find(n=>n.parent===duplicate.id&&n.name==='Chassis');
    assert.ok(node);
    const b=node.body;
    assert.equal(b.mass,1.375);
    assert.equal(b.drag,.31);
    assert.equal(b.velocity.x,0);
    assert.equal(b.angular.z,0);
    assert.ok(!b.totalForce&&!b.customCom&&!b.customInertia);
    assert.equal(node.joints2D.length,2);
    for(const c of node.joints2D){
        assert.equal(c.$joint.motor.motorSpeed,316.8);
        assert.equal(c.$joint.connectedBody.$node.parent,duplicate.id);
    }
    app.tick(1,.02);
    assert.ok(Math.abs(b.inertia-.1888924)<.00001,b.inertia);
    assert.ok(Math.abs(b.com.y-.015)<.00001);
});

test('Both final braking decisions match Unity through a reversal on the joined road edges',()=>{
    for(const brake of [576,578]){
        const file='Validation/Fixtures/rally-laps/'+brake+'.json';
        const ref=JSON.parse(readFileSync(file,'utf8'));
        assert.match(ref.version,/^6000\.7\./);
        assert.ok(Math.abs(ref.dt-.02)<1e-7);
        assert.deepEqual(ref.controls,[19,157,298,332,434,471,brake]);
        assert.deepEqual(ref.gears,[1,-1,0,1,0,1,0]);
        assert.equal(ref.poses.length,624);
        const app=play('dusk-rally'),s=app.state,g=app.script('DuskRally');
        assert.equal(app.doc.dt,ref.dt);
        const steps=s.physics.planar.steps;
        const hits=[],names=['chassis','front','rear'];
        const aim=(button,held)=>{
            const p=s.world(button.$node).p;
            s.spatial.update({slot:0,x:.5,y:.5,held,ray:[0,0,-18,p.x,p.y,p.z+18]});
        };
        let release=null,cursor=0;
        for(const [index,row] of ref.poses.entries()){
            if(ref.controls[cursor]===index){
                const gear=ref.gears[cursor++];
                release=gear>0?g.drive:gear<0?g.reverse:g.brake;
                aim(release,true);
                // Dispatch Dynamic selection between the same two steps
                // as Unity. Keep both the fixed clock and step count pinned.
                const clock=s.time.fixedTime;
                app.tick(1,0);
                assert.equal(g.direction,gear);
                assert.equal(s.time.fixedTime,clock);
                assert.equal(steps.native+steps.script,index);
            }else if(release){
                aim(release,false);
                release=null;
            }
            const previous=g.station;
            // Startup includes a fixed update. Run exactly one per sample.
            app.tick(1,index?ref.dt:.0001);
            assert.equal(steps.native+steps.script,index+1);
            if(previous!==g.station)hits.push(index+1);
            for(const name of names){
                const body=g[name],{p,q}=s.world(body.$node);
                const d=Math.hypot(p.x-row[name].x,p.y-row[name].y);
                const label='Brake '+brake+', step '+(index+1)+' '+name;
                assert.ok(d<.00005,label+' position '+d+' m');
                if(name==='chassis'){
                    const angle=2*Math.atan2(q.z,q.w)*180/Math.PI;
                    assert.ok(Math.abs(((angle-row.angle+180)%360+360)%360-180)<.005,label+' angle');
                    assert.ok(Math.abs(body.$node.body.velocity.x-row.speed)<.00015,label+' speed');
                }else{
                    assert.equal(!!s.call('Rigidbody2D','IsTouching',body,[g.road]),row[name+'Touch'],label+' contact');
                }
            }
        }
        assert.equal(steps.native,process.env.POLYSPECS_TEST_PLANAR==='1'?624:0);
        assert.equal(cursor,7);
        assert.ok(g.finished);
        assert.equal(g.station,3);
        assert.deepEqual(hits,ref.stations);
        assert.equal(g.best,ref.tenths);
        assert.deepEqual(app.logs,[]);
    }
});
