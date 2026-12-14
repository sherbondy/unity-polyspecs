// Replay the actual translated crane script. Each row starts in a fresh
// world. Recorded input goes through the same XRI button as the game.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {openDriver} from './compare-native.mjs';
import {sampleRunner} from './installed-sample.mjs';
const open=sampleRunner('port-shift','kit-port');

const native=openDriver();
const rows=[];
const capture=readFileSync('Validation/port-unity.json');
const reference=JSON.parse(capture);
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
    const s=app.state,g=app.script('PortShift');
    const world=c=>s.world(c.$node);
    const position=c=>world(c).p;
    const sample=()=>{
        const {p,q}=world(g.cargo),hook=position(g.pendant);
        return [mm(position(g.trolley).x),mm(hook.x),mm(hook.y),mm(p.x),mm(p.y),Math.round(Math.atan2(q.z,q.w)*3600/Math.PI)];
    };
    try{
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
        const actual=[];
        while(!g.loading&&path.length<48){
            app.tick(1,1/hz);
            const {p,q}=world(g.cargo);
            actual.push({x:p.x,y:p.y,angle:Math.atan2(q.z,q.w)*360/Math.PI});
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
const report={source:'Port Shift · first load · PolySpecs CPU host · PhysX 4.1.2',
    sceneSha256:hash('scene.json'),methodsSha256:hash('methods.js'),hz,
    units:'Fixed clock in ms. Positions and landing estimates in mm. Angles in tenths of a degree.',
    comparison,columns:['trolleyX','hookX','hookY','cargoX','cargoY','angle'],rows};
if(process.argv.includes('--write')){
    if(open.receipt)writeFileSync('Validation/installed-port.json',JSON.stringify({
        ...open.receipt,comparison
    },null,2)+'\n');
    else writeFileSync('Validation/port-motion.json',JSON.stringify(report)+'\n');
}
console.log(comparison);
const count=test=>rows.filter(test).length;
console.log(rows.length+' releases · '+count(r=>r.aligned)+' mint indicators · '+count(r=>r.result==='Delivered')+' deliveries · '+count(r=>r.result==='Overboard')+' overboard · '+count(r=>r.aligned!==(r.result==='Delivered'))+' different from guide');
