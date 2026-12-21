// Replay the actual translated crane script. Each row starts in a fresh
// world. Recorded input goes through the same XRI button as the game.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {openDriver} from './compare-native.mjs';
import {editorOf} from './unity-version.mjs';
import {checkCourseCapture,consumerBuilds,sampleRunner} from './installed-sample.mjs';
const open=sampleRunner('port-shift','kit-port');

const native=openDriver();
// Unity exposes Euler angles in ZXY order. A contact can tip a crate
// slightly out of plane. Recover the Z angle from the full rotation.
function roll(q){
    return Math.atan2(2*(q.w*q.z+q.x*q.y),1-2*(q.x*q.x+q.z*q.z))*180/Math.PI;
}
// A saved course registers colliders by saved component order. New
// instances have their own registration path. Match each to Unity.
function measure(instantiated){
    const rows=[];
    const stem=instantiated?'port-clone':'port';
    const file=open.receipt?consumerBuilds()+'/Captures/'+stem+'.json':'Validation/'+stem+'-unity.json';
    if(open.receipt)checkCourseCapture(file,open.receipt,'port');
    const capture=readFileSync(file);
    const reference=JSON.parse(capture);
    assert.equal(reference.instantiated,instantiated);
    assert.equal(reference.version,open.receipt?.unity||editorOf());
    const comparison={unity:reference.version,sha256:createHash('sha256').update(capture).digest('hex'),
        matchingScore:0,matchingGuide:0,matchingContactStep:0,within1mm:0,within1deg:0,
        maxLaunchMm:0,maxGuideMm:0,maxAngleDegrees:0,maxArrivalMm:0,largestAtMs:0};
    const dist=(a,b)=>1000*Math.hypot(a.x-b.x,a.y-b.y);
    const round=x=>+x.toFixed(6);
    const hz=50;
    const mm=v=>Math.round(v*1000);
    assert.equal(reference.rows.length,240);
    assert.ok(Math.abs(reference.dt*hz-1)<1e-6);
    for(let frame=4;frame<244;frame++){
        const app=open({native});
        const s=app.state;
        let g=app.script('PortShift');
        const world=c=>s.world(c.$node);
        const position=c=>world(c).p;
        const sample=()=>{
            const {p,q}=world(g.cargo),hook=position(g.pendant);
            return [mm(position(g.trolley).x),mm(hook.x),mm(hook.y),mm(p.x),mm(p.y),Math.round(roll(q)*10)];
        };
        try{
            if(instantiated){
                const source=g;
                s.enable(source.$node,false);
                const clone=s.duplicate(source.$node,[]);
                s.enable(clone,true);
                g=clone.scripts.find(t=>t.$type.endsWith('.PortShift'));
                assert(g&&g.cargo!==source.cargo&&g.trolley!==source.trolley);
                assert(g.docks.every((dock,i)=>dock!==source.docks[i]));
            }
            app.tick(frame,1/hz);
            const guide=position(g.guide).x,estimate=mm(guide);
            const launch={...position(g.cargo)};
            const ref=reference.rows[frame-4];
            const aligned=!!g.aligned;
            const t=Math.round(g.clock*1000);
            const path=[sample()],contacts=[];
            const original=s.hook;
            s.hook=(node,name,args)=>{
                if(node===g.cargo.$node&&name==='OnCollisionEnter'){
                    const other=args[0],p=other.contacts[0].point;
                    contacts.push([path.length,g.docks.indexOf(other.collider)+1,mm(p.x),mm(p.y)]);
                }
                return original(node,name,args);
            };
            const button=position(g.release);
            s.spatial.update({slot:0,x:.5,y:.5,held:true,ray:[0,0,-2.15,button.x,button.y,button.z+2.15]});
            // PortCaptureChecks calls Drop and yields one frame before
            // simulating. Dispatch the same XRI button without advancing
            // the fixed clock, then verify the deferred joint was removed.
            const released=g.latch,clock=g.clock;
            assert(released&&!released.$dead);
            app.tick(1,0);
            assert.equal(g.clock,clock);
            assert.equal(g.attempts,1);
            assert.equal(g.latch,null);
            assert(released.$dead);
            const actual=[];
            while(!g.loading&&path.length<48){
                app.tick(1,1/hz);
                const {p,q}=world(g.cargo);
                actual.push({x:p.x,y:p.y,angle:roll(q)});
                path.push(sample());
            }
            assert.equal(g.attempts,1);
            assert.ok(g.loading&&g.count<=1);
            assert.deepEqual(app.logs,[]);
            const result=g.count?'Delivered':position(g.cargo).y<-.68?'Overboard':'Missed';
            assert.equal(ref.step*20,t);
            const contact=contacts[0][0];
            const p=actual[contact-1];
            if(g.count===ref.score)comparison.matchingScore++;
            if(aligned===ref.aligned)comparison.matchingGuide++;
            if(contact===ref.contact)comparison.matchingContactStep++;
            const error=round(dist(p,ref.arrival));
            const angle=round(Math.abs((p.angle-ref.finalAngle+900)%360-180));
            if(error<=1)comparison.within1mm++;
            if(angle<=1)comparison.within1deg++;
            comparison.maxLaunchMm=Math.max(comparison.maxLaunchMm,round(dist(launch,ref.launch)));
            comparison.maxGuideMm=Math.max(comparison.maxGuideMm,round(Math.abs(guide-ref.hint)*1000));
            comparison.maxAngleDegrees=Math.max(comparison.maxAngleDegrees,angle);
            if(error>comparison.maxArrivalMm){
                comparison.maxArrivalMm=error;
                comparison.largestAtMs=t;
            }
            rows.push({t,estimate,aligned,result,path,contacts,
                unity:[mm(ref.arrival.x),mm(ref.arrival.y),Math.round(ref.finalAngle*10)],
                errorMm:error,angleErrorDegrees:angle});
        }finally{
            s.physics.world3D.close();
        }
    }
    const hash=name=>createHash('sha256').update(readFileSync('Examples/port-shift/'+name)).digest('hex');
    const report={instantiated,source:'Port Shift · first load · PolySpecs CPU host · PhysX 4.1.2',
        sceneSha256:open.receipt?.sceneSha256||hash('scene.json'),methodsSha256:open.receipt?.methodsSha256||hash('methods.js'),hz,
        units:'Fixed clock in ms. Positions and landing estimates in mm. Angles in tenths of a degree.',
        comparison,columns:['trolleyX','hookX','hookY','cargoX','cargoY','angle'],rows};
    console.log(stem,comparison);
    assert.equal(comparison.matchingScore,240);
    assert.equal(comparison.matchingGuide,240);
    assert.equal(comparison.matchingContactStep,240);
    assert(comparison.maxLaunchMm<1&&comparison.maxGuideMm<1);
    assert(comparison.maxArrivalMm<=5&&comparison.maxAngleDegrees<=3);
    return report;
}
const loaded=measure(false),cloned=measure(true);
if(process.argv.includes('--write')){
    if(open.receipt)writeFileSync('Validation/installed-port.json',JSON.stringify({
        ...open.receipt,loaded:loaded.comparison,instantiated:cloned.comparison
    },null,2)+'\n');
    else for(const [name,report] of [['port',loaded],['port-clone',cloned]])
        writeFileSync('Validation/'+name+'-motion.json',JSON.stringify(report)+'\n');
}