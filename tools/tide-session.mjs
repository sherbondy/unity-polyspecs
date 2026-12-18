// Exercise uninstrumented Arcade exports. Substitute the device providers only.
// Use the physical test in Manual/Tabletop.md to check localization on SPECS.
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fromProject,polyMath} from './runtime.mjs';
import {editorOf} from './unity-version.mjs';

const folder=process.argv[2];
if(!folder||folder.startsWith('-'))throw Error('Pass the parent of the practice and tracked exports');
const save=process.argv.slice(3).includes('--write');
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const M=polyMath(),{v,v2,q,len,sub}=M;
const fresh=()=>new Promise(f=>setImmediate(f));
const name='PolySpecs.Arcade.TideBell.';
const review=[];
for(const kind of ['practice','tracked']){
    const path=resolve(folder,kind);
    const project=join(path,'Project');
    const read=file=>JSON.parse(readFileSync(join(path,file)));
    const report=read('report.json'),doc=read('scene.json'),tracked=kind==='tracked';
    assert.equal(report.packageId,'dev.polyspecs.samples.tidebell.'+kind);
    assert.equal(report.unity,editorOf());
    assert.equal(report.mode,'Standalone');
    assert(report.accepted&&report.signatureVerified&&report.packageBytes<=25_000_000);
    assert.equal(digest(join(path,'PolySpecs.spk')),report.sha256);
    const program=join(project,'Assets/Bridge.js');
    const text=readFileSync(program,'utf8');
    assert(!text.includes('Harbor report')&&!text.includes('Harbor concluded'),'Use uninstrumented exports');
    const wall={id:1,revision:1,pose:{position:v(0,-.27,.92),rotation:q()},alignment:100,size:v2(1.5,1.5),
        center:v2(),boundary:[v2(-.75,-.75),v2(-.75,.75),v2(.75,.75),v2(.75,-.75)],classifications:256};
    const planes={scan:()=>[wall],configure:m=>m,close(){}};
    const active=new Set(),saved=new Map(),data=new Map();
    const store={getAllKeys:()=>[...data.keys()],has:k=>data.has(k),putString:(k,v)=>data.set(k,v),
        remove:k=>data.delete(k),getString:k=>data.get(k)};
    let seq=0;
    function issue(id,pose,state='tracking'){
        const h={id,pose,state};
        active.add(h);
        return h;
    }
    const anchors={
        async create(p){return issue('harbor/'+(++seq),p)},
        read:h=>({state:h.state,pose:h.pose}),
        release:h=>assert(active.delete(h)),
        close(){active.clear()},
        async save(h){saved.set(h.id,h.pose)},
        async resolve(id){assert(saved.has(id));return issue(id,saved.get(id),'pending')},
        async erase(id){assert(saved.delete(id))}
    };
    function launch(){
        const a=fromProject(project,{store,random:randomBytes,
            environment:tracked?{tracking:()=>({state:7,reason:0}),planes,anchors}:undefined});
        const s=a.state;
        const game=a.script(name+'TideBell'),race=a.script(name+'BellCourse'),dock=a.script(name+'TableAnchor');
        assert.equal(!!dock,tracked);
        return {a,s,game,race,dock};
    }
    let {a,s,game,race,dock}=launch();
    let frames=0;
    async function tick(n=1,dt=1/30){
        for(let i=0;i<n;i++){
            a.tick(1,dt);
            await fresh();
            assert.equal(s.exceptionCount,0,kind+' callback');
            frames++;
        }
    }
    function send(slot,p,held){
        const origin=v(slot===1?-.08:.08,.01,.13);
        s.spatial.update({slot,x:.5,y:.38,mode:1,held,ray:M.ar(origin).concat(M.ar(sub(p,origin))),strength:+held});
    }
    async function aim(slot,p,n=6){
        send(slot,p,false);await tick(4);
        send(slot,p,true);await tick(n);
        send(slot,p,false);await tick(3);
        s.spatial.update({slot,cancel:true});await tick(2);
    }
    const point=c=>s.world(c.$node).p;
    const visible=()=>game.mounted&&s.active(race.$node);
    const hidden=()=>!game.mounted&&!s.active(race.$node);
    await tick(9);
    const where=v(-.04,-.27,.94);
    if(tracked){
        assert(hidden());
        // Inside the plane polygon, but too close to an edge for the board.
        await aim(1,v(.70,-.27,.94));
        assert(hidden()&&!dock.table&&!active.size);
        await aim(2,where);await tick(4);
        assert(visible()&&dock.saved&&active.size===1&&saved.size===1);
        assert(len(sub(point(race),where))<.001);
        const [h]=active;
        h.state='lost';await tick(3);
        assert(hidden());
        h.state='tracking';await tick(2);
        assert(visible()&&dock.saved);
    }
    assert(visible());
    for(let i=0;i<3;i++){
        await aim(i%2+1,point(race.bells[i]));
        await tick(52);
        assert.equal(race.lit,i+1);
        assert(s.active(race.rings[i].$node));
    }
    assert.equal(race.rounds,1);
    assert.equal(game.heading.$node.label.text,'HARBOR  LIT');
    const notes=doc.voices.clips.map(c=>c.track);
    assert.equal(new Set(notes).size,3);
    assert.deepEqual(a.audio.map(([,clip,on])=>[clip,on]),notes.flatMap(k=>[[k,true],[k,false]]));
    await aim(2,point(race));
    assert.equal(race.lit,0);
    assert(race.rings.every(c=>!s.active(c.$node)));
    await aim(1,point(race.bells[0]));await tick(50);
    assert.equal(race.lit,1);
    if(tracked){
        const [old]=active;
        s.ar.close();
        assert.equal(active.size,0);
        ({a,s,game,race,dock}=launch());
        await tick(12);
        assert(dock.saved&&hidden());
        assert.equal(active.size,1);
        const [recovered]=active;
        assert.equal(recovered.id,old.id);
        recovered.state='tracking';
        await tick(4);
        assert(visible()&&dock.saved);
        assert(len(sub(point(race),where))<.001);
        assert.equal(race.lit,0);
        const outside=v(.48,-.27,1.18);
        await aim(2,outside,36);
        assert(visible()&&dock.saved&&saved.size===1);
        await aim(2,outside,58);await tick(4);
        assert(hidden()&&!dock.saved&&!active.size&&!saved.size);
        const next=v(.07,-.27,.82);
        await aim(2,next);await tick(6);
        assert(visible()&&dock.saved&&active.size===1&&saved.size===1);
        assert(len(sub(point(race),next))<.001);
        assert.notEqual([...active][0].id,old.id);
        s.ar.close();
    }
    review.push({kind,frames,rounds:1,notes:notes.length,restarted:true,
        ...(tracked?{sensor:'controlled table and in-memory anchor service',edgeRejected:true,trackingLoss:true,
            pendingHidden:true,newSession:true,shortHoldCanceled:true,relocated:true}:{}),
        unity:report.unity,packageId:report.packageId,packageBytes:report.packageBytes,signatureVerified:true,
        sha256:report.sha256,scriptSha256:digest(program),sceneSha256:digest(join(path,'scene.json')),
        methodsSha256:digest(join(path,'methods.js')),diagnostics:report.issues.map(i=>i.code)});
    console.log(kind,report.packageBytes,'bytes',frames,'offline frames, course and restart OK');
}
if(save){
    const target='Examples/tide-bell';
    const practice=join(folder,'practice');
    mkdirSync(target,{recursive:true});
    for(const file of ['scene.json','methods.js']){
        const src=join(practice,file);
        assert(!/(?:\/Users\/|https?:\/\/|-----BEGIN |[.]work\/|[.]mcp[.]json)/i.test(readFileSync(src,'utf8')));
        copyFileSync(src,join(target,file));
    }
    const clips=JSON.parse(readFileSync(join(practice,'scene.json'))).voices.clips;
    review[0].chimes=clips.map((clip,i)=>{
        const name='Bell '+(i+1);
        assert.equal(clip.name,name);
        const source=resolve(folder,'../../Assets/Tide Bell Practice',name+'.wav');
        const data=readFileSync(source);
        assert.equal(data.length,44+2*clip.samples);
        assert.equal(data.toString('ascii',0,4),'RIFF');
        assert.equal(data.toString('ascii',8,16),'WAVEfmt ');
        assert.equal(data.readUInt32LE(24),clip.frequency);
        assert.equal(data.readUInt16LE(34),16);
        copyFileSync(source,join(target,'bell-'+(i+1)+'.wav'));
        return {track:clip.track,sha256:digest(source)};
    });
    writeFileSync('Validation/tide-session.json',JSON.stringify(review,null,2)+'\n');
}
