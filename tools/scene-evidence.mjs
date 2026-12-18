// Retain observations and recompute all channel errors. Never accept a
// pass marker without the correct Unity reference and observer sources.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {requireComparison} from './simulator-receipt.mjs';

import {unpackRGB} from './rgb-rows.mjs';

const definitions={
    discovery:['Discovery',24],
    capacity:['Capacity',42],
    packedgrid:['PackedGrid',30],
    mediapages:['MediaPages',13],
    handpad:['HandPad',12],
    gate:['Gate',99],
    rootstep:['RootStep',9000],
    rayfield:['RayField',212],
    channels:['Channels',144],
    wake:['Wake',14],
    steps:['Steps',1912],
    signals:['Signals',237],
    crosswind:['Crosswind',0],
    vista:['Vista',0],
    arithmetic:['Arithmetic',773],
    extent:['Extent',26],
    libraryapi:['Library',31],
    highvolume:['HighVolume',30],
    residentcopy:['ResidentCopy',40],
    probebox:['Cube',110,'Cubemap','Cubemap and probe'],
    scalescreen:['HudSizing',37],
    scenecopies:['SceneCopies',25],
    spritegrid:['SpriteGrid',120],
    streamdata:['StreamData',43],
    cubecapture:['CubeCapture',9],
    mirrorview:['Mirror',0],
    waterview:['Water',0]
};
const sources=name=>{
    const target=name==='Vista'||name==='Crosswind';
    const paths=['Runtime/'+name+(target?'Feature':'Trial')+'.cs','Editor/'+name+'Trials.cs','Interop/'+name+'Trace.js'];
    if(name==='ResidentCopy')paths.push('Editor/ResidentReference.cs','Runtime/ResidentCopyPlayer.cs');
    if(name==='HandPad')paths.push('PlayMode/HandPad38.cs');
    if(name==='Gate')paths.push('PlayMode/Gate38.cs');
    if(name==='Wake')paths.push('PlayMode/Wake38.cs','Runtime/WakeFirst.cs','Runtime/WakeMiddle.cs','Runtime/WakeLast.cs');
    if(name==='Capacity')paths.push('Editor/CapacitySetup.cs','PlayMode/Capacity38.cs');
    if(name==='Crosswind')paths.push('Runtime/Crosswind.shader');
    if(name==='SceneCopies')paths.push('Editor/SceneCopiesSetup.cs','PlayMode/SceneCopies37.cs');
    const hash=p=>createHash('sha256').update(readFileSync('Validation/'+p)).digest('hex');
    return Object.fromEntries(paths.map(p=>[p,hash(p)]));
};
const six=Array.from({length:6},(_,i)=>i);
const capture=[...six.map(i=>'base'+i),...six.map(i=>'mask'+i),'copy'];
function ensureFaces(rows,partial){
    const first=partial?six.map(i=>rows['base'+i]):rows;
    assert.equal(new Set(first.map(a=>a.slice(0,3).join())).size,6);
    if(partial){
        assert.notDeepEqual(rows.mask0,rows.base0);
        for(const i of six.slice(1))assert.deepEqual(rows['mask'+i],rows['base'+i]);
        assert.deepEqual(rows.copy,rows.base1);
    }
}

const frames=[18,36,54,72];
function verifyTargets(c,name,proof){
    const filter=name==='Crosswind';
    const reference=c.reference;
    assert.equal(reference.draws,3);
    if(filter)assert.equal(reference.passes,2);
    assert.equal(reference.images.length,4);
    assert.equal(new Set(reference.images).size,4);
    assert.equal(c.samples.length,4);
    const unique=new Set();
    let peak=0,total=0,channels=0;
    for(const [i,frame] of frames.entries()){
        const {state,pixels,maximum}=c.samples[i];
        const draws=Math.min(frame-1,53);
        const expected=filter?[frame,2,[1,1.5,3,3][i],draws]:[frame,[-.25,.125,.5,.5][i],draws];
        assert.deepEqual(state,expected);
        const unity=Buffer.from(reference.images[i],'base64');
        assert.equal(unity.toString('base64'),reference.images[i]);
        assert.equal(unity.length,64*64*3);
        const lens=unpackRGB(pixels,64);
        unique.add(Buffer.from(lens).toString('base64'));
        let worst=0;
        for(let j=0;j<unity.length;j++){
            const diff=Math.abs(unity[j]-lens[j]);
            worst=Math.max(worst,diff);
            total+=diff;
            channels++;
        }
        assert.equal(maximum,worst);
        peak=Math.max(peak,worst);
    }
    assert.equal(unique.size,4,'Enable, vary and disable the feature');
    assert(peak<=(filter?1:0)&&total<=channels,'Camera texture differs from Unity');
    assert.deepEqual(proof.checkpoints.filter(l=>l.endsWith('sampled')),[name+' | 4 color targets sampled']);
    return {peak,total,channels,checks:0};
}

function readTargets(lines,name,reference){
    const samples=[];
    let pixels='';
    for(const line of lines){
        if(line.startsWith('Renderer pixels ')){
            const [,frame,at,part]=/^Renderer pixels (\d+) (\d+) ([a-f0-9|]{1,720})$/.exec(line)||[];
            assert.equal(+frame,frames[samples.length]);
            assert.equal(+at,pixels.length,'Missing or repeated pixel packet');
            pixels+=part;
        }
        if(/^(?:View|Filter) state /.test(line)){
            const [,label,numbers]=/^(View|Filter) state \| ([-.\d ]+)$/.exec(line)||[];
            assert.equal(label,name==='Crosswind'?'Filter':'View');
            const state=numbers.split(' ').map(Number);
            assert.equal(state[0],frames[samples.length]);
            const unity=Buffer.from(reference.images[samples.length],'base64');
            const lens=unpackRGB(pixels,64);
            let maximum=0;
            for(let i=0;i<lens.length;i++)maximum=Math.max(maximum,Math.abs(unity[i]-lens[i]));
            samples.push({state,pixels,maximum});
            pixels='';
        }
    }
    assert.equal(pixels,'');
    return samples;
}

function verifyMotion(c,proof){
    const {reference,samples}=c;
    assert.deepEqual(proof.checkpoints.filter(l=>l.endsWith('sampled')),['RootStep | 150 frames sampled']);
    assert.deepEqual(reference.counts,[150,150]);
    assert.equal(reference.samples.length,150);
    assert.equal(samples.length,150);
    const limits=[.00005,.00005,.00001,.00005,0,.00005];
    const errors=limits.map(()=>0);
    let checks=0;
    for(let i=0;i<150;i++){
        const source=reference.samples[i],actual=samples[i];
        for(const row of [source,actual]){
            assert(Array.isArray(row)&&row.length===60&&row.every(Number.isFinite));
            assert.equal(row[56],i+1);
            assert.equal(row[58],i+1);
            // Straight-line distances are in metres under the scaled parent.
            const distance=1.5*(Math.min(i+1,30)/30+Math.min(60,Math.max(0,i-29))/60+Math.max(0,i-89)/50);
            for(const key of [57,59])assert(Math.abs(row[key]-distance)<.0001);
        }
        for(let j=0;j<60;j++){
            const metric=j>=56?4+j%2:(j%14>=7?2:0)+Number(j%7>=3);
            let sign=1;
            if(metric===1||metric===3){
                // q and -q represent the same rotation. Use a single sign
                // for the entire quaternion, never for individual channels.
                const start=j-j%7+3;
                const q=source.slice(start,start+4);
                assert(Math.abs(Math.hypot(...q)-1)<.0001);
                if(q.reduce((dot,v,k)=>dot+v*actual[start+k],0)<0)sign=-1;
            }
            const difference=Math.abs(source[j]-actual[j]*sign);
            assert(difference<=limits[metric],'Root motion at frame '+(i+1)+', channel '+j);
            errors[metric]=Math.max(errors[metric],difference);
            checks++;
        }
    }
    return {checks,errors,channels:0,total:0,peak:0};
}

function readMotion(lines){
    const rows=[];
    for(const line of lines){
        if(!line.startsWith('Motion row '))continue;
        const [,frame,values]=/^Motion row (\d+) (-?\d+\.\d{6}(?:,-?\d+\.\d{6}){59})$/.exec(line)||[];
        assert.equal(+frame,rows.length+1,'Missing, incomplete or repeated motion frame');
        rows.push(values.split(',').map(Number));
    }
    return rows;
}

function capturePages(lines,folder,program){
    const manifest=readFileSync(join(folder,'..','content.json'),'utf8');
    const {version,pages,entries}=JSON.parse(manifest);
    assert.equal(version,1);
    assert(program.includes(JSON.stringify(manifest.trim())),'Media index is missing from the signed program');
    const report=JSON.parse(readFileSync(join(folder,'..','report.json'),'utf8'));
    assert.equal(pages.length,report.contentFiles);
    for(const [id,length] of pages){
        assert.match(id,/^[0-9a-f]{64}$/);
        const blob=readFileSync(join(folder,'..','Content',id+'.bin'));
        assert.equal(createHash('sha256').update(blob).digest('hex'),id);
        assert.equal(blob.length,length);
    }
    const verified=lines.filter(l=>l.startsWith('Content verified '));
    assert.deepEqual(verified,['Content verified '+pages.length+' pages, '+report.contentBytes+' bytes']);
    return {pages,entries,bytes:report.contentBytes};
}

function verifyPages({pages,entries,bytes}){
    assert.equal(pages.length,2);
    assert.equal(new Set(pages.map(p=>p[0])).size,2);
    for(const [i,[id,length]] of pages.entries()){
        assert.match(id,/^[0-9a-f]{64}$/);
        assert.ok(Number.isSafeInteger(length)&&length>0&&length<=2097152);
        if(!i)assert.equal(length,2097152);
    }
    assert.deepEqual(entries.map(e=>e[0]).sort(),['audio','i','image','mesh','v']);
    assert(entries.every(e=>e.length===3&&Number.isSafeInteger(e[2])&&e[2]>0));
    assert.equal(bytes,entries.reduce((n,e)=>n+e[2],0));
    assert.equal(bytes,pages.reduce((n,p)=>n+p[1],0));
}

export function verifyRendering(proof,label){
    const renderer=label==='crosswind'||label==='vista';
    requireComparison(proof,label,label,renderer?'ScriptableRendererFeature':'MonoBehaviour');
    assert(Object.hasOwn(definitions,label));
    const [name,checks,summary=name,title=summary]=definitions[label];
    const c=proof.comparison,ref=c.reference;
    assert.deepEqual(c.sources,sources(name));
    if(name==='Crosswind'||name==='Vista')return verifyTargets(c,name,proof);
    if(name==='HandPad'){
        assert.deepEqual(ref,{test:'HandPad38.Neutral',summary:'HandPad neutral',checks});
        assert.deepEqual(c.samples,[]);
        const rows=c.profile.axes;
        assert(rows.length>=18);
        assert(c.profile.names.includes('Jump')&&c.profile.names.includes('Cancel'));
        const axes=name=>rows.filter(d=>d.name===name);
        const x=axes('Horizontal').find(d=>d.type===0);
        assert.deepEqual([x.sensitivity,x.gravity,x.snap],[3,3,true]);
        assert.deepEqual(x.positive,['right','d']);
        assert.deepEqual(x.negative,['left','a']);
        assert(axes('Vertical').some(d=>d.type===2&&d.axis===1&&d.invert));
        assert(axes('Jump').some(d=>d.positive?.includes('space')));
        assert(axes('Jump').some(d=>d.positive?.includes('joystick button 3')));
        assert(axes('Fire1').some(d=>d.positive?.includes('mouse 0')));
        assert(axes('Cancel').some(d=>d.positive?.includes('escape')));
        assert.deepEqual(proof.checkpoints.filter(l=>l.endsWith(' PASS')),['HandPad | 12 neutral and 44 device checks PASS']);
        return {checks,deviceChecks:44,channels:0,total:0,peak:0};
    }
    if(name==='RootStep')return verifyMotion(c,proof);
    if(name==='MediaPages')verifyPages(c.media);
    if(name==='Capacity'){
        assert.equal(ref.test,'Capacity38.Loads');
        assert.equal(proof.objects,36743);
        assert.deepEqual(c.loadSteps,['CapacityTrial.Accumulate','CapacityTrial.Average','CapacityTrial.OnEnable']);
    }
    const partial=name==='CubeCapture',reflect=name==='Mirror'||name==='Water';
    let peak=0,channels=0,total=0,expected;
    if(partial||reflect){
        const ids=partial?capture:six,limit=partial?2:4;
        assert.equal(c.samples.length,ids.length);
        assert.deepEqual(Object.keys(ref),ids.map(String));
        const got=partial?{}:[];
        for(const [i,id] of ids.entries()){
            const row=c.samples[i];
            assert.equal(row.label,partial?'Cube face '+id:name+' '+id);
            for(const list of [row.sample,ref[id]]){
                assert(Array.isArray(list)&&list.length===15&&list.every(n=>Number.isInteger(n)&&n>=0&&n<=255));
            }
            for(const [k,actual] of row.sample.entries()){
                const err=Math.abs(actual-ref[id][k]);
                peak=Math.max(peak,err);total+=err;
                channels++;
            }
            got[id]=row.sample;
            assert.equal(row.peak,peak);
        }
        ensureFaces(ref,partial);ensureFaces(got,partial);
        assert(peak<=limit&&total<=channels,'Cube color difference');
        expected=(partial?'Cubemap capture | 9 checks':name+' faces | six directions')+' | peak '+peak+' PASS';
    }else{
        assert.deepEqual(c.samples,[]);
        assert.equal(ref.checks,checks);
        assert.equal(ref.summary,summary+' PASS');
        if(name==='Arithmetic'){
            assert.equal(ref.score,214997);assert(Math.abs(ref.sum+141.153091)<.002);
            assert.equal(c.kernels,6);
        }
        if(name==='ResidentCopy'){
            assert.deepEqual([ref.textureCPU,ref.cubeCPU],[4,2]);
            assert.equal(c.player.unity,proof.unity);
            assert.equal(c.player.api,'Metal');
            assert.equal(c.player.checks,ref.checks);
            assert.match(c.player.assembly,/^[0-9a-f]{64}$/);
            assert.deepEqual([c.player.textureCPU,c.player.cubeCPU],[7,3]);
        }
        if(name==='Gate')assert.equal(ref.test,'Gate38.Crosses');
        if(name==='Wake')assert.equal(ref.test,'Wake38.Sequence');
        if(name==='SceneCopies')assert.equal(ref.test,'SceneCopies37.Loads');
        expected=title+' | '+checks+' C# checks'+(name==='HudSizing'?', 21 pixels, steering, pinch and poke':
            name==='ResidentCopy'?', player CPU '+c.player.textureCPU+' '+c.player.cubeCPU:'')+' PASS';
    }
    assert.deepEqual(proof.checkpoints.filter(l=>l.endsWith(' PASS')),[expected]);
    return {channels,total,peak,checks};
}

export function captureRendering(lines,proof,folder){
    const [name]=definitions[proof.label];
    const reference=JSON.parse(readFileSync(join(folder,'..','reference.json'),'utf8'));
    const program=readFileSync(join(folder,'Assets','Bridge.js'),'utf8');
    const observer=readFileSync('Validation/Interop/'+name+'Trace.js','utf8').trim();
    assert(program.includes(observer),'Rebuild the signed experiment with the current observer');
    const samples=[];
    for(const l of lines){
        if(!/^(?:Cube face |Mirror \d|Water \d)/.test(l))continue;
        const [,label,data,peak]=l.match(/^([^|]+) \| (\d+(?:,\d+)+) \| peak (\d+)$/)||[];
        assert(data,'Incomplete pixel line');
        samples.push({label,sample:data.split(',').map(Number),peak:+peak});
    }
    const c=proof.comparison={sources:sources(name),reference,samples};
    if(name==='Crosswind'||name==='Vista'){
        const scene=JSON.parse(readFileSync(join(folder,'..','scene.json'),'utf8'));
        const origin=name+'Feature', pass=origin+'+'+(name==='Crosswind'?'WindPass':'VistaPass');
        c.renderer={};
        for(const hook of ['Create','AddRenderPasses','RecordRenderGraph']){
            const type=hook==='RecordRenderGraph'?pass:origin;
            const id=scene.types[type]['$'+hook];
            assert.equal(scene.symbols[id],type+'.'+hook);
            c.renderer[hook]=id;
        }
        c.samples=readTargets(lines,name,reference);
    }
    if(name==='HandPad')c.profile=JSON.parse(readFileSync(join(folder,'..','scene.json'),'utf8')).inputManager;
    if(name==='RootStep')c.samples=readMotion(lines);
    if(name==='MediaPages')c.media=capturePages(lines,folder,program);
    if(name==='Capacity'){
        const scene=JSON.parse(readFileSync(join(folder,'..','scene.json'),'utf8'));
        c.loadSteps=scene.loadSteps.map(i=>scene.symbols[i]).sort();
    }
    if(name==='ResidentCopy')c.player=JSON.parse(readFileSync(join(folder,'..','player.json'),'utf8'));
    if(name==='Arithmetic')c.kernels=program.split('Invalid job branch ').length-1;
    verifyRendering(proof,proof.label);
}
