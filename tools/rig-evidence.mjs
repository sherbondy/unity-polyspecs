// Verify public, derived measurements. The Cinemachine sources and the
// corresponding Lens builds stay in the private Unity project.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {componentEvidence} from './component-evidence.mjs';
import {requireComparison} from './simulator-receipt.mjs';

const read=path=>readFileSync(path,'utf8');
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const index='camera-projects.json';
const samples=JSON.parse(read('Validation/'+index));
const scenes=Object.keys(samples.files).filter(f=>f.endsWith('.unity')).sort();
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const range=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
const values=(row,n)=>Array.isArray(row)&&row.length===n&&row.every(finite);
const layers=['windows','sky','axle'];
const special={drive:['Drive',16],magnets:['Magnet',2],crew:['Crew',19]};
export const views=scenes.map((_,i)=>'cameras'+String(i).padStart(2,'0'));
export const checks=[...layers,...Object.keys(special),...views];

function axleLimits(a,b){
    function compare(i,epsilon){
        assert(Math.abs(a[i]-b[i])<=epsilon,'Wheel reading '+i+': '+a[i]+' vs '+b[i]);
    }
    // Authored dimensions, friction curves and automatic load per wheel.
    for(let i=0;i<26;i++)compare(i,.0001);
    const steps=[0,1,4,30,60,99,100,101,120,160,200,220,240,280,300,339];
    for(const [i,step] of steps.entries()){
        const start=26+31*i;
        for(const row of [a,b]){
            assert.equal(row[start],step);
            assert.equal(row[start+15],1);
            if(step===99)assert(row[start+28]>1000);
            if(step===160)assert(row[start+6]>1&&row[start+13]>1);
            if(step===240)assert(Math.abs(row[start+4])>.1);
            if(step===339)assert(Math.hypot(...row.slice(start+4,start+7))<.35);
        }
        // Compare vector distances, not just the three separate axes.
        for(const [offset,limit] of [[1,.002],[4,.006],[7,.002],[10,.03],[16,.002],[19,.0001],[22,.0001],[25,.0001]]){
            const k=start+offset;
            assert(Math.hypot(...[0,1,2].map(v=>a[k+v]-b[k+v]))<=limit,'Step '+step+' vector '+offset);
        }
        for(const [offset,limit] of [[13,1.25],[14,7.5],[28,50],[29,.025],[30,.0001]])compare(start+offset,limit);
    }
    // Sixty isolated traction measurements after the road test.
    for(let i=522;i<882;i++)compare(i,(i-522)%6===5?.0002:.00001);
}
const axle=componentEvidence({
    id:'axle',name:'Axle',test:'DriveAndStop',localBuild:true,clientDir:'AxleLab',testsDir:'AxleTests',
    assets:['Runtime/PolySpecs.AxleLab.asmdef','PlayMode/PolySpecs.AxleTests.asmdef'],assetDirs:['AxleLab','AxleTests'],
    count:882,checks:97,tolerance:50,validate:axleLimits
});

function settings(label){
    if(label==='sky'||label==='windows'){
        const title=label==='sky'?'Sky':'Window';
        return {title,files:['Editor/'+title+'Trials.cs','Runtime/'+title+'Trial.cs','Interop/'+title+'Trace.js',
            'Runtime/PolySpecs.AxleLab.asmdef']};
    }
    const [title,i]=special[label]||['Course',views.indexOf(label)];
    assert(range(i,0,19));
    const files=[index,'Editor/CameraTrials.cs','Interop/'+title+'Trace.js'];
    if(title==='Course'||title==='Crew')
        files.push('PlayMode/'+title+'Checks.cs','PlayMode/PolySpecs.CrewTests.asmdef');
    return {title,scene:scenes[i],files};
}
const sources=files=>Object.fromEntries(files.map(f=>[f,hash('Validation/'+f)]));
function list(lines,prefix){
    return lines.filter(l=>l.startsWith(prefix)).map(l=>l.slice(prefix.length));
}
function one(lines,prefix){
    const found=list(lines,prefix);
    assert.equal(found.length,1,prefix);
    return JSON.parse(found[0]);
}
function groups(lines,prefix){
    const out=[];
    for(const line of list(lines,prefix)){
        const offset=line.indexOf(' ');
        assert(offset>0);
        assert.equal(line.slice(0,offset),String(out.length));
        out.push(...JSON.parse(line.slice(offset+1)));
    }
    return out;
}
function validatePixels(q,sky){
    const {reference:a,simulator:b}=q;
    if(!sky){
        const quadrants='RRRRGGGGRRRRGGGGBBBBYYYYBBBBYYYY';
        assert.deepEqual(a,['R'.repeat(32),'RRRRGGGG'.repeat(4),'R'.repeat(16)+'G'.repeat(16),
            quadrants,'RRRRGGGGRRBBBBGGRRBBBBGGRRRRGGGG','RRRRGGGG'.repeat(4),'G'.repeat(32),'R'.repeat(32)]);
        assert.deepEqual(b,a);
        return;
    }
    for(const set of [a,b]){
        assert.equal(set.length,10);
        for(const row of set)assert(values(row,75)&&row.every(v=>range(v,0,255)));
        assert.deepEqual(set[0],set[1],'Translation moved the sky');
        assert.deepEqual(set[0],set[9],'Restoring perspective');
        for(let i=3;i<75;i++)assert.equal(set[7][i],set[7][i%3]);
        assert(Math.abs(set[2][36]-set[3][36])>5);
        assert(Math.abs(set[0][66]-set[8][66])>12);
    }
    for(const [i,row] of a.entries())for(const [j,v] of row.entries())
        assert(Math.abs(b[i][j]-v)<=9,'Sky phase '+i+' channel '+j);
}
function validateInput(label,q){
    if(label==='crew'){
        assert(values(q.reference,106));
        assert.deepEqual(q.reference,q.simulator);
        assert.deepEqual(q.reference.slice(0,8),[0,1,0,0,0,0,1,1]);
        assert.deepEqual([q.reference[12],q.reference[33],q.reference[54],q.reference[85]],[2,2,3,2]);
        return;
    }
    assert(values(q.intervals,q.intervals.length)&&range(q.intervals.length,60,1600));
    assert(q.intervals.every(n=>Number.isInteger(n)&&n>0));
    if(label==='drive'){
        const d=q.simulator;
        assert(values(d,80));
        for(const i of [0,10])assert(d[i+1]>.5&&d[i+3]>.85&&d[i+5]>1600&&d[i+8]>20&&d[i+9]===1);
        assert(d[20]>.4&&d[30]<-.4&&d[22]>.5&&d[32]<-.5&&d[27]>20&&d[37]<-20);
        assert(d[46]>4700&&d[56]===0&&d[66]===0&&d[76]>4700);
        return;
    }
    const flags=[1,1,1,1],expected=[...flags];
    for(let i=0;i<4;i++)expected.push(...flags.map((v,k)=>+(k!==i)),...flags);
    assert.deepEqual(q.switches,expected);
    const marks=[-7,-2,3,5.6,8.9,11.5,13.5];
    assert.equal(q.simulator.length,marks.length);
    for(const [i,row] of q.simulator.entries()){
        assert(values(row,7));
        assert(row[0]>=marks[i]&&row[0]<marks[i]+1);
        if(i>0)assert(row[0]>q.simulator[i-1][0]);
        assert(row.slice(4).every(v=>v>=0));
    }
    assert(q.simulator[3][1]>q.simulator[0][1]+1);
}

// Keep the pass criterion independent of the observations. A completed
// replay and a matching camera pose are reported as different outcomes.
const xyz=p=>[p.x,p.y,p.z];
const xyzw=p=>[...xyz(p),p.w];
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
function angle(p,q){
    const a=xyzw(p),b=xyzw(q);
    const dot=Math.abs(a.reduce((n,v,i)=>n+v*b[i],0));
    return Math.acos(Math.min(1,dot/(Math.hypot(...a)*Math.hypot(...b))))*360/Math.PI;
}
function cameraFields(v){
    assert.equal(typeof v.name,'string');
    assert.equal(typeof v.active,'string');
    assert.equal(typeof v.ortho,'boolean');
    assert(Number.isInteger(v.channels)&&values(v.viewport,4));
    assert([v.lens,v.near,v.far,v.aspect,...xyz(v.position),...xyzw(v.rotation)].every(finite));
    assert(v.lens>0&&v.far>v.near&&v.aspect>0);
    assert(Math.abs(Math.hypot(...xyzw(v.rotation))-1)<.001);
}
export function compareCamera(a,b){
    cameraFields(a);cameraFields(b);
    const chosen=a.name===b.name&&a.channels===b.channels&&a.active===b.active&&a.ortho===b.ortho;
    const now={
        metres:distance(a.position,b.position),degrees:angle(a.rotation,b.rotation),
        size:a.ortho?Math.abs(a.lens-b.lens):0,fov:a.ortho?0:Math.abs(a.lens-b.lens),
        clip:Math.max(Math.abs(a.near-b.near),Math.abs(a.far-b.far)),
        aspect:Math.abs(a.aspect-b.aspect),
        viewport:Math.max(...a.viewport.map((x,k)=>Math.abs(x-b.viewport[k])))
    };
    const matched=chosen&&now.metres<=.01&&now.degrees<=.25&&now.size<=.01&&now.fov<=.25&&
        now.clip<=.01&&now.aspect<=.0001&&now.viewport<=.0001;
    return {chosen,matched,errors:now};
}
function compareViews({reference,simulator}){
    for(const rows of [reference,simulator])assert.deepEqual(rows.map(r=>r.frame),[2,30,60]);
    const peaks={metres:0,degrees:0,size:0,fov:0,clip:0,aspect:0,viewport:0};
    let views=0,selection=0,matched=0;
    for(const [i,row] of reference.entries()){
        const shot=simulator[i],image=shot.image;
        assert(range(image.width,32,1024)&&range(image.height,32,1024));
        assert(range(image.opaque,0,144)&&[image.min,image.max,image.light].every(finite));
        assert(image.min>=0&&image.max<=255&&image.min<=image.max&&image.light>=0&&image.light<=255*144);
        assert(image.opaque>0&&image.max>image.min,'No visible game image at frame '+shot.frame);
        assert.equal(row.views.length,shot.views.length);
        assert(row.views.length>0);
        for(const [j,a] of row.views.entries()){
            const b=shot.views[j];
            const item=compareCamera(a,b);
            for(const key in peaks)peaks[key]=Math.max(peaks[key],item.errors[key]);
            views++;
            if(item.chosen)selection++;
            if(item.matched)matched++;
        }
    }
    return {views,selection,matched,peaks};
}
const ends={axle:'Axle | 97 checks, 882 measurements PASS',
    drive:'Drive | 38 checks, 80 measurements, independent car controls PASS',
    crew:'Crew | 84 checks, 106 measurements, two controllers, a mouse and keyboard, split HUD PASS',
    magnets:'Magnets | 23 checks, 36 states, 7 crossings, camera targets PASS',
    sky:'Sky | 250 pixels, translation, projection and camera rotation PASS',
    windows:'Windows | 256 pixels, horizontal, vertical, quadrants, inset, depth and camera handoff PASS'};
export function verifyCamera(proof){
    const {label,comparison:q}=proof;
    assert(checks.includes(label));
    requireComparison(proof,label,label);
    assert.equal(proof.unity,samples.unity);
    const {entered,reached,slots,emittedMethods}=proof.usage;
    assert.equal(emittedMethods,proof.methods);
    assert(range(reached,1,slots)&&range(entered,1,emittedMethods));
    if(ends[label])assert.equal(proof.checkpoints.filter(l=>l===ends[label]).length,1);
    if(label==='axle')return axle.verify(proof);
    const {scene,files}=settings(label);
    assert.deepEqual(q.sources,sources(files));
    if(scene){
        assert.equal(q.scene,scene);
        assert.equal(scenes.length,20);
        assert.equal(Object.keys(samples.files).length,121);
        assert.match(samples.files[scene],/^[0-9a-f]{64}$/);
    }
    if(views.includes(label)){
        assert.equal(proof.checkpoints.filter(row=>row==='Course | 60 frames captured').length,1);
        const result=compareViews(q);
        assert.deepEqual(q.results,result);
        return result;
    }
    if(label==='windows'||label==='sky')validatePixels(q,label==='sky');
    else validateInput(label,q);
}
export function cameraComparison(){
    const totals={scenes:0,complete:0,selected:0,views:0,selection:0,matched:0};
    const programs=new Set();
    for(const label of checks){
        const p=JSON.parse(read('Validation/simulator/'+label+'.json'));
        assert.equal(p.label,label);
        const result=verifyCamera(p);
        assert(!programs.has(p.packageSha256),'Duplicate Lens program');
        programs.add(p.packageSha256);
        if(!views.includes(label))continue;
        totals.scenes++;
        if(result.matched===result.views)totals.complete++;
        if(result.selection===result.views)totals.selected++;
        for(const k of ['matched','selection','views'])totals[k]+=result[k];
    }
    return totals;
}

export function cameraNote(){
    const t=cameraComparison();
    return 'The separate **Editor** test ran all '+t.scenes+' [Cinemachine scenes](Multiplayer.md#compare-camera-views) for 60 frames. '+
        'Camera selection matched Unity in '+t.selection+' of '+t.views+' sampled views. '+
        t.matched+' views met all pose, lens and viewport limits. '+
        t.complete+' of '+t.scenes+' scenes met them at every checkpoint. '+
        'These comparisons do not measure full game completion or image fidelity.';
}

function checked(lab,files){
    const map={Runtime:'AxleLab',PlayMode:'CrewTests'};
    for(const file of files){
        const [dir,name]=file.split('/');
        if(!map[dir])continue;
        const local=join(lab,'Assets',map[dir],name);
        assert.equal(hash(local),hash('Validation/'+file));
    }
}
export function pinCameraProject(lab){
    const lock=JSON.parse(read(join(lab,'Packages/packages-lock.json'))).dependencies;
    for(const [name,version] of Object.entries(samples.packages))assert.equal(lock[name].version,version);
    for(const [file,digest] of Object.entries(samples.files))assert.equal(hash(join(lab,file)),digest,file);
}
function unity(id,method,marker){
    const xml=read('.work/nunit31/'+id+'.xml');
    const cases=(xml.match(/<test-case [^>]*>/g)||[]).filter(line=>line.includes('fullname="'+method+'"'));
    assert.equal(cases.length,1);
    assert(cases[0].includes('result="Passed"')&&xml.includes(marker));
}
export function captureCamera(lines,proof,folder){
    const {label}=proof;
    if(label==='axle'){
        axle.capture(lines,proof,folder);
        return verifyCamera(proof);
    }
    const {scene,files,title}=settings(label),lab=join(folder,'../../..');
    const q=proof.comparison={sources:sources(files)};
    checked(lab,files);
    const trace=read('Validation/Interop/'+title+'Trace.js');
    assert(read(join(folder,'Assets/Bridge.js')).includes(trace),'Observer mismatch');
    function build(file){return join(lab,'Builds',file)}
    if(scene){
        pinCameraProject(lab);
        q.scene=scene;
    }
    if(views.includes(label)){
        const invokesRandom=read(join(folder,'../methods.js')).includes('call("Random",');
        if(invokesRandom)assert(read(join(folder,'Assets/Bridge.js')).includes('function polySceneRandom('),
            'UnityEngine.Random is used but its implementation is absent');
        unity('course','PolySpecs.Measurements.CourseChecks.RecordViews','Views checked 20 scenes');
        const pointer=read(build('latest-views.txt')).trim();
        assert.match(pointer,/^Builds\/Views-[a-f0-9]{32}$/);
        const file=join(lab,pointer,label.slice(-2)+'.json');
        assert(statSync(file).mtimeMs>=statSync(join(lab,scene)).mtimeMs);
        const ref=JSON.parse(read(file));
        assert.equal(ref.file,scene);
        q.reference=ref.rows;
        q.simulator=list(lines,'Course data ').map(value=>JSON.parse(value));
        q.results=compareViews(q);
    }else if(label==='windows'||label==='sky'){
        q.reference=JSON.parse(read(join(folder,'../reference.json')));
        q.simulator=label==='windows'?one(lines,'Windows data '):list(lines,'Sky data ').map((value,i)=>{
            assert(value.startsWith(i+' '));return JSON.parse(value.slice(2));
        });
    }else if(label==='crew'){
        unity('crew','PolySpecs.Measurements.CrewChecks.JoinAndSplit','Crew checks 84, measurements 106');
        const bytes=readFileSync(build('crew.values'));
        assert.equal(bytes.length,107*4);assert.equal(bytes.readInt32LE(),84);
        q.reference=Array.from({length:106},(_,i)=>bytes.readFloatLE((i+1)*4));
        q.simulator=one(lines,'Crew data ');
    }else if(label==='drive'){
        q.simulator=one(lines,'Drive data ');
        q.intervals=one(lines,'Drive intervals ');
    }else if(label==='magnets'){
        q.switches=one(lines,'Magnets switches ');
        q.simulator=list(lines,'Magnets row ').map(row=>JSON.parse(row));
        q.intervals=groups(lines,'Magnets pace ');
    }
    verifyCamera(proof);
}
